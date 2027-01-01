import { browser } from "#imports";
import { claudeAccessItem, claudeLinkItem, claudeRunItem, loadSettings } from "../ai/settings";
import type { Progress } from "../engine/agent";
import { createAgentDeps } from "../engine/agent-deps";
import {
  callSession,
  type ClaudeSession,
  type SessionReply,
  startSession,
  stopSession,
  toClaudeReply,
} from "../engine/claude";
import { createStep, finishAgentRun, runLog } from "../engine/runs";
import { parseClaudeCall, type requestFromPage } from "../messages";
import { domainOf, saveRun } from "../memory/routes";
import { detach, showOverlay } from "./input";
import { handlePageRequest } from "./page-requests";
import { groupTask, showTaskState, type TaskGroup } from "./task-group";
import type { ClaudeCall, ClaudeLinkStatus, ClaudeReply, Run, TaskResult } from "../types";

type ClaudeTask = {
  session: ClaudeSession;
  run: Run;
  tabId: number;
  domain: string;
  group: TaskGroup | null;
  stopped: { value: boolean };
};

// The waymark-mcp helper listens here; keep it in step with the port in mcp/server.js.
const helperUrl = "ws://127.0.0.1:47621";
const retryMilliseconds = 3000;
const reconnectAlarm = "claude-link";
// When the agent window that holds the connection closes, another one takes over within seconds, so
// a task waits this long for it before it ends.
const handoverMilliseconds = 15000;

let socket: WebSocket | null = null;
let active: ClaudeTask | null = null;
let handover: ReturnType<typeof setTimeout> | undefined;
let lastCall: Promise<unknown> = Promise.resolve();

// The link lives in the background worker, so Claude can work with the side panel closed.
export function startClaudeLink() {
  void connect();
  claudeAccessItem.watch(() => void connect());

  // A sleeping worker loses its retry timer, so an alarm wakes it to try again.
  void browser.alarms.create(reconnectAlarm, { periodInMinutes: 0.5 });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === reconnectAlarm) {
      void connect();
    }
  });
}

export function endClaudeTask(summary: string) {
  const current = active;

  if (!current) {
    return;
  }

  current.stopped.value = true;

  const result = stopSession(current.session, summary);

  if (result) {
    void finishTask(current, result);
  }
}

async function connect() {
  if (!(await claudeAccessItem.getValue())) {
    socket?.close();
    socket = null;
    await setLinkStatus("off");
    return;
  }

  if (socket) {
    return;
  }

  const current = new WebSocket(helperUrl);

  socket = current;
  await setLinkStatus("waiting");

  current.onopen = () => {
    clearTimeout(handover);
    handover = undefined;
    void setLinkStatus("connected");
  };
  current.onmessage = (event) => {
    const call = parseClaudeCall(event.data);

    if (call) {
      void answer(current, call);
    }
  };
  current.onclose = () => {
    if (socket !== current) {
      return;
    }

    socket = null;
    // Failed retries land here too, and must not restart the wait.
    handover ??= setTimeout(
      () => endClaudeTask("Your agent disconnected, so Waymark stopped the task."),
      handoverMilliseconds,
    );
    void setLinkStatus("waiting");
    setTimeout(() => void connect(), retryMilliseconds);
  };
}

// Writing only on change lets the worker sleep between retries instead of staying awake.
async function setLinkStatus(status: ClaudeLinkStatus) {
  if ((await claudeLinkItem.getValue()) !== status) {
    await claudeLinkItem.setValue(status);
  }
}

async function answer(current: WebSocket, call: ClaudeCall) {
  const reply = await inTurn(call).catch((error: unknown): ClaudeReply => ({
    text: `Waymark hit an error: ${error instanceof Error ? error.message : "unknown error"}`,
    isError: true,
  }));

  if (current.readyState === WebSocket.OPEN) {
    current.send(JSON.stringify({ type: "reply", id: call.id, ...reply }));
  }
}

// A step sent through a helper that has since closed may still be running, so the next one waits for
// it. A new task doesn't wait: starting it stops the old one.
function inTurn(call: ClaudeCall): Promise<ClaudeReply> {
  const reply =
    call.tool === "start_task" ? handleCall(call) : lastCall.then(() => handleCall(call));

  lastCall = reply.catch(() => undefined);

  return reply;
}

async function handleCall(call: ClaudeCall): Promise<ClaudeReply> {
  if (call.tool === "start_task") {
    return startTask(call.args.task);
  }

  const current = active;

  if (!current) {
    return { text: "No task is running. Call start_task first.", isError: true };
  }

  if (!current.session.ended) {
    await showTaskState(current.group, "running");
    await showOverlay(current.tabId, "working");
  }

  return settle(current, await callSession(current.session, call.tool, call.args));
}

async function startTask(value: unknown): Promise<ClaudeReply> {
  const task = typeof value === "string" ? value.trim() : "";

  if (task === "") {
    return { text: "Give the task in plain words.", isError: true };
  }

  endClaudeTask("Your agent started a new task.");

  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });

  if (tab?.id === undefined) {
    return { text: "No browser tab is open in Chrome.", isError: true };
  }

  const tabId = tab.id;
  const run: Run = {
    id: crypto.randomUUID(),
    request: task,
    status: "running",
    steps: [],
    startedAt: Date.now(),
  };
  const stopped = { value: false };
  const domain = domainOf(tab.url ?? "");
  const deps = createAgentDeps({
    tabId,
    domain,
    settings: await loadSettings(),
    progress: progressFor(run),
    // startSession replaces these: Claude asks its own user, Waymark never does.
    confirm: async () => false,
    fullAccess: true,
    ask: async () => ({ kind: "cancelled" }),
    shouldStop: () => stopped.value,
    request: handlePageRequest as typeof requestFromPage,
  });
  const group = await groupTask(tabId, task);

  await showOverlay(tabId, "working");
  publish(run);

  const { session, reply } = await startSession(task, deps);
  const current: ClaudeTask = { session, run, tabId, domain, group, stopped };

  active = current;

  return settle(current, reply);
}

async function settle(current: ClaudeTask, reply: SessionReply): Promise<ClaudeReply> {
  if (reply.ended) {
    await finishTask(current, reply.ended);
  } else if (reply.paused) {
    await showTaskState(current.group, "waiting");
    await showOverlay(current.tabId, "waiting");
  }

  return toClaudeReply(reply);
}

async function finishTask(current: ClaudeTask, result: TaskResult) {
  Object.assign(current.run, finishAgentRun(current.run, result));
  publish(current.run);
  await showTaskState(current.group, result.outcome);
  await showOverlay(current.tabId, "hidden");
  await detach(current.tabId);
  void saveRun({
    ...runLog(current.run.id, current.domain, current.run.startedAt, result),
    driver: "claude",
  }).catch(() => undefined);
}

function progressFor(run: Run): Progress {
  return {
    start: (label) => {
      const step = createStep(label, "running");

      run.steps = [...run.steps, step];
      publish(run);

      return step.id;
    },
    end: (stepId, status, label) => {
      run.steps = run.steps.map((step) =>
        step.id === stepId ? { ...step, status, label: label ?? step.label } : step,
      );
      publish(run);
    },
  };
}

function publish(run: Run) {
  void claudeRunItem.setValue({ ...run }).catch(() => undefined);
}
