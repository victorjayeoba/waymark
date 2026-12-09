import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cursorPosition, moveCursor, overlayLabel, setOverlay } from "../src/lib/dom/overlay";
import { buildSnapshot } from "../src/lib/dom/page";

const noop = () => undefined;

beforeAll(() => {
  Element.prototype.checkVisibility = () => true;
  Element.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 10, top: 10, left: 0, right: 100, bottom: 30, width: 100, height: 20 }) as DOMRect;
});

afterEach(() => {
  setOverlay("hidden", noop);
  document.body.innerHTML = "";
});

describe("overlay", () => {
  it("shows, switches to waiting and hides", () => {
    setOverlay("working", noop);
    expect(document.querySelector("waymark-overlay")).not.toBeNull();
    expect(overlayLabel()).toBe("Waymark is working");

    setOverlay("waiting", noop);
    expect(overlayLabel()).toBe("Waiting for you");

    setOverlay("hidden", noop);
    expect(document.querySelector("waymark-overlay")).toBeNull();
  });

  it("hides for a screenshot and comes back", () => {
    setOverlay("working", noop);
    const host = document.querySelector("waymark-overlay") as HTMLElement;

    setOverlay("capture", noop);
    expect(host.style.visibility).toBe("hidden");

    setOverlay("restore", noop);
    expect(host.style.visibility).toBe("");
  });

  it("moves the cursor to the click point and shows the overlay if needed", async () => {
    vi.useFakeTimers();
    const moved = moveCursor(120, 80, noop);

    await vi.runAllTimersAsync();
    await moved;
    vi.useRealTimers();

    expect(document.querySelector("waymark-overlay")).not.toBeNull();
    expect(cursorPosition()).toEqual({ x: 120, y: 80 });
  });

  it("stays out of the page summary", () => {
    document.body.innerHTML = `<button>Buy now</button>`;
    setOverlay("working", noop);

    const lines = buildSnapshot(document).snapshot.elements;

    expect(lines.some((line) => line.includes("Buy now"))).toBe(true);
    expect(lines.some((line) => line.includes("Stop"))).toBe(false);
  });
});
