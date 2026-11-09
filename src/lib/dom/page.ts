import type { Snapshot } from "../types";

export type SnapshotResult = {
  snapshot: Snapshot;
  elements: Element[];
};

const maxElements = 150;
const maxHeadings = 15;
const maxNameLength = 80;
const maxHrefLength = 60;
const maxOptions = 8;
const maxMessages = 5;
const maxMessageLength = 120;

const interactiveSelector = [
  "a[href]",
  "button",
  "input:not([type=hidden])",
  "select",
  "textarea",
  "summary",
  "[contenteditable='']",
  "[contenteditable='true']",
  "[onclick]",
  "[tabindex]:not([tabindex='-1'])",
  ...[
    "button",
    "link",
    "tab",
    "menuitem",
    "menuitemcheckbox",
    "menuitemradio",
    "checkbox",
    "radio",
    "option",
    "combobox",
    "switch",
    "textbox",
    "searchbox",
    "slider",
    "spinbutton",
  ].map((role) => `[role=${role}]`),
].join(",");

const containerSelector = "a[href], button, [role=button], [role=link]";
const headingSelector =
  "h1, h2, h3, [role=heading][aria-level='1'], [role=heading][aria-level='2']";
const groupSelector = "[role=radiogroup], [role=group], [role=listbox], [role=tablist]";
const messageSelector = "[role=alert], [role=status], [aria-live=assertive], [aria-live=polite]";

export function collectInteractive(doc: Document = document): Element[] {
  const visible = queryAllDeep(doc, interactiveSelector).filter(
    (element) => isVisible(element) && !isNestedInteractive(element),
  );

  return visible.filter((element) => !isGenericWrapper(element, visible));
}

export function buildSnapshot(doc: Document = document): SnapshotResult {
  const candidates = collectInteractive(doc);
  const ordered = [
    ...candidates.filter(isInViewport),
    ...candidates.filter((element) => !isInViewport(element)),
  ];
  const elements = ordered.slice(0, maxElements);

  return {
    elements,
    snapshot: {
      url: doc.location.href,
      title: doc.title,
      headings: collectHeadings(doc),
      messages: collectMessages(doc),
      elements: elements.map((element, index) => describeElement(element, index)),
      omitted: ordered.length - elements.length,
    },
  };
}

export function formatSnapshot(snapshot: Snapshot): string {
  const lines = [`URL: ${snapshot.url}`, `Title: ${snapshot.title}`];

  if (snapshot.headings.length > 0) {
    lines.push("Headings:", ...snapshot.headings.map((heading) => `  ${heading}`));
  }

  if (snapshot.messages && snapshot.messages.length > 0) {
    lines.push("Messages:", ...snapshot.messages.map((message) => `  ${message}`));
  }

  lines.push("Elements:", ...snapshot.elements);

  if (snapshot.omitted > 0) {
    lines.push(`(${snapshot.omitted} more elements not shown)`);
  }

  return lines.join("\n");
}

export function queryAllDeep(root: Document | ShadowRoot, selector: string): Element[] {
  const found = Array.from(root.querySelectorAll(selector));

  for (const element of Array.from(root.querySelectorAll("*"))) {
    if (element.shadowRoot) {
      found.push(...queryAllDeep(element.shadowRoot, selector));
    }
  }

  return found;
}

export function isVisible(element: Element): boolean {
  if (element.closest("[hidden], [aria-hidden='true'], [inert]")) {
    return false;
  }

  if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
    return false;
  }

  const rect = element.getBoundingClientRect();

  return rect.width > 0 && rect.height > 0;
}

function isNestedInteractive(element: Element): boolean {
  return element.parentElement?.closest(containerSelector) != null;
}

function isGenericWrapper(element: Element, candidates: Element[]): boolean {
  if (roleOf(element) !== "clickable") {
    return false;
  }

  return candidates.some((other) => other !== element && element.contains(other));
}

function visibleText(element: Element): string {
  const parts: string[] = [];
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;

    if (parent && parent !== element && !parent.checkVisibility()) {
      continue;
    }

    parts.push(node.textContent ?? "");
  }

  return parts.join(" ");
}

function isInViewport(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  const view = element.ownerDocument.defaultView;
  const height = view?.innerHeight ?? 0;
  const width = view?.innerWidth ?? 0;

  return rect.bottom > 0 && rect.right > 0 && rect.top < height && rect.left < width;
}

function collectHeadings(doc: Document): string[] {
  return Array.from(doc.querySelectorAll(headingSelector))
    .filter(isVisible)
    .map((heading) => truncate(cleanText(visibleText(heading)), maxNameLength))
    .filter((text) => text !== "")
    .slice(0, maxHeadings);
}

export function labelOf(element: Element): string {
  const name = nameOf(element);

  return `${roleOf(element)} ${name === "" ? "(no name)" : JSON.stringify(name)}`;
}

function describeElement(element: Element, index: number): string {
  const role = roleOf(element);
  const name = nameOf(element);
  const details = detailsOf(element, role, name);
  const suffix = details.length > 0 ? ` ${details.join(" ")}` : "";

  return `[${index}] ${labelOf(element)}${suffix}`;
}

export function roleOf(element: Element): string {
  const explicit = element.getAttribute("role");

  if (explicit) {
    return explicit.split(" ")[0] ?? explicit;
  }

  const tag = element.tagName.toLowerCase();

  if (tag === "a") {
    return "link";
  }

  if (tag === "button" || tag === "summary") {
    return "button";
  }

  if (tag === "select") {
    return (element as HTMLSelectElement).multiple ? "listbox" : "combobox";
  }

  if (tag === "textarea" || isContentEditable(element)) {
    return "textbox";
  }

  if (tag === "input") {
    return inputRole((element as HTMLInputElement).type);
  }

  return "clickable";
}

function inputRole(type: string): string {
  const roles: Record<string, string> = {
    checkbox: "checkbox",
    radio: "radio",
    submit: "button",
    button: "button",
    reset: "button",
    image: "button",
    search: "searchbox",
    range: "slider",
    number: "spinbutton",
  };

  return roles[type] ?? "textbox";
}

export function nameOf(element: Element): string {
  const name =
    labelledByText(element) ||
    cleanText(element.getAttribute("aria-label")) ||
    formLabelText(element) ||
    buttonValueText(element) ||
    contentText(element) ||
    cleanText(element.getAttribute("title")) ||
    cleanText(element.getAttribute("placeholder"));

  return truncate(name, maxNameLength);
}

function labelledByText(element: Element): string {
  const ids = element.getAttribute("aria-labelledby");

  if (!ids) {
    return "";
  }

  return cleanText(
    ids
      .split(/\s+/)
      .map((id) => element.ownerDocument.getElementById(id)?.textContent ?? "")
      .join(" "),
  );
}

function formLabelText(element: Element): string {
  if (!isFormControl(element)) {
    return "";
  }

  const labels = Array.from(element.labels ?? []);

  return cleanText(labels.map((label) => textWithoutControls(label)).join(" "));
}

function buttonValueText(element: Element): string {
  if (!(element instanceof HTMLInputElement)) {
    return "";
  }

  if (["submit", "button", "reset"].includes(element.type)) {
    return cleanText(element.value);
  }

  if (element.type === "image") {
    return cleanText(element.alt);
  }

  return "";
}

export function contentText(element: Element): string {
  if (isFormControl(element) || isContentEditable(element)) {
    return "";
  }

  const text = cleanText(visibleText(element));

  if (text !== "") {
    return text;
  }

  const image = element.querySelector("img[alt], svg title, [aria-label]");

  if (!image) {
    return "";
  }

  return cleanText(
    image.getAttribute("alt") ?? image.getAttribute("aria-label") ?? image.textContent,
  );
}

function textWithoutControls(label: HTMLLabelElement): string {
  const copy = label.cloneNode(true) as HTMLLabelElement;

  copy.querySelectorAll("input, select, textarea").forEach((control) => control.remove());

  return copy.textContent ?? "";
}

function detailsOf(element: Element, role: string, name: string): string[] {
  const details: string[] = [];
  const placeholder = cleanText(element.getAttribute("placeholder"));

  if (element instanceof HTMLInputElement && !["checkbox", "radio"].includes(element.type)) {
    if (!["text", "submit", "button", "reset", "image"].includes(element.type)) {
      details.push(`type=${element.type}`);
    }
  }

  if (placeholder && placeholder !== name) {
    details.push(`placeholder=${JSON.stringify(truncate(placeholder, maxNameLength))}`);
  }

  if (element instanceof HTMLSelectElement) {
    details.push(...selectDetails(element));
  } else if (isTextEntry(element)) {
    details.push(hasEnteredText(element) ? "filled" : "empty");
  }

  const checked = checkedState(element, role);

  if (checked !== null) {
    details.push(`checked=${checked}`);
  }

  for (const [attribute, label] of [
    ["aria-expanded", "expanded"],
    ["aria-selected", "selected"],
    ["aria-pressed", "pressed"],
  ] as const) {
    const value = element.getAttribute(attribute);

    if (value === "true" || value === "false") {
      details.push(`${label}=${value}`);
    }
  }

  if (element.getAttribute("aria-current") && element.getAttribute("aria-current") !== "false") {
    details.push("current");
  }

  const error = fieldError(element);

  if (error !== null) {
    details.push(error === "" ? "invalid" : `invalid=${JSON.stringify(error)}`);
  }

  if (isDisabled(element)) {
    details.push("disabled");
  }

  const href = hrefOf(element);

  if (href) {
    details.push(`href=${JSON.stringify(href)}`);
  }

  const group = groupLabel(element, role);

  if (group) {
    details.push(`group=${JSON.stringify(group)}`);
  }

  return details;
}

function fieldError(element: Element): string | null {
  if (element.getAttribute("aria-invalid") !== "true") {
    return null;
  }

  const ids = [element.getAttribute("aria-errormessage"), element.getAttribute("aria-describedby")]
    .join(" ")
    .split(/\s+/)
    .filter((id) => id !== "" && id !== "null");
  const text = ids
    .map((id) => element.ownerDocument.getElementById(id))
    .filter((described): described is HTMLElement => described !== null && isVisible(described))
    .map((described) => cleanText(described.textContent))
    .filter((described) => described !== "")
    .join(" ");

  return truncate(text, maxMessageLength);
}

function collectMessages(doc: Document): string[] {
  const texts = queryAllDeep(doc, messageSelector)
    .filter(isVisible)
    .map((element) => truncate(cleanText(element.textContent), maxMessageLength))
    .filter((text) => text !== "");

  return [...new Set(texts)].slice(0, maxMessages);
}

function selectDetails(select: HTMLSelectElement): string[] {
  const options = Array.from(select.options).map((option) => cleanText(option.text));
  const shown = options.slice(0, maxOptions).join(" | ");
  const more = options.length > maxOptions ? ` | +${options.length - maxOptions} more` : "";
  const selected = cleanText(select.selectedOptions[0]?.text);

  return [`value=${JSON.stringify(selected)}`, `options=${JSON.stringify(shown + more)}`];
}

function checkedState(element: Element, role: string): boolean | null {
  if (element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type)) {
    return element.checked;
  }

  if (["checkbox", "radio", "switch", "menuitemcheckbox", "menuitemradio"].includes(role)) {
    const value = element.getAttribute("aria-checked");

    return value === null ? null : value === "true";
  }

  return null;
}

function hrefOf(element: Element): string {
  if (!(element instanceof HTMLAnchorElement) || !element.href) {
    return "";
  }

  const url = new URL(element.href, element.ownerDocument.location.href);

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "";
  }

  const sameOrigin = url.origin === element.ownerDocument.location.origin;
  const path = sameOrigin ? url.pathname : `${url.host}${url.pathname}`;

  return truncate(path, maxHrefLength);
}

function groupLabel(element: Element, role: string): string {
  if (!["radio", "checkbox", "option", "tab"].includes(role)) {
    return "";
  }

  const fieldset = element.closest("fieldset");
  const legend = fieldset?.querySelector("legend");

  if (legend) {
    return truncate(cleanText(legend.textContent), maxNameLength);
  }

  const group = element.closest(groupSelector);

  if (!group) {
    return "";
  }

  return truncate(
    labelledByText(group) || cleanText(group.getAttribute("aria-label")),
    maxNameLength,
  );
}

function isFormControl(
  element: Element,
): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLSelectElement ||
    element instanceof HTMLTextAreaElement
  );
}

function isTextEntry(element: Element): boolean {
  if (element instanceof HTMLTextAreaElement || isContentEditable(element)) {
    return true;
  }

  if (!(element instanceof HTMLInputElement)) {
    return ["textbox", "searchbox", "combobox"].includes(element.getAttribute("role") ?? "");
  }

  return ![
    "checkbox",
    "radio",
    "submit",
    "button",
    "reset",
    "image",
    "file",
    "range",
    "color",
  ].includes(element.type);
}

function hasEnteredText(element: Element): boolean {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return element.value !== "";
  }

  return cleanText(element.textContent) !== "";
}

function isContentEditable(element: Element): boolean {
  const value = element.getAttribute("contenteditable");

  return value === "" || value === "true";
}

export function isDisabled(element: Element): boolean {
  return (
    element.getAttribute("aria-disabled") === "true" ||
    (element as HTMLButtonElement).disabled === true
  );
}

export function cleanText(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

export function truncate(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}
