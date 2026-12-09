import { beforeAll, describe, expect, it } from "vitest";
import { dateShownIn, parseDate } from "../src/lib/dom/calendar";
import { remember } from "../src/lib/dom/elements";

const today = new Date(2026, 10, 9);

describe("parseDate", () => {
  it("reads ISO dates and dates written in words", () => {
    expect(parseDate("2026-12-20", today)).toEqual({ year: 2026, month: 11, day: 20 });
    expect(parseDate("20 Dec 2026", today)).toEqual({ year: 2026, month: 11, day: 20 });
    expect(parseDate("March 14th, 1994", today)).toEqual({ year: 1994, month: 2, day: 14 });
  });

  it("uses the next time a date without a year comes round", () => {
    expect(parseDate("December 20", today)).toEqual({ year: 2026, month: 11, day: 20 });
    expect(parseDate("March 3", today)).toEqual({ year: 2027, month: 2, day: 3 });
  });

  it("rejects dates it can't read or that don't exist", () => {
    expect(parseDate("next Friday", today)).toBeNull();
    expect(parseDate("2026-02-30", today)).toBeNull();
    expect(parseDate("20/12/2026", today)).toBeNull();
  });
});

describe("dateShownIn", () => {
  beforeAll(() => {
    Element.prototype.checkVisibility = () => true;
    Element.prototype.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 10,
        top: 10,
        left: 0,
        right: 100,
        bottom: 30,
        width: 100,
        height: 20,
      }) as DOMRect;
  });

  it("accepts a field that leaves the year out", () => {
    document.body.innerHTML = `<input value="Wed, Jan 20"><input value="Wed, Jan 20, 2026">`;
    const [yearless, wrongYear] = Array.from(document.querySelectorAll("input"));

    expect(dateShownIn(remember(yearless as Element), "2027-01-20")).toBe(true);
    expect(dateShownIn(remember(wrongYear as Element), "2027-01-20")).toBe(false);
  });

  it("reads the copy of the field inside the calendar popup", () => {
    document.body.innerHTML = `<input aria-label="Departure" value=""><div><input aria-label="Departure" value="Wed, Jan 20"></div>`;
    const [main] = Array.from(document.querySelectorAll("input"));

    expect(dateShownIn(remember(main as Element), "2027-01-20")).toBe(true);
  });
});
