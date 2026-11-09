import type { AgentDeps, RunContext } from "./agent";
import { handOff } from "./handoff";
import { classifyRisk, confirmDescription, needsApproval, riskReason } from "./risk";
import { toPageAction } from "../memory/route-builder";
import type { PlannedAction, RiskLevel, Snapshot } from "../types";

type BatchOutcome =
  | { kind: "ok" }
  | { kind: "failed" }
  | { kind: "handoff" }
  | { kind: "stopped" }
  | { kind: "declined"; description: string };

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
    const approved = await context.deps.confirm({ description, reason: riskReason(targetLine) });

    if (!approved) {
      return { kind: "declined", description };
    }

    const performed = await perform([action], [risk], context);

    if (performed.kind !== "ok") {
      return performed;
    }
  }

  return flush();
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

async function perform(
  actions: PlannedAction[],
  risks: RiskLevel[],
  context: RunContext,
): Promise<BatchOutcome> {
  const { deps, history, stats, recorded } = context;
  const report = await deps.act(actions.map(toPageAction));

  if (!report.ok) {
    history.push(`  Actions failed: ${report.error}`);
    return { kind: "failed" };
  }

  const { steps } = report.data;
  const handoff = steps.at(-1)?.handoff;
  const performed = handoff ? steps.slice(0, -1) : steps;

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

  if (handoff) {
    return (await handOff(context, handoff)) ? { kind: "handoff" } : { kind: "stopped" };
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
