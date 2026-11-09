import { describe, expect, it } from "vitest";
import { parseDate } from "../src/lib/dom/calendar";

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
