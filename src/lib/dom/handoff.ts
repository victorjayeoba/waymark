import { nameOf } from "./page";
import type { DescribedElement, Result, SecretKind } from "../types";

const codePattern =
  /\b(one time (code|passcode|password)|otp|totp|2fa|two factor|verification code|security code|passcode)\b/;
const passwordAutocomplete = ["current-password", "new-password"];

// Privacy: decided from the field's type, autocomplete and labels only, never from its value.
export function secretKind(element: Element): SecretKind | null {
  const autocomplete = (element.getAttribute("autocomplete") ?? "").toLowerCase().split(/\s+/);
  const isPassword = element instanceof HTMLInputElement && element.type === "password";

  if (isPassword || autocomplete.some((token) => passwordAutocomplete.includes(token))) {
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
