import { prisma } from "../lib/prisma";

export const getAll = async (userId: string) => {
  return await prisma.credential.findMany({
    where: { userId },
  });
};

export const save = async (
  userId: string,
  type: string,
  name: string,
  value: string,
) => {
  const saving = await prisma.credential.create({
    data: {
      type,
      name,
      value,
      userId,
    },
  });
  
  return {
    type: saving.type,
    name: saving.name,
  };
};

export const remove = async (userId: string, id: string) => {
  return await prisma.credential.deleteMany({
    where: { id, userId },
  });
};

export const listModels = async (
  userId: string,
  credentialId: string,
  providerOverride?: string,
): Promise<Array<{ value: string; label: string }>> => {
  const credential = await prisma.credential.findFirst({
    where: { id: credentialId, userId },
  });

  if (!credential) {
    throw new Error("Credential not found");
  }

  const provider = (providerOverride || credential.type || "").toUpperCase();
  const apiKey = credential.value;

  if (provider.includes("OPENAI")) {
    const res = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) {
      throw new Error(`OpenAI API error (${res.status})`);
    }
    const json = (await res.json()) as { data?: Array<{ id: string }> };
    return (json.data || [])
      .filter((m) => /^(gpt-|o[134]-|o[134]$|chatgpt-)/i.test(m.id))
      .map((m) => ({ value: m.id, label: m.id }))
      .sort((a, b) => a.value.localeCompare(b.value));
  }

  if (provider.includes("CLAUDE") || provider.includes("ANTHROPIC")) {
    const res = await fetch("https://api.anthropic.com/v1/models", {
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
    });
    if (!res.ok) {
      throw new Error(`Anthropic API error (${res.status})`);
    }
    const json = (await res.json()) as { data?: Array<{ id: string; display_name?: string }> };
    return (json.data || []).map((m) => ({
      value: m.id,
      label: m.display_name || m.id,
    }));
  }

  if (provider.includes("GEMINI") || provider.includes("GOOGLE")) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
    );
    if (!res.ok) {
      throw new Error(`Gemini API error (${res.status})`);
    }
    const json = (await res.json()) as {
      models?: Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[] }>;
    };
    return (json.models || [])
      .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
      .map((m) => {
        const id = m.name.replace(/^models\//, "");
        return { value: id, label: m.displayName || id };
      });
  }

  throw new Error(`Unsupported AI provider for model listing: ${provider}`);
};

