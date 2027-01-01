import type { AgentDeps, RunContext } from "./agent";
import { askForStepChoices, askForTypedValues } from "./ask";
import { handOff } from "./handoff";
import { clearBlocker } from "./popups";
import { approvalReason, dialogConfirm } from "./batch";
import { classifyRisk, confirmDescription, needsApproval } from "./risk";
import { fillCheck, fillStep, isStartPage, repairedStep } from "../memory/route-builder";
import { delay } from "../dom/wait";
import type {
  ActionReport,
  Check,
  CheckResult,
  Fingerprint,
  PageAction,
  Result,
  RiskLevel,
  Route,
  RouteStep,
  TaskStats,
  Usage,
} from "../types";

type ReplayOutcome =
  | { kind: "none" }
  | { kind: "success"; route: Route; updated: boolean }
  | { kind: "declined"; description: string }
  | { kind: "stopped" }
  | { kind: "failed"; route: Route; reason: string };

type StepOutcome =
  | { kind: "ok" }
  | { kind: "declined"; description: string }
  | { kind: "stopped" }
  | { kind: "failed"; reason: string };

type StepTarget = {
  index: number;
  line: string;
  repaired: boolean;
};

const optionalWaitMilliseconds = 1500;
const maxCloseAttempts = 2;
// Sites like GitHub finish an action seconds after the click, so a done check gets a grace period.
const checkGraceMilliseconds = 8000;
const checkPollMilliseconds = 500;

export async function tryReplay(context: RunContext): Promise<ReplayOutcome> {
  const { deps, task } = context;
  const routes = await deps.routes().catch(() => []);

  if (routes.length === 0) {
    return { kind: "none" };
  }

  const matching = deps.progress.start("Looking for a saved route");
  const reply = await deps.match(task, routes);

  if (reply.kind === "error" || !reply.match) {
    deps.progress.end(matching, "done", "No saved route fits, planning instead");

    if (reply.kind === "match") {
      countUsage(context.stats, reply.usage);
    }

    return { kind: "none" };
  }

  countUsage(context.stats, reply.usage);

  const { routeId, values } = reply.match;
  const route = routes.find((candidate) => candidate.id === routeId);

  if (!route) {
    deps.progress.end(matching, "done", "No saved route fits, planning instead");
    return { kind: "none" };
  }

  deps.progress.end(matching, "done", "Found a saved route that fits");

  return replayRoute(context, route, values);
}

export async function replayRoute(
  context: RunContext,
  route: Route,
  values: Record<string, string>,
): Promise<Exclude<ReplayOutcome, { kind: "none" }>> {
  const { deps } = context;
  const replaying = deps.progress.start(`Replaying your saved route (${route.steps.length} steps)`);

  deps.progress.end(replaying, "done");
  context.replay.values = values;

  if (!(await askForTypedValues(context, route))) {
    return { kind: "stopped" };
  }

  const opened = await openStartPage(context, route);

  if (!opened.ok) {
    return { kind: "failed", route, reason: opened.error };
  }

  for (const [position, step] of route.steps.entries()) {
    if (deps.shouldStop()) {
      return { kind: "stopped" };
    }

    const outcome = await replayStep(context, route, step, position);

    if (outcome.kind === "declined" || outcome.kind === "stopped") {
      return outcome;
    }

    if (outcome.kind === "failed") {
      return { kind: "failed", route, reason: outcome.reason };
    }
  }

  const check = fillCheck(route.done, values);

  if (!check.ok) {
    return { kind: "failed", route, reason: check.error };
  }

  const verified = await verify(check.data, deps);

  if (!verified.passed) {
    return { kind: "failed", route, reason: verified.detail };
  }

  return { kind: "success", route, updated: await saveRepairs(context, route) };
}

export async function verify(
  check: Check,
  deps: AgentDeps,
): Promise<{ passed: boolean; detail: string }> {
  const id = deps.progress.start("Verifying the result on the page");
  const result = await deps.check(check);

  if (!result.ok) {
    deps.progress.end(id, "failed", "Couldn't check the page");
    return { passed: false, detail: result.error };
  }

  deps.progress.end(id, result.data.passed ? "done" : "failed", result.data.detail);

  return result.data;
}

export async function waitForCheck(
  run: () => Promise<Result<CheckResult>>,
  graceMilliseconds = checkGraceMilliseconds,
): Promise<Result<CheckResult>> {
  const deadline = Date.now() + graceMilliseconds;
  let result = await run();

  while (!(result.ok && result.data.passed) && Date.now() < deadline) {
    await delay(checkPollMilliseconds);
    result = await run();
  }

  return result;
}

export function countUsage(stats: TaskStats, usage: Usage) {
  stats.aiCalls += 1;
  stats.promptTokens += usage.promptTokens;
  stats.completionTokens += usage.completionTokens;
}

async function openStartPage(context: RunContext, route: Route): Promise<Result<null>> {
  const { deps, stats } = context;
  const page = await deps.snapshot();

  if (!page.ok) {
    return page;
  }

  const opensItsOwnPage = route.steps[0]?.action.kind === "goto";

  if (!route.startUrl || opensItsOwnPage || isStartPage(page.data.url, route.startUrl)) {
    context.startUrl = page.data.url;
    return { ok: true, data: null };
  }

  const id = deps.progress.start("Opening the page your saved route starts on");
  const report = await deps.act([{ kind: "goto", url: route.startUrl }]);

  if (!report.ok || !report.data.steps[0]?.ok) {
    deps.progress.end(id, "failed");
    return { ok: false, error: "the page the route starts on didn't open" };
  }

  deps.progress.end(id, "done");
  stats.actions += 1;
  context.startUrl = route.startUrl;

  return { ok: true, data: null };
}

async function replayStep(
  context: RunContext,
  route: Route,
  step: RouteStep,
  position: number,
): Promise<StepOutcome> {
  const { deps, stats } = context;
  const { values } = context.replay;

  if (!(await askForStepChoices(context, step))) {
    return { kind: "stopped" };
  }

  const filled = fillStep(step, values);

  if (!filled.ok) {
    return { kind: "failed", reason: filled.error };
  }

  let action = filled.data.action;
  let target: StepTarget | undefined;

  if ("index" in action) {
    if (!filled.data.fingerprint) {
      return { kind: "failed", reason: `step ${position + 1} has no saved element` };
    }

    const found = step.optional
      ? await findOptionalTarget(context, filled.data.fingerprint)
      : await findTarget(context, action, filled.data.fingerprint, position);

    if (!found.ok && step.optional) {
      return skipStep(context, step, position);
    }

    if (!found.ok) {
      return { kind: "failed", reason: `step ${position + 1}: ${found.error}` };
    }

    if (deps.shouldStop()) {
      return { kind: "stopped" };
    }

    target = found.data;
    action = { ...action, index: target.index };
  }

  const risk = strongestRisk(step.risk, classifyRisk(action, target?.line, undefined));

  const needsOk = needsApproval(action, target?.line, risk, deps.fullAccess);

  if (needsOk) {
    const description = confirmDescription(action, target?.line);
    const reason = await approvalReason(deps, action, target?.line);
    const approved = await deps.confirm({ description, reason });

    if (!approved) {
      return { kind: "declined", description };
    }
  }

  let report = await actClearingPopups(context, route, action, needsOk);
  let result = report.ok ? report.data.steps[0] : undefined;

  if (result?.dialog) {
    const request = dialogConfirm(result);

    if (!(await deps.confirm(request))) {
      return { kind: "declined", description: request.description };
    }

    report = await actClearingPopups(context, route, action, true);
    result = report.ok ? report.data.steps[0] : undefined;
  }

  // Privacy: the user did this step themselves, so it is left out of the route that gets saved.
  if (result?.handoff) {
    return (await handOff(context, result.handoff)) ? { kind: "ok" } : { kind: "stopped" };
  }

  if (!result?.ok && step.optional) {
    return skipStep(context, step, position);
  }

  const id = deps.progress.start(result?.label ?? `Step ${position + 1}`);

  if (!result?.ok) {
    const reason = report.ok ? (result?.error ?? "the step failed") : report.error;

    deps.progress.end(id, "failed", reason);
    return { kind: "failed", reason: `step ${position + 1}: ${reason}` };
  }

  deps.progress.end(id, "done");
  stats.actions += 1;
  context.replay.labels.push(result.label);

  if (!target?.repaired) {
    context.replay.steps.push(step);
    return { kind: "ok" };
  }

  stats.repairedSteps += 1;

  const repaired = result.fingerprint ? repairedStep(step, result.fingerprint, values) : null;

  context.replay.steps.push(repaired ? { ...repaired, risk } : step);

  return { kind: "ok" };
}

async function findOptionalTarget(
  context: RunContext,
  fingerprint: Fingerprint,
): Promise<Result<StepTarget>> {
  const target = await context.deps.target(fingerprint, optionalWaitMilliseconds);

  if (!target.ok) {
    return target;
  }

  const { index, label } = target.data;

  return { ok: true, data: { index, line: `[${index}] ${label}`, repaired: false } };
}

function skipStep(context: RunContext, step: RouteStep, position: number): StepOutcome {
  const id = context.deps.progress.start(
    `Skipped step ${position + 1}: the popup didn't show this time`,
  );

  context.deps.progress.end(id, "done");
  context.stats.skippedSteps += 1;
  context.replay.steps.push(step);

  return { kind: "ok" };
}

async function actClearingPopups(
  context: RunContext,
  route: Route,
  action: PageAction,
  acceptDialogs: boolean,
): Promise<Result<ActionReport>> {
  let report = await context.deps.act([action], acceptDialogs);

  if (!("index" in action)) {
    return report;
  }

  for (let attempt = 0; attempt < maxCloseAttempts && isBlocked(report); attempt += 1) {
    await clearBlocker(context, route, action.index);
    report = await context.deps.act([action], acceptDialogs);

    if (!isBlocked(report)) {
      context.stats.closedPopups += 1;
    }
  }

  return report;
}

function isBlocked(report: Result<ActionReport>): boolean {
  return report.ok && report.data.steps[0]?.blocked === true;
}

async function findTarget(
  context: RunContext,
  action: PageAction,
  fingerprint: Fingerprint,
  position: number,
): Promise<Result<StepTarget>> {
  const target = await context.deps.target(fingerprint);

  if (target.ok) {
    const { index, label } = target.data;

    return { ok: true, data: { index, line: `[${index}] ${label}`, repaired: false } };
  }

  return repairTarget(context, action, fingerprint, position, target.error);
}

async function repairTarget(
  context: RunContext,
  action: PageAction,
  fingerprint: Fingerprint,
  position: number,
  missing: string,
): Promise<Result<StepTarget>> {
  const { deps, stats } = context;
  const id = deps.progress.start(`Step ${position + 1} changed, asking the AI to find it`);

  stats.brokenSteps += 1;

  const snapshot = await deps.snapshot();

  if (!snapshot.ok) {
    deps.progress.end(id, "failed", missing);
    return { ok: false, error: missing };
  }

  const reply = await deps.repair({
    task: context.task,
    action,
    fingerprint,
    snapshot: snapshot.data,
  });

  if (reply.kind === "error") {
    deps.progress.end(id, "failed", reply.error);
    return { ok: false, error: `${missing} The repair call failed: ${reply.error}` };
  }

  countUsage(stats, reply.usage);

  const { index, reason } = reply.choice;
  const line = index === null ? undefined : snapshot.data.elements[index];

  if (index === null || line === undefined) {
    const why = reason || "nothing on the page does the same job";

    deps.progress.end(id, "failed", `Couldn't repair step ${position + 1}: ${why}`);
    return { ok: false, error: `${missing} The AI found no replacement (${why}).` };
  }

  deps.progress.end(id, "done", `Step ${position + 1} repaired, now using ${withoutIndex(line)}`);

  return { ok: true, data: { index, line, repaired: true } };
}

async function saveRepairs(context: RunContext, route: Route): Promise<boolean> {
  const { steps } = context.replay;
  const changed =
    steps.length !== route.steps.length ||
    steps.some((step, position) => step !== route.steps[position]);

  if (!changed) {
    return false;
  }

  try {
    await context.deps.saveRoute({ ...route, steps, blanks: usedBlanks(route, steps) });
    return true;
  } catch {
    return false;
  }
}

function usedBlanks(route: Route, steps: RouteStep[]): string[] {
  const templates = JSON.stringify([steps, route.done]);

  return route.blanks.filter((blank) => templates.includes(`{${blank}}`));
}

function strongestRisk(first: RiskLevel, second: RiskLevel): RiskLevel {
  const order: RiskLevel[] = ["safe", "reversible", "consequential"];

  return order.indexOf(first) >= order.indexOf(second) ? first : second;
}

function withoutIndex(line: string): string {
  return line.replace(/^\[\d+\]\s*/, "");
}
