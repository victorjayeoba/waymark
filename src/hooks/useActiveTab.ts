import { useEffect, useState } from "react";
import { browser } from "#imports";
import type { ActiveTab } from "@/lib/types";

export function useActiveTab(): ActiveTab | null {
  const [activeTab, setActiveTab] = useState<ActiveTab | null>(null);

  useEffect(() => {
    async function refresh() {
      const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });

      if (tab?.id === undefined) {
        setActiveTab(null);
        return;
      }

      setActiveTab({
        id: tab.id,
        title: tab.title ?? "",
        url: tab.url ?? "",
        favIconUrl: loadableIcon(tab.favIconUrl),
      });
    }

    function handleChange() {
      void refresh();
    }

    void refresh();
    browser.tabs.onActivated.addListener(handleChange);
    browser.tabs.onUpdated.addListener(handleChange);
    browser.windows.onFocusChanged.addListener(handleChange);

    return () => {
      browser.tabs.onActivated.removeListener(handleChange);
      browser.tabs.onUpdated.removeListener(handleChange);
      browser.windows.onFocusChanged.removeListener(handleChange);
    };
  }, []);

  return activeTab;
}

function loadableIcon(url: string | undefined): string | undefined {
  if (url?.startsWith("http") || url?.startsWith("data:")) {
    return url;
  }

  return undefined;
}
