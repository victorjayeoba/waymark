import { beforeAll, describe, expect, it } from "vitest";
import { findListOption } from "../src/lib/dom/act";
import { remember } from "../src/lib/dom/elements";
import { changedSinceWatch, watchChanges } from "../src/lib/dom/watch";

beforeAll(() => {
  Element.prototype.checkVisibility = () => true;
  Element.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 10, top: 10, left: 0, right: 100, bottom: 30, width: 100, height: 20 }) as DOMRect;
});

function rememberFirst(selector: string): number {
  const element = document.querySelector(selector);

  if (!element) {
    throw new Error(`No ${selector} in the fixture`);
  }

  return remember(element);
}

describe("findListOption", () => {
  it("finds options outside an empty list the combobox points to", async () => {
    document.body.innerHTML = `
      <div role="combobox" aria-controls="empty">Round trip</div><span role="listbox" id="empty"></span>
      <ul><li role="option">Round trip</li><li role="option">One way</li></ul>`;

    const found = await findListOption(rememberFirst("[role=combobox]"), "One way", 0);

    expect(found.ok && found.data.text).toBe("One way");
  });
});

describe("click check", () => {
  it("only allows a second click on things that are harmless to choose twice", () => {
    document.body.innerHTML = `<div role="grid"><div role="gridcell"><div role="button">20</div></div></div>
      <form><button>Pay</button></form>`;

    expect(watchChanges(rememberFirst("[role=button]"))).toBe(true);
    expect(watchChanges(rememberFirst("form button"))).toBe(false);
  });

  it("tells a click that changed the page from one that changed nothing", async () => {
    document.body.innerHTML = `<div role="gridcell" aria-selected="false">20</div>`;
    const index = rememberFirst("[role=gridcell]");

    watchChanges(index);
    expect(await changedSinceWatch()).toBe(false);

    watchChanges(index);
    document.querySelector("[role=gridcell]")?.setAttribute("aria-selected", "true");
    expect(await changedSinceWatch()).toBe(true);
  });
});
