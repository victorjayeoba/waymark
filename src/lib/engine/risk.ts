import type { PageAction, RiskLevel } from "../types";

const consequentialRules = [
  {
    reason: "This could spend money or place an order.",
    pattern:
      /\b(pay|payment|place (your )?order|buy now|purchase|check ?out|confirm (order|purchase|payment)|complete (order|purchase)|transfer|withdraw|donate)\b/i,
  },
  {
    reason: "This makes a booking.",
    pattern:
      /\b((book|reserve|schedule|confirm)( (an?|the|this|your|my))? (appointment|reservation|booking|slot|meeting|event|session|table)s?|(book|reserve) now|complete (booking|reservation))\b/i,
  },
  {
    reason: "This could delete or cancel something.",
    pattern:
      /\b(delete|remove account|close account|cancel (subscription|membership|order|booking|appointment|reservation))\b/i,
  },
  {
    reason: "This sends information to the website.",
    pattern: /\b(submit|send|subscribe|unsubscribe)\b/i,
  },
  {
    reason: "This changes your security settings.",
    pattern: /\b(change|reset) password\b/i,
  },
  {
    reason: "This changes who or what can access your account.",
    pattern:
      /\b((create|generate|regenerate|reset|roll|rotate|add)( (an?|the|new))* ((api|access|personal access|secret|deploy|ssh) )?(key|token|secret|webhook)s?|revoke)\b/i,
  },
  // These verbs only count as the first word of the element's own name, so "Docs: how to deploy",
  // href="/deploy" and group labels stay safe.
  {
    reason: "This changes your live site.",
    pattern:
      /^(\[\d+\] )?\S+ "((re)?deploy\b(?! (keys?|hooks?)\b)|(un)?publish\b|promote\b|(instant )?roll ?back\b)/i,
  },
  {
    reason: "This creates something on your account.",
    pattern: /^(\[\d+\] )?\S+ "create\b/i,
  },
];
const reversiblePattern = /\b(add to (cart|bag|basket|wishlist|favou?rites)|save)\b/i;
const aiFlaggedReason = "This step was marked as one that can't easily be undone.";

export function classifyRisk(
  action: PageAction,
  targetLine: string | undefined,
  aiRisk: RiskLevel | undefined,
): RiskLevel {
  if (aiRisk === "consequential") {
    return "consequential";
  }

  const pressesTarget =
    action.kind === "click" || action.kind === "click_at" || action.kind === "press";
  const target = pressesTarget ? (targetLine ?? "") : "";

  if (consequentialRules.some((rule) => rule.pattern.test(target))) {
    return "consequential";
  }

  if (aiRisk === "reversible" || reversiblePattern.test(target)) {
    return "reversible";
  }

  return "safe";
}

export function riskReason(targetLine: string | undefined): string {
  const target = targetLine ?? "";
  const rule = consequentialRules.find((candidate) => candidate.pattern.test(target));

  return rule?.reason ?? aiFlaggedReason;
}

export function confirmDescription(action: PageAction, targetLine: string | undefined): string {
  const target = targetLine?.replace(/^\[\d+\]\s*/, "") ?? "";

  if (action.kind === "click") {
    return `clicking ${target}`;
  }

  if (action.kind === "press") {
    return target ? `pressing ${action.key} in ${target}` : `pressing ${action.key}`;
  }

  if (action.kind === "goto") {
    return `opening ${action.url}`;
  }

  if (action.kind === "type") {
    return `typing into ${target}`;
  }

  if (action.kind === "select") {
    return `choosing "${action.option}" in ${target}`;
  }

  if (action.kind === "click_at") {
    const position = `at (${action.x}, ${action.y})`;

    return target ? `clicking ${target} ${position}` : `clicking ${position}`;
  }

  return `scrolling ${action.direction}`;
}
