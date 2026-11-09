import type { AgentDeps, ConfirmRequest, Progress } from "./agent";
import { requestFromPage } from "../messages";
import { intakeDetails, matchRoute, planNextStep, repairStep } from "./planner";
import { waitForCheck } from "./replay";
import { getRoutes, recordRouteResult, saveRoute } from "../memory/routes";
import { providerById } from "../ai/providers";
import type { Answer, Question, Settings, WaitNotice } from "../types";

type AgentDepsOptions = {
  tabId: number;
  domain: string;
  settings: Settings;
  progress: Progress;
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  fullAccess: boolean;
  ask: (question: Question) => Promise<Answer>;
  shouldStop: () => boolean;
};

export function createAgentDeps(options: AgentDepsOptions): AgentDeps {
  const { tabId, domain, settings } = options;
  const waitNotice = providerWaitNotice(settings, options.progress);

  return {
    domain,
    snapshot: () => requestFromPage({ type: "snapshot", tabId }),
    plan: (input) => planNextStep(settings, input, waitNotice),
    act: (actions) => requestFromPage({ type: "run-actions", actions, tabId, keepAttached: true }),
    check: (check) => waitForCheck(() => requestFromPage({ type: "check", check, tabId })),
    confirm: options.confirm,
    fullAccess: options.fullAccess,
    ask: options.ask,
    choices: (fingerprint) => requestFromPage({ type: "choices", fingerprint, tabId }),
    shouldStop: options.shouldStop,
    progress: options.progress,
    routes: () => (domain === "" ? Promise.resolve([]) : getRoutes(domain)),
    match: (task, routes) => matchRoute(settings, task, routes, waitNotice),
    intake: (task) => intakeDetails(settings, task, waitNotice),
    repair: (input) => repairStep(settings, input, waitNotice),
    target: (fingerprint, waitMilliseconds) =>
      requestFromPage({ type: "target", fingerprint, waitMilliseconds, tabId }),
    closeControl: (index) => requestFromPage({ type: "close-control", index, tabId }),
    canLook: settings.visionModel.trim() !== "",
    screenshot: () => requestFromPage({ type: "screenshot", tabId }),
    inspect: (point) => requestFromPage({ type: "point", x: point.x, y: point.y, tabId }),
    fieldChanges: (phase) =>
      requestFromPage({ type: "fields", phase, tabId })
        .then((result) => (result.ok ? result.data : []))
        .catch(() => []),
    pageTotal: () =>
      requestFromPage({ type: "total", tabId })
        .then((result) => (result.ok ? result.data : null))
        .catch(() => null),
    saveRoute,
    recordRoute: recordRouteResult,
    newId: () => crypto.randomUUID(),
  };
}

export async function releaseTab(tabId: number) {
  await requestFromPage({ type: "release", tabId });
}

function providerWaitNotice(settings: Settings, progress: Progress): WaitNotice {
  const name =
    settings.provider === "custom" ? "the AI provider" : providerById(settings.provider).label;

  return (milliseconds) => {
    const id = progress.start(`Waiting for ${name} (${Math.ceil(milliseconds / 1000)} s)…`);

    return () => progress.end(id, "done");
  };
}
