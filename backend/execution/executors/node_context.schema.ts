// how does the node and context would look like

import type { Connection, Node } from "../../generated/prisma/client";

export type ExecutionContext = {
  results: Record<string, any>;
  connections: Connection[];
  webhookPayload?: any;
  userId?: string;
};

export type NodeExecutor = (
  node: Node,
  context: ExecutionContext,
) => Promise<any>;

export const getUpstreamResults = (
  nodeId: string,
  context: ExecutionContext,
): any[] => {
  return context.connections
    .filter((c) => c.toNodeId === nodeId)
    .map((c) => context.results[c.fromNodeId])
    .filter((res) => res !== undefined && res !== null);
};

export const extractUpstreamText = (
  nodeId: string,
  context: ExecutionContext,
): string => {
  const results = getUpstreamResults(nodeId, context);
  if (results.length === 0) return "";

  return results
    .map((res) => {
      if (typeof res === "string") return res;
      if (typeof res?.prompt === "string") return res.prompt;
      if (typeof res?.response === "string") return res.response;
      if (typeof res?.text === "string") return res.text;
      if (typeof res?.content === "string") return res.content;
      return JSON.stringify(res);
    })
    .filter(Boolean)
    .join("\n\n");
};
