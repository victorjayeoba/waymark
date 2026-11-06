import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { detectCheck, secretKind } from "../src/lib/dom/handoff";

function input(html: string): Element {
  document.body.innerHTML = html;

  const found = document.querySelector("input");

  if (!found) {
    throw new Error("No input in the fixture");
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
      right: 300,
      bottom: 90,
      width: 300,
      height: 80,
      toJSON: () => ({}),
    } as DOMRect;
  };
});

beforeEach(() => {
  document.title = "Sign in to Shop";
  document.body.innerHTML = "";
});

describe("detectCheck", () => {
  it.each([
    [
      '<iframe src="https://www.google.com/recaptcha/api2/anchor?k=site-key"></iframe>',
      "reCAPTCHA",
    ],
    [
      '<iframe src="https://newassets.hcaptcha.com/captcha/v1/abc/static/hcaptcha.html#frame=checkbox"></iframe>',
      "hCaptcha",
    ],
    [
      '<iframe src="https://challenges.cloudflare.com/cdn-cgi/challenge-platform/turnstile"></iframe>',
      "Cloudflare",
    ],
    ['<iframe src="https://client-api.arkoselabs.com/fc/gc/?token=abc"></iframe>', "Arkose"],
    ['<div class="g-recaptcha" data-sitekey="site-key"></div>', "reCAPTCHA"],
    ['<div class="h-captcha"></div>', "hCaptcha"],
    ['<div class="cf-turnstile"></div>', "Cloudflare"],
    ['<div data-sitekey="site-key"></div>', "a CAPTCHA"],
  ])("finds %s", (widget, detail) => {
    document.body.innerHTML = `<form><input name="email">${widget}<button>Sign in</button></form>`;

    expect(detectCheck(document)).toEqual({ kind: "captcha", detail });
  });

  it("finds a challenge page by its title or main heading", () => {
    document.title = "Just a moment...";

    expect(detectCheck(document)).toEqual({ kind: "captcha", detail: "Just a moment..." });

    document.title = "Shop";
    document.body.innerHTML = "<main><h1>Verify you are human</h1></main>";

    expect(detectCheck(document)).toEqual({ kind: "captcha", detail: "Verify you are human" });
  });

  it("returns null on a normal page", () => {
    document.body.innerHTML = `
      <h1>Red dress</h1>
      <form><input name="q" placeholder="Search"><button>Add to cart</button></form>
    `;

    expect(detectCheck(document)).toBeNull();
  });

  it("ignores an article that only talks about CAPTCHAs in its text", () => {
    document.body.innerHTML = `
      <article>
        <h1>How CAPTCHAs work</h1>
        <p>Sites ask "are you a robot?" and run a security check to verify you are human.</p>
        <p>Just a moment of your time saves them from bots.</p>
      </article>
    `;

    expect(detectCheck(document)).toBeNull();
  });

  it("ignores hidden widgets and invisible reCAPTCHA on a normal form", () => {
    document.body.innerHTML = `
      <div class="g-recaptcha" style="display: none"></div>
      <div class="grecaptcha-badge">
        <iframe src="https://www.google.com/recaptcha/api2/anchor?k=site-key&size=invisible"></iframe>
      </div>
      <button class="g-recaptcha" data-sitekey="site-key">Send</button>
    `;

    expect(detectCheck(document)).toBeNull();
  });
});

describe("secretKind", () => {
  it("treats password fields as passwords", () => {
    expect(secretKind(input('<input type="password" name="pw">'))).toBe("password");
    expect(secretKind(input('<input autocomplete="username current-password">'))).toBe("password");
  });

  it("treats one-time and verification code fields as codes", () => {
    expect(secretKind(input('<input autocomplete="one-time-code" name="token">'))).toBe("code");
    expect(secretKind(input('<input placeholder="Enter verification code">'))).toBe("code");
    expect(secretKind(input('<input name="otp_code">'))).toBe("code");
    expect(secretKind(input('<input id="twoFactorCode">'))).toBe("code");
  });

  it("leaves normal fields alone, including a postal PIN", () => {
    expect(secretKind(input('<input name="shipping_pin" aria-label="Shipping PIN">'))).toBeNull();
    expect(secretKind(input('<input type="email" name="email" placeholder="Email">'))).toBeNull();
  });
});
