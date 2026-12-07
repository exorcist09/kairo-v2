import { prisma } from "../../lib/prisma";
import { executePostgresSql } from "../../lib/postgres";
import type { PostgresNodeData } from "./node-data.types";
import {
  extractUpstreamText,
  getUpstreamResults,
  type NodeExecutor,
} from "./node_context.schema";

export function stripSqlCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:sql|postgresql|postgres)?\s*([\s\S]*?)\s*```$/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return trimmed;
}

function getByPath(root: any, path?: string): any {
  if (!path) return root;
  const parts = path.split(".").filter(Boolean);
  let current = root;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

function normalizeParamValue(value: unknown): any {
  if (value === undefined) return null;
  if (value === null) return null;
  if (value instanceof Date) return value;
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return value;
}

function extractPrimaryValue(res: any): any {
  if (res === undefined || res === null) return null;
  if (typeof res !== "object" || res instanceof Date) return res;
  if (Array.isArray(res)) return JSON.stringify(res);

  const keys = Object.keys(res);
  if (keys.length === 1 && typeof res.prompt === "string") return res.prompt;
  if (keys.length === 1 && typeof res.response === "string") return res.response;
  return JSON.stringify(res);
}

function resolveTemplateValue(expr: string, upstreamResults: any[]): any {
  const primary = upstreamResults[0];
  const match = expr.match(/^\{\{\s*input(?:\.([a-zA-Z0-9_.]+))?\s*\}\}$/);
  if (!match) return expr;

  const path = match[1];
  if (!path) {
    return extractPrimaryValue(primary);
  }
  return normalizeParamValue(getByPath(primary, path));
}

function extractSqlFromUpstream(nodeId: string, context: Parameters<NodeExecutor>[1]): string {
  const upstream = getUpstreamResults(nodeId, context);
  if (upstream.length === 0) {
    const hasConnection = context.connections.some((c) => c.toNodeId === nodeId);
    if (!hasConnection) {
      throw new Error(
        "PostgreSQL node has no SQL query and no incoming connection",
      );
    }
    throw new Error("Previous node did not return any result");
  }

  const first = upstream[0];
  const candidate =
    typeof first === "string"
      ? first
      : typeof first?.query === "string"
        ? first.query
        : typeof first?.sql === "string"
          ? first.sql
          : typeof first?.response === "string"
            ? first.response
            : extractUpstreamText(nodeId, context);

  const cleaned = stripSqlCodeFences(candidate || "");
  if (!cleaned) {
    throw new Error("Previous node did not return a valid SQL query");
  }
  return cleaned;
}

export function parseExplicitParams(
  rawParams: unknown,
  upstreamResults: any[],
): any[] | undefined {
  if (rawParams === undefined || rawParams === null) return undefined;

  let arr: unknown[];
  if (typeof rawParams === "string") {
    const trimmed = rawParams.trim();
    if (!trimmed) return undefined;
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) {
        throw new Error("Parameters must be a JSON array");
      }
      arr = parsed;
    } catch (err) {
      throw new Error(
        err instanceof Error && err.message === "Parameters must be a JSON array"
          ? err.message
          : "PostgreSQL parameters must be a valid JSON array",
      );
    }
  } else if (Array.isArray(rawParams)) {
    arr = rawParams;
  } else {
    return undefined;
  }

  if (arr.length === 0) return undefined;

  return arr.map((item) => {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (/^\{\{\s*input(?:\.[a-zA-Z0-9_.]+)?\s*\}\}$/.test(trimmed)) {
        return resolveTemplateValue(trimmed, upstreamResults);
      }
      if (trimmed.includes("{{input")) {
        return trimmed.replace(
          /\{\{\s*input(?:\.([a-zA-Z0-9_.]+))?\s*\}\}/g,
          (_, path) => {
            const val = path
              ? getByPath(upstreamResults[0], path)
              : extractPrimaryValue(upstreamResults[0]);
            return val === undefined || val === null
              ? ""
              : typeof val === "object"
                ? JSON.stringify(val)
                : String(val);
          },
        );
      }
    }
    return normalizeParamValue(item);
  });
}

export function bindQueryParameters(
  sql: string,
  upstreamResults: any[],
  explicitParams?: any[],
): { query: string; params?: any[] } {
  if (explicitParams && explicitParams.length > 0) {
    return { query: sql, params: explicitParams };
  }

  // Replace '{{input...}}' or {{input...}} with safe positional $1, $2... parameters
  const templateRegex = /'?\{\{\s*input(?:\.([a-zA-Z0-9_.]+))?\s*\}\}'?/g;
  if (templateRegex.test(sql)) {
    if (upstreamResults.length === 0) {
      throw new Error(
        "SQL query uses {{input}} placeholder, but no upstream node is connected",
      );
    }
    const bound: any[] = [];
    const parameterizedSql = sql.replace(
      /'?\{\{\s*input(?:\.([a-zA-Z0-9_.]+))?\s*\}\}'?/g,
      (_, path) => {
        const val = path
          ? normalizeParamValue(getByPath(upstreamResults[0], path))
          : extractPrimaryValue(upstreamResults[0]);
        bound.push(val);
        return `$${bound.length}`;
      },
    );
    return { query: parameterizedSql, params: bound };
  }

  // Support positional $1, $2... directly from upstream node outputs
  const positionalMatches = [...sql.matchAll(/\$(\d+)\b/g)];
  if (positionalMatches.length > 0) {
    const maxIndex = Math.max(
      ...positionalMatches.map((m) => Number(m[1]) || 0),
    );
    if (maxIndex > 0) {
      if (upstreamResults.length === 0) {
        throw new Error(
          `SQL query references $${maxIndex}, but no upstream node is connected or params provided`,
        );
      }
      const bound: any[] = [];
      for (let i = 0; i < maxIndex; i++) {
        const source =
          i < upstreamResults.length ? upstreamResults[i] : upstreamResults[0];
        bound.push(extractPrimaryValue(source));
      }
      return { query: sql, params: bound };
    }
  }

  return { query: sql };
}

export const executePostgres: NodeExecutor = async (node, context) => {
  const data = (node.data || {}) as PostgresNodeData;

  if (!data.credentialId) {
    throw new Error("PostgreSQL credential is required");
  }

  const credential = await prisma.credential.findFirst({
    where: {
      id: data.credentialId,
      ...(context.userId ? { userId: context.userId } : {}),
    },
  });

  if (!credential) {
    throw new Error("PostgreSQL credential not found");
  }

  const upstreamResults = getUpstreamResults(node.id, context);
  const manualQuery = typeof data.query === "string" ? data.query.trim() : "";
  const useUpstreamSql = data.queryMode === "auto" || (!data.queryMode && !manualQuery);

  const rawQuery = useUpstreamSql
    ? extractSqlFromUpstream(node.id, context)
    : manualQuery;

  if (!rawQuery) {
    throw new Error("PostgreSQL SQL query is required");
  }

  const explicitParams = parseExplicitParams(data.params, upstreamResults);
  const { query, params } = bindQueryParameters(
    rawQuery,
    upstreamResults,
    explicitParams,
  );

  return await executePostgresSql({
    credentialValue: credential.value,
    query,
    params,
    runInTransaction: Boolean(data.runInTransaction),
  });
};
