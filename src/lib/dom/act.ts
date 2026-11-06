import { fingerprintOf, resolve } from "./fingerprint";
import { cleanText, collectInteractive, isDisabled, isVisible, labelOf } from "./page";
import { blockingCloseControl, isCloseControl } from "./popups";
import type {
  Check,
  CheckResult,
  Choice,
  DescribedElement,
  Fingerprint,
  KeyName,
  LocateResult,
  PageAction,
  PageInfo,
  Point,
  Result,
  ScrollDirection,
  TargetResult,
} from "../types";

type Remembered = {
  elements: Element[];
  fingerprints: Fingerprint[];
};

const scrollSettleMilliseconds = 120;
const stabilityCheckMilliseconds = 80;
const movementTolerance = 2;
const quietMilliseconds = 500;
const settleCapMilliseconds = 8000;
const targetWaitMilliseconds = 5000;
const actionableWaitMilliseconds = 2000;
const retryIntervalMilliseconds = 250;
const maxChoices = 12;

let remembered: Remembered = { elements: [], fingerprints: [] };

export function rememberElements(elements: Element[]) {
  remembered = { elements, fingerprints: elements.map(fingerprintOf) };
}

export function elementAt(index: number): Element | null {
  const element = remembered.elements[index];

  if (element?.isConnected) {
    return element;
  }

  const fingerprint = remembered.fingerprints[index];

  if (!fingerprint) {
    return null;
  }

  const found = resolve(fingerprint);

  if (found) {
    remembered.elements[index] = found;
  }

  return found;
}

export function describeElementAt(index: number): Result<DescribedElement> {
  const element = elementAt(index);

  if (!element) {
    return missing(index);
  }

  return {
    ok: true,
    data: { fingerprint: fingerprintOf(element), closeControl: isCloseControl(element) },
  };
}

export async function targetFingerprint(
  fingerprint: Fingerprint,
  waitMilliseconds = targetWaitMilliseconds,
): Promise<Result<TargetResult>> {
  const element = await waitFor(() => resolve(fingerprint), waitMilliseconds);

  if (!element) {
    const name = fingerprint.name ? ` "${fingerprint.name}"` : "";

    return { ok: false, error: `Couldn't find the ${fingerprint.role}${name} on this page.` };
  }

  remembered.elements.push(element);
  remembered.fingerprints.push(fingerprint);

  return {
    ok: true,
    data: { index: remembered.elements.length - 1, label: labelOf(element) },
  };
}

export function choicesLike(fingerprint: Fingerprint): Result<Choice[]> {
  if (fingerprint.tag === "select") {
    return selectChoices(fingerprint);
  }

  const choices = collectInteractive(document)
    .filter((element) => isVisible(element) && !isDisabled(element))
    .map((element) => ({ element, described: fingerprintOf(element) }))
    .filter(
      ({ described }) =>
        described.role === fingerprint.role &&
        described.tag === fingerprint.tag &&
        described.near === fingerprint.near,
    )
    .slice(0, maxChoices)
    .map(({ element, described }) => ({ index: remember(element), name: described.name }));

  if (choices.length === 0) {
    return { ok: false, error: `There are no ${fingerprint.role} choices on this page.` };
  }

  return { ok: true, data: choices };
}

export function closeControlFor(index: number): Result<TargetResult> {
  const element = elementAt(index);

  if (!element) {
    return missing(index);
  }

  const rect = element.getBoundingClientRect();
  const hit = deepElementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const control = blockingCloseControl(hit, element.ownerDocument);

  if (!control) {
    return { ok: false, error: "There is no close button Waymark recognises in the way." };
  }

  return { ok: true, data: { index: remember(control), label: labelOf(control) } };
}

export async function locate(index: number): Promise<LocateResult> {
  const deadline = Date.now() + actionableWaitMilliseconds;
  let result = await locateOnce(index);

  while (!result.ok && Date.now() < deadline) {
    await delay(retryIntervalMilliseconds);
    result = await locateOnce(index);
  }

  return result;
}

async function locateOnce(index: number): Promise<LocateResult> {
  const element = elementAt(index);

  if (!element) {
    return missing(index);
  }

  element.scrollIntoView({ block: "center", inline: "center" });
  await delay(scrollSettleMilliseconds);

  const before = element.getBoundingClientRect();

  await delay(stabilityCheckMilliseconds);

  const rect = element.getBoundingClientRect();
  const label = labelOf(element);

  if (!isVisible(element)) {
    return { ok: false, error: `${label} is not visible.` };
  }

  if (isDisabled(element)) {
    return { ok: false, error: `${label} is disabled.` };
  }

  if (
    Math.abs(before.top - rect.top) > movementTolerance ||
    Math.abs(before.left - rect.left) > movementTolerance
  ) {
    return { ok: false, error: `${label} is still moving.` };
  }

  const point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  const hit = deepElementFromPoint(point.x, point.y);

  if (!hitsTarget(element, hit)) {
    return { ok: false, error: `${label} is covered by ${describeBlocker(hit)}.`, blocked: true };
  }

  return { ok: true, data: { ...point, label } };
}

export function selectOption(index: number, option: string): Result<{ label: string }> {
  const element = elementAt(index);

  if (!element) {
    return missing(index);
  }

  if (!(element instanceof HTMLSelectElement)) {
    return { ok: false, error: `${labelOf(element)} is not a dropdown list. Click it instead.` };
  }

  const match = findOption(element, option);

  if (!match) {
    return { ok: false, error: `${labelOf(element)} has no option "${option}".` };
  }

  element.value = match.value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));

  return {
    ok: true,
    data: { label: `Selected "${cleanText(match.text)}" in ${labelOf(element)}` },
  };
}

export function scrollPage(direction: ScrollDirection): Result<{ label: string }> {
  const distance = Math.round(window.innerHeight * 0.8);

  window.scrollBy({ top: direction === "down" ? distance : -distance });

  return { ok: true, data: { label: `Scrolled ${direction}` } };
}

export function waitForSettle(): Promise<PageInfo> {
  return new Promise((done) => {
    let quietTimer = setTimeout(finish, quietMilliseconds);
    const capTimer = setTimeout(finish, settleCapMilliseconds);
    const observer = new MutationObserver(() => {
      clearTimeout(quietTimer);
      quietTimer = setTimeout(finish, quietMilliseconds);
    });

    observer.observe(document, { subtree: true, childList: true, attributes: true });

    function finish() {
      observer.disconnect();
      clearTimeout(quietTimer);
      clearTimeout(capTimer);
      done({ url: location.href, title: document.title });
    }
  });
}

export function evaluateCheck(check: Check): CheckResult {
  if (check.kind === "url_matches") {
    const passed = urlMatches(location.href, check.pattern);

    return {
      passed,
      detail: passed
        ? `URL matches "${check.pattern}"`
        : `URL is ${location.href}, not "${check.pattern}"`,
    };
  }

  const wanted = normalizeForCheck(check.text);
  const passed = wanted !== "" && normalizeForCheck(document.body.innerText).includes(wanted);

  return {
    passed,
    detail: passed ? `Page shows "${check.text}"` : `Page doesn't show "${check.text}"`,
  };
}

export function inspectPoint(point: Point): Result<{ label: string }> {
  const { x, y } = point;

  if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) {
    return { ok: false, error: `(${x}, ${y}) is outside the visible page.` };
  }

  const hit = deepElementFromPoint(x, y);

  if (!hit) {
    return { ok: false, error: `There is nothing at (${x}, ${y}).` };
  }

  return { ok: true, data: { label: describePoint(hit) } };
}

export async function performSynthetic(action: PageAction): Promise<Result<{ label: string }>> {
  if (action.kind === "select") {
    return selectOption(action.index, action.option);
  }

  if (action.kind === "scroll") {
    return scrollPage(action.direction);
  }

  if (action.kind === "goto") {
    location.href = action.url;
    return { ok: true, data: { label: `Opened ${action.url}` } };
  }

  if (action.kind === "press") {
    syntheticPress(action.key);
    return { ok: true, data: { label: `Pressed ${action.key}` } };
  }

  if (action.kind === "click_at") {
    const hit = deepElementFromPoint(action.x, action.y);

    if (!hit) {
      return { ok: false, error: `There is nothing to click at (${action.x}, ${action.y}).` };
    }

    syntheticClick(hit, action);
    return {
      ok: true,
      data: { label: `Clicked ${describePoint(hit)} at (${action.x}, ${action.y})` },
    };
  }

  const element = elementAt(action.index);

  if (!element) {
    return missing(action.index);
  }

  element.scrollIntoView({ block: "center", inline: "center" });

  if (action.kind === "click") {
    syntheticClick(element);
    return { ok: true, data: { label: `Clicked ${labelOf(element)}` } };
  }

  syntheticType(element, action.text);

  return { ok: true, data: { label: `Typed into ${labelOf(element)}` } };
}

function syntheticClick(element: Element, point?: Point) {
  const rect = element.getBoundingClientRect();
  const init = {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: point?.x ?? rect.left + rect.width / 2,
    clientY: point?.y ?? rect.top + rect.height / 2,
  };

  element.dispatchEvent(new PointerEvent("pointerdown", init));
  element.dispatchEvent(new MouseEvent("mousedown", init));
  element.dispatchEvent(new PointerEvent("pointerup", init));
  element.dispatchEvent(new MouseEvent("mouseup", init));

  if (element instanceof HTMLElement && !point) {
    element.focus();
    element.click();
  } else {
    element.dispatchEvent(new MouseEvent("click", init));
  }
}

function syntheticType(element: Element, text: string) {
  if (element instanceof HTMLElement) {
    element.focus();
  }

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    setNativeValue(element, text);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }

  const selection = window.getSelection();
  const range = document.createRange();

  range.selectNodeContents(element);
  selection?.removeAllRanges();
  selection?.addRange(range);
  document.execCommand("insertText", false, text);
}

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const prototype =
    element instanceof HTMLInputElement
      ? HTMLInputElement.prototype
      : HTMLTextAreaElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;

  if (setter) {
    setter.call(element, text);
  } else {
    element.value = text;
  }
}

function syntheticPress(key: KeyName) {
  const target = document.activeElement ?? document.body;
  const init = { key, code: key, bubbles: true, cancelable: true, composed: true };
  const proceed = target.dispatchEvent(new KeyboardEvent("keydown", init));

  target.dispatchEvent(new KeyboardEvent("keyup", init));

  if (key === "Enter" && proceed && target instanceof HTMLInputElement) {
    target.form?.requestSubmit();
  }
}

function urlMatches(url: string, pattern: string): boolean {
  try {
    return new RegExp(pattern, "i").test(url);
  } catch {
    return url.toLowerCase().includes(pattern.toLowerCase());
  }
}

function normalizeForCheck(text: string): string {
  return cleanText(text).toLowerCase();
}

function findOption(select: HTMLSelectElement, wanted: string): HTMLOptionElement | null {
  const options = Array.from(select.options);
  const lower = wanted.trim().toLowerCase();

  return (
    options.find((option) => cleanText(option.text).toLowerCase() === lower) ??
    options.find((option) => option.value.toLowerCase() === lower) ??
    options.find((option) => cleanText(option.text).toLowerCase().includes(lower)) ??
    null
  );
}

function deepElementFromPoint(x: number, y: number): Element | null {
  let hit = document.elementFromPoint(x, y);

  while (hit?.shadowRoot) {
    const inner = hit.shadowRoot.elementFromPoint(x, y);

    if (!inner || inner === hit) {
      break;
    }

    hit = inner;
  }

  return hit;
}

function selectChoices(fingerprint: Fingerprint): Result<Choice[]> {
  const element = resolve(fingerprint);

  if (!(element instanceof HTMLSelectElement)) {
    return { ok: false, error: "The list of choices isn't on this page." };
  }

  const index = remember(element);
  const choices = Array.from(element.options)
    .filter((option) => !option.disabled && option.value !== "" && cleanText(option.text) !== "")
    .slice(0, maxChoices)
    .map((option) => ({ index, name: cleanText(option.text) }));

  return { ok: true, data: choices };
}

function remember(element: Element): number {
  remembered.elements.push(element);
  remembered.fingerprints.push(fingerprintOf(element));

  return remembered.elements.length - 1;
}

function describePoint(hit: Element): string {
  const containing = collectInteractive(hit.ownerDocument).filter((element) =>
    element.contains(hit),
  );
  const innermost = containing[containing.length - 1];

  return innermost ? labelOf(innermost) : describeBlocker(hit);
}

function describeBlocker(hit: Element | null): string {
  if (!hit) {
    return "something";
  }

  if (collectInteractive(hit.ownerDocument).includes(hit)) {
    return labelOf(hit);
  }

  const id = hit.id ? `#${hit.id}` : "";
  const text = cleanText(hit.textContent).slice(0, 40);

  return `a ${hit.tagName.toLowerCase()}${id}${text ? ` ("${text}")` : ""} on top of it`;
}

function hitsTarget(element: Element, hit: Element | null): boolean {
  if (!hit) {
    return false;
  }

  if (element === hit || element.contains(hit)) {
    return true;
  }

  const labels = element instanceof HTMLInputElement ? Array.from(element.labels ?? []) : [];

  return labels.some((label) => label.contains(hit));
}

function missing(index: number): { ok: false; error: string } {
  return {
    ok: false,
    error: `Element [${index}] isn't on the page anymore. Read the page again.`,
  };
}

async function waitFor<T>(find: () => T | null, timeoutMilliseconds: number): Promise<T | null> {
  const deadline = Date.now() + timeoutMilliseconds;
  let found = find();

  while (!found && Date.now() < deadline) {
    await delay(retryIntervalMilliseconds);
    found = find();
  }

  return found;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((done) => setTimeout(done, milliseconds));
}
