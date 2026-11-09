import { useRef, useState } from "react";
import { browser } from "#imports";
import { type ConfirmRequest, type Progress, runTask, withoutAi } from "@/lib/engine/agent";
import { fillKnownBlanks } from "@/lib/memory/route-builder";
import { playChime } from "@/lib/browser/chime";
import { parseCommands } from "@/lib/browser/commands";
import { requestFromPage } from "@/lib/messages";
import { formatSnapshot } from "@/lib/dom/page";
import { domainOf, saveRun } from "@/lib/memory/routes";
import { fullAccessItem, loadSettings } from "@/lib/ai/settings";
import type {
  ActionReport,
  Answer,
  ChosenRoute,
  ClaudeCall,
  ClaudeReply,
  PageAction,
  Question,
  Result,
  Route,
  Run,
  RunLog,
  RunStep,
  TaskResult,
} from "@/lib/types";
import { createAgentDeps, releaseTab } from "@/lib/engine/agent-deps";
import {
  callSession,
  type ClaudeSession,
  type SessionReply,
  startSession,
  stopSession,
  toClaudeReply,
} from "@/lib/engine/claude";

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

type ClaudeRun = {
  session: ClaudeSession;
  runId: string;
  tabId: number;
  domain: string;
  startedAt: number;
};

export function useChat() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<PendingQuestion | null>(null);
  const activeRunId = useRef<string | null>(null);
  const confirmRef = useRef<PendingConfirm | null>(null);
  const questionRef = useRef<PendingQuestion | null>(null);
  const claudeRun = useRef<ClaudeRun | null>(null);
  const askingCallId = useRef<string | null>(null);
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
      await releaseTab(tabId);
    }

    void saveRun(runLog(id, domain, startedAt, result)).catch(() => undefined);

    if (!isCurrent(id)) {
      return;
    }

    activeRunId.current = null;
    updateRun(id, (run) => finishAgentRun(run, result));
  }

  async function handleClaudeCall(call: ClaudeCall): Promise<ClaudeReply> {
    if (call.tool === "start_task") {
      return startClaudeTask(call.args.task);
    }

    const active = claudeRun.current;

    if (!active) {
      return { text: "No task is running. Call start_task first.", isError: true };
    }

    askingCallId.current = call.tool === "ask_user" ? call.id : null;

    try {
      return await settleClaude(active, await callSession(active.session, call.tool, call.args));
    } finally {
      if (askingCallId.current === call.id) {
        askingCallId.current = null;
      }
    }
  }

  function cancelClaudeCall(id: string) {
    if (askingCallId.current === id) {
      questionRef.current?.answer({ kind: "cancelled" });
    }
  }

  async function startClaudeTask(value: unknown): Promise<ClaudeReply> {
    const task = typeof value === "string" ? value.trim() : "";

    if (task === "") {
      return { text: "Give the task in plain words.", isError: true };
    }

    if (activeRunId.current !== null && activeRunId.current !== claudeRun.current?.runId) {
      return {
        text: "Waymark is busy with another task in its side panel. Try again when it has finished.",
        isError: true,
      };
    }

    endClaude("Claude started a new task.");

    const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });

    if (tab?.id === undefined) {
      return { text: "No browser tab is open in Chrome.", isError: true };
    }

    const id = beginRun(task, []);
    const domain = domainOf(tab.url ?? "");
    const deps = createAgentDeps({
      tabId: tab.id,
      domain,
      settings: await loadSettings(),
      progress: runProgress(id),
      confirm: (request) => askToConfirm(request),
      fullAccess: await fullAccessItem.getValue(),
      ask: (question) => askQuestion(question),
      shouldStop: () => !isCurrent(id),
    });
    const startedAt = Date.now();
    const { session, reply } = await startSession(task, deps);
    const active: ClaudeRun = { session, runId: id, tabId: tab.id, domain, startedAt };

    claudeRun.current = active;

    return settleClaude(active, reply);
  }

  async function settleClaude(active: ClaudeRun, reply: SessionReply): Promise<ClaudeReply> {
    if (reply.ended) {
      await finishClaudeRun(active, reply.ended);
    }

    return toClaudeReply(reply);
  }

  function endClaude(summary: string) {
    const active = claudeRun.current;
    const result = active ? stopSession(active.session, summary) : undefined;

    if (active && result) {
      void finishClaudeRun(active, result);
    }
  }

  function disconnectClaude() {
    const active = claudeRun.current;

    if (!active || active.session.ended) {
      return;
    }

    if (isCurrent(active.runId)) {
      confirmRef.current?.answer(false);
      questionRef.current?.answer({ kind: "stop" });
    }

    endClaude("Claude disconnected, so Waymark stopped the task.");
  }

  async function finishClaudeRun(active: ClaudeRun, result: TaskResult) {
    if (isCurrent(active.runId)) {
      activeRunId.current = null;
      updateRun(active.runId, (run) => finishAgentRun(run, result));
    }

    await releaseTab(active.tabId);
    void saveRun({
      ...runLog(active.runId, active.domain, active.startedAt, result),
      driver: "claude",
    }).catch(() => undefined);
  }

  function askToConfirm(request: ConfirmRequest): Promise<boolean> {
    void playChime().catch(() => undefined);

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
    void playChime().catch(() => undefined);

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

  async function runRoute(route: Route, values: Record<string, string>) {
    await runAgent(fillKnownBlanks(route.description, values), { route, values });
  }

  function stop() {
    const id = activeRunId.current;

    confirmRef.current?.answer(false);
    questionRef.current?.answer({ kind: "stop" });
    endClaude("Stopped by you.");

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
    handleClaudeCall,
    cancelClaudeCall,
    disconnectClaude,
  };
}

function runLog(id: string, domain: string, startedAt: number, result: TaskResult): RunLog {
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
  return result.routeSaved ? "Route saved for next time" : undefined;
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
