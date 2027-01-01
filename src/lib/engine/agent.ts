import type { IntakeReply, MatchReply, PlanReply, RepairReply } from "./planner";
import type { PlanInput, RepairInput } from "./prompts";
import { countUsage, replayRoute, tryReplay, verify } from "./replay";
import { answerPlanQuestion } from "./ask";
import { pagePath, repeatCount, runBatch } from "./batch";
import { handOffPlan } from "./handoff";
import { askUpFront } from "./intake";
import { buildRoute, escapeRegExp, type RecordedStep } from "../memory/route-builder";
import { domainOf } from "../memory/routes";
import type {
  ActionReport,
  Answer,
  Check,
  CheckResult,
  Choice,
  ChosenRoute,
  FieldPhase,
  Fingerprint,
  GivenDetail,
  PageAction,
  PageInfo,
  PlannedAction,
  Point,
  Question,
  Result,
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
  act: (actions: PageAction[], acceptDialogs?: boolean) => Promise<Result<ActionReport>>;
  check: (check: Check) => Promise<Result<CheckResult>>;
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  fullAccess: boolean;
  ask: (question: Question) => Promise<Answer>;
  choices: (fingerprint: Fingerprint) => Promise<Result<Choice[]>>;
  shouldStop: () => boolean;
  progress: Progress;
  routes: () => Promise<Route[]>;
  match: (task: string, routes: Route[]) => Promise<MatchReply>;
  intake: (task: string) => Promise<IntakeReply>;
  repair: (input: RepairInput) => Promise<RepairReply>;
  target: (fingerprint: Fingerprint, waitMilliseconds?: number) => Promise<Result<TargetResult>>;
  closeControl: (index: number) => Promise<Result<TargetResult>>;
  canLook: boolean;
  screenshot: () => Promise<Result<Screenshot>>;
  inspect: (point: Point) => Promise<Result<{ label: string }>>;
  fieldChanges: (phase: FieldPhase) => Promise<string[]>;
  pageTotal: () => Promise<string | null>;
  saveRoute: (route: Route) => Promise<void>;
  recordRoute: (id: string, succeeded: boolean) => Promise<void>;
  newId: () => string;
};

export type RunContext = {
  task: string;
  deps: AgentDeps;
  stats: TaskStats;
  history: string[];
  details: GivenDetail[];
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

export const noPageNote =
  "The tab has no web page Waymark can read yet (a new tab or a browser page). Start with a goto action that opens the site.";
export const emptyPage: Snapshot = { url: "", title: "", headings: [], elements: [], omitted: 0 };
export const maxPlanningTurns = 12;
export const maxActions = 40;
export const maxRepeats = 3;
export const maxScreenshots = 3;

export function newRunContext(task: string, deps: AgentDeps): RunContext {
  return {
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
      questionsAsked: 0,
      skippedSteps: 0,
      closedPopups: 0,
      handoffs: 0,
      failedActions: 0,
    },
    history: [],
    details: [],
    recorded: [],
    replay: { labels: [], steps: [], values: {} },
    turnSteps: [],
    repeats: new Map(),
    lookNext: false,
  };
}

export function withoutAi(deps: AgentDeps): AgentDeps {
  const error =
    "No AI is set up, so Waymark can't fix this from here. Add one in Settings, or ask your agent.";

  return {
    ...deps,
    plan: async () => ({ kind: "error", error }),
    match: async () => ({ kind: "error", error }),
    intake: async () => ({ kind: "error", error }),
    repair: async () => ({ kind: "error", error }),
  };
}

export async function runTask(
  task: string,
  deps: AgentDeps,
  chosen?: ChosenRoute,
): Promise<TaskResult> {
  const context = newRunContext(task, deps);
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

  const replay = chosen
    ? await replayRoute(context, chosen.route, chosen.values)
    : await tryReplay(context);

  if (replay.kind === "success") {
    const repaired = replay.updated && context.stats.repairedSteps > 0;
    const repairs = repaired ? ` ${repairNote(context.stats.repairedSteps)}` : "";

    await deps.recordRoute(replay.route.id, true);
    return finish("success", `Done using your saved route for ${replay.route.domain}.${repairs}`, {
      replayed: true,
    });
  }

  if (replay.kind === "declined") {
    return finish("declined", declinedSummary(replay.description));
  }

  if (replay.kind === "stopped") {
    return finish("stopped", "Stopped by you.");
  }

  const brokenRoute = replay.kind === "failed" ? replay.route : undefined;

  if (replay.kind === "failed") {
    await deps.recordRoute(replay.route.id, false);
    context.history.push(replayFailureNote(context.replay.labels, replay.reason));
  }

  if (replay.kind === "none" && !(await askUpFront(context))) {
    return finish("stopped", "Stopped by you.");
  }

  for (let turn = 1; turn <= maxPlanningTurns; turn += 1) {
    if (deps.shouldStop()) {
      return finish("stopped", "Stopped by you.");
    }

    const thinking = deps.progress.start("Reading the page and planning");
    const snapshot = await pageToPlanOn(context);

    if (!snapshot.ok) {
      deps.progress.end(thinking, "failed");
      return finish("failed", snapshot.error);
    }

    context.lastPage = snapshot.data.title || snapshot.data.url;

    const screenshot = await lookIfNeeded(context);
    const reply = await deps.plan({
      task,
      history: context.history,
      details: context.details,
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

    if (plan.status === "ask") {
      deps.progress.end(thinking, "done", plan.thought || "Waymark needs your choice");

      const asked = await answerPlanQuestion(context, plan, snapshot.data, turn);

      if (asked.kind === "stopped") {
        return finish("stopped", "Stopped by you.");
      }

      if (asked.kind === "declined") {
        return finish("declined", declinedSummary(asked.description));
      }

      continue;
    }

    if (plan.status === "handoff") {
      deps.progress.end(thinking, "done", plan.thought || "The page needs you");

      if (!(await handOffPlan(context, plan, turn))) {
        return finish("stopped", "Stopped by you.");
      }

      continue;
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
    context.startUrl ??= snapshot.data.url || undefined;

    const batch = await runBatch(plan.actions, snapshot.data, context);

    if (batch.kind === "stopped") {
      return finish("stopped", "Stopped by you.");
    }

    if (batch.kind === "payment") {
      const ended = await finishAtPayment(context, batch.page, brokenRoute);

      return finish("success", ended.summary, { routeSaved: ended.routeSaved });
    }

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

// The payment page is where a paid task ends: Waymark checks that page is open, saves the route
// ending with the approved payment step, and leaves paying to the user.
export async function finishAtPayment(
  context: RunContext,
  page: PageInfo,
  brokenRoute: Route | undefined,
): Promise<{ summary: string; routeSaved: boolean }> {
  const check: Check = { kind: "url_matches", pattern: escapeRegExp(pagePath(page.url)) };
  const verified = await verify(check, context.deps);
  const routeSaved = verified.passed && (await saveLearnedRoute(context, check, brokenRoute));
  const where = page.title ? ` ("${page.title}")` : "";

  return {
    summary: `The payment page is open${where}. Waymark stops here and never pays: pay on the page yourself if you want to go ahead.`,
    routeSaved,
  };
}

export async function saveLearnedRoute(
  context: RunContext,
  check: Check,
  brokenRoute: Route | undefined,
): Promise<boolean> {
  const opened = openedSite(context);
  const domain = opened
    ? domainOf(opened)
    : context.deps.domain || domainOf(context.startUrl ?? "");
  const route = buildRoute({
    id: context.deps.newId(),
    task: context.task,
    domain,
    replayed: context.replay.steps,
    values: context.replay.values,
    startUrl: opened ? undefined : context.startUrl,
    steps: context.recorded,
    check,
    now: Date.now(),
  });

  if (!route || domain === "") {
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

// A task started on an unrelated tab whose first step opens the site belongs to that site, so the
// route is filed under it and the unrelated start page isn't kept.
function openedSite(context: RunContext): string | null {
  const [first] = context.recorded;

  if (context.replay.steps.length > 0 || first?.action.kind !== "goto") {
    return null;
  }

  return first.action.url;
}

async function pageToPlanOn(context: RunContext): Promise<Result<Snapshot>> {
  const snapshot = await context.deps.snapshot();

  if (snapshot.ok || context.stats.actions > 0) {
    return snapshot;
  }

  context.history.push(noPageNote);

  return { ok: true, data: emptyPage };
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

function replayFailureNote(completed: string[], reason: string): string {
  if (completed.length === 0) {
    return `The saved route didn't work (${reason}). Plan from here.`;
  }

  return `Waymark replayed a saved route. These steps already happened: ${completed.join("; ")}. Then it stopped (${reason}). Check the page before redoing any of them.`;
}

export function invalidAction(actions: PlannedAction[], snapshot: Snapshot): string | null {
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

export function declinedSummary(description: string): string {
  return `Stopped before ${description}, because you said no.`;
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
