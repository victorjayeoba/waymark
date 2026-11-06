import type { RunContext } from "./agent";
import { classifyRisk } from "./risk";
import { fillStep } from "../memory/route-builder";
import type { PageAction, RiskLevel, Route } from "../types";

export async function clearBlocker(
  context: RunContext,
  route: Route,
  blockedIndex: number,
): Promise<void> {
  if (await clickKnownClose(context, route)) {
    return;
  }

  if (await clickCloseControl(context, blockedIndex)) {
    return;
  }

  await context.deps.act([{ kind: "press", key: "Escape" }]);
}

async function clickKnownClose(context: RunContext, route: Route): Promise<boolean> {
  for (const step of route.steps) {
    if (!step.optional || !step.fingerprint) {
      continue;
    }

    const filled = fillStep(step, context.replay.values);

    if (!filled.ok || !filled.data.fingerprint || !("index" in filled.data.action)) {
      continue;
    }

    const target = await context.deps.target(filled.data.fingerprint, 0);

    if (!target.ok) {
      continue;
    }

    const action = { ...filled.data.action, index: target.data.index };

    if (await clickIfSafe(context, action, target.data.label, step.risk)) {
      return true;
    }
  }

  return false;
}

async function clickCloseControl(context: RunContext, blockedIndex: number): Promise<boolean> {
  const control = await context.deps.closeControl(blockedIndex);

  if (!control.ok) {
    return false;
  }

  return clickIfSafe(
    context,
    { kind: "click", index: control.data.index },
    control.data.label,
    "safe",
  );
}

// A popup's button is never clicked just to get it out of the way if it is risky ("Subscribe").
async function clickIfSafe(
  context: RunContext,
  action: PageAction,
  label: string,
  savedRisk: RiskLevel,
): Promise<boolean> {
  const { deps, stats } = context;

  if (classifyRisk(action, label, savedRisk) === "consequential") {
    return false;
  }

  const report = await deps.act([action]);

  if (!report.ok || !report.data.steps[0]?.ok) {
    return false;
  }

  const id = deps.progress.start(`Closed a popup that was in the way: ${label}`);

  deps.progress.end(id, "done");
  stats.actions += 1;

  return true;
}
