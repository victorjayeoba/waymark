import { browser } from "#imports";
import type { TaskOutcome } from "../types";

export type TaskState = "running" | "waiting" | TaskOutcome;

export type TaskGroup = {
  id: number;
  task: string;
  startedAt: number;
  timer?: ReturnType<typeof setInterval>;
};

type GroupColor = "orange" | "yellow" | "green" | "grey" | "red";

const maxTaskLength = 28;
const minute = 60000;
const colors: Record<TaskState, GroupColor> = {
  running: "orange",
  waiting: "yellow",
  success: "green",
  stopped: "grey",
  declined: "grey",
  stuck: "red",
  failed: "red",
};

export async function groupTask(tabId: number, task: string): Promise<TaskGroup | null> {
  try {
    const id = await browser.tabs.group({ tabIds: tabId });
    const group: TaskGroup = { id, task: shortTask(task), startedAt: Date.now() };

    await showTaskState(group, "running");

    return group;
  } catch {
    return null;
  }
}

export async function showTaskState(group: TaskGroup | null, state: TaskState) {
  if (!group) {
    return;
  }

  clearInterval(group.timer);

  if (state === "running") {
    group.timer = setInterval(() => void paint(group, "running"), minute);
  }

  await paint(group, state);
}

// The user may ungroup or close the tab while a task runs, so a failed update is fine.
async function paint(group: TaskGroup, state: TaskState) {
  await browser.tabGroups
    .update(group.id, { title: titleOf(group, state), color: colors[state] })
    .catch(() => undefined);
}

export function titleOf(group: TaskGroup, state: TaskState, now = Date.now()): string {
  if (state === "running") {
    const minutes = Math.floor((now - group.startedAt) / minute);

    return minutes > 0 ? `⏳ ${group.task} · ${minutes}m` : `⏳ ${group.task}`;
  }

  if (state === "waiting") {
    return `⏸ Needs you · ${group.task}`;
  }

  if (state === "success") {
    return `✓ ${group.task}`;
  }

  return state === "stopped" || state === "declined" ? `■ ${group.task}` : `✕ ${group.task}`;
}

export function shortTask(task: string): string {
  const trimmed = task.trim().replace(/\s+/g, " ");

  return trimmed.length > maxTaskLength ? `${trimmed.slice(0, maxTaskLength - 1)}…` : trimmed;
}
