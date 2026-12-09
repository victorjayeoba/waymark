import { elementAt, missing, remember } from "./elements";
import { deepElementFromPoint } from "./locate";
import { cleanText, isDisabled, isVisible, labelOf, nameOf, queryAllDeep } from "./page";
import { waitFor } from "./wait";
import type {
  Check,
  CheckResult,
  OptionResult,
  Result,
  ScrollDirection,
  SelectResult,
} from "../types";

const scrollableOverflow = new Set(["auto", "scroll"]);
const maxSeenOptions = 8;
const totalPattern =
  /\btotal\b[^0-9₦$€£¥]{0,30}((?:[₦$€£¥]|NGN|USD|EUR|GBP)\s?[\d.,]*\d|\d[\d.,]*\s?(?:NGN|USD|EUR|GBP)\b)/i;

export function selectOption(index: number, option: string): SelectResult {
  const element = elementAt(index);

  if (!element) {
    return missing(index);
  }

  if (!(element instanceof HTMLSelectElement)) {
    return {
      ok: false,
      error: `${labelOf(element)} is not a dropdown list. Click it instead.`,
      custom: true,
    };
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

// Custom dropdowns render their options as [role=option] elements once opened; the ones the
// combobox points to (aria-controls / aria-owns) win over any other open list.
export async function findListOption(
  index: number,
  wanted: string,
  waitMilliseconds: number,
): Promise<OptionResult> {
  const combobox = elementAt(index);

  if (!combobox) {
    return { ...missing(index), searchable: false };
  }

  const match = await waitFor(() => pickByText(visibleOptions(combobox), wanted), waitMilliseconds);

  if (match) {
    return {
      ok: true,
      data: { index: remember(match), text: nameOf(match), list: labelOf(combobox) },
    };
  }

  const seen = visibleOptions(combobox).slice(0, maxSeenOptions).map(nameOf);
  const error =
    seen.length > 0
      ? `No option "${wanted}". The list shows: ${seen.join(" | ")}`
      : `No list of options opened for ${labelOf(combobox)}.`;

  return { ok: false, error, searchable: isTextField(document.activeElement) };
}

export function pageTotal(): string | null {
  const match = totalPattern.exec(cleanText(document.body.innerText));

  return match?.[1]?.trim() ?? null;
}

export function scrollPage(direction: ScrollDirection): Result<{ label: string }> {
  const target = scrollTarget(direction);

  if (!target) {
    const end = direction === "down" ? "bottom" : "top";

    return { ok: true, data: { label: `Nothing scrolled: already at the ${end}` } };
  }

  const distance = Math.round(target.clientHeight * 0.8);

  target.scrollBy({ top: direction === "down" ? distance : -distance });

  return { ok: true, data: { label: `Scrolled ${direction}` } };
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

// Many apps keep the page fixed and scroll an inner box instead, so this picks what a mouse wheel
// at the centre of the view would move: the nearest box around that point with room to scroll.
function scrollTarget(direction: ScrollDirection): Element | null {
  let element =
    deepElementFromPoint(window.innerWidth / 2, window.innerHeight / 2) ??
    document.scrollingElement;

  while (element) {
    if (canScroll(element, direction)) {
      return element;
    }

    element = parentAcrossShadow(element);
  }

  return null;
}

function canScroll(element: Element, direction: ScrollDirection): boolean {
  const isPage = element === document.scrollingElement;

  if (!isPage && !scrollableOverflow.has(getComputedStyle(element).overflowY)) {
    return false;
  }

  const room =
    direction === "down"
      ? element.scrollHeight - element.clientHeight - element.scrollTop
      : element.scrollTop;

  return room > 1;
}

function parentAcrossShadow(element: Element): Element | null {
  if (element.parentElement) {
    return element.parentElement;
  }

  const root = element.getRootNode();

  return root instanceof ShadowRoot ? root.host : null;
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

// Some sites (Google Flights) point aria-controls at an empty list and render the options elsewhere,
// so an empty linked list falls back to every open option on the page.
function visibleOptions(combobox: Element): Element[] {
  const usable = (options: Element[]) =>
    options.filter((option) => isVisible(option) && !isDisabled(option));
  const list = controlledList(combobox);
  const own = list ? usable(Array.from(list.querySelectorAll("[role=option]"))) : [];

  return own.length > 0 ? own : usable(queryAllDeep(document, "[role=option]"));
}

function controlledList(combobox: Element): Element | null {
  const owners = [combobox, ...Array.from(combobox.querySelectorAll("input"))];
  const ids = owners
    .flatMap((owner) => [owner.getAttribute("aria-controls"), owner.getAttribute("aria-owns")])
    .flatMap((value) => (value ?? "").split(/\s+/))
    .filter((id) => id !== "");

  return ids.map((id) => document.getElementById(id)).find((list) => list !== null) ?? null;
}

function pickByText(options: Element[], wanted: string): Element | null {
  const lower = cleanText(wanted).toLowerCase();
  const named = options.map((option) => ({ option, text: nameOf(option).toLowerCase() }));

  return (
    named.find(({ text }) => text === lower)?.option ??
    named.find(({ text }) => text.startsWith(lower))?.option ??
    named.find(({ text }) => text.includes(lower))?.option ??
    null
  );
}

function isTextField(element: Element | null): boolean {
  return (
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement && !["checkbox", "radio", "button"].includes(element.type))
  );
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
