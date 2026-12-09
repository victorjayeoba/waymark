import { browser } from "#imports";
import type {
  ClaudeCall,
  ContentRequest,
  ContentResponses,
  PanelRequest,
  PanelResponses,
} from "./types";

const contentScriptFile = "/content-scripts/content.js";
const contentRequestTypes = new Set([
  "snapshot",
  "locate",
  "select",
  "scroll",
  "settle",
  "synthetic",
  "check",
  "describe",
  "target",
  "viewport",
  "point",
  "choices",
  "close-control",
  "typed",
  "find-option",
  "calendar-step",
  "date-shown",
  "select-text",
  "phone-text",
  "total",
  "fields",
  "overlay",
  "cursor",
  "watch",
  "watched",
  "file-target",
  "files-set",
]);
const panelRequestTypes = new Set([
  "snapshot",
  "check",
  "target",
  "run-actions",
  "release",
  "overlay",
  "screenshot",
  "point",
  "choices",
  "close-control",
  "fields",
  "total",
]);
const claudeTools = new Set([
  "start_task",
  "replay_route",
  "read_page",
  "look",
  "act",
  "finish_task",
]);

export const claudeStopMessage = { type: "claude-stop" } as const;

export function isClaudeStop(value: unknown): boolean {
  return isObject(value) && value.type === claudeStopMessage.type;
}

export const overlayRestoreMessage = { type: "overlay-restore" } as const;

export function isOverlayRestore(value: unknown): boolean {
  return isObject(value) && value.type === overlayRestoreMessage.type;
}

export function isContentRequest(value: unknown): value is ContentRequest {
  return isObject(value) && typeof value.type === "string" && contentRequestTypes.has(value.type);
}

export function isPanelRequest(value: unknown): value is PanelRequest {
  if (!isObject(value) || typeof value.type !== "string") {
    return false;
  }

  if (value.type === "run-actions") {
    return Array.isArray(value.actions);
  }

  return panelRequestTypes.has(value.type);
}

export function parseClaudeCall(text: unknown): ClaudeCall | null {
  const value = parseJsonText(text);

  if (
    !isObject(value) ||
    value.type !== "call" ||
    typeof value.id !== "string" ||
    typeof value.tool !== "string" ||
    !claudeTools.has(value.tool) ||
    !isObject(value.args)
  ) {
    return null;
  }

  return value as ClaudeCall;
}

export async function requestFromPage<T extends PanelRequest>(
  request: T,
): Promise<PanelResponses[T["type"]]> {
  return await browser.runtime.sendMessage(request);
}

export async function askTab<T extends ContentRequest>(
  tabId: number,
  request: T,
): Promise<ContentResponses[T["type"]]> {
  try {
    return await browser.tabs.sendMessage(tabId, request);
  } catch {
    await browser.scripting.executeScript({ target: { tabId }, files: [contentScriptFile] });

    return await browser.tabs.sendMessage(tabId, request);
  }
}

function parseJsonText(text: unknown): unknown {
  if (typeof text !== "string") {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
