import { GoogleGenerativeAI } from "@google/generative-ai";

import { extractUpstreamText, type NodeExecutor } from "./node_context.schema";
import type { GeminiNodeData } from "./node-data.types";

import { prisma } from "../../lib/prisma";

export const executeGemini: NodeExecutor = async (node, context) => {
  const data = node.data as GeminiNodeData;

  if (!data.credentialId) {
    throw new Error("Gemini credential is required");
  }

  const credential = await prisma.credential.findUnique({
    where: {
      id: data.credentialId,
    },
  });

  if (!credential) {
    throw new Error("Gemini credential not found");
  }

  const upstreamText = extractUpstreamText(node.id, context);
  const fullPrompt = upstreamText
    ? (data.prompt ? `${data.prompt}\n\nInput:\n${upstreamText}` : upstreamText)
    : data.prompt;

  if (!fullPrompt) {
    throw new Error("Gemini node requires a prompt or connected input");
  }

  const genAI = new GoogleGenerativeAI(credential.value);

  const model = genAI.getGenerativeModel({
    model: data.model || "gemini-1.5-flash",
  });

  const result = await model.generateContent(fullPrompt);

  return {
    response: result.response.text(),
  };
};
