import { browser } from "#imports";
import type { KeyName, Point } from "../types";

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

const attachedTabs = new Set<number>();

export function listenForDetach() {
  browser.debugger.onDetach.addListener((source) => {
    if (source.tabId !== undefined) {
      attachedTabs.delete(source.tabId);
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

  try {
    await browser.debugger.detach({ tabId });
  } catch {
    return;
  }
}

export async function click(tabId: number, point: Point) {
  const base = { x: point.x, y: point.y, button: "left", clickCount: 1 };

  await send(tabId, "Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
  await send(tabId, "Input.dispatchMouseEvent", { ...base, type: "mousePressed" });
  await send(tabId, "Input.dispatchMouseEvent", { ...base, type: "mouseReleased" });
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
  const definition = keys[name];

  await send(tabId, "Input.dispatchKeyEvent", { type: "keyDown", ...definition });
  await send(tabId, "Input.dispatchKeyEvent", { type: "keyUp", ...definition, text: undefined });
}

async function send(tabId: number, method: string, params: Record<string, unknown>) {
  try {
    await browser.debugger.sendCommand({ tabId }, method, params);
  } catch (error) {
    if (error instanceof Error && /attached|detached/i.test(error.message)) {
      attachedTabs.delete(tabId);
    }

    throw error;
  }
}
