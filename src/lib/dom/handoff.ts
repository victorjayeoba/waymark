import { cleanText, isVisible, nameOf, queryAllDeep, truncate } from "./page";
import type { DescribedElement, HumanCheck, Result, SecretKind } from "../types";

const captchaWidgets = [
  { name: "reCAPTCHA", selector: 'iframe[src*="/recaptcha/"], .g-recaptcha' },
  { name: "hCaptcha", selector: 'iframe[src*="hcaptcha.com"], .h-captcha' },
  { name: "Cloudflare", selector: 'iframe[src*="challenges.cloudflare.com"], .cf-turnstile' },
  { name: "Arkose", selector: 'iframe[src*="arkoselabs.com"], iframe[src*="funcaptcha.com"]' },
  { name: "a CAPTCHA", selector: "[data-sitekey]" },
];
const challengePattern =
  /\bverify(ing)? you( are|'re|’re) human\b|\bare you a robot\b|\bchecking your browser\b|\bjust a moment\b|\bsecurity check\b/i;
const codePattern =
  /\b(one time (code|passcode|password)|otp|totp|2fa|two factor|verification code|security code|passcode)\b/;
const passwordAutocomplete = ["current-password", "new-password"];
const maxDetailLength = 80;

export function detectCheck(doc: Document): HumanCheck | null {
  const widget = captchaWidgets.find(({ selector }) =>
    queryAllDeep(doc, selector).some((element) => isVisible(element) && !isInvisibleMode(element)),
  );

  if (widget) {
    return { kind: "captcha", detail: widget.name };
  }

  const headings = Array.from(doc.querySelectorAll("h1, h2"))
    .filter(isVisible)
    .map((heading) => cleanText(heading.textContent));
  const challenge = [doc.title, ...headings].find((text) => challengePattern.test(text));

  return challenge
    ? { kind: "captcha", detail: truncate(cleanText(challenge), maxDetailLength) }
    : null;
}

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

// Invisible reCAPTCHA and hCaptcha sit on many normal forms as a badge or on the submit button.
// They only need a person once they open a challenge, which is a separate frame.
function isInvisibleMode(element: Element): boolean {
  const mode = `${element.getAttribute("src") ?? ""} ${element.getAttribute("data-size") ?? ""}`;

  return /invisible/i.test(mode) || element.matches("button, input");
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
