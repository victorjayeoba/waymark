import { browser } from "#imports";
import { dialogSeen, stopWatchingDialogs, watchDialogs } from "./dialogs";
import {
  attach,
  click,
  deleteSelection,
  detach,
  isAttached,
  pressKey,
  replaceText,
  setFilesOn,
  setFilesThroughPicker,
  typeKeys,
} from "./input";
import { blockedUploadReason, fileName, fileTokenAttribute } from "./files";
import { askTab } from "../messages";
import { getPasswordForUrl } from "../memory/secrets";
import type {
  ActionReport,
  ActionStepResult,
  DescribedElement,
  InputMethod,
  LocatedElement,
  PageAction,
  Result,
  TypedState,
} from "../types";

type TypeAction = Extract<PageAction, { kind: "type" }>;
type SelectAction = Extract<PageAction, { kind: "select" }>;
type PickDateAction = Extract<PageAction, { kind: "pick_date" }>;
type UploadAction = Extract<PageAction, { kind: "upload" }>;

type SecretTyping =
  | { kind: "normal" }
  | { kind: "refuse"; result: Pick<ActionStepResult, "error" | "handoff"> }
  | { kind: "fill"; password: string };

const settleStartMilliseconds = 250;
const typedCheckDelayMilliseconds = 100;
const optionWaitMilliseconds = 1500;
const reclickDelayMilliseconds = 400;
const calendarSettleMilliseconds = 250;
const calendarReclickMilliseconds = 1000;
const calendarOpenWaitMilliseconds = 3000;
const maxCalendarSteps = 30;
const loadPollMilliseconds = 150;
const loadCapMilliseconds = 15000;
const navigationStartCapMilliseconds = 4000;
const pickerWaitMilliseconds = 3000;
const detachedNotice =
  "The debugging bar was closed, so Waymark switched to simulated input for the rest of this run.";
const noDebuggerNotice =
  "Waymark couldn't attach to this tab, so it used simulated input. Some sites ignore simulated clicks.";
const readOnlyError =
  "The field is read-only, so it can't be typed into. It usually opens a picker or a list: click it and choose there.";
const emptyFieldError =
  "Nothing went into the field. It may need a click first, or it fills from a picker or a list.";
const differsNote =
  "the field shows something different from what was typed. Read the page or look before going on.";

export async function runActions(
  tabId: number,
  actions: PageAction[],
  options: { keepAttached?: boolean; acceptDialogs?: boolean } = {},
): Promise<ActionReport> {
  const steps: ActionStepResult[] = [];
  let useDebugger = await attach(tabId);
  let notice = useDebugger ? undefined : noDebuggerNotice;

  try {
    for (const action of actions) {
      watchDialogs(tabId, options.acceptDialogs ?? false);

      const urlBefore = (await browser.tabs.get(tabId)).url;
      let step = await runAction(tabId, action, useDebugger);

      if (useDebugger && !step.ok && !isAttached(tabId)) {
        useDebugger = false;
        notice = detachedNotice;
        step = await runAction(tabId, action, false);
      }

      if (step.ok && step.fingerprint?.tag === "a" && !dialogSeen(tabId)) {
        await waitForNavigationStart(tabId, urlBefore);
      }

      if (step.ok) {
        await settle(tabId);
      }

      step = withDialog(step, tabId);
      steps.push(step);

      if (!step.ok) {
        break;
      }
    }
  } finally {
    stopWatchingDialogs(tabId);

    if (!options.keepAttached) {
      await detach(tabId);
    }
  }

  return { steps, notice };
}

function withDialog(step: ActionStepResult, tabId: number): ActionStepResult {
  const dialog = dialogSeen(tabId);

  if (!dialog) {
    return step;
  }

  if (!dialog.refused) {
    return { ...step, label: `${step.label} (the page said: "${dialog.message}")` };
  }

  return {
    ...step,
    ok: false,
    error: `The page asked "${dialog.message}" and Waymark chose Cancel.`,
    dialog: dialog.message,
  };
}

async function runAction(
  tabId: number,
  action: PageAction,
  useDebugger: boolean,
): Promise<ActionStepResult> {
  try {
    const described = await describeTarget(tabId, action);

    if (action.kind === "type") {
      if (described?.readOnly) {
        return {
          label: typeLabel(action, described),
          ok: false,
          via: useDebugger ? "debugger" : "synthetic",
          error: readOnlyError,
        };
      }

      const secret = await resolveSecretTyping(tabId, described);

      if (secret.kind === "refuse") {
        return {
          label: typeLabel(action, described),
          ok: false,
          via: useDebugger ? "debugger" : "synthetic",
          ...secret.result,
        };
      }

      if (secret.kind === "fill") {
        const step = await performAction(tabId, { ...action, text: secret.password }, useDebugger);

        return { ...step, ...described };
      }

      const step = await typeAndCheck(tabId, action, described, useDebugger);

      return { ...step, ...described };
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

    if (!result.ok && "custom" in result && useDebugger) {
      return selectCustom(tabId, action);
    }

    return fromResult(result, "page");
  }

  if (action.kind === "upload") {
    return useDebugger
      ? upload(tabId, action)
      : {
          label: describeAction(action),
          ok: false,
          via: "synthetic",
          error: "Uploading needs the debugging bar. Close nothing and try again.",
        };
  }

  if (!useDebugger) {
    return fromResult(await askTab(tabId, { type: "synthetic", action }), "synthetic");
  }

  if (action.kind === "pick_date") {
    return pickDate(tabId, action);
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

  if (action.kind === "click") {
    return clickAndCheck(tabId, action.index, located.data);
  }

  await click(tabId, located.data);

  await replaceText(tabId, action.text);

  return { label: `Typed into ${located.data.label}`, ok: true, via: "debugger" };
}

// The file input behind the chosen element gets the files straight away; when Waymark can't reach
// one (it's built when the button is clicked), the button is clicked and the picker is caught.
async function upload(tabId: number, action: UploadAction): Promise<ActionStepResult> {
  const fail = (error: string): ActionStepResult => ({
    label: describeAction(action),
    ok: false,
    via: "debugger",
    error,
  });
  const blocked = action.files.map(blockedUploadReason).find((reason) => reason !== null);

  if (action.files.length === 0) {
    return fail("No file was given to upload.");
  }

  if (blocked) {
    return fail(blocked);
  }

  const target = await askTab(tabId, { type: "file-target", index: action.index });

  if (target && !target.multiple && action.files.length > 1) {
    await askTab(tabId, { type: "files-set", token: target.token });
    return fail("This field takes one file. Upload one at a time.");
  }

  let done = false;

  if (target) {
    const selector = `input[${fileTokenAttribute}="${target.token}"]`;

    done = await setFilesOn(tabId, selector, action.files);

    const set = await askTab(tabId, { type: "files-set", token: target.token });

    if (set && set.empty.length > 0) {
      return fail(`${set.empty.join(", ")} came through empty. Check the file's path.`);
    }
  }

  if (!done) {
    done = await setFilesThroughPicker(
      tabId,
      action.files,
      () => clickIndex(tabId, action.index),
      pickerWaitMilliseconds,
    );
  }

  if (!done) {
    return fail("No file field or file picker opened here. Choose the page's upload button.");
  }

  const host = new URL((await browser.tabs.get(tabId)).url ?? "about:blank").host;
  const names = action.files.map(fileName).join(", ");

  return { label: `Uploaded ${names}${host ? ` to ${host}` : ""}`, ok: true, via: "debugger" };
}

// A custom dropdown is opened with a real click (unless its list is already open), filtered through
// its search box when the option isn't shown yet, and the matching option is clicked.
async function selectCustom(tabId: number, action: SelectAction): Promise<ActionStepResult> {
  const find = (waitMilliseconds: number) =>
    askTab(tabId, {
      type: "find-option",
      index: action.index,
      option: action.option,
      waitMilliseconds,
    });
  let found = await find(0);

  if (!found.ok) {
    const opened = await performAction(tabId, { kind: "click", index: action.index }, true);

    if (!opened.ok) {
      return { ...opened, label: describeAction(action) };
    }

    found = await find(optionWaitMilliseconds);
  }

  if (!found.ok && found.searchable) {
    await replaceText(tabId, action.option);
    found = await find(optionWaitMilliseconds);
  }

  if (!found.ok) {
    return { label: describeAction(action), ok: false, via: "debugger", error: found.error };
  }

  const picked = await performAction(tabId, { kind: "click", index: found.data.index }, true);

  if (!picked.ok) {
    return { ...picked, label: describeAction(action) };
  }

  return {
    label: `Selected "${found.data.text}" in ${found.data.list}`,
    ok: true,
    via: "debugger",
  };
}

// The content script reads the open calendar and says what to do next (open it, set the month or
// year, page with an arrow, or click the day); this loop does each with real input until the day
// is clicked. If setting the month or year didn't move the calendar, it pages with arrows instead.
async function pickDate(tabId: number, action: PickDateAction): Promise<ActionStepResult> {
  const fail = (error: string): ActionStepResult => ({
    label: describeAction(action),
    ok: false,
    via: "debugger",
    error,
  });
  let useArrows = false;
  let openedAt: number | null = null;
  let openClicks = 0;
  let controlledFrom: number | null = null;

  for (let turn = 0; turn < maxCalendarSteps; turn += 1) {
    const next = await askTab(tabId, {
      type: "calendar-step",
      index: action.index,
      date: action.date,
      useArrows,
    });

    if (next.kind === "error") {
      return fail(next.error);
    }

    if (next.kind === "done") {
      return { label: `Set the date ${action.date}`, ok: true, via: "page" };
    }

    // On a freshly loaded page the first click can open nothing, so click once more before giving up.
    if (next.kind === "open") {
      const waited = openedAt === null ? 0 : Date.now() - openedAt;

      if (openClicks === 0 || (openClicks === 1 && waited > calendarReclickMilliseconds)) {
        openedAt ??= Date.now();
        openClicks += 1;
        await clickIndex(tabId, action.index);
      } else if (waited > calendarOpenWaitMilliseconds) {
        return fail("No calendar opened. Click the field or its calendar icon first.");
      } else {
        turn -= 1;
      }

      await delay(calendarSettleMilliseconds);
      continue;
    }

    if (next.kind === "day") {
      await clickIndex(tabId, next.index);
      await delay(calendarSettleMilliseconds);

      const shown = await askTab(tabId, {
        type: "date-shown",
        index: action.index,
        date: action.date,
      });
      const label = `Picked ${action.date} in the calendar`;

      return shown
        ? { label, ok: true, via: "debugger" }
        : { label: `${label}, but ${differsNote}`, ok: true, via: "debugger" };
    }

    if (controlledFrom === next.shown) {
      useArrows = true;
      controlledFrom = null;
      continue;
    }

    if (next.kind === "arrow") {
      await clickIndex(tabId, next.index);
    } else if (next.kind === "select") {
      controlledFrom = next.shown;
      await selectCustom(tabId, { kind: "select", index: next.index, option: next.option });
    } else {
      controlledFrom = next.shown;
    }

    await delay(calendarSettleMilliseconds);
  }

  return fail("Waymark couldn't reach that month in the calendar.");
}

// Busy pages (Google's calendar while prices load) can swallow a real click. When nothing on the
// page changed and choosing again is harmless (a day, an option, a tab), Waymark clicks once more.
async function clickAndCheck(
  tabId: number,
  index: number,
  point: LocatedElement,
): Promise<ActionStepResult> {
  let reselectable = false;

  await click(tabId, point, async () => {
    reselectable = await askTab(tabId, { type: "watch", index }).catch(() => false);
  });

  const label = `Clicked ${point.label}`;

  if (!reselectable || (await askTab(tabId, { type: "watched" }).catch(() => true))) {
    return { label, ok: true, via: "debugger" };
  }

  await delay(reclickDelayMilliseconds);

  const again = await askTab(tabId, { type: "locate", index });

  if (!again.ok) {
    return { label, ok: true, via: "debugger" };
  }

  await click(tabId, again.data);

  return {
    label: `${label} (clicked twice: the first click changed nothing)`,
    ok: true,
    via: "debugger",
  };
}

async function clickIndex(tabId: number, index: number) {
  const located = await askTab(tabId, { type: "locate", index });

  if (!located.ok) {
    throw new Error(located.error);
  }

  await click(tabId, located.data);
}

// Verify, don't assume: masked, read-only or picker fields often ignore or rewrite what is typed.
// Privacy: the content script answers only whether the field matches, never what it holds.
async function typeAndCheck(
  tabId: number,
  action: TypeAction,
  described: DescribedElement | undefined,
  useDebugger: boolean,
): Promise<ActionStepResult> {
  const step = await performAction(tabId, action, useDebugger);

  if (!step.ok) {
    return step;
  }

  const state = await typedStateOf(tabId, action.index, action.text);

  if (!useDebugger || state === "matches" || state === "moved" || state === null) {
    return withTypedState(step, state);
  }

  const retyped = await retype(tabId, action, described?.phone === true).catch(() => state);

  return withTypedState(step, retyped);
}

async function retype(
  tabId: number,
  action: TypeAction,
  phone: boolean,
): Promise<TypedState | null> {
  await clearField(tabId, action.index);
  await typeKeys(tabId, action.text);

  const state = await typedStateOf(tabId, action.index, action.text);

  if (state === "matches" || !phone) {
    return state;
  }

  await clearField(tabId, action.index);

  const national = await askTab(tabId, {
    type: "phone-text",
    index: action.index,
    text: action.text,
  });

  if (national === null) {
    return state;
  }

  await typeKeys(tabId, national);

  return typedStateOf(tabId, action.index, national);
}

async function clearField(tabId: number, index: number) {
  if (await askTab(tabId, { type: "select-text", index })) {
    await deleteSelection(tabId);
  }
}

async function typedStateOf(
  tabId: number,
  index: number,
  text: string,
): Promise<TypedState | null> {
  try {
    await delay(typedCheckDelayMilliseconds);
    return await askTab(tabId, { type: "typed", index, text });
  } catch {
    return null;
  }
}

function withTypedState(step: ActionStepResult, state: TypedState | null): ActionStepResult {
  if (state === "empty") {
    return { ...step, ok: false, error: emptyFieldError };
  }

  if (state === "differs") {
    return { ...step, label: `${step.label}, but ${differsNote}` };
  }

  if (state === "moved") {
    return { ...step, label: `${step.label} (it went into the search box that opened)` };
  }

  return step;
}

function typeLabel(action: TypeAction, described: DescribedElement | undefined): string {
  if (!described) {
    return describeAction(action);
  }

  const { role, name } = described.fingerprint;

  return name === "" ? `Type into ${role}` : `Type into ${role} "${name}"`;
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

// Security and privacy: a password comes only from the user's saved logins (the local vault),
// never from the AI, and Waymark never types into a field it couldn't check first. A one-time
// code can't be saved ahead of time, so the user still enters that themselves.
async function resolveSecretTyping(
  tabId: number,
  described: DescribedElement | undefined,
): Promise<SecretTyping> {
  if (!described) {
    return {
      kind: "refuse",
      result: { error: "Waymark couldn't check this field, so it didn't type into it." },
    };
  }

  if (described.secret === "code") {
    return {
      kind: "refuse",
      result: { error: "Waymark never types security codes.", handoff: "code" },
    };
  }

  if (described.secret === "password") {
    const password = await tabPassword(tabId);

    if (password === null) {
      return {
        kind: "refuse",
        result: { error: "No saved login for this site.", handoff: "sign_in" },
      };
    }

    return { kind: "fill", password };
  }

  return { kind: "normal" };
}

async function tabPassword(tabId: number): Promise<string | null> {
  const tab = await browser.tabs.get(tabId);

  return getPasswordForUrl(tab.url ?? "");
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

  if (action.kind === "pick_date") {
    return `Pick ${action.date} in [${action.index}]`;
  }

  if (action.kind === "upload") {
    return `Upload ${action.files.map(fileName).join(", ")} into [${action.index}]`;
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

// Some sites hold a link click while their tracking runs (Jumia waits 3 seconds), so the old page
// is still showing when the usual settle time is up.
async function waitForNavigationStart(tabId: number, urlBefore: string | undefined) {
  const deadline = Date.now() + navigationStartCapMilliseconds;

  while (Date.now() < deadline) {
    const tab = await browser.tabs.get(tabId);

    if (tab.status === "loading" || tab.url !== urlBefore) {
      return;
    }

    await delay(loadPollMilliseconds);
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
