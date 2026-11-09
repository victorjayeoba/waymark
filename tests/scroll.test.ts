import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollPage } from "../src/lib/dom/act";

type Layout = { scrollHeight: number; clientHeight: number; scrollTop?: number };

function setLayout(element: Element, layout: Layout) {
  Object.defineProperty(element, "scrollHeight", {
    configurable: true,
    value: layout.scrollHeight,
  });
  Object.defineProperty(element, "clientHeight", {
    configurable: true,
    value: layout.clientHeight,
  });
  Object.defineProperty(element, "scrollTop", { configurable: true, value: layout.scrollTop ?? 0 });
}

function byId(id: string): HTMLElement {
  const found = document.getElementById(id);

  if (!found) {
    throw new Error(`No #${id} in the fixture`);
  }

  return found;
}

function setup(html: string, centreId: string) {
  document.body.innerHTML = html;
  setLayout(document.documentElement, { scrollHeight: 600, clientHeight: 600 });
  vi.spyOn(document, "elementFromPoint").mockReturnValue(byId(centreId));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("scrollPage", () => {
  it("scrolls the inner box under the centre of the view when the page itself can't scroll", () => {
    setup('<div id="crane" style="overflow-y: auto"><p id="flight">06:30</p></div>', "flight");
    const crane = byId("crane");
    setLayout(crane, { scrollHeight: 2000, clientHeight: 500 });
    const scrollBy = vi.spyOn(crane, "scrollBy").mockImplementation(() => undefined);

    expect(scrollPage("down")).toEqual({ ok: true, data: { label: "Scrolled down" } });
    expect(scrollBy).toHaveBeenCalledWith({ top: 400 });
  });

  it("scrolls the page when the page can scroll", () => {
    setup('<p id="text">Hello</p>', "text");
    setLayout(document.documentElement, { scrollHeight: 3000, clientHeight: 600 });
    const scrollBy = vi
      .spyOn(document.documentElement, "scrollBy")
      .mockImplementation(() => undefined);

    expect(scrollPage("down")).toEqual({ ok: true, data: { label: "Scrolled down" } });
    expect(scrollBy).toHaveBeenCalledWith({ top: 480 });
  });

  it("skips a box that is already at the end and scrolls the one around it", () => {
    setup(
      '<div id="outer" style="overflow-y: scroll"><div id="inner" style="overflow-y: auto"><p id="row">Row</p></div></div>',
      "row",
    );
    setLayout(byId("inner"), { scrollHeight: 800, clientHeight: 400, scrollTop: 400 });
    setLayout(byId("outer"), { scrollHeight: 1500, clientHeight: 500, scrollTop: 300 });
    const innerScroll = vi.spyOn(byId("inner"), "scrollBy").mockImplementation(() => undefined);
    const outerScroll = vi.spyOn(byId("outer"), "scrollBy").mockImplementation(() => undefined);

    expect(scrollPage("up")).toEqual({ ok: true, data: { label: "Scrolled up" } });
    expect(innerScroll).toHaveBeenCalledWith({ top: -320 });
    expect(outerScroll).not.toHaveBeenCalled();

    expect(scrollPage("down")).toEqual({ ok: true, data: { label: "Scrolled down" } });
    expect(outerScroll).toHaveBeenCalledWith({ top: 400 });
  });

  it("ignores boxes that hide their overflow", () => {
    setup('<div id="clip" style="overflow: hidden"><p id="text">Hi</p></div>', "text");
    setLayout(byId("clip"), { scrollHeight: 2000, clientHeight: 500 });

    expect(scrollPage("down")).toEqual({
      ok: true,
      data: { label: "Nothing scrolled: already at the bottom" },
    });
  });

  it("says so when nothing can scroll instead of claiming it scrolled", () => {
    setup('<p id="text">Short page</p>', "text");

    expect(scrollPage("up")).toEqual({
      ok: true,
      data: { label: "Nothing scrolled: already at the top" },
    });
  });
});
