import type { ProviderId } from "../types";

export type Provider = {
  id: ProviderId;
  label: string;
  baseUrl: string;
  modelHint: string;
  visionHint: string;
  keyPrefix?: string;
};

const customProvider: Provider = {
  id: "custom",
  label: "Custom",
  baseUrl: "",
  modelHint: "Any model your endpoint supports.",
  visionHint: "A model on your endpoint that accepts images.",
};

export const providers: Provider[] = [
  {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    modelHint: "For example openai/gpt-oss-120b.",
    visionHint: "For example qwen/qwen3.8-27b.",
    keyPrefix: "gsk_",
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    modelHint: "A model ID from your OpenAI dashboard.",
    visionHint: "A model ID that accepts images.",
    keyPrefix: "sk-",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    modelHint: "For example openai/gpt-oss-120b.",
    visionHint: "Any model that accepts images.",
    keyPrefix: "sk-or-",
  },
  customProvider,
];

export function providerById(id: ProviderId): Provider {
  return providers.find((provider) => provider.id === id) ?? customProvider;
}

export function providerForBaseUrl(baseUrl: string): ProviderId {
  const normalized = baseUrl.trim().replace(/\/+$/, "");
  const match = providers.find((provider) => provider.baseUrl === normalized);

  return match?.id ?? "custom";
}

export function providerForKey(apiKey: string): Provider | null {
  const key = apiKey.trim();
  const candidates = providers
    .filter((provider) => provider.keyPrefix && key.startsWith(provider.keyPrefix))
    .sort((first, second) => (second.keyPrefix?.length ?? 0) - (first.keyPrefix?.length ?? 0));

  return candidates[0] ?? null;
}
