import { calendarDayDetail, calendarDays } from "./calendar";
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
const maxListOptions = 12;
const maxRowLength = 80;
const listContext = 5;
const sameBoxTolerance = 2;
const maxLabelDepth = 3;
const maxLabelLength = 40;
const labelMarks = /^[\s*:]*$/;
const trailingMarks = /[\s*:]+$/;
const notLabelSelector = "select, option, button, script, style, [role=option], [role=listbox]";
const labelBreakSelector = [
  "input:not([type=hidden])",
  "select",
  "textarea",
  "button",
  "a[href]",
  ...["combobox", "textbox", "listbox", "checkbox", "radio", "button", "link", "tab", "option"].map(
    (role) => `[role=${role}]`,
  ),
].join(",");

const interactiveSelector = [
  "a[href]",
  "button",
  "input:not([type=hidden])",
  "select",
  "textarea",
  "summary",
  "label[for]",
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
    (element) =>
      isVisible(element) && !isNestedInteractive(element) && !labelsVisibleField(element),
  );

  return visible.filter(
    (element) => !isGenericWrapper(element, visible) && !isHiddenTwin(element, visible),
  );
}

// The cap keeps what is on screen, but numbers follow the page so they don't reshuffle on scroll.
export function buildSnapshot(doc: Document = document): SnapshotResult {
  const { kept, lists } = collapseLongLists(withCalendarDays(collectInteractive(doc), doc));
  // Calendar days come last in each group: a three-month calendar would otherwise push the
  // popup's own buttons (Done, Next) past the cap.
  const onScreen = kept.filter(isInViewport);
  const offScreen = kept.filter((element) => !isInViewport(element));
  const prioritized = [
    ...onScreen.filter((element) => !inCalendarDay(element)),
    ...onScreen.filter(inCalendarDay),
    ...offScreen.filter((element) => !inCalendarDay(element)),
    ...offScreen.filter(inCalendarDay),
  ];
  const chosen = new Set(prioritized.slice(0, maxElements));
  const elements = kept.filter((element) => chosen.has(element));
  const rows = rowTexts(elements);

  return {
    elements,
    snapshot: {
      url: doc.location.href,
      title: doc.title,
      headings: collectHeadings(doc),
      messages: collectMessages(doc),
      ...(lists.length > 0 ? { lists } : {}),
      elements: elements.map((element, index) =>
        describeElement(element, index, rows.get(element)),
      ),
      omitted: kept.length - elements.length,
    },
  };
}

// Lists of results often repeat the same button in every row ("Select", "BEST OFFER From ₦…"),
// so each copy gets the text of its own row: the largest box around it that holds no other copy.
export function rowTexts(elements: Element[]): Map<Element, string> {
  const groups = new Map<string, Element[]>();

  for (const element of elements) {
    const key = `${roleOf(element)}|${nameOf(element)}`;

    groups.set(key, [...(groups.get(key) ?? []), element]);
  }

  const rows = new Map<Element, string>();

  for (const group of groups.values()) {
    if (group.length < 2) {
      continue;
    }

    for (const element of group) {
      rows.set(element, rowText(element, group));
    }
  }

  return rows;
}

export function rowTextOf(element: Element, candidates: Element[]): string {
  const others = candidates.filter((candidate) => candidate !== element);

  return rowTexts([element, ...others]).get(element) ?? "";
}

function rowText(element: Element, copies: Element[]): string {
  const holdsCopy = (box: Element) => copies.some((copy) => copy !== element && box.contains(copy));
  let row = element;

  while (row.parentElement && row.parentElement !== element.ownerDocument.body) {
    if (holdsCopy(row.parentElement)) {
      break;
    }

    row = row.parentElement;
  }

  const own = cleanText(visibleText(element));
  const text = cleanText(cleanText(visibleText(row)).replace(own, " "));

  return truncate(text, maxRowLength);
}

export function formatSnapshot(snapshot: Snapshot): string {
  const lines = [`URL: ${snapshot.url}`, `Title: ${snapshot.title}`];

  if (snapshot.headings.length > 0) {
    lines.push("Headings:", ...snapshot.headings.map((heading) => `  ${heading}`));
  }

  if (snapshot.messages && snapshot.messages.length > 0) {
    lines.push("Messages:", ...snapshot.messages.map((message) => `  ${message}`));
  }

  if (snapshot.lists && snapshot.lists.length > 0) {
    lines.push("Lists:", ...snapshot.lists.map((list) => `  ${list}`));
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

// A label is listed only when it has text and stands in for a hidden control, like a CSS dropdown's
// checkbox.
function labelsVisibleField(element: Element): boolean {
  if (!(element instanceof HTMLLabelElement)) {
    return false;
  }

  return !element.control || isVisible(element.control) || !element.textContent?.trim();
}

// Some date and phone widgets stack two inputs in the same box; only the one on top gets the input.
function isHiddenTwin(element: Element, candidates: Element[]): boolean {
  if (!isTextEntry(element)) {
    return false;
  }

  const box = element.getBoundingClientRect();
  const top = element.ownerDocument.elementFromPoint(
    box.left + box.width / 2,
    box.top + box.height / 2,
  );

  if (!top || top === element || element.contains(top)) {
    return false;
  }

  return candidates.some(
    (other) =>
      other !== element &&
      isTextEntry(other) &&
      other.contains(top) &&
      sameBox(box, other.getBoundingClientRect()),
  );
}

function isStackedOn(other: Element, element: Element): boolean {
  return (
    isTextEntry(other) && sameBox(other.getBoundingClientRect(), element.getBoundingClientRect())
  );
}

function sameBox(first: DOMRect, second: DOMRect): boolean {
  return (
    first.width > 0 &&
    first.height > 0 &&
    Math.abs(first.left - second.left) <= sameBoxTolerance &&
    Math.abs(first.top - second.top) <= sameBoxTolerance &&
    Math.abs(first.right - second.right) <= sameBoxTolerance &&
    Math.abs(first.bottom - second.bottom) <= sameBoxTolerance
  );
}

function inCalendarDay(element: Element): boolean {
  for (let current: Element | null = element; current; current = current.parentElement) {
    if (calendarDayDetail(current) !== null) {
      return true;
    }
  }

  return false;
}

function withCalendarDays(interactive: Element[], doc: Document): Element[] {
  const known = new Set(interactive);
  const days = calendarDays(doc).filter((day) => !known.has(day));

  if (days.length === 0) {
    return interactive;
  }

  return [...interactive, ...days].sort((first, second) =>
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
  );
}

// Long option lists (years, countries) would fill the summary, so only the options around the
// selected one are listed; select finds any option by its text.
function collapseLongLists(candidates: Element[]): { kept: Element[]; lists: string[] } {
  const groups = new Map<Element, Element[]>();

  for (const element of candidates) {
    const isOption = roleOf(element) === "option" && calendarDayDetail(element) === null;
    const list = isOption ? optionList(element) : null;

    if (list) {
      groups.set(list, [...(groups.get(list) ?? []), element]);
    }
  }

  const dropped = new Set<Element>();
  const lists: string[] = [];

  for (const [list, options] of groups) {
    if (options.length <= maxListOptions) {
      continue;
    }

    const selected = Math.max(0, options.findIndex(isSelectedOption));
    const start = Math.max(0, selected - listContext);
    const shown = new Set(options.slice(start, start + listContext * 2 + 1));

    options.filter((option) => !shown.has(option)).forEach((option) => dropped.add(option));
    lists.push(listSummary(list, options, shown.size));
  }

  return { kept: candidates.filter((element) => !dropped.has(element)), lists };
}

function optionList(option: Element): Element | null {
  return option.closest("[role=listbox]") ?? option.parentElement;
}

function isSelectedOption(option: Element): boolean {
  return (
    option.getAttribute("aria-selected") === "true" ||
    option.getAttribute("aria-checked") === "true"
  );
}

function listSummary(list: Element, options: Element[], shown: number): string {
  const name = roleOf(list) === "listbox" ? labelOf(list) : "A list";
  const first = nameOf(options[0] ?? list);
  const last = nameOf(options.at(-1) ?? list);

  return `${name} has ${options.length} options, from "${first}" to "${last}"; ${shown} are listed. Use select on its combobox with the option text.`;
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

function describeElement(element: Element, index: number, row = ""): string {
  const role = roleOf(element);
  const name = nameOf(element);
  const details = detailsOf(element, role, name);

  if (row !== "") {
    details.push(`row=${JSON.stringify(row)}`);
  }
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
    visualLabel(element).text ||
    cleanText(element.getAttribute("title")) ||
    cleanText(element.getAttribute("placeholder"));

  return truncate(name, maxNameLength);
}

// Many sites put a field's label in a plain div or span above it instead of a <label>, so this
// takes the nearest short text before the field that no other field sits between.
function visualLabel(element: Element): { text: string; starred: boolean } {
  const none = { text: "", starred: false };
  const isField = element instanceof HTMLSelectElement || isTextEntry(element);

  if (!(isField && isFormControl(element)) && roleOf(element) !== "combobox") {
    return none;
  }

  let container = element.parentElement;

  for (let depth = 0; container && depth < maxLabelDepth; depth += 1) {
    const label = textBefore(container, element);

    if (label.text !== "") {
      return label;
    }

    const others = Array.from(container.querySelectorAll(labelBreakSelector)).filter(
      (other) => !element.contains(other) && !isStackedOn(other, element),
    );

    if (others.length > 0) {
      return none;
    }

    container = container.parentElement;
  }

  return none;
}

function textBefore(container: Element, element: Element): { text: string; starred: boolean } {
  const walker = element.ownerDocument.createTreeWalker(
    container,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );
  let text = "";
  let starred = false;

  for (let node = walker.nextNode(); node && node !== element; node = walker.nextNode()) {
    if (node instanceof Element) {
      if (node.matches(labelBreakSelector) && !isStackedOn(node, element)) {
        text = "";
        starred = false;
      }

      continue;
    }

    const parent = node.parentElement;

    if (!parent || parent.closest(notLabelSelector) || !parent.checkVisibility()) {
      continue;
    }

    const chunk = cleanText(node.textContent);

    if (labelMarks.test(chunk)) {
      starred ||= chunk.includes("*");
    } else if (chunk !== "") {
      text = chunk.replace(trailingMarks, "");
      starred = chunk.endsWith("*");
    }
  }

  return text.length <= maxLabelLength ? { text, starred } : { text: "", starred: false };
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
  const label = role === "combobox" && !isFormControl(element) ? visualLabel(element).text : "";

  // A custom dropdown is named by the value it shows; its label is added so the AI knows the field.
  if (label !== "" && label !== name) {
    details.push(`label=${JSON.stringify(label)}`);
  }

  if (element instanceof HTMLInputElement && !["checkbox", "radio"].includes(element.type)) {
    if (!["text", "submit", "button", "reset", "image"].includes(element.type)) {
      details.push(`type=${element.type}`);
    }
  }

  if (placeholder && placeholder !== name) {
    details.push(`placeholder=${JSON.stringify(truncate(placeholder, maxNameLength))}`);
  }

  if (element instanceof HTMLInputElement && element.type === "file") {
    details.push(...fileDetails(element));
  } else if (element instanceof HTMLSelectElement) {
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

  if (isRequired(element)) {
    details.push("required");
  }

  const day = calendarDayDetail(element);

  if (day) {
    details.push(day);
  }

  const position = viewportPosition(element);

  if (position) {
    details.push(position);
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

function fileDetails(input: HTMLInputElement): string[] {
  const accept = cleanText(input.accept);
  const count = input.files?.length ?? 0;

  return [
    accept ? `accepts=${JSON.stringify(truncate(accept, maxNameLength))}` : "",
    input.multiple ? "multiple" : "",
    count > 0 ? `${count} file${count === 1 ? "" : "s"} chosen` : "empty",
  ].filter((detail) => detail !== "");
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

function isRequired(element: Element): boolean {
  if (element.getAttribute("aria-required") === "true") {
    return true;
  }

  if (isFormControl(element) && element.required) {
    return true;
  }

  return visualLabel(element).starred;
}

function viewportPosition(element: Element): "above" | "below" | null {
  const rect = element.getBoundingClientRect();
  const height = element.ownerDocument.defaultView?.innerHeight ?? 0;

  if (rect.bottom <= 0) {
    return "above";
  }

  return rect.top >= height ? "below" : null;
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
