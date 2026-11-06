import { fingerprintOf, resolve } from "./fingerprint";
import { cleanText, collectInteractive, isDisabled, isVisible, labelOf } from "./page";
import { isCloseControl } from "./popups";
import { waitFor } from "./wait";
import type { Choice, DescribedElement, Fingerprint, Result, TargetResult } from "../types";

type Remembered = {
  elements: Element[];
  fingerprints: Fingerprint[];
};

const targetWaitMilliseconds = 5000;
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

export function remember(element: Element): number {
  remembered.elements.push(element);
  remembered.fingerprints.push(fingerprintOf(element));

  return remembered.elements.length - 1;
}

export function missing(index: number): { ok: false; error: string } {
  return {
    ok: false,
    error: `Element [${index}] isn't on the page anymore. Read the page again.`,
  };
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
