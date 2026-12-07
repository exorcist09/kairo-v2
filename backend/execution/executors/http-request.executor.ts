import type { HttpRequestData } from "./node-data.types";
import { extractUpstreamText, getUpstreamResults, type NodeExecutor } from "./node_context.schema";

const ALLOWED_METHODS = new Set(["GET", "POST", "PUT", "PATCH"]);

export const executeHttpRequest: NodeExecutor = async (node, context) => {
  const data = node.data as HttpRequestData;
  const rawUrl = data.url?.trim();

  if (!rawUrl) {
    throw new Error("HTTP URL is required");
  }

  const upstreamText = extractUpstreamText(node.id, context);
  const resolvedUrl = upstreamText
    ? rawUrl.replace(/\{\{\s*input\s*\}\}/gi, encodeURIComponent(upstreamText))
    : rawUrl;
  const url = /^https?:\/\//i.test(resolvedUrl) ? resolvedUrl : `https://${resolvedUrl}`;

  const upperMethod = (data.method || "GET").toUpperCase();
  if (!ALLOWED_METHODS.has(upperMethod)) {
    throw new Error(`Unsupported HTTP method: ${upperMethod}`);
  }

  const rawHeaders: unknown = data.headers;
  let headers: Record<string, string> = {};
  if (typeof rawHeaders === "string" && rawHeaders.trim()) {
    try {
      headers = JSON.parse(rawHeaders);
    } catch {
      throw new Error("HTTP headers must be valid JSON");
    }
  } else if (rawHeaders && typeof rawHeaders === "object") {
    headers = { ...(rawHeaders as Record<string, string>) };
  }

  let requestBody: any = data.body;
  const isEmptyObj =
    requestBody && typeof requestBody === "object" && !Array.isArray(requestBody) && Object.keys(requestBody).length === 0;
  if ((requestBody === undefined || requestBody === null || requestBody === "" || isEmptyObj) && upperMethod !== "GET") {
    const upstream = getUpstreamResults(node.id, context);
    if (upstream.length > 0) {
      requestBody = upstream.length === 1 ? upstream[0] : upstream;
    }
  }

  const hasBody =
    upperMethod !== "GET" &&
    requestBody !== undefined &&
    requestBody !== null &&
    requestBody !== "" &&
    (typeof requestBody !== "object" || Object.keys(requestBody).length > 0);

  if (hasBody && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url, {
    method: upperMethod,
    headers,
    body: hasBody ? (typeof requestBody === "string" ? requestBody : JSON.stringify(requestBody)) : undefined,
  });

  const contentType = response.headers.get("content-type") || "";
  const content = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const detail = typeof content === "string" ? content : JSON.stringify(content);
    throw new Error(`HTTP ${response.status} ${response.statusText}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
  }

  return {
    status: response.status,
    content,
  };
};
