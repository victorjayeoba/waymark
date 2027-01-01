import { cleanText, isVisible, labelOf, queryAllDeep } from "./page";
import type { TypedState } from "../types";

const fieldSelector =
  "input:not([type=hidden]), select, textarea, [role=combobox], [role=textbox], [contenteditable='true']";
const ignoredCharacters = /[\s\-/.()+,]/g;
const phoneWords = /phone|mobile|\btel\b|msisdn/;

// Privacy: field values stay in this map inside the content script. Only field names leave it.
let rememberedValues = new Map<Element, string>();

export function isReadOnlyField(element: Element): boolean {
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    return false;
  }

  return element.readOnly || element.disabled;
}

export function typedState(element: Element, text: string): TypedState {
  const typed = normalize(text);
  const shown = normalize(fieldValue(element));

  if (typed !== "" && shown === typed + typed) {
    return "differs";
  }

  if (typed === "" || shown.includes(typed)) {
    return "matches";
  }

  // Search boxes like Google Flights' open a second input on click, and the keys land there.
  const focused = document.activeElement;

  if (focused && focused !== element && normalize(fieldValue(focused)).includes(typed)) {
    return "moved";
  }

  return shown === "" ? "empty" : "differs";
}

export function isPhoneField(element: Element): boolean {
  if (!(element instanceof HTMLInputElement)) {
    return false;
  }

  const words = [element.name, element.id, element.placeholder, element.getAttribute("aria-label")]
    .join(" ")
    .toLowerCase();

  return element.type === "tel" || element.autocomplete.startsWith("tel") || phoneWords.test(words);
}

// A phone box that keeps its country code (+234) after clearing wants only the national number:
// the country digits or the leading trunk 0 are dropped from what the user gave. Without a kept
// code, only the digits are typed, since some masks reject spaces and "+".
export function phoneText(shown: string, text: string): string {
  const prefix = shown.replace(/\D/g, "");
  const digits = text.replace(/\D/g, "");

  if (prefix === "") {
    return digits;
  }

  return digits.startsWith(prefix) ? digits.slice(prefix.length) : digits.replace(/^0/, "");
}

export function selectText(element: Element): boolean {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    element.focus();
    element.select();
    return true;
  }

  if (!(element instanceof HTMLElement) || !element.isContentEditable) {
    return false;
  }

  const range = document.createRange();

  element.focus();
  range.selectNodeContents(element);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);

  return true;
}

export function phoneTextFor(element: Element, text: string): string {
  return phoneText(fieldValue(element), text);
}

export function rememberFields() {
  rememberedValues = new Map(visibleFields().map((field) => [field, fieldValue(field)]));
}

export function changedFields(): string[] {
  const changes: string[] = [];

  for (const [field, before] of rememberedValues) {
    if (!field.isConnected || !isVisible(field)) {
      continue;
    }

    const after = fieldValue(field);

    if (after !== before) {
      changes.push(`${labelOf(field)} (${changeKind(before, after)})`);
    }
  }

  return changes;
}

function visibleFields(): Element[] {
  return queryAllDeep(document, fieldSelector).filter(isVisible);
}

export function fieldValue(element: Element): string {
  if (element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type)) {
    return String(element.checked);
  }

  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  ) {
    return element.value;
  }

  return cleanText(element.textContent);
}

function changeKind(before: string, after: string): string {
  if (before === "") {
    return "filled";
  }

  return after === "" ? "cleared" : "changed";
}

function normalize(text: string): string {
  return text.toLowerCase().replace(ignoredCharacters, "");
}
