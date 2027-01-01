import type { AgentDeps, ConfirmRequest, RunContext } from "./agent";
import { handOff } from "./handoff";
import { classifyRisk, confirmDescription, isMoneyStep, needsApproval, riskReason } from "./risk";
import { toPageAction } from "../memory/route-builder";
import type {
  ActionStepResult,
  PageAction,
  PageInfo,
  PlannedAction,
  RiskLevel,
  Snapshot,
} from "../types";

type BatchOutcome =
  | { kind: "ok" }
  | { kind: "failed" }
  | { kind: "handoff" }
  | { kind: "stopped" }
  | { kind: "declined"; description: string }
  | { kind: "payment"; page: PageInfo };

const afterPaymentNote =
  "  Waymark stopped after the payment step and ran nothing after it. Read the page before going on.";

export async function runBatch(
  actions: PlannedAction[],
  snapshot: Snapshot,
  context: RunContext,
): Promise<BatchOutcome> {
  let pending: PlannedAction[] = [];
  let pendingRisks: RiskLevel[] = [];
  let lastTypedLine: string | undefined;
  const flush = async (): Promise<BatchOutcome> => {
    const outcome: BatchOutcome =
      pending.length === 0 ? { kind: "ok" } : await perform(pending, pendingRisks, context);

    pending = [];
    pendingRisks = [];
    return outcome;
  };

  for (const action of actions) {
    const targetLine = await targetLineOf(action, snapshot, lastTypedLine, context.deps);
    const risk = classifyRisk(action, targetLine, action.risk);

    if (action.kind === "type") {
      lastTypedLine = targetLine;
    }

    if (!needsApproval(action, targetLine, risk, context.deps.fullAccess)) {
      pending.push(action);
      pendingRisks.push(risk);
      continue;
    }

    const flushed = await flush();

    if (flushed.kind !== "ok") {
      return flushed;
    }

    const description = confirmDescription(action, targetLine);
    const reason = await approvalReason(context.deps, action, targetLine);
    const approved = await context.deps.confirm({ description, reason });

    if (!approved) {
      return { kind: "declined", description };
    }

    const performed = await perform([action], [risk], context, true);

    if (performed.kind !== "ok") {
      return performed;
    }

    if (isMoneyStep(action, targetLine)) {
      return afterPayment(context, snapshot);
    }
  }

  return flush();
}

export function pagePath(url: string): string {
  try {
    const parsed = new URL(url);

    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return url;
  }
}

// Sites add extras (insurance, seats) before payment, so a money step shows the page's total.
export async function approvalReason(
  deps: AgentDeps,
  action: PageAction,
  targetLine: string | undefined,
): Promise<string> {
  const reason = riskReason(targetLine);
  const total = isMoneyStep(action, targetLine) ? await deps.pageTotal() : null;

  return total ? `${reason} The page shows a total of ${total}.` : reason;
}

// The page's own question ("Delete this?") was answered with Cancel, so the step runs again with OK
// only if the user agrees.
export function dialogConfirm(step: ActionStepResult): ConfirmRequest {
  return {
    description: `choosing OK when the page asks "${step.dialog}"`,
    reason: `The page asked this on the step "${step.label}", and Waymark chose Cancel for now.`,
  };
}

export function repeatCount(context: RunContext): number {
  const signature = context.turnSteps.join(" | ");

  if (signature === "") {
    return 0;
  }

  const count = (context.repeats.get(signature) ?? 0) + 1;

  context.repeats.set(signature, count);

  return count;
}

// Paying is the user's job, so nothing runs after an approved payment step. When it opened a new
// page, that page is where the task ends; on the same page the AI reads it and decides.
async function afterPayment(context: RunContext, before: Snapshot): Promise<BatchOutcome> {
  const page = await context.deps.snapshot();

  if (page.ok && pagePath(page.data.url) !== pagePath(before.url)) {
    return { kind: "payment", page: { url: page.data.url, title: page.data.title } };
  }

  context.history.push(afterPaymentNote);

  return { kind: "ok" };
}

async function perform(
  actions: PlannedAction[],
  risks: RiskLevel[],
  context: RunContext,
  acceptDialogs = false,
): Promise<BatchOutcome> {
  const { deps, history, stats, recorded } = context;
  const report = await deps.act(actions.map(toPageAction), acceptDialogs);

  if (!report.ok) {
    history.push(`  Actions failed: ${report.error}`);
    return { kind: "failed" };
  }

  const { steps } = report.data;
  const handedOff = steps.at(-1)?.handoff ? steps.at(-1) : undefined;
  const asked = steps.at(-1)?.dialog ? steps.at(-1) : undefined;
  const performed = handedOff || asked ? steps.slice(0, -1) : steps;

  for (const [position, step] of performed.entries()) {
    const id = deps.progress.start(step.label);
    const action = actions[position];

    deps.progress.end(id, step.ok ? "done" : "failed");
    history.push(step.ok ? `  ✓ ${step.label}` : `  ✗ ${step.label}: ${step.error ?? "failed"}`);

    if (step.ok) {
      context.turnSteps.push(step.label);
      context.lastStep = step.label;
    }

    if (step.ok && action) {
      const optional = action.optional === true || step.closeControl === true;

      recorded.push({
        action,
        fingerprint: step.fingerprint,
        risk: risks[position] ?? "safe",
        ...(optional ? { optional } : {}),
        ...(step.secret ? { secret: step.secret } : {}),
      });
    }
  }

  stats.actions += performed.length;
  stats.failedActions += performed.filter((step) => !step.ok).length;

  if (handedOff?.handoff) {
    const reason = (handedOff.error ?? "the user does this").replace(/\.$/, "");

    history.push(
      `  ✗ ${handedOff.label}: not done by Waymark (${reason}), so the user takes over on the page.`,
    );

    return (await handOff(context, handedOff.handoff)) ? { kind: "handoff" } : { kind: "stopped" };
  }

  if (asked) {
    const request = dialogConfirm(asked);

    if (!(await deps.confirm(request))) {
      return { kind: "declined", description: request.description };
    }

    const at = performed.length;
    const accepted = await perform(
      actions.slice(at, at + 1),
      risks.slice(at, at + 1),
      context,
      true,
    );

    return accepted.kind === "ok" && at + 1 < actions.length
      ? perform(actions.slice(at + 1), risks.slice(at + 1), context)
      : accepted;
  }

  return performed.every((step) => step.ok) ? { kind: "ok" } : { kind: "failed" };
}

async function targetLineOf(
  action: PlannedAction,
  snapshot: Snapshot,
  lastTypedLine: string | undefined,
  deps: AgentDeps,
): Promise<string | undefined> {
  if ("index" in action) {
    return snapshot.elements[action.index];
  }

  if (action.kind !== "click_at") {
    return lastTypedLine;
  }

  const point = await deps.inspect(action);

  return point.ok ? point.data.label : undefined;
}
