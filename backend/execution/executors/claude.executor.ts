import Anthropic from "@anthropic-ai/sdk";

import { extractUpstreamText, type NodeExecutor } from "../executors/node_context.schema";
import type { ClaudeNodeData } from "./node-data.types";

import { prisma } from "../../lib/prisma";

export const executeClaude: NodeExecutor = async (node, context) => {
  const data = node.data as ClaudeNodeData;

  if (!data.credentialId) {
    throw new Error("Claude credential is required");
  }

  const credential = await prisma.credential.findUnique({
    where: {
      id: data.credentialId,
    },
  });

  if (!credential) {
    throw new Error("Claude credential not found");
  }

  const upstreamText = extractUpstreamText(node.id, context);
  const fullPrompt = upstreamText
    ? (data.prompt ? `${data.prompt}\n\nInput:\n${upstreamText}` : upstreamText)
    : data.prompt;

  if (!fullPrompt) {
    throw new Error("Claude node requires a prompt or connected input");
  }

  const anthropic = new Anthropic({
    apiKey: credential.value,
  });

  const message = await anthropic.messages.create({
    model: data.model || "claude-3-5-sonnet-20241022",

    max_tokens: 1024,

    messages: [
      {
        role: "user",
        content: fullPrompt,
      },
    ],
  });

  const firstBlock = message.content[0];
  const responseText =
    firstBlock && "text" in firstBlock ? firstBlock.text : JSON.stringify(firstBlock);

  return {
    response: responseText,
  };
};
