import type {
  Check,
  Fingerprint,
  FingerprintAttributes,
  PageAction,
  PlannedAction,
  Result,
  RiskLevel,
  Route,
  RouteStep,
  SecretKind,
} from "../types";

export type RecordedStep = {
  action: PlannedAction;
  fingerprint?: Fingerprint;
  risk: RiskLevel;
  optional?: boolean;
  secret?: SecretKind;
};

export type BuildRouteInput = {
  id: string;
  task: string;
  domain: string;
  replayed?: RouteStep[];
  values?: Values;
  startUrl?: string;
  steps: RecordedStep[];
  check: Check;
  now: number;
};

type Values = Record<string, string>;

const blankPattern = /\{([a-z][\w-]*)\}/gi;

export function toPageAction(action: PlannedAction): PageAction {
  const { risk: _risk, blank: _blank, value: _value, optional: _optional, ...pageAction } = action;

  return pageAction as PageAction;
}

export function buildRoute(input: BuildRouteInput): Route | null {
  const replayed = input.replayed ?? [];
  // Screen positions from tier 3 don't survive layout changes, so a run that needed one isn't saved.
  const unreplayable = input.steps.some(
    (step) => step.action.kind === "click_at" || ("index" in step.action && !step.fingerprint),
  );

  if (replayed.length + input.steps.length === 0 || unreplayable) {
    return null;
  }

  const values = usedValues(replayed, input.values ?? {});
  let unnamed = 0;
  const nextUnnamed = () => {
    do {
      unnamed += 1;
    } while (`text${unnamed}` in values);

    return `text${unnamed}`;
  };
  const allSteps = [
    ...replayed,
    ...input.steps.map((step) => withoutRowText(templateStep(step, values, nextUnnamed))),
  ];
  const steps = allSteps.slice(0, allSteps.findLastIndex((step) => !step.optional) + 1);
  const done = templateCheck(input.check, values);

  // A URL check that still holds a request value would store that value, so the route isn't saved.
  if (steps.length === 0 || (done.kind === "url_matches" && leaksValue(done.pattern, values))) {
    return null;
  }

  return {
    id: input.id,
    domain: input.domain,
    description: templateText(input.task, values),
    blanks: Object.keys(values),
    startUrl: input.startUrl ? startPageOf(input.startUrl, values) : undefined,
    steps,
    done,
    stats: { runs: 1, successes: 1, failStreak: 0, lastSuccess: input.now },
    stale: false,
    createdAt: input.now,
    version: 1,
  };
}

export function repairedStep(
  step: RouteStep,
  fingerprint: Fingerprint,
  values: Values,
): RouteStep | null {
  const [blank, ...otherBlanks] = new Set(blanksIn(fingerprintTexts(step.fingerprint)));

  if (blank === undefined) {
    return withoutRowText({ ...step, fingerprint });
  }

  const value = values[blank];

  if (otherBlanks.length > 0 || value === undefined) {
    return null;
  }

  const templated = templateFingerprint(fingerprint, blank, value);

  return templated ? { ...step, fingerprint: templated } : null;
}

export function missingBlanks(step: RouteStep, values: Values): string[] {
  return [...new Set(blanksIn(stepTexts(step)))].filter((blank) => values[blank] === undefined);
}

export function blanksPickedOnPage(steps: RouteStep[]): Set<string> {
  const picked = new Set(blanksIn(steps.filter(isChoiceStep).flatMap(stepTexts)));
  const typed = blanksIn(steps.filter((step) => !isChoiceStep(step)).flatMap(stepTexts));

  for (const blank of typed) {
    picked.delete(blank);
  }

  return picked;
}

export function isChoiceStep(step: RouteStep): boolean {
  return step.action.kind === "click" || step.action.kind === "select";
}

export function blankValueIn(template: string, text: string, blank: string): string | null {
  const pattern = template
    .split(`{${blank}}`)
    .map((part) => escapeRegExp(part).replace(/\\\{[a-z][\w-]*\\\}/gi, ".+?"))
    .join("(.+)");
  const match = new RegExp(`^${pattern}$`, "iu").exec(text.trim());
  const value = match?.[1]?.trim();

  return value ? value : null;
}

export function startPageOf(url: string, values: Values): string | undefined {
  const page = httpUrl(url);

  if (!page) {
    return undefined;
  }

  return leaksValue(page.pathname, values) ? undefined : `${page.origin}${page.pathname}`;
}

export function isStartPage(url: string, startUrl: string): boolean {
  const page = httpUrl(url);

  return (
    page !== null &&
    withoutTrailingSlash(`${page.origin}${page.pathname}`) === withoutTrailingSlash(startUrl)
  );
}

export function fillStep(step: RouteStep, values: Values): Result<RouteStep> {
  try {
    return {
      ok: true,
      data: {
        ...step,
        action: fillAction(step.action, values),
        fingerprint: step.fingerprint ? fillFingerprint(step.fingerprint, values) : undefined,
      },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Missing value." };
  }
}

export function fillCheck(check: Check, values: Values): Result<Check> {
  try {
    if (check.kind === "text_present") {
      return { ok: true, data: { ...check, text: fillText(check.text, values) } };
    }

    return { ok: true, data: { ...check, pattern: fillUrlPattern(check.pattern, values) } };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Missing value." };
  }
}

export function templateText(text: string, values: Values): string {
  const entries = Object.entries(values)
    .filter(([, value]) => value.trim() !== "")
    .sort(([, first], [, second]) => second.length - first.length);

  return entries.reduce(
    (current, [name, value]) => current.replace(valuePattern(value), `{${name}}`),
    text,
  );
}

export function fillText(text: string, values: Values): string {
  return text.replace(blankPattern, (_match, name: string) => {
    const value = values[name];

    if (value === undefined) {
      throw new Error(`No value for {${name}}.`);
    }

    return value;
  });
}

export function fillKnownBlanks(text: string, values: Values): string {
  return text.replace(blankPattern, (blank, name: string) => values[name] ?? blank);
}

function templateStep(step: RecordedStep, values: Values, nextUnnamed: () => string): RouteStep {
  const action = toPageAction(step.action);
  const { blank, value } = step.action;

  if (action.kind === "type") {
    // Privacy: a password field is filled from the local vault at run time, so the route stores
    // no value and no blank for it. See VISION.md §9.
    if (step.secret === "password") {
      return { ...step, action: { ...action, text: "" } };
    }

    const name = blank ?? nextUnnamed();

    values[name] ??= action.text;

    return { ...step, action: { ...action, text: `{${name}}` } };
  }

  if (action.kind === "select" && blank) {
    values[blank] ??= action.option;

    return { ...step, action: { ...action, option: `{${blank}}` } };
  }

  if (action.kind === "pick_date" && blank) {
    values[blank] ??= action.date;

    return { ...step, action: { ...action, date: `{${blank}}` } };
  }

  // A file is always the user's own, so it is a blank even when the AI didn't name one.
  if (action.kind === "upload") {
    const name = blank ?? (values.file === undefined ? "file" : nextUnnamed());

    values[name] ??= action.files.join("\n");

    return { ...step, action: { ...action, files: [`{${name}}`] } };
  }

  if (action.kind === "click" && blank && value && step.fingerprint) {
    const templated = templateFingerprint(step.fingerprint, blank, value);

    if (templated) {
      values[blank] ??= value;

      return { ...step, action, fingerprint: templated };
    }
  }

  if (action.kind === "goto") {
    return { ...step, action: { ...action, url: templateText(action.url, values) } };
  }

  return { ...step, action };
}

function templateFingerprint(
  fingerprint: Fingerprint,
  blank: string,
  value: string,
): Fingerprint | null {
  const contains = (text: string) => valuePattern(value, "iu").test(text);
  const swap = (text: string) => text.replace(valuePattern(value), `{${blank}}`);
  const named = contains(fingerprint.name) || contains(fingerprint.text ?? "");

  if (!named && !contains(fingerprint.row ?? "")) {
    return null;
  }

  const attrs: FingerprintAttributes = {};

  for (const [key, attribute] of Object.entries(fingerprint.attrs ?? {})) {
    if (typeof attribute === "string" && contains(attribute)) {
      attrs[key as keyof FingerprintAttributes] = swap(attribute);
    }
  }

  return {
    role: fingerprint.role,
    tag: fingerprint.tag,
    name: swap(fingerprint.name),
    text: fingerprint.text ? swap(fingerprint.text) : undefined,
    attrs: Object.keys(attrs).length > 0 ? attrs : undefined,
    near: fingerprint.near,
    row: named ? undefined : `{${blank}}`,
  };
}

// Privacy: a row's text is page content, so a route keeps a row only as the blank it was picked by.
function withoutRowText(step: RouteStep): RouteStep {
  const row = step.fingerprint?.row;

  if (!step.fingerprint || row === undefined || /^\{[a-z][\w-]*\}$/i.test(row)) {
    return step;
  }

  const { row: _row, ...fingerprint } = step.fingerprint;

  return { ...step, fingerprint };
}

function templateCheck(check: Check, values: Values): Check {
  if (check.kind === "text_present") {
    return { ...check, text: templateText(check.text, values) };
  }

  return { ...check, pattern: templateUrlPattern(check.pattern, values) };
}

function templateUrlPattern(pattern: string, values: Values): string {
  const entries = Object.entries(values)
    .filter(([, value]) => value.trim() !== "")
    .sort(([, first], [, second]) => second.length - first.length);

  return entries.reduce((current, [name, value]) => {
    const forms = urlForms(value).flatMap((form) => [form, escapeRegExp(form)]);

    return forms.reduce((text, form) => text.replace(valuePattern(form), `{${name}}`), current);
  }, pattern);
}

function fillUrlPattern(pattern: string, values: Values): string {
  return pattern.replace(blankPattern, (_match, name: string) => {
    const value = values[name];

    if (value === undefined) {
      throw new Error(`No value for {${name}}.`);
    }

    return `(?:${urlForms(value).map(escapeRegExp).join("|")})`;
  });
}

function urlForms(value: string): string[] {
  const trimmed = value.trim();
  const forms = [
    trimmed,
    encodeURIComponent(trimmed),
    trimmed.replace(/\s+/g, "+"),
    trimmed.replace(/\s+/g, "-"),
    trimmed.replace(/\s+/g, "_"),
  ];

  return [...new Set(forms)];
}

function leaksValue(text: string, values: Values): boolean {
  const words = ` ${plainWords(safeDecode(text.replace(blankPattern, " ")))} `;

  return Object.values(values).some((value) => {
    const valueWords = plainWords(value);

    return valueWords !== "" && words.includes(` ${valueWords} `);
  });
}

function fillAction(action: PageAction, values: Values): PageAction {
  if (action.kind === "type") {
    return { ...action, text: fillText(action.text, values) };
  }

  if (action.kind === "select") {
    return { ...action, option: fillText(action.option, values) };
  }

  if (action.kind === "pick_date") {
    return { ...action, date: fillText(action.date, values) };
  }

  if (action.kind === "upload") {
    return {
      ...action,
      files: action.files.flatMap((file) => fillText(file, values).split("\n")).filter(Boolean),
    };
  }

  if (action.kind === "goto") {
    return { ...action, url: fillText(action.url, values) };
  }

  return action;
}

function fillFingerprint(fingerprint: Fingerprint, values: Values): Fingerprint {
  const attrs: FingerprintAttributes = {};

  for (const [key, attribute] of Object.entries(fingerprint.attrs ?? {})) {
    if (typeof attribute === "string") {
      attrs[key as keyof FingerprintAttributes] = fillText(attribute, values);
    }
  }

  return {
    ...fingerprint,
    name: fillText(fingerprint.name, values),
    text: fingerprint.text ? fillText(fingerprint.text, values) : undefined,
    attrs: fingerprint.attrs ? attrs : undefined,
    row: fingerprint.row ? fillText(fingerprint.row, values) : undefined,
  };
}

function httpUrl(url: string): URL | null {
  try {
    const parsed = new URL(url);

    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed : null;
  } catch {
    return null;
  }
}

function plainWords(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function withoutTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function usedValues(steps: RouteStep[], values: Values): Values {
  const used: Values = {};

  for (const blank of blanksIn(steps.flatMap(stepTexts))) {
    const value = values[blank];

    if (value !== undefined) {
      used[blank] = value;
    }
  }

  return used;
}

function stepTexts(step: RouteStep): string[] {
  const { action } = step;
  const texts = fingerprintTexts(step.fingerprint);

  if (action.kind === "type") {
    return [action.text, ...texts];
  }

  if (action.kind === "select") {
    return [action.option, ...texts];
  }

  if (action.kind === "pick_date") {
    return [action.date, ...texts];
  }

  if (action.kind === "upload") {
    return [...action.files, ...texts];
  }

  if (action.kind === "goto") {
    return [action.url, ...texts];
  }

  return texts;
}

function fingerprintTexts(fingerprint: Fingerprint | undefined): string[] {
  if (!fingerprint) {
    return [];
  }

  const attributes = Object.values(fingerprint.attrs ?? {}).filter(
    (attribute): attribute is string => typeof attribute === "string",
  );

  return [fingerprint.name, fingerprint.text ?? "", fingerprint.row ?? "", ...attributes];
}

function blanksIn(texts: string[]): string[] {
  return texts.flatMap((text) =>
    Array.from(text.matchAll(blankPattern)).flatMap((match) => match[1] ?? []),
  );
}

function valuePattern(value: string, flags = "giu"): RegExp {
  const escaped = escapeRegExp(value.trim());

  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, flags);
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
