import type { RunContext } from "./agent";
import { askForDetails } from "./ask";
import { countUsage } from "./replay";

export async function askUpFront(context: RunContext): Promise<boolean> {
  const { deps, stats, task } = context;
  const id = deps.progress.start("Checking what the task needs from you");
  const reply = await deps.intake(task);

  if (reply.kind === "error") {
    deps.progress.end(id, "failed", `Couldn't check what the task needs (${reply.error}).`);
    return true;
  }

  countUsage(stats, reply.usage);

  if (reply.details.length === 0) {
    deps.progress.end(id, "done", "The request has what the task needs");
    return true;
  }

  deps.progress.end(id, "done", "The task needs a few details from you");

  const outcome = await askForDetails(context, {
    text: "Before I start",
    detail: task,
    options: [],
    details: reply.details,
    canSelfFill: true,
    continueLabel: "Start",
  });

  if (outcome.kind !== "given") {
    return false;
  }

  context.details = outcome.details;

  return true;
}
