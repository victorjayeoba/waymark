import { browser } from "#imports";
import { attach, click, detach, isAttached, pressKey, replaceText } from "./input";
import { askTab } from "../messages";
import type {
  ActionReport,
  ActionStepResult,
  DescribedElement,
  InputMethod,
  PageAction,
  Result,
  SecretKind,
} from "../types";

const settleStartMilliseconds = 250;
const loadPollMilliseconds = 150;
const loadCapMilliseconds = 15000;
const detachedNotice =
  "The debugging bar was closed, so Waymark switched to simulated input for the rest of this run.";
const noDebuggerNotice =
  "Waymark couldn't attach to this tab, so it used simulated input. Some sites ignore simulated clicks.";
const secretRefusals: Record<SecretKind, Pick<ActionStepResult, "error" | "handoff">> = {
  password: { error: "Waymark never types passwords.", handoff: "sign_in" },
  code: { error: "Waymark never types security codes.", handoff: "code" },
};

export async function runActions(
  tabId: number,
  actions: PageAction[],
  keepAttached: boolean,
): Promise<ActionReport> {
  const steps: ActionStepResult[] = [];
  let useDebugger = await attach(tabId);
  let notice = useDebugger ? undefined : noDebuggerNotice;

  try {
    for (const action of actions) {
      let step = await runAction(tabId, action, useDebugger);

      if (useDebugger && !step.ok && !isAttached(tabId)) {
        useDebugger = false;
        notice = detachedNotice;
        step = await runAction(tabId, action, false);
      }

      steps.push(step);

      if (!step.ok) {
        break;
      }

      await settle(tabId);
    }
  } finally {
    if (!keepAttached) {
      await detach(tabId);
    }
  }

  return { steps, notice };
}

async function runAction(
  tabId: number,
  action: PageAction,
  useDebugger: boolean,
): Promise<ActionStepResult> {
  try {
    const described = await describeTarget(tabId, action);
    const refusal = action.kind === "type" ? typingRefusal(described) : null;

    if (refusal) {
      return {
        label: describeAction(action),
        ok: false,
        via: useDebugger ? "debugger" : "synthetic",
        ...refusal,
      };
    }

    const step = await performAction(tabId, action, useDebugger);

    return described ? { ...step, ...described } : step;
  } catch (error) {
    return {
      label: describeAction(action),
      ok: false,
      via: useDebugger ? "debugger" : "synthetic",
      error: error instanceof Error ? error.message : "The action failed.",
    };
  }
}

async function performAction(
  tabId: number,
  action: PageAction,
  useDebugger: boolean,
): Promise<ActionStepResult> {
  if (action.kind === "goto") {
    await browser.tabs.update(tabId, { url: action.url });
    return { label: `Opened ${action.url}`, ok: true, via: "page" };
  }

  if (action.kind === "scroll") {
    return fromResult(await askTab(tabId, { type: "scroll", direction: action.direction }), "page");
  }

  if (action.kind === "select") {
    const result = await askTab(tabId, {
      type: "select",
      index: action.index,
      option: action.option,
    });

    return fromResult(result, "page");
  }

  if (!useDebugger) {
    return fromResult(await askTab(tabId, { type: "synthetic", action }), "synthetic");
  }

  if (action.kind === "press") {
    await pressKey(tabId, action.key);
    return { label: `Pressed ${action.key}`, ok: true, via: "debugger" };
  }

  if (action.kind === "click_at") {
    const point = await askTab(tabId, { type: "point", x: action.x, y: action.y });

    if (!point.ok) {
      return { label: describeAction(action), ok: false, via: "debugger", error: point.error };
    }

    await click(tabId, action);

    return {
      label: `Clicked ${point.data.label} at (${action.x}, ${action.y})`,
      ok: true,
      via: "debugger",
    };
  }

  const located = await askTab(tabId, { type: "locate", index: action.index });

  if (!located.ok) {
    return {
      label: describeAction(action),
      ok: false,
      via: "debugger",
      error: located.error,
      blocked: "blocked" in located,
    };
  }

  await click(tabId, located.data);

  if (action.kind === "click") {
    return { label: `Clicked ${located.data.label}`, ok: true, via: "debugger" };
  }

  await replaceText(tabId, action.text);

  return { label: `Typed into ${located.data.label}`, ok: true, via: "debugger" };
}

async function describeTarget(
  tabId: number,
  action: PageAction,
): Promise<DescribedElement | undefined> {
  if (!("index" in action)) {
    return undefined;
  }

  const described = await askTab(tabId, { type: "describe", index: action.index });

  return described.ok ? described.data : undefined;
}

// Security: Waymark never types passwords or security codes, whoever asked for the typing,
// and never types into a field it couldn't check first.
function typingRefusal(
  described: DescribedElement | undefined,
): Pick<ActionStepResult, "error" | "handoff"> | null {
  if (!described) {
    return { error: "Waymark couldn't check this field, so it didn't type into it." };
  }

  return described.secret ? secretRefusals[described.secret] : null;
}

function fromResult(result: Result<{ label: string }>, via: InputMethod): ActionStepResult {
  if (result.ok) {
    return { label: result.data.label, ok: true, via };
  }

  return { label: "Action failed", ok: false, via, error: result.error };
}

function describeAction(action: PageAction): string {
  if (action.kind === "click") {
    return `Click [${action.index}]`;
  }

  if (action.kind === "type") {
    return `Type into [${action.index}]`;
  }

  if (action.kind === "select") {
    return `Select "${action.option}" in [${action.index}]`;
  }

  if (action.kind === "press") {
    return `Press ${action.key}`;
  }

  if (action.kind === "scroll") {
    return `Scroll ${action.direction}`;
  }

  if (action.kind === "click_at") {
    return `Click at (${action.x}, ${action.y})`;
  }

  return `Open ${action.url}`;
}

async function settle(tabId: number) {
  await delay(settleStartMilliseconds);
  await waitForLoad(tabId);

  try {
    await askTab(tabId, { type: "settle" });
  } catch {
    return;
  }
}

async function waitForLoad(tabId: number) {
  const deadline = Date.now() + loadCapMilliseconds;

  while (Date.now() < deadline) {
    const tab = await browser.tabs.get(tabId);

    if (tab.status === "complete") {
      return;
    }

    await delay(loadPollMilliseconds);
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((done) => setTimeout(done, milliseconds));
}
