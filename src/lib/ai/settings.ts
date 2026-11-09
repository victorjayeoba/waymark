import { storage } from "#imports";
import { providerForBaseUrl } from "./providers";
import type { Settings } from "../types";

export const defaultSettings: Settings = {
  provider: "groq",
  baseUrl: "https://api.groq.com/openai/v1",
  apiKey: "",
  model: "",
  visionModel: "",
};

export const settingsItem = storage.defineItem<Settings>("local:settings", {
  fallback: defaultSettings,
});

export const claudeAccessItem = storage.defineItem<boolean>("local:claudeAccess", {
  fallback: false,
});

export const fullAccessItem = storage.defineItem<boolean>("local:fullAccess", {
  fallback: false,
});

export const soundItem = storage.defineItem<boolean>("local:sound", {
  fallback: true,
});

export function normalizeSettings(value: Partial<Settings> | null | undefined): Settings {
  const merged = { ...defaultSettings, ...value };

  return {
    ...merged,
    provider: value?.provider ?? providerForBaseUrl(merged.baseUrl),
  };
}

export async function loadSettings(): Promise<Settings> {
  return normalizeSettings(await settingsItem.getValue());
}
