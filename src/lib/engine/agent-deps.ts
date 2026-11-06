import type { AgentDeps, ConfirmRequest, Progress } from "./agent";
import { requestFromPage } from "../messages";
import { matchRoute, planNextStep, repairStep } from "./planner";
import { getRoutes, recordRouteResult, saveRoute } from "../memory/routes";
import type { Answer, Question, Settings } from "../types";

type AgentDepsOptions = {
  tabId: number;
  domain: string;
  settings: Settings;
  progress: Progress;
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  ask: (question: Question) => Promise<Answer>;
  shouldStop: () => boolean;
};

export function createAgentDeps(options: AgentDepsOptions): AgentDeps {
  const { tabId, domain, settings } = options;

  return {
    domain,
    snapshot: () => requestFromPage({ type: "snapshot", tabId }),
    plan: (input) => planNextStep(settings, input),
    act: (actions) => requestFromPage({ type: "run-actions", actions, tabId, keepAttached: true }),
    check: (check) => requestFromPage({ type: "check", check, tabId }),
    confirm: options.confirm,
    ask: options.ask,
    choices: (fingerprint) => requestFromPage({ type: "choices", fingerprint, tabId }),
    shouldStop: options.shouldStop,
    progress: options.progress,
    routes: () => (domain === "" ? Promise.resolve([]) : getRoutes(domain)),
    match: (task, routes) => matchRoute(settings, task, routes),
    repair: (input) => repairStep(settings, input),
    target: (fingerprint, waitMilliseconds) =>
      requestFromPage({ type: "target", fingerprint, waitMilliseconds, tabId }),
    closeControl: (index) => requestFromPage({ type: "close-control", index, tabId }),
    humanCheck: () => requestFromPage({ type: "human-check", tabId }),
    canLook: settings.visionModel.trim() !== "",
    screenshot: () => requestFromPage({ type: "screenshot", tabId }),
    inspect: (point) => requestFromPage({ type: "point", x: point.x, y: point.y, tabId }),
    saveRoute,
    recordRoute: recordRouteResult,
    newId: () => crypto.randomUUID(),
  };
}

export async function releaseTab(tabId: number) {
  await requestFromPage({ type: "release", tabId });
}
