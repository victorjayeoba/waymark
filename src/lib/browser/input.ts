import { browser } from "#imports";
import { askTab } from "../messages";
import type { KeyName, OverlayState, Point } from "../types";

type KeyDefinition = {
  key: string;
  code: string;
  windowsVirtualKeyCode: number;
  text?: string;
};

const protocolVersion = "1.3";
const ctrlModifier = 2;

const keys: Record<KeyName, KeyDefinition> = {
  Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
  Tab: { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
};
const backspace: KeyDefinition = { key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 };

const attachedTabs = new Set<number>();

export function listenForDetach() {
  browser.debugger.onDetach.addListener((source) => {
    if (source.tabId !== undefined) {
      attachedTabs.delete(source.tabId);
      void showOverlay(source.tabId, "hidden");
    }
  });
}

export function isAttached(tabId: number): boolean {
  return attachedTabs.has(tabId);
}

export async function attach(tabId: number): Promise<boolean> {
  if (attachedTabs.has(tabId)) {
    return true;
  }

  try {
    await browser.debugger.attach({ tabId }, protocolVersion);
    attachedTabs.add(tabId);
    await send(tabId, "Page.enable", {});
    return true;
  } catch {
    return false;
  }
}

export async function detach(tabId: number) {
  if (!attachedTabs.has(tabId)) {
    return;
  }

  attachedTabs.delete(tabId);
  await showOverlay(tabId, "hidden");

  try {
    await browser.debugger.detach({ tabId });
  } catch {
    return;
  }
}

export async function click(tabId: number, point: Point, beforePress?: () => Promise<unknown>) {
  const base = { x: point.x, y: point.y, button: "left", clickCount: 1 };

  // The visible cursor is a courtesy: a page that can't show it (chrome://, PDFs) still gets the click.
  await askTab(tabId, { type: "cursor", x: point.x, y: point.y }).catch(() => undefined);

  const shown = overlays.get(tabId);

  if (shown) {
    shown.cursor = { x: point.x, y: point.y };
  }

  // A hidden tab answers a mouse move only after 5 seconds unless a press follows it, so the press
  // doesn't wait for that answer.
  const moved = send(tabId, "Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: point.x,
    y: point.y,
  });

  await beforePress?.();
  await Promise.all([
    moved,
    send(tabId, "Input.dispatchMouseEvent", { ...base, type: "mousePressed" }),
    send(tabId, "Input.dispatchMouseEvent", { ...base, type: "mouseReleased" }),
  ]);
}

export async function replaceText(tabId: number, text: string) {
  await send(tabId, "Input.dispatchKeyEvent", {
    type: "rawKeyDown",
    key: "a",
    code: "KeyA",
    windowsVirtualKeyCode: 65,
    modifiers: ctrlModifier,
    commands: ["selectAll"],
  });
  await send(tabId, "Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "a",
    code: "KeyA",
    windowsVirtualKeyCode: 65,
    modifiers: ctrlModifier,
  });
  await send(tabId, "Input.insertText", { text });
}

export async function pressKey(tabId: number, name: KeyName) {
  await sendKey(tabId, keys[name]);
}

export async function deleteSelection(tabId: number) {
  await sendKey(tabId, backspace);
}

// Masked fields (phone, card, date) listen to each key, not to one pasted string.
export async function typeKeys(tabId: number, text: string) {
  for (const character of text) {
    await sendKey(tabId, characterKey(character));
  }
}

// Chrome reads the files from disk itself, so their bytes never pass through Waymark or the AI.
export async function setFilesOn(tabId: number, selector: string, files: string[]) {
  const { root } = await sendFor<{ root: { nodeId: number } }>(tabId, "DOM.getDocument", {
    depth: 0,
  });
  const { nodeId } = await sendFor<{ nodeId: number }>(tabId, "DOM.querySelector", {
    nodeId: root.nodeId,
    selector,
  });

  if (nodeId === 0) {
    return false;
  }

  await send(tabId, "DOM.setFileInputFiles", { files, nodeId });

  return true;
}

// A styled upload button opens the system file picker, which Waymark can't see or click. While the
// button is clicked, Chrome hands over the picker's input instead of showing the window.
export async function setFilesThroughPicker(
  tabId: number,
  files: string[],
  open: () => Promise<void>,
  waitMilliseconds: number,
): Promise<boolean> {
  let found: (backendNodeId: number | null) => void = () => undefined;
  const opened = new Promise<number | null>((resolve) => {
    found = resolve;
    setTimeout(() => resolve(null), waitMilliseconds);
  });
  const listener = (source: { tabId?: number }, method: string, params?: object) => {
    if (source.tabId === tabId && method === "Page.fileChooserOpened") {
      found((params as { backendNodeId?: number } | undefined)?.backendNodeId ?? null);
    }
  };

  browser.debugger.onEvent.addListener(listener);

  try {
    await send(tabId, "Page.setInterceptFileChooserDialog", { enabled: true });
    await open();

    const backendNodeId = await opened;

    if (backendNodeId === null) {
      return false;
    }

    await send(tabId, "DOM.setFileInputFiles", { files, backendNodeId });

    return true;
  } finally {
    browser.debugger.onEvent.removeListener(listener);
    await send(tabId, "Page.setInterceptFileChooserDialog", { enabled: false }).catch(
      () => undefined,
    );
  }
}

async function sendKey(tabId: number, definition: KeyDefinition) {
  await send(tabId, "Input.dispatchKeyEvent", { type: "keyDown", ...definition });
  await send(tabId, "Input.dispatchKeyEvent", { type: "keyUp", ...definition, text: undefined });
}

function characterKey(character: string): KeyDefinition {
  const upper = character.toUpperCase();

  if (/^[0-9]$/.test(character)) {
    return {
      key: character,
      code: `Digit${character}`,
      windowsVirtualKeyCode: character.charCodeAt(0),
      text: character,
    };
  }

  if (/^[A-Z]$/.test(upper)) {
    return {
      key: character,
      code: `Key${upper}`,
      windowsVirtualKeyCode: upper.charCodeAt(0),
      text: character,
    };
  }

  return { key: character, code: "", windowsVirtualKeyCode: 0, text: character };
}

async function send(tabId: number, method: string, params: Record<string, unknown>) {
  await sendFor(tabId, method, params);
}

async function sendFor<T>(tabId: number, method: string, params: Record<string, unknown>) {
  try {
    return (await browser.debugger.sendCommand({ tabId }, method, params)) as T;
  } catch (error) {
    if (error instanceof Error && /attached|detached/i.test(error.message)) {
      attachedTabs.delete(tabId);
    }

    throw error;
  }
}

// shortcut: kept in the worker's memory, so a worker restart forgets it until the next action.
const overlays = new Map<number, { state: OverlayState; cursor?: Point }>();

export function overlayFor(tabId: number) {
  return overlays.get(tabId) ?? null;
}

export async function showOverlay(tabId: number, state: OverlayState) {
  if (state === "hidden") {
    overlays.delete(tabId);
  } else if (state === "working" || state === "waiting") {
    overlays.set(tabId, { ...overlays.get(tabId), state });
  }

  await askTab(tabId, { type: "overlay", state }).catch(() => undefined);
}
