import type { RunContext } from "./agent";
import type { HandoffKind, HumanCheck, Plan } from "../types";

type HandoffCopy = {
  text: string;
  detail: string;
  done: string;
  note: string;
};

const copy: Record<HandoffKind, HandoffCopy> = {
  captcha: {
    text: "This site wants to check you're human.",
    detail: "Solve it in the page, then press Continue. Waymark never solves these checks itself.",
    done: "You finished the check on the page",
    note: "The user solved the human check themselves.",
  },
  sign_in: {
    text: "Please sign in yourself.",
    detail: "Waymark never types passwords. Sign in on the page, then press Continue.",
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
const maxCardsPerCheck = 2;

export async function waitForHuman(context: RunContext): Promise<boolean> {
  let check = await openCheck(context);

  for (let shown = 0; check; shown += 1) {
    // A solved checkbox CAPTCHA stays on the page, so after asking twice Waymark takes the user's word.
    if (shown === maxCardsPerCheck) {
      context.solvedChecks.add(check.detail);
      return true;
    }

    if (!(await handOff(context, "captcha"))) {
      return false;
    }

    check = await openCheck(context);
  }

  return true;
}

export async function handOffPlan(context: RunContext, plan: Plan, turn: number): Promise<boolean> {
  context.history.push(
    `Turn ${turn}: you handed the page to the user. ${plan.summary ?? ""}`.trim(),
  );

  return handOff(context, plan.handoff ?? "sign_in");
}

export async function handOff(context: RunContext, kind: HandoffKind): Promise<boolean> {
  const { deps, history, stats } = context;
  const { text, detail, done, note } = copy[kind];
  const id = deps.progress.start(`Waiting for you: ${text}`);

  stats.handoffs += 1;

  const answer = await deps.ask({ text, detail, options: [], continueLabel: "Continue" });

  if (answer.kind !== "continue") {
    deps.progress.end(id, "stopped", `${text} Stopped by you.`);
    return false;
  }

  deps.progress.end(id, "done", done);
  history.push(`  ${note}`);

  return true;
}

async function openCheck(context: RunContext): Promise<HumanCheck | null> {
  const check = await context.deps.humanCheck();

  if (!check.ok || !check.data || context.solvedChecks.has(check.data.detail)) {
    return null;
  }

  return check.data;
}
