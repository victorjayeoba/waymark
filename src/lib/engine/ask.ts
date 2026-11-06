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
  Plan,
  Question,
  QuestionOption,
  Route,
  RouteStep,
  Snapshot,
} from "../types";

type QuestionOutcome =
  { kind: "continue" } | { kind: "stopped" } | { kind: "declined"; description: string };

export async function askForTypedValues(context: RunContext, route: Route): Promise<boolean> {
  const { values } = context.replay;
  const askedAtStep = blanksPickedOnPage(route.steps);
  const missing = route.blanks.filter(
    (blank) => values[blank] === undefined && !askedAtStep.has(blank),
  );

  for (const blank of missing) {
    const answer = await ask(context, {
      text: `What ${readable(blank)} should I use?`,
      detail: "Your saved route needs it, and the request didn't say.",
      options: [],
    });

    if (answer.kind === "stop") {
      return false;
    }

    values[blank] = answerValue(answer);
  }

  return true;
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

    if (answer.kind === "stop") {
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

  if (answer.kind === "stop") {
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

  return batch.kind === "declined" ? batch : { kind: "continue" };
}

async function ask(context: RunContext, question: Question): Promise<Answer> {
  const { deps, stats } = context;
  const id = deps.progress.start(`Waiting for your answer: ${question.text}`);

  stats.questionsAsked += 1;

  const answer = await deps.ask(question);

  deps.progress.end(id, answer.kind === "stop" ? "stopped" : "done", answerLabel(question, answer));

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

  return step.fingerprint?.name ?? "";
}

function answerValue(answer: Exclude<Answer, { kind: "stop" }>): string {
  return answer.kind === "option" ? answer.option.label : answer.text;
}

function answerLabel(question: Question, answer: Answer): string {
  if (answer.kind === "stop") {
    return `${question.text} Stopped by you.`;
  }

  return `${question.text} You chose ${answerValue(answer)}.`;
}

function elementName(line: string): string {
  return line.match(/"([^"]*)"/)?.[1] ?? line.replace(/^\[\d+\]\s*/, "");
}

function readable(blank: string): string {
  return blank.replace(/\d+$/, "").replace(/-/g, " ");
}
