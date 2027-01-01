import type { AgentDeps, ConfirmRequest } from "../src/lib/engine/agent";
import type { IntakeReply, MatchReply, PlanReply } from "../src/lib/engine/planner";
import type { PlanInput } from "../src/lib/engine/prompts";
import type {
  ActionReport,
  Answer,
  ActionStepResult,
  Choice,
  DetailRequest,
  FieldPhase,
  Fingerprint,
  PageAction,
  Plan,
  Question,
  Route,
  RouteMatch,
  RouteStep,
  Snapshot,
} from "../src/lib/types";

export const usage = { promptTokens: 1000, completionTokens: 100 };

export const shopPage: Snapshot = {
  url: "https://shop.example/product",
  title: "Red dress",
  headings: ["Red dress"],
  elements: [
    '[0] textbox "Search"',
    '[1] radio "M" checked=false group="Size"',
    '[2] button "Add to cart"',
    '[3] button "Proceed to checkout"',
  ],
  omitted: 0,
};

export const paymentPage: Snapshot = {
  url: "https://pay.example/checkout/payment?ref=abc123",
  title: "Payment",
  headings: ["Pay for your order"],
  elements: ['[0] button "Pay now"'],
  omitted: 0,
};

type Harness = {
  deps: AgentDeps;
  acted: PageAction[][];
  confirmations: ConfirmRequest[];
  steps: string[];
  saved: Route[];
  recorded: { id: string; succeeded: boolean }[];
  planCalls: () => number;
  repairCalls: () => number;
  intakeCalls: () => number;
  planInputs: PlanInput[];
  questions: Question[];
  targetWaits: (number | undefined)[];
  fieldPhases: FieldPhase[];
};

type HarnessOptions = {
  checkPasses?: boolean[];
  approve?: boolean;
  failAction?: string;
  routes?: Route[];
  match?: RouteMatch | null;
  missingTargets?: string[];
  repairChoice?: number;
  canLook?: boolean;
  pointLabel?: string;
  snapshot?: Snapshot;
  answers?: Answer[];
  choices?: Choice[];
  popup?: FakePopup;
  closeControlNames?: string[];
  secretFields?: Record<number, "sign_in" | "code">;
  fullAccess?: boolean;
  intake?: DetailRequest[];
  changedFields?: string[];
  snapshotFails?: boolean;
  pageAfterActs?: Snapshot;
  total?: string;
  dialogOn?: { index: number; message: string };
};

type FakePopup = {
  opensAfterActs: number;
  names: string[];
  blocks: string[];
  closeControl?: { index: number; label: string };
};

const elementNames = [
  "Search",
  "M",
  "Add to cart",
  "Proceed to checkout",
  "Accept all",
  "No thanks",
];

export function plan(fields: Partial<Plan>): PlanReply {
  return {
    kind: "plan",
    usage,
    plan: { thought: "", status: "continue", actions: [], ...fields },
  };
}

function fingerprintFor(index: number): Fingerprint {
  return { role: index === 1 ? "radio" : "button", name: elementNames[index] ?? "", tag: "button" };
}

export function harness(replies: PlanReply[], options: HarnessOptions = {}): Harness {
  const acted: PageAction[][] = [];
  const confirmations: ConfirmRequest[] = [];
  const steps: string[] = [];
  const saved: Route[] = [];
  const recorded: { id: string; succeeded: boolean }[] = [];
  const checks = [...(options.checkPasses ?? [true])];
  let nextStep = 0;
  let plans = 0;
  let repairs = 0;
  let intakes = 0;
  const planInputs: PlanInput[] = [];
  const questions: Question[] = [];
  const answers = [...(options.answers ?? [])];
  const targetWaits: (number | undefined)[] = [];
  const fieldPhases: FieldPhase[] = [];
  const { popup } = options;
  let acts = 0;
  let popupOpen = false;
  const closesPopup = (action: PageAction) =>
    "index" in action &&
    (popup?.names.includes(elementNames[action.index] ?? "") ||
      action.index === popup?.closeControl?.index);

  const deps: AgentDeps = {
    domain: "shop.example",
    snapshot: async () => {
      if (options.snapshotFails && acted.length === 0) {
        return { ok: false, error: "Waymark can't run on this page." };
      }

      const later = acted.length > 0 ? options.pageAfterActs : undefined;

      return { ok: true, data: later ?? options.snapshot ?? shopPage };
    },
    plan: async (input) => {
      plans += 1;
      planInputs.push({ ...input, history: [...input.history] });
      return replies.shift() ?? plan({ status: "stuck", summary: "out of replies" });
    },
    act: async (actions, acceptDialogs) => {
      acted.push(actions);

      const steps = actions.map((action): ActionStepResult => {
        const name = "index" in action ? elementNames[action.index] : undefined;
        const blocked = popupOpen && name !== undefined && (popup?.blocks.includes(name) ?? false);
        const handoff = action.kind === "type" ? options.secretFields?.[action.index] : undefined;

        if (popupOpen && closesPopup(action)) {
          popupOpen = false;
        }

        if (options.dialogOn && "index" in action && action.index === options.dialogOn.index) {
          const dialog = acceptDialogs ? undefined : options.dialogOn.message;

          return { label: `did ${action.kind}`, ok: !dialog, via: "debugger", dialog };
        }

        if (handoff) {
          return { label: "Type into a secret field", ok: false, via: "debugger", handoff };
        }

        return {
          label: `did ${action.kind === "goto" ? action.url : action.kind}`,
          ok: !blocked && action.kind !== options.failAction,
          via: "debugger",
          error: blocked || action.kind === options.failAction ? "covered by a popup" : undefined,
          fingerprint: "index" in action ? fingerprintFor(action.index) : undefined,
          closeControl: options.closeControlNames?.includes(name ?? "") ? true : undefined,
          blocked: blocked ? true : undefined,
        };
      });
      const refused = steps.findIndex((step) => step.handoff || step.dialog);
      const report: ActionReport = { steps: refused === -1 ? steps : steps.slice(0, refused + 1) };

      acts += 1;

      if (popup && acts === popup.opensAfterActs) {
        popupOpen = true;
      }

      return { ok: true, data: report };
    },
    check: async () => {
      const passed = checks.shift() ?? false;

      return { ok: true, data: { passed, detail: passed ? "found" : "not found" } };
    },
    confirm: async (request) => {
      confirmations.push(request);
      return options.approve ?? false;
    },
    fullAccess: options.fullAccess ?? false,
    ask: async (question) => {
      questions.push(question);
      return answers.shift() ?? { kind: "stop" };
    },
    choices: async () => ({ ok: true, data: options.choices ?? [] }),
    closeControl: async () =>
      popup?.closeControl
        ? { ok: true, data: popup.closeControl }
        : { ok: false, error: "No close button" },
    routes: async () => options.routes ?? [],
    match: async (): Promise<MatchReply> => ({
      kind: "match",
      match: options.match ?? null,
      usage,
    }),
    intake: async (): Promise<IntakeReply> => {
      intakes += 1;

      return options.intake
        ? { kind: "intake", details: options.intake, usage }
        : { kind: "error", error: "No intake in this test." };
    },
    repair: async () => {
      repairs += 1;

      return {
        kind: "repair",
        usage,
        choice: { index: options.repairChoice ?? null, reason: "nothing does the same job" },
      };
    },
    target: async (fingerprint, waitMilliseconds) => {
      targetWaits.push(waitMilliseconds);

      if (popup?.names.includes(fingerprint.name) && !popupOpen) {
        return { ok: false, error: `Couldn't find "${fingerprint.name}"` };
      }

      if (options.missingTargets?.includes(fingerprint.name)) {
        return { ok: false, error: `Couldn't find "${fingerprint.name}"` };
      }

      const index = elementNames.indexOf(fingerprint.name);

      return {
        ok: true,
        data: { index: index === -1 ? 0 : index, label: `button "${fingerprint.name}"` },
      };
    },
    canLook: options.canLook ?? false,
    screenshot: async () => ({
      ok: true,
      data: { dataUrl: "data:image/jpeg;base64,AAAA", width: 800, height: 600 },
    }),
    inspect: async () => ({ ok: true, data: { label: options.pointLabel ?? "canvas" } }),
    fieldChanges: async (phase) => {
      fieldPhases.push(phase);
      return phase === "compare" ? (options.changedFields ?? []) : [];
    },
    pageTotal: async () => options.total ?? null,
    saveRoute: async (route) => {
      saved.push(route);
    },
    recordRoute: async (id, succeeded) => {
      recorded.push({ id, succeeded });
    },
    newId: () => "new-route",
    shouldStop: () => false,
    progress: {
      start: (label) => {
        steps.push(label);
        nextStep += 1;
        return String(nextStep);
      },
      end: () => undefined,
    },
  };

  return {
    deps,
    acted,
    confirmations,
    steps,
    saved,
    recorded,
    planCalls: () => plans,
    repairCalls: () => repairs,
    intakeCalls: () => intakes,
    planInputs,
    questions,
    targetWaits,
    fieldPhases,
  };
}

export const sizeStep: RouteStep = {
  action: { kind: "click", index: 0 },
  fingerprint: { role: "radio", name: "{size}", tag: "button" },
  risk: "safe",
};

export const cartStep: RouteStep = {
  action: { kind: "click", index: 0 },
  fingerprint: { role: "button", name: "Add to cart", tag: "button" },
  risk: "reversible",
};

export const renamedCartStep: RouteStep = {
  ...cartStep,
  fingerprint: { role: "button", name: "Add to bag", tag: "button" },
};

export function savedRoute(overrides: Partial<Route> = {}): Route {
  return {
    id: "route-1",
    domain: "shop.example",
    description: "Add size {size} to my cart",
    blanks: ["size"],
    steps: [sizeStep, cartStep],
    done: { kind: "text_present", text: "Added to cart" },
    stats: { runs: 1, successes: 1, failStreak: 0 },
    stale: false,
    createdAt: 0,
    version: 1,
    ...overrides,
  };
}
