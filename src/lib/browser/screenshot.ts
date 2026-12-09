import { browser } from "#imports";
import { askTab } from "../messages";
import type { Result, Screenshot } from "../types";

const jpegQuality = 0.8;

export async function captureViewport(tabId: number): Promise<Result<Screenshot>> {
  const tab = await browser.tabs.get(tabId);

  if (!tab.active) {
    return { ok: false, error: "The task's tab isn't showing, so Waymark can't look at it." };
  }

  const viewport = await askTab(tabId, { type: "viewport" });

  await askTab(tabId, { type: "overlay", state: "capture" }).catch(() => undefined);

  const captured = await browser.tabs
    .captureVisibleTab(tab.windowId, { format: "png" })
    .finally(() => askTab(tabId, { type: "overlay", state: "restore" }).catch(() => undefined));
  const bitmap = await createImageBitmap(await (await fetch(captured)).blob(), {
    resizeWidth: viewport.width,
    resizeHeight: viewport.height,
    resizeQuality: "high",
  });
  const canvas = new OffscreenCanvas(viewport.width, viewport.height);

  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  bitmap.close();

  const image = await canvas.convertToBlob({ type: "image/jpeg", quality: jpegQuality });

  return {
    ok: true,
    data: { dataUrl: await dataUrlOf(image), width: viewport.width, height: viewport.height },
  };
}

function dataUrlOf(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the screenshot."));
    reader.readAsDataURL(blob);
  });
}
