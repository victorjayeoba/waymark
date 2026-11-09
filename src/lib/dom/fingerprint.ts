import {
  cleanText,
  collectInteractive,
  contentText,
  nameOf,
  roleOf,
  rowTexts,
  truncate,
} from "./page";
import type { Fingerprint, FingerprintAttributes } from "../types";

type Candidate = {
  element: Element;
  role: string;
  name: string;
  text: string;
};

type Strategy = (candidate: Candidate) => boolean;

const testIdAttributes = ["data-testid", "data-test", "data-qa", "data-cy"];
const headingSelector = "h1, h2, h3, h4, h5, h6, legend, [role=heading]";
const groupSelector = "[role=radiogroup], [role=group], [role=listbox], [role=tablist]";
const maxTextLength = 80;
const maxNearLength = 60;
const maxNearDepth = 6;
const maxCssDepth = 5;

export function fingerprintOf(element: Element): Fingerprint {
  const fingerprint: Fingerprint = {
    role: roleOf(element),
    name: nameOf(element),
    tag: element.tagName.toLowerCase(),
    css: cssPath(element),
  };
  const text = truncate(contentText(element), maxTextLength);
  const attrs = stableAttributes(element);
  const near = nearText(element);

  if (text !== "" && text !== fingerprint.name) {
    fingerprint.text = text;
  }

  if (Object.keys(attrs).length > 0) {
    fingerprint.attrs = attrs;
  }

  if (near !== "") {
    fingerprint.near = near;
  }

  return fingerprint;
}

export function resolve(fingerprint: Fingerprint, doc: Document = document): Element | null {
  const candidates = collectInteractive(doc).map(describe);
  const attrs = fingerprint.attrs ?? {};
  const lowerName = fingerprint.name.toLowerCase();
  const strategies: Strategy[] = [];

  if (attrs.testid) {
    strategies.push(({ element }) => testIdOf(element) === attrs.testid);
  }

  if (attrs.id) {
    strategies.push(({ element }) => element.id === attrs.id);
  }

  if (attrs.name) {
    strategies.push(
      ({ element }) =>
        element.getAttribute("name") === attrs.name &&
        element.tagName.toLowerCase() === fingerprint.tag,
    );
  }

  if (fingerprint.name !== "") {
    strategies.push(({ role, name }) => role === fingerprint.role && name === fingerprint.name);
  }

  if (fingerprint.text) {
    strategies.push(
      ({ element, text }) =>
        element.tagName.toLowerCase() === fingerprint.tag && text === fingerprint.text,
    );
  }

  if (lowerName !== "") {
    strategies.push(
      ({ role, name }) => role === fingerprint.role && name.toLowerCase().includes(lowerName),
    );
  }

  // Fields once named by their placeholder are now named by the label shown above them, so routes
  // saved before that still find them by placeholder.
  if (attrs.placeholder) {
    strategies.push(
      ({ element }) =>
        element.tagName.toLowerCase() === fingerprint.tag &&
        truncate(cleanText(element.getAttribute("placeholder")), maxTextLength) ===
          attrs.placeholder,
    );
  }

  const cssMatches = new Set(fingerprint.css ? safeQueryAll(doc, fingerprint.css) : []);

  if (fingerprint.name === "" && cssMatches.size > 0) {
    strategies.push(
      ({ element, role, name }) =>
        role === fingerprint.role && name === "" && cssMatches.has(element),
    );
  }

  // A row step names its row by the request's value; its button text (often a price) may have
  // changed, so any element of the same kind in that row is a last resort.
  if (fingerprint.row) {
    strategies.push(
      ({ element, role }) =>
        role === fingerprint.role && element.tagName.toLowerCase() === fingerprint.tag,
    );
  }

  const rows = fingerprint.row
    ? rowTexts(candidates.map((candidate) => candidate.element))
    : new Map<Element, string>();

  for (const strategy of strategies) {
    const matches = inRow(candidates.filter(strategy), fingerprint, rows);
    const found = pickUnique(matches, fingerprint.near, cssMatches);

    if (found) {
      return found;
    }
  }

  return null;
}

function inRow(matches: Candidate[], fingerprint: Fingerprint, rows: Map<Element, string>) {
  const wanted = fingerprint.row?.toLowerCase();

  if (!wanted || matches.length <= 1) {
    return matches;
  }

  const sameRow = matches.filter((match) =>
    (rows.get(match.element) ?? "").toLowerCase().includes(wanted),
  );
  const closest = Math.max(...sameRow.map((match) => sharedStart(match.name, fingerprint.name)));

  return sameRow.filter((match) => sharedStart(match.name, fingerprint.name) === closest);
}

export function sharedStart(first: string, second: string): number {
  let length = 0;

  while (length < first.length && first[length] === second[length]) {
    length += 1;
  }

  return length;
}

function describe(element: Element): Candidate {
  return {
    element,
    role: roleOf(element),
    name: nameOf(element),
    text: truncate(contentText(element), maxTextLength),
  };
}

function pickUnique(
  matches: Candidate[],
  near: string | undefined,
  cssMatches: Set<Element>,
): Element | null {
  if (matches.length <= 1) {
    return matches[0]?.element ?? null;
  }

  const nearMatches = near ? matches.filter((match) => nearText(match.element) === near) : [];

  if (nearMatches.length === 1) {
    return nearMatches[0]?.element ?? null;
  }

  const pool = nearMatches.length > 1 ? nearMatches : matches;
  const positional = pool.filter((match) => cssMatches.has(match.element));

  return positional.length === 1 ? (positional[0]?.element ?? null) : null;
}

function stableAttributes(element: Element): FingerprintAttributes {
  const attrs: FingerprintAttributes = {};
  const testid = testIdOf(element);
  const name = element.getAttribute("name");
  const placeholder = cleanText(element.getAttribute("placeholder"));

  if (testid) {
    attrs.testid = testid;
  }

  if (element.id && looksStable(element.id)) {
    attrs.id = element.id;
  }

  if (name) {
    attrs.name = name;
  }

  if (element instanceof HTMLInputElement) {
    attrs.type = element.type;
  }

  if (placeholder !== "") {
    attrs.placeholder = truncate(placeholder, maxTextLength);
  }

  if (element instanceof HTMLAnchorElement && element.href) {
    attrs.hrefPath = new URL(element.href, element.ownerDocument.location.href).pathname;
  }

  return attrs;
}

function testIdOf(element: Element): string {
  for (const attribute of testIdAttributes) {
    const value = element.getAttribute(attribute);

    if (value) {
      return value;
    }
  }

  return "";
}

function looksStable(id: string): boolean {
  return /^[A-Za-z][\w-]{0,39}$/.test(id) && !/\d{4,}/.test(id);
}

function nearText(element: Element): string {
  const group = element.closest(groupSelector);
  const groupName = group ? cleanText(group.getAttribute("aria-label")) : "";

  if (groupName !== "") {
    return truncate(groupName, maxNearLength);
  }

  let ancestor = element.parentElement;

  for (let depth = 0; ancestor && depth < maxNearDepth; depth += 1) {
    const heading = precedingHeading(ancestor, element);

    if (heading) {
      return truncate(cleanText(heading.textContent), maxNearLength);
    }

    ancestor = ancestor.parentElement;
  }

  return "";
}

function precedingHeading(container: Element, element: Element): Element | null {
  const headings = Array.from(container.querySelectorAll(headingSelector)).filter(
    (heading) =>
      !heading.contains(element) &&
      (heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
  );

  return headings.at(-1) ?? null;
}

function cssPath(element: Element): string {
  const parts: string[] = [];
  let current: Element | null = element;

  for (let depth = 0; current && depth < maxCssDepth; depth += 1) {
    if (current.id && looksStable(current.id)) {
      parts.unshift(`#${current.id}`);
      break;
    }

    const tag = current.tagName.toLowerCase();
    const parent: Element | null = current.parentElement;
    const sameTag = parent
      ? Array.from(parent.children).filter((child) => child.tagName === current?.tagName)
      : [];
    const position = sameTag.indexOf(current) + 1;

    parts.unshift(sameTag.length > 1 ? `${tag}:nth-of-type(${position})` : tag);
    current = parent;
  }

  return parts.join(" > ");
}

function safeQueryAll(doc: Document, selector: string): Element[] {
  try {
    return Array.from(doc.querySelectorAll(selector));
  } catch {
    return [];
  }
}
