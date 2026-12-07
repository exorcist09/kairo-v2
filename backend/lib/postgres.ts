import { Client, type ClientConfig, type QueryResult } from "pg";

export interface ParsedPostgresConfig {
  connectionString?: string;
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
  ssl?: boolean;
}

export interface PostgresTableColumn {
  name: string;
  dataType: string;
  nullable: boolean;
  defaultValue: string | null;
}

export interface PostgresTableSchema {
  schema: string;
  name: string;
  type: string;
  columns: PostgresTableColumn[];
}

export interface PostgresQueryExecutionResult {
  query: string;
  command: string;
  rowCount: number;
  rows: Record<string, any>[];
  fields: Array<{ name: string; dataTypeID: number }>;
  durationMs: number;
}

function detectSslFromConnectionString(connectionString: string): boolean {
  try {
    const url = new URL(connectionString);
    const sslmode = url.searchParams.get("sslmode")?.toLowerCase();
    const ssl = url.searchParams.get("ssl")?.toLowerCase();
    if (sslmode === "disable" || ssl === "false") return false;
    if (
      ssl === "true" ||
      sslmode === "require" ||
      sslmode === "verify-ca" ||
      sslmode === "verify-full" ||
      sslmode === "no-verify"
    ) {
      return true;
    }
    return false;
  } catch {
    return /sslmode=(require|verify-ca|verify-full|no-verify)|ssl=true/i.test(
      connectionString,
    );
  }
}

export function parsePostgresCredentialValue(
  rawValue: string,
): ParsedPostgresConfig {
  const trimmed = (rawValue || "").trim();
  if (!trimmed) {
    throw new Error("PostgreSQL credential value is empty");
  }

  if (/^postgres(ql)?:\/\//i.test(trimmed)) {
    return {
      connectionString: trimmed,
      ssl: detectSslFromConnectionString(trimmed),
    };
  }

  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(
      "Invalid PostgreSQL credential format. Expected connection JSON or a postgresql:// connection URI.",
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid PostgreSQL credential JSON object.");
  }

  if (
    typeof parsed.connectionString === "string" &&
    parsed.connectionString.trim()
  ) {
    const connStr = parsed.connectionString.trim();
    const ssl =
      typeof parsed.ssl === "boolean"
        ? parsed.ssl
        : detectSslFromConnectionString(connStr);
    return {
      connectionString: connStr,
      ssl,
    };
  }

  const host = typeof parsed.host === "string" ? parsed.host.trim() : "";
  const port = parsed.port !== undefined && parsed.port !== "" ? Number(parsed.port) : 5432;
  const database =
    typeof (parsed.database ?? parsed.db) === "string"
      ? String(parsed.database ?? parsed.db).trim()
      : "";
  const user =
    typeof (parsed.username ?? parsed.user) === "string"
      ? String(parsed.username ?? parsed.user).trim()
      : "";
  const password =
    parsed.password !== undefined && parsed.password !== null
      ? String(parsed.password)
      : "";
  const ssl =
    typeof parsed.ssl === "boolean"
      ? parsed.ssl
      : String(parsed.ssl || "").toLowerCase() === "true";

  if (!host || !database || !user) {
    throw new Error(
      "PostgreSQL credential must include host, database, and username (or a connectionString).",
    );
  }

  if (!Number.isFinite(port) || port <= 0 || port > 65535) {
    throw new Error("PostgreSQL port must be a valid number between 1 and 65535.");
  }

  return {
    host,
    port,
    database,
    user,
    password,
    ssl,
  };
}

export function createPgClient(config: ParsedPostgresConfig): Client {
  const clientConfig: ClientConfig = config.connectionString
    ? {
        connectionString: config.connectionString,
        ssl: config.ssl ? { rejectUnauthorized: false } : undefined,
        connectionTimeoutMillis: 10000,
        query_timeout: 30000,
        statement_timeout: 30000,
      }
    : {
        host: config.host,
        port: config.port ?? 5432,
        database: config.database,
        user: config.user,
        password: config.password,
        ssl: config.ssl ? { rejectUnauthorized: false } : undefined,
        connectionTimeoutMillis: 10000,
        query_timeout: 30000,
        statement_timeout: 30000,
      };

  return new Client(clientConfig);
}

function sanitizePgValue(val: unknown): any {
  if (val === null || val === undefined) return val;
  if (typeof val === "bigint") return val.toString();
  if (val instanceof Date) return val.toISOString();
  if (Buffer.isBuffer(val)) return val.toString("base64");
  if (val instanceof Uint8Array) return Buffer.from(val).toString("base64");
  if (Array.isArray(val)) return val.map(sanitizePgValue);
  if (typeof val === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = sanitizePgValue(v);
    }
    return out;
  }
  return val;
}

export async function testPostgresConnection(rawCredentialValue: string) {
  const config = parsePostgresCredentialValue(rawCredentialValue);
  const client = createPgClient(config);

  try {
    const start = Date.now();
    await client.connect();
    const res = await client.query(
      "SELECT version() AS version, current_database() AS database, current_user AS username",
    );
    const row = res.rows[0] || {};
    return {
      connected: true,
      database: String(row.database || config.database || ""),
      username: String(row.username || config.user || ""),
      version: String(row.version || "").split(",")[0],
      latencyMs: Date.now() - start,
    };
  } finally {
    await client.end().catch(() => {});
  }
}

export async function inspectPostgresSchema(
  rawCredentialValue: string,
): Promise<{ database: string; tables: PostgresTableSchema[] }> {
  const config = parsePostgresCredentialValue(rawCredentialValue);
  const client = createPgClient(config);

  try {
    await client.connect();
    const dbRes = await client.query("SELECT current_database() AS database");
    const database = String(dbRes.rows[0]?.database || config.database || "");

    const tablesRes = await client.query(`
      SELECT
        t.table_schema,
        t.table_name,
        t.table_type,
        c.column_name,
        c.data_type,
        c.is_nullable,
        c.column_default,
        c.ordinal_position
      FROM information_schema.tables t
      LEFT JOIN information_schema.columns c
        ON t.table_schema = c.table_schema
        AND t.table_name = c.table_name
      WHERE t.table_schema NOT IN ('pg_catalog', 'information_schema')
        AND t.table_type IN ('BASE TABLE', 'VIEW')
      ORDER BY t.table_schema, t.table_name, c.ordinal_position
    `);

    const tableMap = new Map<string, PostgresTableSchema>();

    for (const row of tablesRes.rows) {
      const key = `${row.table_schema}.${row.table_name}`;
      if (!tableMap.has(key)) {
        tableMap.set(key, {
          schema: row.table_schema,
          name: row.table_name,
          type: row.table_type === "VIEW" ? "VIEW" : "TABLE",
          columns: [],
        });
      }
      if (row.column_name) {
        tableMap.get(key)!.columns.push({
          name: row.column_name,
          dataType: row.data_type,
          nullable: row.is_nullable === "YES",
          defaultValue: row.column_default ?? null,
        });
      }
    }

    return {
      database,
      tables: Array.from(tableMap.values()),
    };
  } finally {
    await client.end().catch(() => {});
  }
}

export async function executePostgresSql({
  credentialValue,
  query,
  params,
  runInTransaction = false,
}: {
  credentialValue: string;
  query: string;
  params?: any[];
  runInTransaction?: boolean;
}): Promise<PostgresQueryExecutionResult> {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    throw new Error("SQL query is required");
  }

  const config = parsePostgresCredentialValue(credentialValue);
  const client = createPgClient(config);

  try {
    await client.connect();
    const start = Date.now();

    if (runInTransaction) {
      await client.query("BEGIN");
    }

    let rawResult: QueryResult | QueryResult[];
    try {
      rawResult =
        params && params.length > 0
          ? await client.query(cleanQuery, params)
          : await client.query(cleanQuery);

      if (runInTransaction) {
        await client.query("COMMIT");
      }
    } catch (err) {
      if (runInTransaction) {
        await client.query("ROLLBACK").catch(() => {});
      }
      throw err;
    }

    const durationMs = Date.now() - start;
    const resultsArray = Array.isArray(rawResult) ? rawResult : [rawResult];
    const lastResult = resultsArray[resultsArray.length - 1];
    const resultWithRows =
      [...resultsArray].reverse().find((r) => Array.isArray(r.rows) && r.rows.length > 0) ||
      lastResult;

    const rows = Array.isArray(resultWithRows?.rows)
      ? resultWithRows.rows.map((row: Record<string, unknown>) =>
          sanitizePgValue(row),
        )
      : [];

    const totalRowCount = resultsArray.reduce(
      (sum, r) => sum + (typeof r.rowCount === "number" ? r.rowCount : 0),
      0,
    );

    const fields = Array.isArray(resultWithRows?.fields)
      ? resultWithRows.fields.map((f: { name: string; dataTypeID: number }) => ({
          name: f.name,
          dataTypeID: f.dataTypeID,
        }))
      : [];

    return {
      query: cleanQuery,
      command: resultWithRows?.command || lastResult?.command || "QUERY",
      rowCount: resultWithRows?.rows?.length ? resultWithRows.rowCount ?? rows.length : totalRowCount,
      rows,
      fields,
      durationMs,
    };
  } finally {
    await client.end().catch(() => {});
  }
}
