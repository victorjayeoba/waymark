import { useRef, useState } from "react";
import { browser } from "#imports";
import { type ConfirmRequest, type Progress, runTask } from "@/lib/engine/agent";
import { parseCommands } from "@/lib/browser/commands";
import { requestFromPage } from "@/lib/messages";
import { formatSnapshot } from "@/lib/dom/page";
import { domainOf, saveRun } from "@/lib/memory/routes";
import { loadSettings } from "@/lib/ai/settings";
import type {
  ActionReport,
  Answer,
  PageAction,
  Question,
  Result,
  Run,
  RunStep,
  TaskResult,
} from "@/lib/types";
import { createAgentDeps, releaseTab } from "@/lib/engine/agent-deps";

export type ChatState = ReturnType<typeof useChat>;

export type PendingConfirm = {
  request: ConfirmRequest;
  answer: (approved: boolean) => void;
};

export type PendingQuestion = {
  question: Question;
  answer: (answer: Answer) => void;
};

type OutcomeStep = {
  label: string;
  status: RunStep["status"];
};

type RunOutcome = {
  steps: OutcomeStep[];
  reply?: string;
  output?: string;
  error?: string;
};

export function useChat() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<PendingQuestion | null>(null);
  const activeRunId = useRef<string | null>(null);
  const confirmRef = useRef<PendingConfirm | null>(null);
  const questionRef = useRef<PendingQuestion | null>(null);
  const isRunning = runs.some((run) => run.status === "running");

  function updateRun(id: string, change: (run: Run) => Run) {
    setRuns((current) => current.map((run) => (run.id === id ? change(run) : run)));
  }

  function beginRun(request: string, steps: RunStep[]): string {
    const id = crypto.randomUUID();

    activeRunId.current = id;
    setRuns((current) => [
      ...current,
      { id, request, status: "running", steps, startedAt: Date.now() },
    ]);

    return id;
  }

  function isCurrent(id: string): boolean {
    return activeRunId.current === id;
  }

  async function execute(request: string, work: () => Promise<Result<RunOutcome>>) {
    const id = beginRun(request, [createStep("Reading the page", "running")]);
    const result = await work();

    if (!isCurrent(id)) {
      return;
    }

    activeRunId.current = null;

    if (result.ok) {
      updateRun(id, (run) => completeRun(run, result.data));
    } else {
      updateRun(id, (run) => failRun(run, result.error));
    }
  }

  async function runAgent(task: string) {
    const id = beginRun(task, []);
    const settings = await loadSettings();
    const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });

    if (settings.apiKey.trim() === "" || settings.model.trim() === "") {
      activeRunId.current = null;
      updateRun(id, (run) => failRun(run, "Set up your AI provider in Settings first."));
      return;
    }

    if (tab?.id === undefined) {
      activeRunId.current = null;
      updateRun(id, (run) => failRun(run, "No active tab found."));
      return;
    }

    const tabId = tab.id;
    const domain = domainOf(tab.url ?? "");
    const startedAt = Date.now();
    const progress: Progress = {
      start: (label) => {
        const step = createStep(label, "running");

        updateRun(id, (run) => ({ ...run, steps: [...run.steps, step] }));

        return step.id;
      },
      end: (stepId, status, label) => {
        updateRun(id, (run) => ({
          ...run,
          steps: run.steps.map((step) =>
            step.id === stepId ? { ...step, status, label: label ?? step.label } : step,
          ),
        }));
      },
    };
    const deps = createAgentDeps({
      tabId,
      domain,
      settings,
      progress,
      confirm: (request) => askToConfirm(request),
      ask: (question) => askQuestion(question),
      shouldStop: () => !isCurrent(id),
    });

    let result: TaskResult;

    try {
      result = await runTask(task, deps);
    } finally {
      await releaseTab(tabId);
    }

    void saveRun({
      id,
      domain,
      startedAt,
      milliseconds: Date.now() - startedAt,
      outcome: result.outcome,
      replayed: result.replayed,
      aiCalls: result.stats.aiCalls,
      promptTokens: result.stats.promptTokens,
      completionTokens: result.stats.completionTokens,
      actions: result.stats.actions,
      brokenSteps: result.stats.brokenSteps,
      repairedSteps: result.stats.repairedSteps,
      screenshots: result.stats.screenshots,
      questionsAsked: result.stats.questionsAsked,
      skippedSteps: result.stats.skippedSteps,
      closedPopups: result.stats.closedPopups,
      handoffs: result.stats.handoffs,
    }).catch(() => undefined);

    if (!isCurrent(id)) {
      return;
    }

    activeRunId.current = null;
    updateRun(id, (run) => finishAgentRun(run, result));
  }

  function askToConfirm(request: ConfirmRequest): Promise<boolean> {
    return new Promise((resolve) => {
      const pending: PendingConfirm = {
        request,
        answer: (approved) => {
          confirmRef.current = null;
          setPendingConfirm(null);
          resolve(approved);
        },
      };

      confirmRef.current = pending;
      setPendingConfirm(pending);
    });
  }

  function askQuestion(question: Question): Promise<Answer> {
    return new Promise((resolve) => {
      const pending: PendingQuestion = {
        question,
        answer: (answer) => {
          questionRef.current = null;
          setPendingQuestion(null);
          resolve(answer);
        },
      };

      questionRef.current = pending;
      setPendingQuestion(pending);
    });
  }

  async function start(text: string) {
    const actions = parseCommands(text);

    if (actions) {
      await execute(text, () => performActions(actions));
    } else {
      await runAgent(text);
    }
  }

  async function readPage() {
    await execute("Read this page", readSnapshot);
  }

  function stop() {
    const id = activeRunId.current;

    confirmRef.current?.answer(false);
    questionRef.current?.answer({ kind: "stop" });

    if (!id) {
      return;
    }

    activeRunId.current = null;
    updateRun(id, stopRun);
  }

  function reset() {
    stop();
    setRuns([]);
  }

  return { runs, isRunning, pendingConfirm, pendingQuestion, start, readPage, stop, reset };
}

function finishAgentRun(run: Run, result: TaskResult): Run {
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
  if (result.replayed) {
    return "Replayed your saved route instead of planning from scratch.";
  }

  if (result.routeSaved) {
    return "Saved this route. Next time a task like this is much faster.";
  }

  return undefined;
}

async function performActions(actions: PageAction[]): Promise<Result<RunOutcome>> {
  const result = await requestFromPage({ type: "run-actions", actions });

  if (!result.ok) {
    return result;
  }

  const { steps } = result.data;
  const failed = steps.find((step) => !step.ok);

  return {
    ok: true,
    data: {
      steps: steps.map((step) => ({
        label: step.via === "synthetic" ? `${step.label} (simulated)` : step.label,
        status: step.ok ? "done" : "failed",
      })),
      reply: summarizeActions(result.data, actions.length),
      error: failed?.error,
    },
  };
}

function summarizeActions(report: ActionReport, requested: number): string | undefined {
  const { steps, notice } = report;
  const failed = steps.some((step) => !step.ok);
  const skipped = requested - steps.length;

  if (failed) {
    if (skipped === 0) {
      return notice;
    }

    return `Stopped. ${plural(skipped, "remaining action")} skipped.`;
  }

  const summary = `${plural(steps.length, "action")} done${inputSummary(report)}.`;

  return notice ? `${summary} ${notice}` : summary;
}

function inputSummary(report: ActionReport): string {
  const real = report.steps.filter((step) => step.via === "debugger").length;
  const simulated = report.steps.filter((step) => step.via === "synthetic").length;

  if (simulated === 0) {
    return real > 0 ? " with real input" : "";
  }

  if (real === 0) {
    return " with simulated input";
  }

  return ` (${real} real, ${simulated} simulated)`;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

async function readSnapshot(): Promise<Result<RunOutcome>> {
  const result = await requestFromPage({ type: "snapshot" });

  if (!result.ok) {
    return result;
  }

  const snapshot = result.data;
  const output = formatSnapshot(snapshot);
  const total = snapshot.elements.length + snapshot.omitted;
  const tokens = Math.round(output.length / 4);

  return {
    ok: true,
    data: {
      steps: [
        done(`Found ${total} interactive elements, showing ${snapshot.elements.length}`),
        done(`Collected ${snapshot.headings.length} headings`),
      ],
      reply: `Snapshot is ${output.length.toLocaleString()} characters (about ${tokens.toLocaleString()} tokens).`,
      output,
    },
  };
}

function done(label: string): OutcomeStep {
  return { label, status: "done" };
}

function createStep(label: string, status: RunStep["status"]): RunStep {
  return { id: crypto.randomUUID(), label, status };
}

function completeRun(run: Run, outcome: RunOutcome): Run {
  return {
    ...run,
    status: outcome.error ? "failed" : "done",
    endedAt: Date.now(),
    steps: outcome.steps.map((step) => createStep(step.label, step.status)),
    reply: outcome.reply,
    output: outcome.output,
    error: outcome.error,
  };
}

function failRun(run: Run, error: string): Run {
  return {
    ...run,
    status: "failed",
    endedAt: Date.now(),
    steps: markRunningSteps(run.steps, "failed"),
    error,
  };
}

function stopRun(run: Run): Run {
  return {
    ...run,
    status: "stopped",
    endedAt: Date.now(),
    steps: markRunningSteps(run.steps, "stopped"),
  };
}

function markRunningSteps(steps: RunStep[], status: RunStep["status"]): RunStep[] {
  return steps.map((step) => (step.status === "running" ? { ...step, status } : step));
}
