import { describe, expect, it } from "vitest";
import { keepInTab } from "../src/lib/dom/same-tab";

function targetAfter(html: string, hit: string, opener: string): string | null | undefined {
  document.body.innerHTML = html;
  keepInTab(document.querySelector(hit));

  return document.querySelector(opener)?.getAttribute("target");
}

describe("keepInTab", () => {
  it("opens new-tab links and forms in the task's tab", () => {
    expect(targetAfter(`<a target="_blank" href="/x"><b>Go</b></a>`, "b", "a")).toBe("_self");
    expect(targetAfter(`<a target="results" href="/x">Go</a>`, "a", "a")).toBe("_self");
    expect(targetAfter(`<form target="_blank"><button>Go</button></form>`, "button", "form")).toBe(
      "_self",
    );
  });

  it("leaves links alone that fill a frame on the page", () => {
    const html = `<a target="preview" href="/x">Go</a><iframe name="preview"></iframe>`;

    expect(targetAfter(html, "a", "a")).toBe("preview");
  });
});
