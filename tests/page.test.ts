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
    const top = this.hasAttribute("data-offscreen")
      ? 5000
      : Number(this.getAttribute("data-top") ?? 10);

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

  it("keeps page order and marks elements outside the view", () => {
    const lines = snapshotLines("store");

    expect(lines.at(-1)).toContain('link "Careers"');
    expect(lines.at(-1)).toContain("below");
    expect(findLine(lines, '"Add to cart"')).not.toContain("below");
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

describe("fields labelled by text above them", () => {
  it("names fields by the label shown before them and marks starred ones required", () => {
    document.title = "Passenger";
    document.body.innerHTML = `
      <div class="row">
        <div class="col"><div class="label">First Name<span>*</span></div>
          <div class="wrap"><input data-top="40" placeholder="Enter"></div></div>
        <div class="col"><div class="label">Middle Name</div>
          <div class="wrap"><input data-top="80" placeholder="Enter"></div></div>
        <div class="col"><span>Date of Birth*</span>
          <input data-top="120" placeholder="DD/MMM/YYYY" readonly><i class="calendar"></i></div>
      </div>
      <div><label for="email">Email</label><input id="email" data-top="160" placeholder="Enter"></div>
    `;

    const lines = buildSnapshot(document).snapshot.elements;

    expect(findLine(lines, '"First Name"')).toBe(
      '[0] textbox "First Name" placeholder="Enter" empty required',
    );
    expect(findLine(lines, '"Middle Name"')).toBe(
      '[1] textbox "Middle Name" placeholder="Enter" empty',
    );
    expect(findLine(lines, '"Date of Birth"')).toContain("required");
    expect(findLine(lines, '"Email"')).toContain('textbox "Email"');
  });

  it("adds the label to a custom dropdown named by the value it shows", () => {
    document.title = "Form";
    document.body.innerHTML = `
      <div><div>Gender*</div><div role="combobox" data-top="40">Male</div></div>
    `;

    expect(buildSnapshot(document).snapshot.elements[0]).toBe(
      '[0] combobox "Male" label="Gender" filled required',
    );
  });

  it("never borrows another field's or button's label", () => {
    document.title = "Form";
    document.body.innerHTML = `
      <div><span>Size</span><button>M</button><input data-top="40" placeholder="Search"></div>
      <div><span>Name</span><input data-top="80"><input data-top="120" placeholder="Enter"></div>
    `;

    const lines = buildSnapshot(document).snapshot.elements;

    expect(lines).toContain('[1] textbox "Search" empty');
    expect(lines).toContain('[2] textbox "Name" empty');
    expect(lines).toContain('[3] textbox "Enter" empty');
  });
});

describe("long option lists", () => {
  it("lists only the options around the selected one and summarises the rest", () => {
    document.title = "Year";
    document.body.innerHTML = `
      <div role="listbox" aria-label="Year">
        ${Array.from({ length: 30 }, (_, index) => {
          const year = 1990 + index;
          const selected = year === 2014 ? ' aria-selected="true"' : "";

          return `<div role="option"${selected}>${year}</div>`;
        }).join("")}
      </div>
    `;

    const { snapshot } = buildSnapshot(document);
    const text = snapshot.elements.join("\n");

    expect(snapshot.elements).toHaveLength(11);
    expect(text).toContain('option "2009"');
    expect(text).toContain('option "2019"');
    expect(text).not.toContain('option "2008"');
    expect(snapshot.lists).toEqual([
      'listbox "Year" has 30 options, from "1990" to "2019"; 11 are listed. Use select on its combobox with the option text.',
    ]);
    expect(formatSnapshot(snapshot)).toContain("Lists:\n  listbox");
  });
});

describe("calendars", () => {
  it("offers a calendar's days with their dates and marks days of other months", () => {
    const days = [29, 30, ...Array.from({ length: 31 }, (_, index) => index + 1), 1, 2];

    document.title = "Pick a date";
    document.body.innerHTML = `
      <div class="datepicker">
        <div class="header"><span class="prev">‹</span><span>December 2026</span><span class="next">›</span></div>
        <table><tbody><tr>${days.map((day) => `<td>${day}</td>`).join("")}</tr></tbody></table>
      </div>
    `;

    const lines = buildSnapshot(document).snapshot.elements;

    expect(lines).toHaveLength(35);
    expect(lines[0]).toBe('[0] clickable "29" other-month');
    expect(lines[21]).toBe('[21] clickable "20" date="20 Dec 2026"');
    expect(lines[34]).toBe('[34] clickable "2" other-month');
  });

  it("finds a calendar by its shape, whatever its class names", () => {
    const days = Array.from({ length: 30 }, (_, index) => `<span>${index + 1}</span>`).join("");

    document.title = "Pick a date";
    document.body.innerHTML = `<div class="x1"><b>June 2026</b><div class="x2">${days}</div></div>`;

    const lines = buildSnapshot(document).snapshot.elements;

    expect(lines).toHaveLength(30);
    expect(lines[14]).toBe('[14] clickable "15" date="15 Jun 2026"');
  });
});

describe("rows with the same button", () => {
  it("gives each copy the text of its own row", () => {
    document.title = "Flights";
    document.body.innerHTML = ["06:30 P4-7120", "07:00 P4-7124", "08:35 P4-7442"]
      .map(
        (flight, index) => `
          <div class="card"><span>${flight}</span><span>Lagos to Abuja</span>
            <a href="/fare" data-top="${40 + index * 40}">From ₦ 116,400.00</a></div>`,
      )
      .join("");

    const lines = buildSnapshot(document).snapshot.elements;

    expect(lines[1]).toBe(
      '[1] link "From ₦ 116,400.00" href="/fare" row="07:00 P4-7124 Lagos to Abuja"',
    );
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

  it("keeps a popup's own buttons when a long calendar fills the cap", () => {
    const month = (name: string) =>
      `<div><b>${name} 2027</b><div>${Array.from({ length: 28 }, (_, day) => `<span>${day + 1}</span>`).join("")}</div></div>`;

    document.title = "Pick a date";
    document.body.innerHTML = `${Array.from({ length: 140 }, (_, index) => `<button>Item ${index}</button>`).join("")}
      ${["January", "February"].map(month).join("")}
      <button>Done</button>`;

    const text = buildSnapshot(document).snapshot.elements.join(" | ");

    expect(text).toContain('button "Done"');
    expect(text).toContain('date="1 Jan 2027"');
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

describe("buildSnapshot with labels", () => {
  it("lists a label that opens a CSS dropdown, but not one for a visible field", () => {
    document.body.innerHTML = `
      <input type="checkbox" id="sort" style="display:none">
      <label for="sort"><span>Popularity</span></label>
      <input type="checkbox" id="slide" style="display:none">
      <label for="slide"></label>
      <label for="email">Email</label>
      <input id="email" type="email">
    `;

    const lines = buildSnapshot(document).snapshot.elements;

    expect(lines.some((line) => line.includes("Popularity"))).toBe(true);
    expect(lines.filter((line) => line.includes("Email"))).toHaveLength(1);
    expect(lines).toHaveLength(2);
  });
});
