import { browser } from "#imports";
import { runActions } from "./execute";
import { detach, showOverlay } from "./input";
import { captureViewport } from "./screenshot";
import { askTab } from "../messages";
import type { PanelRequest, Result } from "../types";

export async function handlePageRequest(request: PanelRequest): Promise<Result<unknown>> {
  const tabId = request.tabId ?? (await activeTabId());

  if (tabId === undefined) {
    return { ok: false, error: "No active tab found." };
  }

  try {
    if (request.type === "run-actions") {
      return {
        ok: true,
        data: await runActions(tabId, request.actions, request.keepAttached ?? false),
      };
    }

    if (request.type === "release") {
      await detach(tabId);
      await showOverlay(tabId, "hidden");
      return { ok: true, data: null };
    }

    if (request.type === "overlay") {
      await showOverlay(tabId, request.state);
      return { ok: true, data: null };
    }

    if (request.type === "target") {
      return await askTab(tabId, {
        type: "target",
        fingerprint: request.fingerprint,
        waitMilliseconds: request.waitMilliseconds,
      });
    }

    if (request.type === "screenshot") {
      return await captureViewport(tabId);
    }

    if (request.type === "close-control") {
      return await askTab(tabId, { type: "close-control", index: request.index });
    }

    if (request.type === "choices") {
      return await askTab(tabId, { type: "choices", fingerprint: request.fingerprint });
    }

    if (request.type === "point") {
      return await askTab(tabId, { type: "point", x: request.x, y: request.y });
    }

    if (request.type === "total") {
      return { ok: true, data: await askTab(tabId, { type: "total" }) };
    }

    if (request.type === "fields") {
      return { ok: true, data: await askTab(tabId, { type: "fields", phase: request.phase }) };
    }

    if (request.type === "check") {
      return { ok: true, data: await askTab(tabId, { type: "check", check: request.check }) };
    }

    return { ok: true, data: await askTab(tabId, { type: "snapshot" }) };
  } catch {
    return { ok: false, error: "Waymark can't run on this page." };
  }
}

async function activeTabId(): Promise<number | undefined> {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });

  return tab?.id;
}
