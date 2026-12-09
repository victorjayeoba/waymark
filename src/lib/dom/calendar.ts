import { elementAt, missing, remember } from "./elements";
import { fieldValue } from "./fields";
import { cleanText, isDisabled, isVisible } from "./page";
import { setNativeValue } from "./synthetic";
import type { CalendarStep } from "../types";

type CalendarDate = {
  year: number;
  month: number;
  day: number;
};

type CalendarDay = {
  element: Element;
  day: number;
  inMonth: boolean;
};

type Calendar = {
  scope: Element;
  days: CalendarDay[];
  month: number | null;
  year: number | null;
};

type ControlStep = { kind: "changed" } | { kind: "select"; index: number; option: string };

const nativeDateTypes = ["date", "datetime-local"];
const monthNames = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const monthPattern = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?![a-z])/i;
const yearPattern = /\b(1[89]\d\d|2\d\d\d)\b/;
const dayPattern = /^\d{1,2}$/;
const previousPattern = /prev|‹|«|←|^<$|(chevron|arrow|angle|caret)[-_ ]?left/i;
const nextPattern = /next|›|»|→|^>$|(chevron|arrow|angle|caret)[-_ ]?right/i;
const minDays = 28;
const maxDays = 42;
const maxScopeDepth = 3;
const maxGridDepth = 6;
const notHeaderSelector = "select, option, [role=listbox], [role=option]";

let dayLabels = new WeakMap<Element, string>();

// Calendars draw their days as plain cells (often tabindex=-1), so a block of 28 to 42 visible
// cells numbered 1 to 31 is treated as a calendar and its days are offered as elements.
export function calendarDays(doc: Document): Element[] {
  dayLabels = new WeakMap();

  return findCalendars(doc).flatMap((calendar) =>
    calendar.days.map(({ element, day, inMonth }) => {
      dayLabels.set(element, dayLabel(calendar, day, inMonth));
      return element;
    }),
  );
}

export function calendarDayDetail(element: Element): string | null {
  return dayLabels.get(element) ?? null;
}

export function calendarStep(index: number, wanted: string, useArrows: boolean): CalendarStep {
  const field = elementAt(index);

  if (!field) {
    return { kind: "error", error: missing(index).error };
  }

  const target = parseDate(wanted, new Date());

  if (!target) {
    return { kind: "error", error: `"${wanted}" isn't a date Waymark can read. Use YYYY-MM-DD.` };
  }

  if (field instanceof HTMLInputElement && nativeDateTypes.includes(field.type)) {
    setNativeValue(field, isoDate(target));
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    return { kind: "done" };
  }

  const [calendar] = findCalendars(document);

  if (!calendar) {
    return { kind: "open" };
  }

  if (calendar.month === null || calendar.year === null) {
    return { kind: "error", error: "Waymark can't tell which month the calendar shows." };
  }

  const shown = calendar.year * 12 + calendar.month;
  const goal = target.year * 12 + target.month;

  if (shown === goal) {
    return dayStep(calendar, target.day);
  }

  if (!useArrows) {
    const control =
      calendar.year === target.year
        ? monthControl(calendar.scope, target.month)
        : yearControl(calendar.scope, target.year);

    if (control) {
      return { ...control, shown };
    }
  }

  const arrow = arrowFor(calendar, goal > shown ? nextPattern : previousPattern);

  if (!arrow) {
    return { kind: "error", error: "Waymark can't find how to change the calendar's month." };
  }

  return { kind: "arrow", index: remember(arrow), shown };
}

export function dateShownIn(index: number, wanted: string): boolean {
  const field = elementAt(index);
  const target = parseDate(wanted, new Date());

  if (!field || !target) {
    return false;
  }

  return sameLabelFields(field).some((candidate) => showsDate(fieldValue(candidate), target));
}

// Google Flights opens a copy of the field inside its calendar popup; the date shows there first.
function sameLabelFields(field: Element): Element[] {
  const label = field.getAttribute("aria-label");

  if (!label) {
    return [field];
  }

  const twins = Array.from(document.querySelectorAll("input")).filter(
    (input) => input !== field && input.getAttribute("aria-label") === label && isVisible(input),
  );

  return [field, ...twins];
}

function showsDate(value: string, target: CalendarDate): boolean {
  const text = value.toLowerCase();
  const numbers = (text.match(/\d+/g) ?? []).map(Number);
  const named = monthPattern.exec(text);
  const month = named ? monthIndex(named[1] ?? "") === target.month : false;
  // Fields like Google's "Wed, Jan 20" leave the year out; the calendar already picked it.
  const yearShown = /\b\d{4}\b/.test(text);

  return (
    (!yearShown || numbers.includes(target.year)) &&
    numbers.includes(target.day) &&
    (month || numbers.includes(target.month + 1))
  );
}

// Accepts 2026-12-20 or words like "December 20" / "20 Dec 2026". Without a year, the next
// time that day comes round is used.
export function parseDate(text: string, today: Date): CalendarDate | null {
  const iso = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/.exec(text);

  if (iso) {
    return validDate(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  }

  const named = monthPattern.exec(text);

  if (!named) {
    return null;
  }

  const yearMatch = yearPattern.exec(text);
  const rest = text.replace(named[0], " ").replace(yearMatch?.[0] ?? "", " ");
  const dayMatch = /\b(\d{1,2})(st|nd|rd|th)?\b/i.exec(rest);
  const month = monthIndex(named[1] ?? "");

  if (!dayMatch) {
    return null;
  }

  const day = Number(dayMatch[1]);

  if (yearMatch) {
    return validDate(Number(yearMatch[1]), month, day);
  }

  const thisYear = today.getFullYear();
  const passed = new Date(thisYear, month, day) < startOfDay(today);

  return validDate(passed ? thisYear + 1 : thisYear, month, day);
}

// Found by shape, not by class name: the innermost box holding 28 to 42 visible day cells.
function findCalendars(doc: Document): Calendar[] {
  const held = new Map<Element, Element[]>();

  for (const leaf of dayLeaves(doc.body)) {
    let box = leaf.parentElement;

    for (let depth = 0; box && box !== doc.body && depth < maxGridDepth; depth += 1) {
      held.set(box, [...(held.get(box) ?? []), leaf]);
      box = box.parentElement;
    }
  }

  const grids = Array.from(held, ([container, leaves]) => ({ container, leaves })).filter(
    ({ leaves }) => leaves.length >= minDays && leaves.length <= maxDays,
  );
  const innermost = grids.filter(
    (grid) => !grids.some((other) => other !== grid && grid.container.contains(other.container)),
  );

  return innermost.map(({ container, leaves }) => {
    const scope = widestScope(container, leaves.length);
    const header = headerText(scope, new Set(leaves));
    const named = monthPattern.exec(header);
    const year = yearPattern.exec(header);

    return {
      scope,
      days: markMonth(leaves),
      month: named ? monthIndex(named[1] ?? "") : null,
      year: year ? Number(year[1]) : null,
    };
  });
}

function dayLeaves(container: Element): Element[] {
  return Array.from(container.querySelectorAll("*")).filter((element) => {
    if (element.childElementCount > 0) {
      return false;
    }

    const text = cleanText(element.textContent);

    return dayPattern.test(text) && Number(text) >= 1 && Number(text) <= 31 && isVisible(element);
  });
}

// The month and year often sit outside the grid (in a header next to it), so the calendar is
// widened to the largest parent that still holds the same days and nothing more.
function widestScope(container: Element, dayCount: number): Element {
  let scope = container;

  for (let depth = 0; depth < maxScopeDepth; depth += 1) {
    const parent = scope.parentElement;

    if (!parent || parent === document.body || dayLeaves(parent).length !== dayCount) {
      break;
    }

    scope = parent;
  }

  return scope;
}

function headerText(scope: Element, days: Set<Element>): string {
  const parts: string[] = [];
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof HTMLSelectElement) {
      parts.push(node.selectedOptions[0]?.text ?? "");
    } else if (node instanceof HTMLInputElement) {
      parts.push(node.value);
    } else if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;

      if (parent && !days.has(parent) && !parent.closest(notHeaderSelector)) {
        parts.push(node.textContent ?? "");
      }
    }
  }

  return cleanText(parts.join(" "));
}

// Days before the first "1" belong to the previous month, and a second "1" starts the next one.
function markMonth(leaves: Element[]): CalendarDay[] {
  let phase: "before" | "in" | "after" = "before";
  let inMonth = 0;

  return leaves.map((element) => {
    const day = Number(cleanText(element.textContent));

    if (day === 1 && phase === "before") {
      phase = "in";
    } else if (day === 1 && phase === "in" && inMonth >= minDays) {
      phase = "after";
    }

    if (phase === "in") {
      inMonth += 1;
    }

    return { element, day, inMonth: phase === "in" };
  });
}

function dayStep(calendar: Calendar, day: number): CalendarStep {
  const cell = calendar.days.find((candidate) => candidate.inMonth && candidate.day === day);

  if (!cell) {
    return { kind: "error", error: `The calendar has no day ${day} this month.` };
  }

  if (isDisabled(cell.element) || /disabled|unavailable/i.test(classOf(cell.element))) {
    return { kind: "error", error: "The calendar shows that date as unavailable." };
  }

  return { kind: "day", index: remember(cell.element) };
}

function monthControl(scope: Element, month: number): ControlStep | null {
  for (const select of Array.from(scope.querySelectorAll("select"))) {
    const options = Array.from(select.options);
    const match = options.find((option) => monthIndex(cleanText(option.text)) === month);

    if (match && options.filter((option) => monthPattern.test(option.text)).length >= 12) {
      return changeSelect(select, match.value);
    }
  }

  const combobox = comboboxMatching(scope, (text) => monthIndex(text) !== -1);

  return combobox
    ? { kind: "select", index: remember(combobox), option: capitalize(monthNames[month] ?? "") }
    : null;
}

function yearControl(scope: Element, year: number): ControlStep | null {
  for (const select of Array.from(scope.querySelectorAll("select"))) {
    const match = Array.from(select.options).find((option) => cleanText(option.text) === `${year}`);

    if (match) {
      return changeSelect(select, match.value);
    }
  }

  const input = Array.from(scope.querySelectorAll("input")).find((candidate) =>
    yearPattern.test(candidate.value),
  );

  if (input) {
    setNativeValue(input, `${year}`);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return { kind: "changed" };
  }

  const combobox = comboboxMatching(scope, (text) => yearPattern.test(text) && text.length === 4);

  return combobox ? { kind: "select", index: remember(combobox), option: `${year}` } : null;
}

function changeSelect(select: HTMLSelectElement, value: string): ControlStep {
  select.value = value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));

  return { kind: "changed" };
}

function comboboxMatching(scope: Element, matches: (text: string) => boolean): Element | null {
  const comboboxes = Array.from(
    scope.querySelectorAll("[role=combobox], [aria-haspopup=listbox], [aria-haspopup=true]"),
  );

  return comboboxes.find((box) => isVisible(box) && matches(cleanText(box.textContent))) ?? null;
}

function arrowFor(calendar: Calendar, pattern: RegExp): Element | null {
  const days = new Set(calendar.days.map((day) => day.element));
  const candidates = Array.from(
    calendar.scope.querySelectorAll("button, a, [role=button], span, div, i, svg"),
  );

  return (
    candidates.find((candidate) => {
      if (days.has(candidate) || !isVisible(candidate)) {
        return false;
      }

      const words = [
        candidate.getAttribute("aria-label"),
        candidate.getAttribute("title"),
        classOf(candidate),
        candidate.childElementCount === 0 ? cleanText(candidate.textContent) : "",
      ].join(" ");

      return pattern.test(words.trim());
    }) ?? null
  );
}

function dayLabel(calendar: Calendar, day: number, inMonth: boolean): string {
  if (!inMonth) {
    return "other-month";
  }

  if (calendar.month === null || calendar.year === null) {
    return "";
  }

  return `date="${day} ${capitalize(monthNames[calendar.month] ?? "")} ${calendar.year}"`;
}

function validDate(year: number, month: number, day: number): CalendarDate | null {
  const date = new Date(year, month, day);

  return date.getMonth() === month && date.getDate() === day ? { year, month, day } : null;
}

function isoDate(date: CalendarDate): string {
  const month = String(date.month + 1).padStart(2, "0");
  const day = String(date.day).padStart(2, "0");

  return `${date.year}-${month}-${day}`;
}

function monthIndex(text: string): number {
  return monthNames.indexOf(text.slice(0, 3).toLowerCase());
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function classOf(element: Element): string {
  const value = element.getAttribute("class");

  return value ?? "";
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
