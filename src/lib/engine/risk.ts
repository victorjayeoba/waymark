import type { PageAction, RiskLevel } from "../types";

const moneyRule = {
  reason: "This could spend money or place an order.",
  pattern:
    /\b(pay|payment|place (your )?order|buy now|purchase|check ?out|confirm (order|purchase|payment)|complete (order|purchase)|transfer|withdraw|donate|(add|save) ((a|an|new|your) )?((credit|debit) )?card|add payment method|upgrade (now|plan|to \w+))\b/i,
};
const consequentialRules = [
  {
    reason: "This changes who can see or own it.",
    pattern:
      /\b(change (repository |project )?visibility|make (it |this (repository|repo|project) )?(public|private)|transfer ownership|(un)?archive (this )?(repository|repo|project))\b/i,
  },
  moneyRule,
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

  const target = pressedTarget(action, targetLine);

  if (consequentialRules.some((rule) => rule.pattern.test(target))) {
    return "consequential";
  }

  if (aiRisk === "reversible" || reversiblePattern.test(target)) {
    return "reversible";
  }

  return "safe";
}

// Full access is the owner's opt-in: it skips approvals, but money always asks.
export function needsApproval(
  action: PageAction,
  targetLine: string | undefined,
  risk: RiskLevel,
  fullAccess: boolean,
): boolean {
  if (risk !== "consequential") {
    return false;
  }

  return !fullAccess || moneyRule.pattern.test(pressedTarget(action, targetLine));
}

export function isMoneyStep(action: PageAction, targetLine: string | undefined): boolean {
  return moneyRule.pattern.test(pressedTarget(action, targetLine));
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

  if (action.kind === "pick_date") {
    return `picking ${action.date} in ${target}`;
  }

  if (action.kind === "upload") {
    return `uploading ${action.files.join(", ")} into ${target}`;
  }

  if (action.kind === "click_at") {
    const position = `at (${action.x}, ${action.y})`;

    return target ? `clicking ${target} ${position}` : `clicking ${position}`;
  }

  return `scrolling ${action.direction}`;
}

function pressedTarget(action: PageAction, targetLine: string | undefined): string {
  const pressesTarget =
    action.kind === "click" || action.kind === "click_at" || action.kind === "press";

  return pressesTarget ? (targetLine ?? "") : "";
}
