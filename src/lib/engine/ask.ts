import type { RunContext } from "./agent";
import { runBatch } from "./batch";
import {
  blankValueIn,
  blanksPickedOnPage,
  isChoiceStep,
  missingBlanks,
} from "../memory/route-builder";
import type {
  Answer,
  Choice,
  DetailRequest,
  GivenDetail,
  Plan,
  Question,
  QuestionOption,
  Route,
  RouteStep,
  Snapshot,
} from "../types";

type QuestionOutcome =
  { kind: "continue" } | { kind: "stopped" } | { kind: "declined"; description: string };

type PickedAnswer = Extract<Answer, { kind: "option" | "text" }>;

export type DetailsOutcome =
  { kind: "given"; details: GivenDetail[] } | { kind: "stopped" } | { kind: "cancelled" };

export async function askForTypedValues(context: RunContext, route: Route): Promise<boolean> {
  const { values } = context.replay;
  const askedAtStep = blanksPickedOnPage(route.steps);
  const missing = route.blanks.filter(
    (blank) => values[blank] === undefined && !askedAtStep.has(blank),
  );

  if (missing.length === 0) {
    return true;
  }

  const outcome = await askForDetails(context, {
    text: "Before I start",
    detail: "Your saved route needs these, and the request didn't say.",
    options: [],
    details: missing.map((blank): DetailRequest => ({
      name: blank,
      label: capitalized(readable(blank)),
      kind: "text",
    })),
    continueLabel: "Start",
  });

  if (outcome.kind !== "given") {
    return false;
  }

  for (const detail of outcome.details) {
    values[detail.name] = detail.value ?? "";
  }

  return true;
}

export async function askForDetails(
  context: RunContext,
  question: Question,
): Promise<DetailsOutcome> {
  const { deps, stats } = context;
  const requested = question.details ?? [];
  const id = deps.progress.start(`Waiting for you: ${question.text}`);

  stats.questionsAsked += 1;

  const answer = await deps.ask(question);

  if (answer.kind === "cancelled") {
    deps.progress.end(id, "done", `${question.text} Your agent asks you.`);
    return { kind: "cancelled" };
  }

  if (answer.kind !== "details") {
    deps.progress.end(id, "stopped", `${question.text} Stopped by you.`);
    return { kind: "stopped" };
  }

  deps.progress.end(id, "done", `${question.text} ${filledLabel(answer)}`);

  return {
    kind: "given",
    details: requested.map((request) =>
      answer.selfFill.includes(request.name)
        ? request
        : { ...request, value: answer.values[request.name] ?? "" },
    ),
  };
}

export async function askForStepChoices(context: RunContext, step: RouteStep): Promise<boolean> {
  const { values } = context.replay;

  for (const blank of missingBlanks(step, values)) {
    const options = await pageOptions(context, step, blank);
    const answer = await ask(context, {
      text: `Which ${readable(blank)}?`,
      detail:
        options.length > 0
          ? "You didn't say, and this page needs one."
          : "You didn't say. Type it and Waymark will look for it on the page.",
      options,
    });

    if (!answer) {
      return false;
    }

    values[blank] = answerValue(answer);
  }

  return true;
}

export async function answerPlanQuestion(
  context: RunContext,
  plan: Plan,
  snapshot: Snapshot,
  turn: number,
): Promise<QuestionOutcome> {
  const options = (plan.options ?? []).flatMap((index) => {
    const line = snapshot.elements[index];

    return line ? [{ index, label: elementName(line) }] : [];
  });
  const answer = await ask(context, {
    text: plan.question ?? "Which one should I pick?",
    detail: plan.thought,
    options,
  });

  if (!answer) {
    return { kind: "stopped" };
  }

  if (answer.kind === "text") {
    context.history.push(
      `Turn ${turn}: you asked "${plan.question}" and the user answered "${answer.text}".`,
    );
    return { kind: "continue" };
  }

  const { option } = answer;

  context.history.push(
    `Turn ${turn}: you asked "${plan.question}" and the user chose ${option.label}.`,
  );
  context.turnSteps = [];
  context.startUrl ??= snapshot.url;

  const batch = await runBatch(
    [{ kind: "click", index: option.index, blank: plan.blank, value: option.label }],
    snapshot,
    context,
  );

  return batch.kind === "declined" || batch.kind === "stopped" ? batch : { kind: "continue" };
}

async function ask(context: RunContext, question: Question): Promise<PickedAnswer | null> {
  const { deps, stats } = context;
  const id = deps.progress.start(`Waiting for your answer: ${question.text}`);

  stats.questionsAsked += 1;

  const answer = await deps.ask(question);

  if (answer.kind === "cancelled") {
    deps.progress.end(id, "done", `${question.text} Your agent asks you.`);
    return null;
  }

  if (answer.kind !== "option" && answer.kind !== "text") {
    deps.progress.end(id, "stopped", `${question.text} Stopped by you.`);
    return null;
  }

  deps.progress.end(id, "done", `${question.text} You chose ${answerValue(answer)}.`);

  return answer;
}

async function pageOptions(
  context: RunContext,
  step: RouteStep,
  blank: string,
): Promise<QuestionOption[]> {
  if (!step.fingerprint || !isChoiceStep(step)) {
    return [];
  }

  const choices = await context.deps.choices(step.fingerprint);

  return choices.ok ? toOptions(choices.data, templateOf(step), blank) : [];
}

function toOptions(choices: Choice[], template: string, blank: string): QuestionOption[] {
  const seen = new Set<string>();

  return choices.flatMap((choice) => {
    const label = blankValueIn(template, choice.name, blank) ?? choice.name;

    if (label === "" || seen.has(label)) {
      return [];
    }

    seen.add(label);
    return [{ index: choice.index, label }];
  });
}

function templateOf(step: RouteStep): string {
  if (step.action.kind === "select") {
    return step.action.option;
  }

  return step.fingerprint?.row ?? step.fingerprint?.name ?? "";
}

function answerValue(answer: PickedAnswer): string {
  return answer.kind === "option" ? answer.option.label : answer.text;
}

function elementName(line: string): string {
  return line.match(/"([^"]*)"/)?.[1] ?? line.replace(/^\[\d+\]\s*/, "");
}

function readable(blank: string): string {
  return blank.replace(/\d+$/, "").replace(/-/g, " ");
}

function filledLabel(answer: Extract<Answer, { kind: "details" }>): string {
  const given = Object.keys(answer.values).length;
  const yours = answer.selfFill.length;

  return yours > 0
    ? `You filled in ${given}, and will do ${yours} yourself.`
    : `You filled in ${given}.`;
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
