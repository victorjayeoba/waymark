import { describe, expect, it } from "vitest";
import { secretKind } from "../src/lib/dom/handoff";

function input(html: string): Element {
  document.body.innerHTML = html;

  const found = document.querySelector("input");

  if (!found) {
    throw new Error("No input in the fixture");
  }

  return found;
}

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
