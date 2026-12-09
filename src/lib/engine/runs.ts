import type { Run, RunLog, RunStep, TaskResult } from "../types";

export function runLog(id: string, domain: string, startedAt: number, result: TaskResult): RunLog {
  return {
    id,
    domain,
    startedAt,
    milliseconds: Date.now() - startedAt,
    outcome: result.outcome,
    replayed: result.replayed,
    ...result.stats,
  };
}

export function finishAgentRun(run: Run, result: TaskResult): Run {
  const ended = { ...run, endedAt: Date.now(), stats: result.stats, note: routeNote(result) };

  if (result.outcome === "success") {
    return { ...ended, status: "done", reply: result.summary };
  }

  if (result.outcome === "declined" || result.outcome === "stopped") {
    return {
      ...ended,
      status: "stopped",
      steps: markRunningSteps(run.steps, "stopped"),
      reply: result.summary,
    };
  }

  return {
    ...ended,
    status: "failed",
    steps: markRunningSteps(run.steps, "failed"),
    error: result.summary,
  };
}

function routeNote(result: TaskResult): string | undefined {
  return result.routeSaved ? "Route saved for next time" : undefined;
}

export function createStep(label: string, status: RunStep["status"]): RunStep {
  return { id: crypto.randomUUID(), label, status };
}

export function markRunningSteps(steps: RunStep[], status: RunStep["status"]): RunStep[] {
  return steps.map((step) => (step.status === "running" ? { ...step, status } : step));
}
