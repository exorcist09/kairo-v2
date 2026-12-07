import { getUpstreamResults, type NodeExecutor } from "./node_context.schema";

export const executeWebhook: NodeExecutor = async (node, context) => {
  if (context.webhookPayload !== undefined) {
    return context.webhookPayload;
  }

  const upstream = getUpstreamResults(node.id, context);
  if (upstream.length > 0) {
    return {
      received: true,
      payload: upstream.length === 1 ? upstream[0] : upstream,
    };
  }

  const data = (node.data || {}) as { method?: string; body?: any };
  let payload = data.body ?? {};
  if (typeof payload === "string" && payload.trim()) {
    try {
      payload = JSON.parse(payload);
    } catch {
      // Keep raw string payload if not valid JSON
    }
  }

  return {
    received: true,
    method: (data.method || "POST").toUpperCase(),
    body: payload,
    receivedAt: new Date().toISOString(),
  };
};
