import type { AgentDeps, RunContext } from "./agent";
import { classifyRisk, confirmDescription, riskReason } from "./risk";
import { toPageAction } from "../memory/route-builder";
import type { PlannedAction, RiskLevel, Snapshot } from "../types";

type BatchOutcome = { kind: "ok" } | { kind: "failed" } | { kind: "declined"; description: string };

export async function runBatch(
  actions: PlannedAction[],
  snapshot: Snapshot,
  context: RunContext,
): Promise<BatchOutcome> {
  let pending: PlannedAction[] = [];
  let pendingRisks: RiskLevel[] = [];
  let lastTypedLine: string | undefined;
  const flush = async () => {
    const ok = pending.length === 0 || (await perform(pending, pendingRisks, context));

    pending = [];
    pendingRisks = [];
    return ok;
  };

  for (const action of actions) {
    const targetLine = await targetLineOf(action, snapshot, lastTypedLine, context.deps);
    const risk = classifyRisk(action, targetLine, action.risk);

    if (action.kind === "type") {
      lastTypedLine = targetLine;
    }

    if (risk !== "consequential") {
      pending.push(action);
      pendingRisks.push(risk);
      continue;
    }

    if (!(await flush())) {
      return { kind: "failed" };
    }

    const description = confirmDescription(action, targetLine);
    const approved = await context.deps.confirm({ description, reason: riskReason(targetLine) });

    if (!approved) {
      return { kind: "declined", description };
    }

    if (!(await perform([action], [risk], context))) {
      return { kind: "failed" };
    }
  }

  return (await flush()) ? { kind: "ok" } : { kind: "failed" };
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
): Promise<boolean> {
  const { deps, history, stats, recorded } = context;
  const report = await deps.act(actions.map(toPageAction));

  if (!report.ok) {
    history.push(`  Actions failed: ${report.error}`);
    return false;
  }

  for (const [position, step] of report.data.steps.entries()) {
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
      });
    }
  }

  stats.actions += report.data.steps.length;

  return report.data.steps.every((step) => step.ok);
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
