import { extractUpstreamText, type NodeExecutor } from "./node_context.schema";

export const executeSlack: NodeExecutor = async (node, context) => {
  const data = node.data as { webhookUrl?: string; url?: string; channel?: string; message?: string };
  const webhookUrl = data.webhookUrl || data.url;
  const text = extractUpstreamText(node.id, context) || data.message;

  if (!webhookUrl) {
    throw new Error("Slack webhook URL is required");
  }
  if (!text) {
    throw new Error("Slack message is required");
  }

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, ...(data.channel ? { channel: data.channel } : {}) }),
  });

  if (!response.ok) {
    throw new Error(`Slack request failed with HTTP ${response.status}`);
  }

  return { sent: true, channel: data.channel || "default", text };
};
