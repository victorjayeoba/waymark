import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  cursorPosition,
  glideMilliseconds,
  moveCursor,
  overlayLabel,
  placeCursor,
  setOverlay,
} from "../src/lib/dom/overlay";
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
    expect(host.style.display).toBe("none");

    setOverlay("restore", noop);
    expect(host.style.display).toBe("");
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

  it("doesn't wait for a glide that Chrome paused because the tab was hidden", async () => {
    Element.prototype.animate = () => ({ finished: new Promise(() => undefined) }) as never;
    vi.useFakeTimers();

    const moved = moveCursor(120, 80, noop).then(() => "moved");

    await vi.advanceTimersByTimeAsync(1000);
    expect(await Promise.race([moved, Promise.resolve("stuck")])).toBe("moved");

    vi.useRealTimers();
    Reflect.deleteProperty(Element.prototype, "animate");
  });

  it("takes longer for longer moves, within limits", () => {
    const origin = { x: 0, y: 0 };

    expect(glideMilliseconds(origin, { x: 10, y: 0 })).toBe(200);
    expect(glideMilliseconds(origin, { x: 500, y: 0 })).toBe(300);
    expect(glideMilliseconds(origin, { x: 3000, y: 0 })).toBe(600);
  });

  it("puts the cursor back where it was after a page change", () => {
    setOverlay("working", noop);
    placeCursor(300, 200);

    expect(cursorPosition()).toEqual({ x: 300, y: 200 });
  });

  it("stays out of the page summary", () => {
    document.body.innerHTML = `<button>Buy now</button>`;
    setOverlay("working", noop);

    const lines = buildSnapshot(document).snapshot.elements;

    expect(lines.some((line) => line.includes("Buy now"))).toBe(true);
    expect(lines.some((line) => line.includes("Stop"))).toBe(false);
  });
});
