import { scrollPage, selectOption } from "./act";
import { elementAt, missing } from "./elements";
import { deepElementFromPoint, describePoint } from "./locate";
import { labelOf } from "./page";
import { keepInTab } from "./same-tab";
import type { KeyName, PageAction, Point, Result } from "../types";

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

  if (action.kind === "pick_date") {
    return { ok: false, error: "Picking a date needs real input. Click the field and its day." };
  }

  if (action.kind === "upload") {
    return { ok: false, error: "Uploading a file needs the debugging bar." };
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
  keepInTab(element);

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

export function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, text: string) {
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
