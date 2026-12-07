import type { BrowserNodeData } from "./node-data.types";
import { extractUpstreamText, type NodeExecutor } from "./node_context.schema";
import { chromium } from "playwright";

const normalizeUrl = (raw: string): string => {
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

const buildTargetUrl = (rawUrl: string, query: string): { targetUrl: string; isGoogleSearch: boolean } => {
  const normalized = normalizeUrl(rawUrl);
  if (!query) {
    return { targetUrl: normalized, isGoogleSearch: false };
  }

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    const hasSearchPath = parsed.searchParams.has("q") || parsed.pathname.includes("/search");

    if (host.includes("google.") && !hasSearchPath) {
      return {
        targetUrl: `${parsed.origin}/search?q=${encodeURIComponent(query)}`,
        isGoogleSearch: true,
      };
    }
    if (host.includes("bing.") && !hasSearchPath) {
      return {
        targetUrl: `${parsed.origin}/search?q=${encodeURIComponent(query)}`,
        isGoogleSearch: false,
      };
    }
    if (host.includes("duckduckgo.") && !parsed.searchParams.has("q")) {
      return {
        targetUrl: `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
        isGoogleSearch: false,
      };
    }
  } catch {
    // Keep normalized URL if URL parsing fails
  }

  return { targetUrl: normalized, isGoogleSearch: false };
};

const decodeEntities = (str: string): string => {
  return str
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
};

const extractCleanText = (html: string): string => {
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  return decodeEntities(stripped).replace(/\s+/g, " ").trim();
};

const extractDuckDuckGoSnippets = (html: string): string => {
  const snippets = [...html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => extractCleanText(m[1] || ""))
    .filter(Boolean)
    .slice(0, 3);

  return snippets.join("\n\n");
};

const fetchDirectSearchAnswer = async (query: string): Promise<{ title: string; text: string } | null> => {
  const cleanTopic = query
    .replace(/^(what\s+is\s+(an?|the)\s+|who\s+is\s+|define\s+)/i, "")
    .replace(/\?+$/, "")
    .trim();

  try {
    const apiUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanTopic || query)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(apiUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (res.ok) {
      const json = (await res.json()) as { Heading?: string; AbstractText?: string };
      if (json.AbstractText?.trim()) {
        return {
          title: json.Heading || query,
          text: json.AbstractText.trim(),
        };
      }
    }
  } catch {
    // Fall back to HTML snippets below
  }

  const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(ddgUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });
  if (!res.ok) return null;

  const html = await res.text();
  const snippets = extractDuckDuckGoSnippets(html);
  if (!snippets) return null;

  return {
    title: `Search: ${query}`,
    text: snippets,
  };
};

const fetchCleanPage = async (url: string) => {
  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });

  if (!response.ok) {
    throw new Error(`Browser fetch failed with HTTP ${response.status}`);
  }

  const html = await response.text();
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = titleMatch?.[1]?.trim() || url;
  const text = extractCleanText(html).slice(0, 3000);
  return { title, text };
};

export const executeBrowser: NodeExecutor = async (node, context) => {
  const data = node.data as BrowserNodeData;
  const rawUrl = data.urlForm;

  if (!rawUrl || !rawUrl.trim()) {
    throw new Error("Browser node did not receive a URL");
  }

  const upstreamQuery = extractUpstreamText(node.id, context);
  const { targetUrl, isGoogleSearch } = buildTargetUrl(rawUrl, upstreamQuery);

  try {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
      const title = await page.title();
      const text = (await page.locator("body").innerText())?.replace(/\s+/g, " ").trim() || "";
      return {
        url: targetUrl,
        ...(upstreamQuery ? { query: upstreamQuery } : {}),
        title,
        text: text.slice(0, 3000),
      };
    } finally {
      await browser.close();
    }
  } catch (browserErr) {
    console.warn("Playwright browser launch failed, falling back to HTTP fetch:", browserErr);

    let { title, text } = await fetchCleanPage(targetUrl);

    // Google blocks non-JS fetch with a JS redirect/consent stub; return direct answer or clean snippets
    if (
      isGoogleSearch &&
      upstreamQuery &&
      (text.length < 150 || /please click here|enable javascript|before you continue/i.test(text))
    ) {
      const answer = await fetchDirectSearchAnswer(upstreamQuery);
      if (answer) {
        title = answer.title;
        text = answer.text;
      }
    }

    return {
      url: targetUrl,
      ...(upstreamQuery ? { query: upstreamQuery } : {}),
      title,
      text,
    };
  }
};
