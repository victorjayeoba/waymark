import { elementAt, missing, remember } from "./elements";
import { cleanText, collectInteractive, isDisabled, isVisible, labelOf } from "./page";
import { blockingCloseControl } from "./popups";
import { delay, retryIntervalMilliseconds } from "./wait";
import type { LocateResult, Point, Result, TargetResult } from "../types";

const scrollSettleMilliseconds = 120;
const stabilityCheckMilliseconds = 80;
const movementTolerance = 2;
const actionableWaitMilliseconds = 2000;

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

export function deepElementFromPoint(x: number, y: number): Element | null {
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

export function describePoint(hit: Element): string {
  const containing = collectInteractive(hit.ownerDocument).filter((element) =>
    element.contains(hit),
  );
  const innermost = containing[containing.length - 1];

  return innermost ? labelOf(innermost) : describeBlocker(hit);
}

async function locateOnce(index: number): Promise<LocateResult> {
  const element = elementAt(index);

  if (!element) {
    return missing(index);
  }

  // Scrolling an element that is already on screen can shift overflow:hidden popups (Google's
  // calendar moves 20px), so only scroll when part of it is out of view.
  if (!fullyInView(element)) {
    element.scrollIntoView({ block: "center", inline: "center" });
    await delay(scrollSettleMilliseconds);
  }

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

function fullyInView(element: Element): boolean {
  const rect = element.getBoundingClientRect();

  return (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <= window.innerHeight &&
    rect.right <= window.innerWidth
  );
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
