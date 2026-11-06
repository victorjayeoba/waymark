import type { PageAction, RiskLevel } from "../types";

const consequentialRules = [
  {
    reason: "This could spend money or place an order.",
    pattern:
      /\b(pay|payment|place (your )?order|buy now|purchase|check ?out|confirm (order|purchase|booking|payment)|book now|complete (order|booking|purchase)|transfer|withdraw|donate)\b/i,
  },
  {
    reason: "This could delete or cancel something.",
    pattern: /\b(delete|remove account|close account|cancel (subscription|membership|order))\b/i,
  },
  {
    reason: "This sends information to the website.",
    pattern: /\b(submit|send|subscribe|unsubscribe)\b/i,
  },
  {
    reason: "This changes your security settings.",
    pattern: /\b(change|reset) password\b/i,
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
