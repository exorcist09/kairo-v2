import OpenAI from "openai";
import { prisma } from "../../lib/prisma";
import type { OpenAINodeData } from "./node-data.types";
import { extractUpstreamText, type NodeExecutor } from "./node_context.schema";

export const executeOpenai: NodeExecutor = async (node, context) => {
  const data = node.data as OpenAINodeData;

  if (!data.credentialId) {
    throw new Error("OpenAI credential is required");
  }

  const credential = await prisma.credential.findUnique({
    where: { id: data.credentialId },
  });
  if (!credential) {
    throw new Error("OpenAI credentials not found");
  }

  const upstreamText = extractUpstreamText(node.id, context);
  const fullPrompt = upstreamText
    ? (data.prompt ? `${data.prompt}\n\nInput:\n${upstreamText}` : upstreamText)
    : data.prompt;

  if (!fullPrompt) {
    throw new Error("OpenAI node requires a prompt or connected input");
  }

  const openai = new OpenAI({
    apiKey: credential.value,
  });

  const response = await openai.chat.completions.create({
    model: data.model || "gpt-4o",
    messages: [
      {
        role: "user",
        content: fullPrompt,
      },
    ],
    temperature: data.temperature ?? 0.7,
  });

  const content = response.choices[0]?.message?.content;

  if (!content) {
    throw new Error("OpenAI did not return a response");
  }

  return {
    response: content,
  };
};
