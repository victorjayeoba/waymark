import { fileTokenAttribute } from "../browser/files";
import { elementAt } from "./elements";
import type { FilesSet, FileTarget } from "../types";

const maxAncestorSteps = 4;

// Upload buttons are often a styled label or div with the real file input hidden beside them. The
// input is marked so the debugger can find it; with no input in reach, the picker route is used.
export function fileTarget(index: number): FileTarget {
  const element = elementAt(index);
  const input = element ? fileInputFor(element) : null;

  if (!input) {
    return null;
  }

  const token = crypto.randomUUID();

  input.setAttribute(fileTokenAttribute, token);

  return { token, multiple: input.multiple };
}

export function filesSet(token: string): FilesSet {
  const input = document.querySelector(`input[${fileTokenAttribute}="${CSS.escape(token)}"]`);

  if (!(input instanceof HTMLInputElement)) {
    return null;
  }

  input.removeAttribute(fileTokenAttribute);

  const files = Array.from(input.files ?? []);
  const empty = files.filter((file) => file.size === 0).map((file) => file.name);

  // A wrong path still gives Chrome a file, just an empty one, so it's taken back off the page.
  if (empty.length > 0) {
    input.value = "";
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  return { names: files.map((file) => file.name), empty };
}

export function fileInputFor(element: Element): HTMLInputElement | null {
  if (isFileInput(element)) {
    return element;
  }

  if (element instanceof HTMLLabelElement && isFileInput(element.control)) {
    return element.control;
  }

  let scope: Element | null = element;

  for (let step = 0; scope && step <= maxAncestorSteps; step += 1) {
    const inputs = scope.querySelectorAll("input[type=file]");

    if (inputs.length === 1 && isFileInput(inputs[0])) {
      return inputs[0];
    }

    if (inputs.length > 1) {
      return null;
    }

    scope = scope.parentElement;
  }

  return null;
}

function isFileInput(element: Element | null | undefined): element is HTMLInputElement {
  return element instanceof HTMLInputElement && element.type === "file" && !element.disabled;
}
