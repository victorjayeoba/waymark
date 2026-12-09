import type { RunContext } from "./agent";
import type { HandoffKind, Plan } from "../types";

type HandoffCopy = {
  text: string;
  detail: string;
  done: string;
  note: string;
};

const copy: Record<Exclude<HandoffKind, "fill">, HandoffCopy> = {
  captcha: {
    text: "This site wants to check you're human.",
    detail: "Finish it on the page, then press Continue.",
    done: "You finished the check on the page",
    note: "The user solved the human check themselves.",
  },
  sign_in: {
    text: "Please sign in yourself.",
    detail:
      "Sign in on the page, then press Continue. Save a login in Settings and Waymark signs in for you next time.",
    done: "You signed in on the page",
    note: "The user signed in themselves.",
  },
  code: {
    text: "Enter the code yourself.",
    detail: "Waymark never types security codes. Enter it on the page, then press Continue.",
    done: "You entered the code on the page",
    note: "The user entered the code themselves.",
  },
};

export async function handOffPlan(context: RunContext, plan: Plan, turn: number): Promise<boolean> {
  context.history.push(
    `Turn ${turn}: you handed the page to the user. ${plan.summary ?? ""}`.trim(),
  );

  return handOff(context, plan.handoff ?? "sign_in", plan.question);
}

export async function handOff(
  context: RunContext,
  kind: HandoffKind,
  label?: string,
): Promise<boolean> {
  const { deps, history, stats } = context;
  const { text, detail, done, note } =
    kind === "fill" ? fillCopy(label ?? "this field") : copy[kind];
  const id = deps.progress.start(`Waiting for you: ${text}`);

  stats.handoffs += 1;
  await deps.fieldChanges("remember");

  const answer = await deps.ask({ text, detail, options: [], continueLabel: "Continue" });

  if (answer.kind === "cancelled") {
    deps.progress.end(id, "done", `${text} Your agent passed it to you.`);
    return false;
  }

  if (answer.kind !== "continue") {
    deps.progress.end(id, "stopped", `${text} Stopped by you.`);
    return false;
  }

  deps.progress.end(id, "done", done);
  history.push(`  ${note}`);

  const changed = changedFieldsNote(await deps.fieldChanges("compare"));

  if (changed) {
    history.push(`  ${changed}`);
  }

  return true;
}

// Autofill or the user can change other fields while they have the page, so the AI is told
// which ones changed (names only) and checks them instead of trusting what it typed earlier.
export function changedFieldsNote(changed: string[]): string | null {
  if (changed.length === 0) {
    return null;
  }

  return `While the user had the page, these fields changed: ${changed.join(", ")}. Check them before going on.`;
}

function fillCopy(label: string): HandoffCopy {
  return {
    text: `Please fill in ${label} yourself.`,
    detail: "Fill it in on the page, then press Continue.",
    done: `You filled in ${label} on the page`,
    note: `The user filled in ${label} themselves.`,
  };
}
