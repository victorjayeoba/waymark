import { describe, expect, it } from "vitest";
import {
  blankValueIn,
  blanksPickedOnPage,
  buildRoute,
  fillCheck,
  fillKnownBlanks,
  fillStep,
  isStartPage,
  missingBlanks,
  repairedStep,
  startPageOf,
  templateText,
} from "../src/lib/memory/route-builder";
import type { RecordedStep } from "../src/lib/memory/route-builder";
import type { RouteStep } from "../src/lib/types";

const now = 1_700_000_000_000;

function build(task: string, steps: RecordedStep[]) {
  return buildRoute({
    id: "r1",
    task,
    domain: "shop.example",
    steps,
    check: { kind: "text_present", text: "Added to cart" },
    now,
  });
}

describe("buildRoute", () => {
  it("turns request values into blanks and never stores them", () => {
    const route = build("Find a red dress and add size M to my cart", [
      {
        action: { kind: "type", index: 0, text: "red dress", blank: "item" },
        fingerprint: { role: "searchbox", name: "Search", tag: "input" },
        risk: "safe",
      },
      { action: { kind: "press", key: "Enter" }, risk: "safe" },
      {
        action: { kind: "click", index: 4, blank: "size", value: "M" },
        fingerprint: {
          role: "radio",
          name: "M",
          tag: "input",
          attrs: { id: "size-m", testid: "size-option" },
          css: "fieldset > label:nth-of-type(2) > input",
          near: "Size",
        },
        risk: "safe",
      },
    ]);

    expect(route?.description).toBe("Find a {item} and add size {size} to my cart");
    expect(route?.blanks).toEqual(["item", "size"]);
    expect(route?.steps[0]?.action).toEqual({ kind: "type", index: 0, text: "{item}" });
    expect(route?.steps[2]?.fingerprint).toEqual({
      role: "radio",
      name: "{size}",
      tag: "input",
      text: undefined,
      attrs: { id: "size-{size}" },
      near: "Size",
    });
    expect(JSON.stringify(route)).not.toMatch(/red dress/i);
  });

  it("stores no value and no blank for a password field, so the route can be replayed safely", () => {
    const route = build("Sign in to the shop", [
      {
        action: { kind: "type", index: 0, text: "me@shop.example", blank: "email" },
        fingerprint: { role: "textbox", name: "Email", tag: "input" },
        risk: "safe",
      },
      {
        action: { kind: "type", index: 1, text: "hunter2secret" },
        fingerprint: { role: "textbox", name: "Password", tag: "input" },
        risk: "safe",
        secret: "password",
      },
      {
        action: { kind: "click", index: 2 },
        fingerprint: { role: "button", name: "Sign in", tag: "button" },
        risk: "reversible",
      },
    ]);

    expect(route?.blanks).toEqual(["email"]);
    expect(route?.steps[1]?.action).toEqual({ kind: "type", index: 1, text: "" });
    expect(JSON.stringify(route)).not.toContain("hunter2secret");
  });

  it("gives unnamed typed text its own blank instead of storing it", () => {
    const route = build("Message the seller", [
      {
        action: { kind: "type", index: 2, text: "Is this still available?" },
        fingerprint: { role: "textbox", name: "Message", tag: "textarea" },
        risk: "safe",
      },
    ]);

    expect(route?.blanks).toEqual(["text1"]);
    expect(JSON.stringify(route)).not.toContain("still available");
  });

  it("refuses to build a route with a step that has no saved element", () => {
    expect(build("Click it", [{ action: { kind: "click", index: 3 }, risk: "safe" }])).toBeNull();
    expect(build("Nothing", [])).toBeNull();
  });
});

describe("buildRoute with rows and dates", () => {
  it("keeps a row only as the blank it was picked by, never the row's text", () => {
    const route = build("Book the 07:00 flight on 2026-12-20", [
      {
        action: { kind: "pick_date", index: 0, date: "2026-12-20", blank: "date" },
        fingerprint: { role: "textbox", name: "Departure date", tag: "input" },
        risk: "safe",
      },
      {
        action: { kind: "click", index: 1, blank: "departure-time", value: "07:00" },
        fingerprint: {
          role: "link",
          name: "From ₦ 116,400.00",
          tag: "a",
          row: "07:00 Lagos (LOS) P4-7124",
        },
        risk: "safe",
      },
      {
        action: { kind: "click", index: 2 },
        fingerprint: { role: "link", name: "Edit", tag: "a", row: "Ada Okafor" },
        risk: "safe",
      },
    ]);

    expect(route?.blanks).toEqual(["date", "departure-time"]);
    expect(route?.steps[0]?.action).toEqual({ kind: "pick_date", index: 0, date: "{date}" });
    expect(route?.steps[1]?.fingerprint?.row).toBe("{departure-time}");
    expect(route?.steps[2]?.fingerprint?.row).toBeUndefined();
    expect(JSON.stringify(route)).not.toMatch(/P4-7124|Ada Okafor|2026-12-20/);
  });
});

describe("templateText", () => {
  it("only replaces whole values, not letters inside words", () => {
    expect(templateText("Add size M to my cart", { size: "M" })).toBe("Add size {size} to my cart");
    expect(templateText("Buy blue jeans in blue", { item: "blue jeans", color: "blue" })).toBe(
      "Buy {item} in {color}",
    );
  });
});

describe("fillStep and fillCheck", () => {
  it("fills new values into actions and fingerprints", () => {
    const filled = fillStep(
      {
        action: { kind: "click", index: 0 },
        fingerprint: { role: "radio", name: "{size}", tag: "input", attrs: { id: "size-{size}" } },
        risk: "safe",
      },
      { size: "L" },
    );

    expect(filled.ok && filled.data.fingerprint).toMatchObject({
      name: "L",
      attrs: { id: "size-L" },
    });
    expect(fillCheck({ kind: "text_present", text: "Added {item}" }, { item: "jeans" })).toEqual({
      ok: true,
      data: { kind: "text_present", text: "Added jeans" },
    });
  });

  it("fails when a value is missing", () => {
    const filled = fillStep(
      { action: { kind: "type", index: 0, text: "{item}" }, risk: "safe" },
      {},
    );

    expect(filled).toEqual({ ok: false, error: "No value for {item}." });
  });
});

describe("repairedStep", () => {
  const cartStep: RouteStep = {
    action: { kind: "click", index: 0 },
    fingerprint: { role: "button", name: "Add to bag", tag: "button" },
    risk: "reversible",
  };
  const sizeStep: RouteStep = {
    action: { kind: "click", index: 0 },
    fingerprint: { role: "radio", name: "Size {size}", tag: "button" },
    risk: "safe",
  };

  it("swaps in the new element for a step without blanks", () => {
    const fingerprint = { role: "button", name: "Add to cart", tag: "button" };

    expect(repairedStep(cartStep, fingerprint, {})).toEqual({ ...cartStep, fingerprint });
  });

  it("turns the request value back into a blank so it is never stored", () => {
    const repaired = repairedStep(
      sizeStep,
      { role: "radio", name: "M", tag: "button" },
      {
        size: "M",
      },
    );

    expect(repaired?.fingerprint).toEqual({ role: "radio", name: "{size}", tag: "button" });
  });

  it("refuses to save a repair whose element doesn't carry the value", () => {
    const fingerprint = { role: "radio", name: "Medium", tag: "button" };

    expect(repairedStep(sizeStep, fingerprint, { size: "M" })).toBeNull();
    expect(repairedStep(sizeStep, fingerprint, {})).toBeNull();
  });
});

describe("buildRoute after a broken replay", () => {
  const typedItem: RouteStep = {
    action: { kind: "type", index: 0, text: "{item}" },
    fingerprint: { role: "searchbox", name: "Search", tag: "input" },
    risk: "safe",
  };

  it("keeps the replayed steps first, with their blanks", () => {
    const route = buildRoute({
      id: "r1",
      task: "Find a red dress in size M",
      domain: "shop.example",
      replayed: [typedItem],
      values: { item: "red dress", size: "M" },
      steps: [
        {
          action: { kind: "click", index: 4, blank: "size", value: "M" },
          fingerprint: { role: "radio", name: "M", tag: "button" },
          risk: "safe",
        },
      ],
      check: { kind: "text_present", text: "Added to cart" },
      now,
    });

    expect(route?.description).toBe("Find a {item} in size {size}");
    expect(route?.blanks).toEqual(["item", "size"]);
    expect(route?.steps.map((step) => step.fingerprint?.name)).toEqual(["Search", "{size}"]);
    expect(JSON.stringify(route)).not.toContain("red dress");
  });

  it("does not reuse a replayed blank name for new unnamed text", () => {
    const route = buildRoute({
      id: "r1",
      task: "Write hello then world",
      domain: "shop.example",
      replayed: [{ ...typedItem, action: { kind: "type", index: 0, text: "{text1}" } }],
      values: { text1: "hello" },
      steps: [
        {
          action: { kind: "type", index: 1, text: "world" },
          fingerprint: { role: "textbox", name: "Note", tag: "input" },
          risk: "safe",
        },
      ],
      check: { kind: "text_present", text: "Saved" },
      now,
    });

    expect(route?.blanks).toEqual(["text1", "text2"]);
    expect(route?.description).toBe("Write {text1} then {text2}");
  });
});

describe("startPageOf", () => {
  const values = { item: "red dress", size: "M" };

  it("keeps the page address without the query or hash", () => {
    expect(startPageOf("https://shop.example/women/dresses?q=red+dress#top", values)).toBe(
      "https://shop.example/women/dresses",
    );
  });

  it("stores no start page when its address carries a request value", () => {
    expect(startPageOf("https://shop.example/products/red-dress", values)).toBeUndefined();
    expect(startPageOf("https://shop.example/products/Red%20Dress", values)).toBeUndefined();
    expect(startPageOf("https://shop.example/size/m", values)).toBeUndefined();
  });

  it("only keeps normal web pages", () => {
    expect(startPageOf("chrome://settings", values)).toBeUndefined();
    expect(startPageOf("not a url", values)).toBeUndefined();
  });
});

describe("isStartPage", () => {
  it("ignores the query, the hash and a trailing slash", () => {
    expect(
      isStartPage("https://shop.example/women/?sort=new#top", "https://shop.example/women"),
    ).toBe(true);
    expect(isStartPage("https://shop.example/men", "https://shop.example/women")).toBe(false);
  });
});

describe("missing blanks", () => {
  const sizeStep: RouteStep = {
    action: { kind: "click", index: 0 },
    fingerprint: { role: "radio", name: "Size {size}", tag: "input" },
    risk: "safe",
  };
  const searchStep: RouteStep = {
    action: { kind: "type", index: 0, text: "{item}" },
    fingerprint: { role: "textbox", name: "Search", tag: "input" },
    risk: "safe",
  };

  it("lists the blanks a step needs that have no value yet", () => {
    expect(missingBlanks(sizeStep, {})).toEqual(["size"]);
    expect(missingBlanks(sizeStep, { size: "M" })).toEqual([]);
  });

  it("knows which blanks are chosen on the page and which are typed", () => {
    const productStep: RouteStep = {
      action: { kind: "click", index: 0 },
      fingerprint: { role: "button", name: "{item}", tag: "button" },
      risk: "safe",
    };

    expect(blanksPickedOnPage([sizeStep, searchStep])).toEqual(new Set(["size"]));
    expect(blanksPickedOnPage([searchStep, productStep, sizeStep])).toEqual(new Set(["size"]));
  });

  it("reads a blank's value back out of a page option", () => {
    expect(blankValueIn("Size {size}", "Size L", "size")).toBe("L");
    expect(blankValueIn("{size}", "XL", "size")).toBe("XL");
    expect(blankValueIn("{item} in {size}", "Red dress in M", "size")).toBe("M");
    expect(blankValueIn("Size {size}", "Colour red", "size")).toBeNull();
  });
});

describe("URL done checks", () => {
  const repoName: RecordedStep = {
    action: { kind: "type", index: 0, text: "waymark-test" },
    fingerprint: { role: "textbox", name: "Repository name", tag: "input" },
    risk: "safe",
  };
  const route = (pattern: string, steps: RecordedStep[] = [repoName]) =>
    buildRoute({
      id: "r1",
      task: "Create a private repository called waymark-test",
      domain: "github.com",
      steps,
      check: { kind: "url_matches", pattern },
      now,
    });

  it("turns typed values in a URL check into blanks so they are never stored", () => {
    const saved = route("/victorjayeoba/waymark-test");

    expect(saved?.done).toEqual({ kind: "url_matches", pattern: "/victorjayeoba/{text1}" });
    expect(JSON.stringify(saved)).not.toContain("waymark-test");
  });

  it("recognises the forms a value takes in a URL", () => {
    const search: RecordedStep = {
      action: { kind: "type", index: 0, text: "red dress", blank: "item" },
      fingerprint: { role: "searchbox", name: "Search", tag: "input" },
      risk: "safe",
    };

    expect(route("q=red%20dress", [search])?.done).toMatchObject({ pattern: "q={item}" });
    expect(route("q=red\\+dress", [search])?.done).toMatchObject({ pattern: "q={item}" });
    expect(route("/products/red-dress", [search])?.done).toMatchObject({
      pattern: "/products/{item}",
    });
  });

  it("does not save a route whose URL check would still hold a value", () => {
    const search: RecordedStep = {
      action: { kind: "type", index: 0, text: "red dress", blank: "item" },
      fingerprint: { role: "searchbox", name: "Search", tag: "input" },
      risk: "safe",
    };

    expect(route("/red/dress", [search])).toBeNull();
  });

  it("fills a URL check with any form of the new value, matched literally", () => {
    const filled = fillCheck(
      { kind: "url_matches", pattern: "/victorjayeoba/{text1}$" },
      {
        text1: "my.repo",
      },
    );
    const pattern = filled.ok && filled.data.kind === "url_matches" ? filled.data.pattern : "";

    expect(new RegExp(pattern, "i").test("https://github.com/victorjayeoba/my.repo")).toBe(true);
    expect(new RegExp(pattern, "i").test("https://github.com/victorjayeoba/myXrepo")).toBe(false);
  });
});

describe("fillKnownBlanks", () => {
  it("fills the blanks it has values for and leaves the rest", () => {
    expect(
      fillKnownBlanks("Search for a {item} and add size {size} to my cart", { item: "red dress" }),
    ).toBe("Search for a red dress and add size {size} to my cart");
  });
});
