import { useEffect, useRef, useState } from "react";
import { browser } from "#imports";
import { type ConfirmRequest, type Progress, runTask, withoutAi } from "@/lib/engine/agent";
import { fillKnownBlanks } from "@/lib/memory/route-builder";
import { playChime } from "@/lib/browser/chime";
import { parseCommands } from "@/lib/browser/commands";
import { claudeStopMessage, isClaudeStop, requestFromPage } from "@/lib/messages";
import { formatSnapshot } from "@/lib/dom/page";
import { domainOf, saveRun } from "@/lib/memory/routes";
import { claudeRunItem, fullAccessItem, loadSettings } from "@/lib/ai/settings";
import type {
  ActionReport,
  Answer,
  ChosenRoute,
  PageAction,
  Question,
  Result,
  Route,
  Run,
  RunStep,
  TaskResult,
} from "@/lib/types";
import { createAgentDeps, releaseTab, showTabOverlay } from "@/lib/engine/agent-deps";
import { createStep, finishAgentRun, markRunningSteps, runLog } from "@/lib/engine/runs";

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
  const stopRef = useRef<() => void>(() => undefined);
  const runTabRef = useRef<number | null>(null);
  const isRunning = runs.some((run) => run.status === "running");

  // Claude's tasks run in the background worker; the panel only shows them.
  useEffect(() => {
    const show = (run: Run | null) => {
      if (run) {
        setRuns((current) => upsertRun(current, run));
      }
    };

    void claudeRunItem.getValue().then(show);

    return claudeRunItem.watch(show);
  }, []);

  // The Stop button on the page's overlay stops a run the panel started too.
  useEffect(() => {
    const listener = (message: unknown, sender: { tab?: unknown }) => {
      if (sender.tab && isClaudeStop(message)) {
        stopRef.current();
      }
    };

    browser.runtime.onMessage.addListener(listener);

    return () => browser.runtime.onMessage.removeListener(listener);
  }, []);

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

  function runProgress(id: string): Progress {
    return {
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

  async function runAgent(task: string, chosen?: ChosenRoute) {
    const id = beginRun(task, []);
    const settings = await loadSettings();
    const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
    const aiReady = settings.apiKey.trim() !== "" && settings.model.trim() !== "";

    if (!aiReady && !chosen) {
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

    runTabRef.current = tabId;
    void showTabOverlay(tabId, "working");
    const deps = createAgentDeps({
      tabId,
      domain,
      settings,
      progress: runProgress(id),
      confirm: (request) => askToConfirm(request),
      fullAccess: await fullAccessItem.getValue(),
      ask: (question) => askQuestion(question),
      shouldStop: () => !isCurrent(id),
    });

    let result: TaskResult;

    try {
      result = await runTask(task, aiReady ? deps : withoutAi(deps), chosen);
    } finally {
      runTabRef.current = null;
      await releaseTab(tabId);
    }

    void saveRun(runLog(id, domain, startedAt, result)).catch(() => undefined);

    if (!isCurrent(id)) {
      return;
    }

    activeRunId.current = null;
    updateRun(id, (run) => finishAgentRun(run, result));
  }

  // The page outline turns yellow while the panel waits for an answer.
  function showWaiting(waiting: boolean) {
    if (runTabRef.current !== null) {
      void showTabOverlay(runTabRef.current, waiting ? "waiting" : "working");
    }
  }

  function askToConfirm(request: ConfirmRequest): Promise<boolean> {
    void playChime().catch(() => undefined);
    showWaiting(true);

    return new Promise((resolve) => {
      const pending: PendingConfirm = {
        request,
        answer: (approved) => {
          showWaiting(false);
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
    void playChime().catch(() => undefined);
    showWaiting(true);

    return new Promise((resolve) => {
      const pending: PendingQuestion = {
        question,
        answer: (answer) => {
          showWaiting(false);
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

  async function runRoute(route: Route, values: Record<string, string>) {
    await runAgent(fillKnownBlanks(route.description, values), { route, values });
  }

  stopRef.current = stop;

  function stop() {
    const id = activeRunId.current;

    confirmRef.current?.answer(false);
    questionRef.current?.answer({ kind: "stop" });
    void browser.runtime.sendMessage(claudeStopMessage).catch(() => undefined);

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

  return {
    runs,
    isRunning,
    pendingConfirm,
    pendingQuestion,
    start,
    readPage,
    runRoute,
    stop,
    reset,
  };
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

function upsertRun(runs: Run[], run: Run): Run[] {
  return runs.some((current) => current.id === run.id)
    ? runs.map((current) => (current.id === run.id ? run : current))
    : [...runs, run];
}
