import { elementAt, missing } from "./elements";
import { cleanText, labelOf } from "./page";
import type { Check, CheckResult, Result, ScrollDirection } from "../types";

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
