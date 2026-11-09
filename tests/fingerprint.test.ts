import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { fingerprintOf, resolve } from "../src/lib/dom/fingerprint";

const storeHtml = readFileSync(join(__dirname, "fixtures", "store.html"), "utf8");

function render(html: string) {
  document.body.innerHTML = html;
}

function byText(selector: string, text: string): Element {
  const element = Array.from(document.querySelectorAll(selector)).find(
    (candidate) => candidate.textContent?.trim() === text,
  );

  if (!element) {
    throw new Error(`No ${selector} with text ${text}`);
  }

  return element;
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

describe("fingerprintOf", () => {
  it("records role, name, tag, stable attributes and nearby context", () => {
    render(`
      <h2>Size</h2>
      <div><button data-testid="size-m" id="size-m">M</button></div>
      <input id="search" name="q" type="search" placeholder="Search products" value="secret query" />
    `);

    expect(fingerprintOf(byText("button", "M"))).toMatchObject({
      role: "button",
      name: "M",
      tag: "button",
      attrs: { testid: "size-m", id: "size-m" },
      near: "Size",
    });

    const search = fingerprintOf(document.querySelector("#search") as Element);

    expect(search).toMatchObject({
      role: "searchbox",
      name: "Search products",
      attrs: { id: "search", name: "q", type: "search", placeholder: "Search products" },
    });
    expect(JSON.stringify(search)).not.toContain("secret query");
  });

  it("ignores ids that look generated", () => {
    render(`<button id=":r1a:">Save</button><button id="btn-839201">Next</button>`);

    expect(fingerprintOf(byText("button", "Save")).attrs?.id).toBeUndefined();
    expect(fingerprintOf(byText("button", "Next")).attrs?.id).toBeUndefined();
  });
});

describe("resolve", () => {
  it("finds the same element again after the page re-renders", () => {
    render(storeHtml);
    const fingerprint = fingerprintOf(byText("button", "Add to cart"));

    render(storeHtml);

    expect(resolve(fingerprint)?.textContent).toBe("Add to cart");
  });

  it("survives class and layout changes by matching role and name", () => {
    render(`<div><button class="btn-a">Add to bag</button></div>`);
    const fingerprint = fingerprintOf(byText("button", "Add to bag"));

    render(`<section><span><button class="totally-new">Add to bag</button></span></section>`);

    expect(resolve(fingerprint)?.className).toBe("totally-new");
  });

  it("prefers a test id even when the visible text changed", () => {
    render(`<button data-testid="checkout">Checkout</button><button>Back</button>`);
    const fingerprint = fingerprintOf(byText("button", "Checkout"));

    render(`<button>Back</button><button data-testid="checkout">Go to checkout</button>`);

    expect(resolve(fingerprint)?.textContent).toBe("Go to checkout");
  });

  it("uses nearby headings to tell identical buttons apart", () => {
    const html = `
      <section><h3>Shipping address</h3><button>Edit</button></section>
      <section><h3>Payment method</h3><button>Edit</button></section>
    `;

    render(html);
    const payment = fingerprintOf(document.querySelectorAll("button")[1] as Element);

    render(html.replace("<section>", '<section class="moved">'));

    expect(resolve(payment)?.closest("section")?.querySelector("h3")?.textContent).toBe(
      "Payment method",
    );
  });

  it("uses position only to break ties, never to pick a differently named element", () => {
    render(`<p><button>Edit</button></p><p><button>Edit</button></p>`);
    const second = fingerprintOf(document.querySelectorAll("button")[1] as Element);

    render(`<p><button>Edit</button></p><p><button class="new">Edit</button></p>`);
    expect(resolve(second)?.className).toBe("new");

    render(`<p><button>Edit</button></p><p><button>Delete account</button></p>`);
    expect(resolve(second)?.textContent).toBe("Edit");
  });

  it("picks the copy in the row that holds the wanted value, even when its text changed", () => {
    const flights = (price: string) =>
      ["06:30 P4-7120", "07:00 P4-7124", "08:35 P4-7442"]
        .map(
          (flight) =>
            `<div class="card"><span>${flight}</span><a href="/fare">From ₦ ${price}</a><a href="/biz">Business ₦ 287,800</a></div>`,
        )
        .join("");
    const fingerprint = {
      role: "link",
      name: "From ₦ 116,400.00",
      tag: "a",
      row: "07:00",
    };

    render(flights("116,400.00"));
    expect(resolve(fingerprint)?.closest(".card")?.textContent).toContain("07:00");

    render(flights("98,000.00"));
    expect(resolve(fingerprint)?.textContent).toBe("From ₦ 98,000.00");
    expect(resolve(fingerprint)?.closest(".card")?.textContent).toContain("07:00");

    expect(resolve({ ...fingerprint, row: "21:00" })).toBeNull();
  });

  it("finds unnamed icon buttons by position and role", () => {
    render(`<header><button><svg></svg></button><a href="/">Home</a></header>`);
    const icon = fingerprintOf(document.querySelector("button") as Element);

    render(`<header><button class="menu"><svg></svg></button><a href="/">Home</a></header>`);
    expect(resolve(icon)?.className).toBe("menu");
  });

  it("returns null when the element is gone or still ambiguous", () => {
    render(`<button>Add to cart</button>`);
    const fingerprint = fingerprintOf(byText("button", "Add to cart"));

    render(`<button>Sign in</button>`);
    expect(resolve(fingerprint)).toBeNull();

    render(`<div><button>Edit</button></div>`);
    const edit = fingerprintOf(byText("button", "Edit"));

    render(`<p><button>Edit</button></p><p><button>Edit</button></p>`);
    expect(resolve({ ...edit, css: undefined })).toBeNull();
  });
});
