import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildSnapshot, formatSnapshot } from "../src/lib/dom/page";

function loadFixture(name: string, title: string) {
  document.title = title;
  document.body.innerHTML = readFileSync(join(__dirname, "fixtures", `${name}.html`), "utf8");
}

function snapshotLines(name: string, title = name): string[] {
  loadFixture(name, title);

  return buildSnapshot(document).snapshot.elements;
}

function findLine(lines: string[], fragment: string): string {
  const line = lines.find((candidate) => candidate.includes(fragment));

  if (!line) {
    throw new Error(`No line contains ${fragment}\n${lines.join("\n")}`);
  }

  return line;
}

beforeAll(() => {
  Element.prototype.checkVisibility = function checkVisibility() {
    const style = getComputedStyle(this);

    return style.display !== "none" && style.visibility !== "hidden";
  };

  Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    const top = this.hasAttribute("data-offscreen") ? 5000 : 10;

    return {
      x: 0,
      y: top,
      top,
      left: 0,
      right: 100,
      bottom: top + 20,
      width: 100,
      height: 20,
      toJSON: () => ({}),
    } as DOMRect;
  };
});

describe("buildSnapshot on a product page", () => {
  it("lists the key shopping controls with roles, names and state", () => {
    const lines = snapshotLines("store");

    expect(findLine(lines, '"Add to cart"')).toMatch(/button "Add to cart"$/);
    expect(findLine(lines, '"Wishlist"')).toMatch(/button "Wishlist"/);
    expect(findLine(lines, '"Quantity"')).toContain('combobox "Quantity" value="2"');
    expect(findLine(lines, '"Quantity"')).toContain('options="1 | 2 | 3"');
    expect(findLine(lines, '"M"')).toBe(findLine(lines, 'radio "M"'));
    expect(findLine(lines, 'radio "M"')).toContain('checked=true group="Size"');
    expect(findLine(lines, 'radio "Black"')).toContain('checked=true group="Color"');
    expect(findLine(lines, '"Notify me"')).toContain("disabled");
    expect(findLine(lines, '"Search products"')).toContain("searchbox");
  });

  it("skips hidden, aria-hidden and nested elements", () => {
    const text = snapshotLines("store").join("\n");

    expect(text).not.toContain("Hidden promo");
    expect(text).not.toContain("Decorative");
    expect(text).not.toContain("Checkout now");
    expect(text).toContain('link "Read reviews"');
    expect(text).not.toContain('button "Read reviews"');
  });

  it("shows only the path of links and drops query strings", () => {
    const lines = snapshotLines("store");

    expect(findLine(lines, '"Women"')).toContain('href="/women"');
    expect(findLine(lines, '"Returns"')).toContain('href="help.example/returns"');
    expect(lines.join("\n")).not.toContain("session=abc123");
  });

  it("puts elements outside the viewport last", () => {
    const lines = snapshotLines("store");

    expect(lines.at(-1)).toContain('link "Careers"');
  });

  it("numbers lines in order and returns the matching elements", () => {
    loadFixture("store", "Linen shirt");
    const { snapshot, elements } = buildSnapshot(document);

    snapshot.elements.forEach((line, index) => {
      expect(line.startsWith(`[${index}] `)).toBe(true);
    });

    const addToCart = snapshot.elements.findIndex((line) => line.includes('"Add to cart"'));

    expect(elements[addToCart]?.textContent).toBe("Add to cart");
  });
});

describe("buildSnapshot on a settings page", () => {
  it("never includes values the user typed", () => {
    const text = snapshotLines("settings").join("\n");

    expect(text).not.toContain("me@example.com");
    expect(text).not.toContain("hunter2-secret");
    expect(text).not.toContain("secret diary");
  });

  it("names form fields from their labels and marks them filled or empty", () => {
    const lines = snapshotLines("settings");

    expect(findLine(lines, '"Email address"')).toContain("type=email filled");
    expect(findLine(lines, '"Password"')).toContain("type=password filled");
    expect(findLine(lines, '"Bio"')).toContain("filled");
    expect(findLine(lines, '"Phone number"')).toContain("type=tel empty");
  });

  it("reports checkbox, switch, tab and submit state", () => {
    const lines = snapshotLines("settings");

    expect(findLine(lines, '"Dark mode"')).toContain("checkbox");
    expect(findLine(lines, '"Dark mode"')).toContain("checked=true");
    expect(findLine(lines, '"Promotional emails"')).toContain("switch");
    expect(findLine(lines, '"Promotional emails"')).toContain("checked=false");
    expect(findLine(lines, '"Profile"')).toContain('selected=true group="Sections"');
    expect(findLine(lines, '"Save changes"')).toContain("button");
  });
});

describe("buildSnapshot on search results", () => {
  it("names image links by alt text and marks the current page", () => {
    const lines = snapshotLines("search");

    expect(findLine(lines, '"Linen trousers"')).toContain('href="/products/linen-trousers"');
    expect(findLine(lines, 'link "1"')).toContain("current");
    expect(findLine(lines, '"Next page"')).toContain("link");
    expect(findLine(lines, 'searchbox "Search"')).toContain("filled");
    expect(findLine(lines, 'searchbox "Search"')).not.toContain("linen shirt");
  });

  it("collects headings", () => {
    loadFixture("search", "Search");

    expect(buildSnapshot(document).snapshot.headings).toEqual(["Search results", "12 results"]);
  });
});

describe("generic clickable wrappers", () => {
  it("lists the real controls inside a clickable box instead of the box", () => {
    document.title = "Repo";
    document.body.innerHTML = `
      <div tabindex="0">
        <strong>waymark</strong><span>Private</span>
        <button>Watch</button>
        <button>Fork</button>
      </div>
      <div tabindex="0">Plain clickable card</div>
    `;

    const text = buildSnapshot(document).snapshot.elements.join(" | ");

    expect(text).toContain('button "Watch"');
    expect(text).toContain('button "Fork"');
    expect(text).toContain('clickable "Plain clickable card"');
    expect(text).not.toContain("waymark");
  });
});

describe("snapshot limits", () => {
  it("caps the list at 150 elements and counts the rest", () => {
    document.title = "Many buttons";
    document.body.innerHTML = Array.from(
      { length: 400 },
      (_, index) => `<button>Item ${index}</button>`,
    ).join("");

    const { snapshot, elements } = buildSnapshot(document);

    expect(snapshot.elements).toHaveLength(150);
    expect(elements).toHaveLength(150);
    expect(snapshot.omitted).toBe(250);
    expect(formatSnapshot(snapshot)).toContain("(250 more elements not shown)");
  });
});

describe("error and status messages", () => {
  it("puts a field's error on its line and lists visible alerts", () => {
    document.body.innerHTML = `
      <label for="name">Repository name</label>
      <input id="name" aria-invalid="true" aria-describedby="name-error" />
      <span id="name-error">mio already exists in this account</span>
      <div role="alert">Repository creation failed.</div>
      <div role="status" hidden>Saved</div>
      <div aria-live="polite"></div>
    `;

    const { snapshot } = buildSnapshot(document);

    expect(snapshot.elements[0]).toContain('invalid="mio already exists in this account"');
    expect(snapshot.messages).toEqual(["Repository creation failed."]);
    expect(formatSnapshot(snapshot)).toContain("Messages:\n  Repository creation failed.");
  });

  it("marks an invalid field without a message as invalid", () => {
    document.body.innerHTML = `<input aria-label="Email" aria-invalid="true" />`;

    expect(buildSnapshot(document).snapshot.elements[0]).toMatch(/ invalid$/);
  });
});
