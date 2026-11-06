import { useEffect, useState } from "react";
import { defaultSettings, loadSettings, normalizeSettings, settingsItem } from "@/lib/ai/settings";
import type { Settings } from "@/lib/types";

export function useSettings(): Settings {
  const [settings, setSettings] = useState<Settings>(defaultSettings);

  useEffect(() => {
    void loadSettings().then(setSettings);

    return settingsItem.watch((value) => {
      setSettings(normalizeSettings(value));
    });
  }, []);

  return settings;
}
