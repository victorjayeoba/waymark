import type { MatchReply, PlanReply, RepairReply } from "./planner";
import type { PlanInput, RepairInput } from "./prompts";
import { countUsage, tryReplay, verify } from "./replay";
import { classifyRisk, confirmDescription, riskReason } from "./risk";
import { buildRoute, type RecordedStep, toPageAction } from "../memory/route-builder";
import type {
  ActionReport,
  Check,
  CheckResult,
  Fingerprint,
  PageAction,
  PlannedAction,
  Point,
  Result,
  RiskLevel,
  Route,
  RouteStep,
  Screenshot,
  Snapshot,
  StepStatus,
  TargetResult,
  TaskOutcome,
  TaskResult,
  TaskStats,
} from "../types";

export type ConfirmRequest = {
  description: string;
  reason: string;
};

export type Progress = {
  start: (label: string) => string;
  end: (id: string, status: StepStatus, label?: string) => void;
};

export type AgentDeps = {
  domain: string;
  snapshot: () => Promise<Result<Snapshot>>;
  plan: (input: PlanInput) => Promise<PlanReply>;
  act: (actions: PageAction[]) => Promise<Result<ActionReport>>;
  check: (check: Check) => Promise<Result<CheckResult>>;
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  shouldStop: () => boolean;
  progress: Progress;
  routes: () => Promise<Route[]>;
  match: (task: string, routes: Route[]) => Promise<MatchReply>;
  repair: (input: RepairInput) => Promise<RepairReply>;
  target: (fingerprint: Fingerprint) => Promise<Result<TargetResult>>;
  canLook: boolean;
  screenshot: () => Promise<Result<Screenshot>>;
  inspect: (point: Point) => Promise<Result<{ label: string }>>;
  saveRoute: (route: Route) => Promise<void>;
  recordRoute: (id: string, succeeded: boolean) => Promise<void>;
  newId: () => string;
};

export type RunContext = {
  task: string;
  deps: AgentDeps;
  stats: TaskStats;
  history: string[];
  recorded: RecordedStep[];
  replay: ReplayProgress;
  turnSteps: string[];
  repeats: Map<string, number>;
  lookNext: boolean;
  startUrl?: string;
  lastPage?: string;
  lastStep?: string;
};

type ReplayProgress = {
  labels: string[];
  steps: RouteStep[];
  values: Record<string, string>;
};

type BatchOutcome = { kind: "ok" } | { kind: "failed" } | { kind: "declined"; description: string };

export const maxPlanningTurns = 12;
export const maxActions = 40;
export const maxRepeats = 3;
export const maxScreenshots = 3;

export async function runTask(task: string, deps: AgentDeps): Promise<TaskResult> {
  const context: RunContext = {
    task,
    deps,
    stats: {
      aiCalls: 0,
      promptTokens: 0,
      completionTokens: 0,
      actions: 0,
      brokenSteps: 0,
      repairedSteps: 0,
      screenshots: 0,
    },
    history: [],
    recorded: [],
    replay: { labels: [], steps: [], values: {} },
    turnSteps: [],
    repeats: new Map(),
    lookNext: false,
  };
  const finish = (
    outcome: TaskOutcome,
    summary: string,
    flags: { replayed?: boolean; routeSaved?: boolean } = {},
  ): TaskResult => ({
    outcome,
    summary: outcome === "stuck" ? `${summary} ${stuckLocation(context)}` : summary,
    stats: context.stats,
    replayed: flags.replayed ?? false,
    routeSaved: flags.routeSaved ?? false,
  });

  const replay = await tryReplay(context);

  if (replay.kind === "success") {
    const repairs = replay.updated ? ` ${repairNote(context.stats.repairedSteps)}` : "";

    await deps.recordRoute(replay.route.id, true);
    return finish("success", `Done using your saved route for ${replay.route.domain}.${repairs}`, {
      replayed: true,
    });
  }

  if (replay.kind === "declined") {
    return finish("declined", declinedSummary(replay.description));
  }

  const brokenRoute = replay.kind === "failed" ? replay.route : undefined;

  if (replay.kind === "failed") {
    await deps.recordRoute(replay.route.id, false);
    context.history.push(replayFailureNote(context.replay.labels, replay.reason));
  }

  for (let turn = 1; turn <= maxPlanningTurns; turn += 1) {
    if (deps.shouldStop()) {
      return finish("stopped", "Stopped by you.");
    }

    const thinking = deps.progress.start("Reading the page and planning");
    const snapshot = await deps.snapshot();

    if (!snapshot.ok) {
      deps.progress.end(thinking, "failed");
      return finish("failed", snapshot.error);
    }

    context.lastPage = snapshot.data.title || snapshot.data.url;

    const screenshot = await lookIfNeeded(context);
    const reply = await deps.plan({
      task,
      history: context.history,
      snapshot: snapshot.data,
      screenshot,
    });

    if (reply.kind === "error") {
      deps.progress.end(thinking, "failed");
      return finish("failed", reply.error);
    }

    countUsage(context.stats, reply.usage);

    if (deps.shouldStop()) {
      deps.progress.end(thinking, "stopped");
      return finish("stopped", "Stopped by you.");
    }

    if (reply.kind === "invalid") {
      deps.progress.end(
        thinking,
        "failed",
        `The AI's reply wasn't usable (${reply.error}), asking again`,
      );
      context.history.push(
        `Turn ${turn}: your reply was rejected (${reply.error}). Follow the format.`,
      );
      continue;
    }

    const plan = reply.plan;

    if (plan.status === "stuck" && !screenshot && canLook(context)) {
      deps.progress.end(thinking, "failed", "The AI is stuck, so Waymark will look at the page");
      context.lookNext = true;
      context.history.push(
        `Turn ${turn}: you were stuck (${plan.summary ?? "no reason given"}). Next you also get a screenshot of the page.`,
      );
      continue;
    }

    if (plan.status === "stuck") {
      deps.progress.end(thinking, "failed", "The AI couldn't find a way forward");
      return finish("stuck", plan.summary ?? "Waymark couldn't finish this task.");
    }

    if (plan.status === "done") {
      if (!plan.check) {
        deps.progress.end(thinking, "failed", "The AI said done without a check");
        context.history.push(`Turn ${turn}: you said done without a check. Add a check.`);
        continue;
      }

      deps.progress.end(thinking, "done", "Checking the result");

      const verified = await verify(plan.check, deps);

      if (verified.passed) {
        const saved = await saveLearnedRoute(context, plan.check, brokenRoute);

        return finish("success", plan.summary ?? "Done.", { routeSaved: saved });
      }

      context.history.push(
        `Turn ${turn}: your done check failed (${verified.detail}). Not finished yet.`,
      );
      continue;
    }

    const problem = invalidAction(plan.actions, snapshot.data);

    if (problem) {
      deps.progress.end(thinking, "failed", "The AI picked something that isn't on the page");
      context.history.push(`Turn ${turn}: ${problem} Choose again.`);
      continue;
    }

    if (context.stats.actions + plan.actions.length > maxActions) {
      deps.progress.end(thinking, "failed");
      return finish("stuck", `Stopped after ${maxActions} actions without finishing.`);
    }

    deps.progress.end(thinking, "done", plan.thought || `Planned ${plan.actions.length} actions`);
    context.history.push(`Turn ${turn} on "${snapshot.data.title}": ${plan.thought}`);

    context.turnSteps = [];
    context.startUrl ??= snapshot.data.url;

    const batch = await runBatch(plan.actions, snapshot.data, context);
    const repeated = repeatCount(context);

    if (repeated >= maxRepeats) {
      return finish(
        "stuck",
        "Waymark kept repeating the same steps without finishing, so it stopped instead of doing them again. Check the page.",
      );
    }

    if (repeated > 1) {
      context.history.push(
        `  You already did exactly these steps before. Look for proof the task is done (a confirmation, a counter, a cart or results page) before doing them again, or try something different.`,
      );
    }

    if (batch.kind === "declined") {
      return finish("declined", declinedSummary(batch.description));
    }
  }

  return finish("stuck", `Stopped after ${maxPlanningTurns} planning steps without finishing.`);
}

async function saveLearnedRoute(
  context: RunContext,
  check: Check,
  brokenRoute: Route | undefined,
): Promise<boolean> {
  const route = buildRoute({
    id: context.deps.newId(),
    task: context.task,
    domain: context.deps.domain,
    replayed: context.replay.steps,
    values: context.replay.values,
    startUrl: context.startUrl,
    steps: context.recorded,
    check,
    now: Date.now(),
  });

  if (!route || context.deps.domain === "") {
    return false;
  }

  try {
    await context.deps.saveRoute(
      replacesRoute(route, brokenRoute, context) ? { ...route, id: brokenRoute.id } : route,
    );
    return true;
  } catch {
    return false;
  }
}

async function runBatch(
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
      recorded.push({ action, fingerprint: step.fingerprint, risk: risks[position] ?? "safe" });
    }
  }

  stats.actions += report.data.steps.length;

  return report.data.steps.every((step) => step.ok);
}

async function lookIfNeeded(context: RunContext): Promise<Screenshot | undefined> {
  const { deps, stats } = context;
  const wanted = context.lookNext;

  context.lookNext = false;

  if (!wanted || !canLook(context)) {
    return undefined;
  }

  const id = deps.progress.start("Looking at a screenshot of the page");
  const screenshot = await deps.screenshot();

  if (!screenshot.ok) {
    deps.progress.end(id, "failed", screenshot.error);
    return undefined;
  }

  stats.screenshots += 1;
  deps.progress.end(id, "done");

  return screenshot.data;
}

function canLook(context: RunContext): boolean {
  return context.deps.canLook && context.stats.screenshots < maxScreenshots;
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

function replacesRoute(
  route: Route,
  brokenRoute: Route | undefined,
  context: RunContext,
): brokenRoute is Route {
  if (!brokenRoute) {
    return false;
  }

  return context.replay.steps.length > 0 || brokenRoute.startUrl === route.startUrl;
}

function repeatCount(context: RunContext): number {
  const signature = context.turnSteps.join(" | ");

  if (signature === "") {
    return 0;
  }

  const count = (context.repeats.get(signature) ?? 0) + 1;

  context.repeats.set(signature, count);

  return count;
}

function replayFailureNote(completed: string[], reason: string): string {
  if (completed.length === 0) {
    return `The saved route didn't work (${reason}). Plan from here.`;
  }

  return `Waymark replayed a saved route. These steps already happened: ${completed.join("; ")}. Then it stopped (${reason}). Check the page before redoing any of them.`;
}

function invalidAction(actions: PlannedAction[], snapshot: Snapshot): string | null {
  if (actions.length === 0) {
    return "You returned no actions with status continue.";
  }

  const missing = actions.find(
    (action) => "index" in action && action.index >= snapshot.elements.length,
  );

  if (missing && "index" in missing) {
    return `Element [${missing.index}] is not in the snapshot.`;
  }

  return null;
}

function declinedSummary(description: string): string {
  return `Stopped before ${description}. Waymark always asks first, and you said no.`;
}

function repairNote(repairedSteps: number): string {
  const steps = repairedSteps === 1 ? "1 step" : `${repairedSteps} steps`;

  return `The site had changed, so Waymark repaired ${steps} and updated the route.`;
}

function stuckLocation(context: RunContext): string {
  const lastStep = context.lastStep ?? context.replay.labels.at(-1);
  const page = context.lastPage ? `It stopped on "${context.lastPage}".` : "";
  const step = lastStep ? ` The last step that worked: ${lastStep}.` : "";

  return `${page}${step} The page is left as it is, so you can take over from here.`.trim();
}
