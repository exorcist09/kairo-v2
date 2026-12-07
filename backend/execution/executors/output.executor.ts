import { getUpstreamResults, type NodeExecutor } from "./node_context.schema";

export const executeOutput: NodeExecutor = async (node, context) => {
  const upstream = getUpstreamResults(node.id, context);

  if (upstream.length === 0) {
    const hasConnection = context.connections.some((c) => c.toNodeId === node.id);
    if (!hasConnection) {
      throw new Error("Output has no incoming connection");
    }
    throw new Error("Previous node did not return any result");
  }

  return upstream.length === 1 ? upstream[0] : upstream;
};
