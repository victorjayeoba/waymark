import { nameOf } from "./page";
import type { DescribedElement, Result, SecretKind } from "../types";

const codePattern =
  /\b(one time (code|passcode|password)|otp|totp|2fa|two factor|verification code|security code|passcode)\b/;
const passwordPattern = /\b(password|passphrase|passwd|pwd|pass)\b/;
const passwordAutocomplete = ["current-password", "new-password"];

// Privacy: decided from the field's type, autocomplete and labels only, never from its value.
// Many sites put autocomplete="new-password" on ordinary fields (a date, a name) only to stop the
// browser's autofill, so that attribute counts only when the field's own words say password.
export function secretKind(element: Element): SecretKind | null {
  const autocomplete = (element.getAttribute("autocomplete") ?? "").toLowerCase().split(/\s+/);
  const isPassword = element instanceof HTMLInputElement && element.type === "password";
  const saysPassword = autocomplete.some((token) => passwordAutocomplete.includes(token));

  if (isPassword || (saysPassword && passwordPattern.test(fieldWords(element)))) {
    return "password";
  }

  if (autocomplete.includes("one-time-code") || codePattern.test(fieldWords(element))) {
    return "code";
  }

  return null;
}

export function withSecret(
  described: Result<DescribedElement>,
  element: Element | null,
): Result<DescribedElement> {
  if (!described.ok || !element) {
    return described;
  }

  const secret = secretKind(element);

  return secret ? { ok: true, data: { ...described.data, secret } } : described;
}

function fieldWords(element: Element): string {
  const texts = [
    element.getAttribute("name"),
    element.id,
    element.getAttribute("aria-label"),
    element.getAttribute("placeholder"),
    nameOf(element),
  ];

  return texts.map((text) => words(text ?? "")).join(" | ");
}

function words(text: string): string {
  return text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .toLowerCase();
}
