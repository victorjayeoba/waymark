import { chatJson } from "../ai/llm";
import {
  buildMatchMessages,
  buildPlanMessages,
  buildRepairMessages,
  parseMatch,
  parsePlan,
  parseRepair,
  type PlanInput,
  type RepairChoice,
  type RepairInput,
} from "./prompts";
import type { Plan, Route, RouteMatch, Settings, Usage, WaitNotice } from "../types";

export type PlanReply =
  | { kind: "plan"; plan: Plan; usage: Usage }
  | { kind: "invalid"; error: string; usage: Usage }
  | { kind: "error"; error: string };

export type MatchReply =
  { kind: "match"; match: RouteMatch | null; usage: Usage } | { kind: "error"; error: string };

export type RepairReply =
  { kind: "repair"; choice: RepairChoice; usage: Usage } | { kind: "error"; error: string };

export async function planNextStep(
  settings: Settings,
  input: PlanInput,
  onWait?: WaitNotice,
): Promise<PlanReply> {
  const model = input.screenshot ? settings.visionModel : settings.model;
  const reply = await chatJson({ ...settings, model }, buildPlanMessages(input), onWait);

  if (!reply.ok) {
    return { kind: "error", error: reply.error };
  }

  const plan = parsePlan(reply.data.content, input.screenshot);

  if (!plan.ok) {
    return { kind: "invalid", error: plan.error, usage: reply.data.usage };
  }

  return { kind: "plan", plan: plan.data, usage: reply.data.usage };
}

export async function matchRoute(
  settings: Settings,
  task: string,
  routes: Route[],
  onWait?: WaitNotice,
): Promise<MatchReply> {
  const reply = await chatJson(settings, buildMatchMessages(task, routes), onWait);

  if (!reply.ok) {
    return { kind: "error", error: reply.error };
  }

  const match = parseMatch(reply.data.content, routes);

  return { kind: "match", match: match.ok ? match.data : null, usage: reply.data.usage };
}

export async function repairStep(
  settings: Settings,
  input: RepairInput,
  onWait?: WaitNotice,
): Promise<RepairReply> {
  const reply = await chatJson(settings, buildRepairMessages(input), onWait);

  if (!reply.ok) {
    return { kind: "error", error: reply.error };
  }

  const choice = parseRepair(reply.data.content, input.snapshot.elements.length);

  return {
    kind: "repair",
    choice: choice.ok ? choice.data : { index: null, reason: choice.error },
    usage: reply.data.usage,
  };
}
