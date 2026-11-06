import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { nameOf } from "../src/lib/dom/page";
import { blockingCloseControl, isCloseControl } from "../src/lib/dom/popups";

function button(name: string): Element {
  const found = Array.from(document.querySelectorAll("button")).find(
    (candidate) => candidate.textContent?.trim() === name,
  );

  if (!found) {
    throw new Error(`No button named ${name}`);
  }

  return found;
}

beforeAll(() => {
  Element.prototype.checkVisibility = function checkVisibility() {
    const style = getComputedStyle(this);

    return style.display !== "none" && style.visibility !== "hidden";
  };

  Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return {
      x: 0,
      y: 10,
      top: 10,
      left: 0,
      right: 100,
      bottom: 30,
      width: 100,
      height: 20,
      toJSON: () => ({}),
    } as DOMRect;
  };
});

beforeEach(() => {
  document.body.innerHTML = `
    <main>
      <button>Add to cart</button>
      <button>Close</button>
    </main>
    <div id="cookie-banner">
      <p>We use cookies</p>
      <button>Reject all</button>
      <button>Accept all</button>
    </div>
    <div role="dialog" aria-label="Newsletter">
      <p>Get 10% off</p>
      <button>Subscribe</button>
      <button>No thanks</button>
    </div>
  `;
});

describe("isCloseControl", () => {
  it("recognises buttons that close a popup or a cookie banner", () => {
    expect(isCloseControl(button("Accept all"))).toBe(true);
    expect(isCloseControl(button("Reject all"))).toBe(true);
    expect(isCloseControl(button("No thanks"))).toBe(true);
  });

  it("never treats a task button or a risky popup button as a close", () => {
    expect(isCloseControl(button("Add to cart"))).toBe(false);
    expect(isCloseControl(button("Subscribe"))).toBe(false);
    expect(isCloseControl(button("Close"))).toBe(false);
  });
});

describe("blockingCloseControl", () => {
  it("accepts a cookie banner that is in the way, by default", () => {
    const hit = document.querySelector("#cookie-banner p");
    const control = blockingCloseControl(hit, document);

    expect(control && nameOf(control)).toBe("Accept all");
  });

  it("finds the close button of an open dialog even when the hit is its backdrop", () => {
    const control = blockingCloseControl(document.querySelector("main"), document);

    expect(control && nameOf(control)).toBe("No thanks");
  });
});
