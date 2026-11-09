import { afterEach, describe, expect, it, vi } from "vitest";
import {
  maxPlanningTurns,
  maxScreenshots,
  noPageNote,
  runTask,
  withoutAi,
} from "../src/lib/engine/agent";
import { waitForCheck } from "../src/lib/engine/replay";
import type { Answer, Choice, DetailRequest, RouteStep, Snapshot } from "../src/lib/types";
import {
  usage,
  paymentPage,
  shopPage,
  plan,
  harness,
  sizeStep,
  cartStep,
  renamedCartStep,
  savedRoute,
} from "./agent-harness";

describe("runTask", () => {
  it("runs a batch, then finishes when the done check passes", async () => {
    const { deps, acted } = harness([
      plan({
        thought: "Pick size M and add to cart.",
        actions: [
          { kind: "click", index: 1, risk: "safe" },
          { kind: "click", index: 2, risk: "reversible" },
        ],
      }),
      plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } }),
    ]);

    const result = await runTask("Add size M to cart", deps);

    expect(result.outcome).toBe("success");
    expect(acted).toEqual([
      [
        { kind: "click", index: 1 },
        { kind: "click", index: 2 },
      ],
    ]);
    expect(result.stats).toEqual({
      aiCalls: 2,
      promptTokens: 2000,
      completionTokens: 200,
      actions: 2,
      brokenSteps: 0,
      repairedSteps: 0,
      screenshots: 0,
      questionsAsked: 0,
      skippedSteps: 0,
      closedPopups: 0,
      handoffs: 0,
      failedActions: 0,
    });
  });

  it("starts on a tab with no page by opening the site, and saves the route for that site", async () => {
    const { deps, planInputs, acted, saved } = harness(
      [
        plan({ actions: [{ kind: "goto", url: "https://shop.example/product", risk: "safe" }] }),
        plan({ actions: [{ kind: "click", index: 2, risk: "reversible" }] }),
        plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } }),
      ],
      { snapshotFails: true },
    );

    const result = await runTask("Add the dress to my cart", { ...deps, domain: "" });

    expect(result.outcome).toBe("success");
    expect(planInputs[0]?.snapshot.elements).toEqual([]);
    expect(planInputs[0]?.history).toContain(noPageNote);
    expect(acted[0]).toEqual([{ kind: "goto", url: "https://shop.example/product" }]);
    expect(saved[0]?.domain).toBe("shop.example");
  });

  it("ends at the payment page after an approved payment step, without asking the AI again", async () => {
    const { deps, saved, planCalls } = harness(
      [plan({ actions: [{ kind: "click", index: 3, risk: "consequential" }] })],
      { approve: true, pageAfterActs: paymentPage },
    );

    const result = await runTask("Buy the red dress", deps);

    expect(result).toMatchObject({ outcome: "success", routeSaved: true });
    expect(result.summary).toContain("The payment page is open");
    expect(planCalls()).toBe(1);
    expect(saved[0]?.done).toMatchObject({ kind: "url_matches" });
  });

  it("counts failed actions in the run stats", async () => {
    const { deps } = harness([plan({ actions: [{ kind: "click", index: 2, risk: "safe" }] })], {
      failAction: "click",
    });

    const result = await runTask("Add the dress to my cart", deps);

    expect(result.stats.failedActions).toBe(1);
  });

  it("does not trust a done claim when the page check fails", async () => {
    const { deps } = harness(
      [
        plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } }),
        plan({ status: "done", check: { kind: "text_present", text: "Cart (1)" } }),
      ],
      { checkPasses: [false, true] },
    );

    const result = await runTask("Add to cart", deps);

    expect(result.outcome).toBe("success");
    expect(result.stats.aiCalls).toBe(2);
  });

  it("asks before a consequential step and stops when the user says no", async () => {
    const { deps, acted, confirmations } = harness([
      plan({
        actions: [
          { kind: "click", index: 2, risk: "reversible" },
          { kind: "click", index: 3, risk: "safe" },
        ],
      }),
    ]);

    const result = await runTask("Buy the dress", deps);

    expect(result.outcome).toBe("declined");
    expect(acted).toEqual([[{ kind: "click", index: 2 }]]);
    expect(confirmations[0]?.description).toBe('clicking button "Proceed to checkout"');
    expect(confirmations[0]?.reason).toContain("money");
  });

  it("runs the consequential step only after the user approves", async () => {
    const { deps, acted } = harness(
      [
        plan({ actions: [{ kind: "click", index: 3, risk: "consequential" }] }),
        plan({ status: "done", check: { kind: "url_matches", pattern: "/checkout" } }),
      ],
      { approve: true },
    );

    const result = await runTask("Go to checkout", deps);

    expect(result.outcome).toBe("success");
    expect(acted).toEqual([[{ kind: "click", index: 3 }]]);
  });

  it("rejects actions on elements that are not in the snapshot", async () => {
    const { deps, acted } = harness([
      plan({ actions: [{ kind: "click", index: 99 }] }),
      plan({ status: "stuck", summary: "Can't find it." }),
    ]);

    const result = await runTask("Click something", deps);

    expect(acted).toEqual([]);
    expect(result.outcome).toBe("stuck");
  });

  it("asks the AI again after an invalid reply", async () => {
    const { deps } = harness([
      { kind: "invalid", error: "not JSON", usage },
      plan({ status: "done", check: { kind: "text_present", text: "ok" } }),
    ]);

    const result = await runTask("Anything", deps);

    expect(result.outcome).toBe("success");
    expect(result.stats.aiCalls).toBe(2);
  });

  it("stops at the planning limit instead of looping forever", async () => {
    const replies = Array.from({ length: 20 }, (_, page) =>
      plan({ actions: [{ kind: "goto", url: `https://shop.example/page-${page}` }] }),
    );
    const { deps } = harness(replies);

    const result = await runTask("Never ending", deps);

    expect(result.outcome).toBe("stuck");
    expect(result.stats.aiCalls).toBe(maxPlanningTurns);
  });

  it("says where it stopped and what last worked when it gets stuck", async () => {
    const { deps } = harness([
      plan({ actions: [{ kind: "click", index: 2, risk: "reversible" }] }),
      plan({ status: "stuck", summary: "Size L is sold out." }),
    ]);

    const result = await runTask("Add size L to my cart", deps);

    expect(result.outcome).toBe("stuck");
    expect(result.summary).toBe(
      'Size L is sold out. It stopped on "Red dress". The last step that worked: did click. The page is left as it is, so you can take over from here.',
    );
  });

  it("fails cleanly when the AI provider errors", async () => {
    const { deps } = harness([{ kind: "error", error: "The API key was rejected." }]);

    const result = await runTask("Anything", deps);

    expect(result).toMatchObject({ outcome: "failed", summary: "The API key was rejected." });
  });

  it("feeds failed actions back to the AI and keeps going", async () => {
    const { deps } = harness(
      [
        plan({ actions: [{ kind: "click", index: 2 }] }),
        plan({ status: "done", check: { kind: "text_present", text: "ok" } }),
      ],
      { failAction: "click" },
    );

    const result = await runTask("Add to cart", deps);

    expect(result.outcome).toBe("success");
    expect(result.stats.actions).toBe(1);
  });

  it("saves a route with templated values after a planned success", async () => {
    const { deps, saved } = harness([
      plan({
        actions: [
          { kind: "click", index: 1, blank: "size", value: "M", risk: "safe" },
          { kind: "click", index: 2, risk: "reversible" },
        ],
      }),
      plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } }),
    ]);

    const result = await runTask("Add size M to my cart", deps);

    expect(result.routeSaved).toBe(true);
    expect(saved[0]).toMatchObject({
      id: "new-route",
      domain: "shop.example",
      startUrl: "https://shop.example/product",
      description: "Add size {size} to my cart",
      blanks: ["size"],
      done: { kind: "text_present", text: "Added to cart" },
    });
    expect(saved[0]?.steps.map((step) => step.fingerprint?.name)).toEqual([
      "{size}",
      "Add to cart",
    ]);
  });
});

describe("runTask with saved routes", () => {
  it("replays a matching route with one AI call and no planning", async () => {
    const { deps, acted, recorded, planCalls } = harness([], {
      routes: [savedRoute()],
      match: { routeId: "route-1", values: { size: "M" } },
    });

    const result = await runTask("Add size M to my cart", deps);

    expect(result).toMatchObject({ outcome: "success", replayed: true });
    expect(result.stats.aiCalls).toBe(1);
    expect(planCalls()).toBe(0);
    expect(acted).toEqual([[{ kind: "click", index: 1 }], [{ kind: "click", index: 2 }]]);
    expect(recorded).toEqual([{ id: "route-1", succeeded: true }]);
  });

  it("falls back to planning when repair finds nothing, keeping the replayed steps", async () => {
    const { deps, saved, recorded, repairCalls } = harness(
      [
        plan({ actions: [{ kind: "click", index: 2, risk: "reversible" }] }),
        plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } }),
      ],
      {
        routes: [savedRoute()],
        match: { routeId: "route-1", values: { size: "M" } },
        missingTargets: ["Add to cart"],
      },
    );

    const result = await runTask("Add size M to my cart", deps);

    expect(result).toMatchObject({ outcome: "success", replayed: false, routeSaved: true });
    expect(recorded).toEqual([{ id: "route-1", succeeded: false }]);
    expect(repairCalls()).toBe(1);
    expect(result.stats).toMatchObject({ aiCalls: 4, brokenSteps: 1, repairedSteps: 0 });
    expect(saved[0]).toMatchObject({ id: "route-1", blanks: ["size"] });
    expect(saved[0]?.steps.map((step) => step.fingerprint?.name)).toEqual([
      "{size}",
      "Add to cart",
    ]);
  });

  it("repairs a changed step, saves the fix, and the next replay needs one call", async () => {
    const route = savedRoute({ steps: [sizeStep, renamedCartStep] });
    const match = { routeId: "route-1", values: { size: "M" } };
    const first = harness([], {
      routes: [route],
      match,
      missingTargets: ["Add to bag"],
      repairChoice: 2,
    });

    const repairedRun = await runTask("Add size M to my cart", first.deps);

    expect(repairedRun).toMatchObject({ outcome: "success", replayed: true });
    expect(repairedRun.summary).toContain("repaired 1 step");
    expect(repairedRun.stats).toMatchObject({ aiCalls: 2, brokenSteps: 1, repairedSteps: 1 });
    expect(first.planCalls()).toBe(0);
    expect(first.acted).toEqual([[{ kind: "click", index: 1 }], [{ kind: "click", index: 2 }]]);
    expect(first.recorded).toEqual([{ id: "route-1", succeeded: true }]);
    expect(first.saved[0]?.steps.map((step) => step.fingerprint?.name)).toEqual([
      "{size}",
      "Add to cart",
    ]);

    const second = harness([], { routes: first.saved, match, missingTargets: ["Add to bag"] });
    const nextRun = await runTask("Add size M to my cart", second.deps);

    expect(nextRun).toMatchObject({ outcome: "success", replayed: true });
    expect(nextRun.stats.aiCalls).toBe(1);
    expect(second.repairCalls()).toBe(0);
  });

  it("keeps the blank when it repairs a step that used a value", async () => {
    const route = savedRoute({
      steps: [
        {
          action: { kind: "click", index: 0 },
          fingerprint: { role: "radio", name: "Size {size}", tag: "button" },
          risk: "safe",
        },
        cartStep,
      ],
    });
    const { deps, saved } = harness([], {
      routes: [route],
      match: { routeId: "route-1", values: { size: "M" } },
      missingTargets: ["Size M"],
      repairChoice: 1,
    });

    const result = await runTask("Add size M to my cart", deps);

    expect(result.outcome).toBe("success");
    expect(saved[0]?.steps[0]?.fingerprint?.name).toBe("{size}");
    expect(JSON.stringify(saved[0])).not.toContain('"M"');
  });

  it("asks before a repaired step that turns out to be consequential", async () => {
    const route = savedRoute({ steps: [renamedCartStep] });
    const { deps, acted, confirmations } = harness([], {
      routes: [route],
      match: { routeId: "route-1", values: { size: "M" } },
      missingTargets: ["Add to bag"],
      repairChoice: 3,
    });

    const result = await runTask("Add size M to my cart", deps);

    expect(result.outcome).toBe("declined");
    expect(confirmations[0]?.description).toBe('clicking button "Proceed to checkout"');
    expect(acted).toEqual([]);
  });

  it("still asks before a consequential step during replay", async () => {
    const route = savedRoute({
      steps: [
        {
          action: { kind: "click", index: 0 },
          fingerprint: { role: "button", name: "Proceed to checkout", tag: "button" },
          risk: "safe",
        },
      ],
    });
    const { deps, acted, confirmations } = harness([], {
      routes: [route],
      match: { routeId: "route-1", values: { size: "M" } },
    });

    const result = await runTask("Check out", deps);

    expect(result.outcome).toBe("declined");
    expect(confirmations).toHaveLength(1);
    expect(acted).toEqual([]);
  });

  it("plans normally when no saved route fits", async () => {
    const { deps, planCalls } = harness(
      [plan({ status: "done", check: { kind: "text_present", text: "ok" } })],
      { routes: [savedRoute()], match: null },
    );

    const result = await runTask("Something else", deps);

    expect(result.outcome).toBe("success");
    expect(planCalls()).toBe(1);
    expect(result.stats.aiCalls).toBe(2);
  });
});

describe("runTask start page", () => {
  const match = { routeId: "route-1", values: { size: "M" } };

  it("opens the page the route starts on when the task starts somewhere else", async () => {
    const route = savedRoute({ startUrl: "https://shop.example/" });
    const { deps, acted } = harness([], { routes: [route], match });

    const result = await runTask("Add size M to my cart", deps);

    expect(result).toMatchObject({ outcome: "success", replayed: true });
    expect(result.stats.aiCalls).toBe(1);
    expect(acted).toEqual([
      [{ kind: "goto", url: "https://shop.example/" }],
      [{ kind: "click", index: 1 }],
      [{ kind: "click", index: 2 }],
    ]);
  });

  it("skips the start page when the route's first step opens a page anyway", async () => {
    const openNew: RouteStep = {
      action: { kind: "goto", url: "https://shop.example/new" },
      risk: "safe",
    };
    const route = savedRoute({ startUrl: "https://shop.example/", steps: [openNew, cartStep] });
    const { deps, acted } = harness([], { routes: [route], match });

    await runTask("Add size M to my cart", deps);

    expect(acted).toEqual([
      [{ kind: "goto", url: "https://shop.example/new" }],
      [{ kind: "click", index: 2 }],
    ]);
  });

  it("replays in place when the task already starts on that page", async () => {
    const route = savedRoute({ startUrl: "https://shop.example/product/" });
    const { deps, acted } = harness([], { routes: [route], match });

    await runTask("Add size M to my cart", deps);

    expect(acted[0]).toEqual([{ kind: "click", index: 1 }]);
  });

  it("keeps the old route when the fallback learned a route that starts elsewhere", async () => {
    const { deps, saved } = harness(
      [
        plan({ actions: [{ kind: "click", index: 2, risk: "reversible" }] }),
        plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } }),
      ],
      { routes: [savedRoute()], match, missingTargets: ["M"] },
    );

    const result = await runTask("Add size M to my cart", deps);

    expect(result.routeSaved).toBe(true);
    expect(saved[0]).toMatchObject({ id: "new-route", startUrl: "https://shop.example/product" });
  });
});

describe("runTask safety against loops", () => {
  it("warns on the second identical batch and stops on the third", async () => {
    const replies = Array.from({ length: 6 }, () =>
      plan({ actions: [{ kind: "click", index: 2, risk: "reversible" }] }),
    );
    const { deps, acted } = harness(replies);

    const result = await runTask("Add to cart", deps);

    expect(result.outcome).toBe("stuck");
    expect(result.summary).toContain("repeating the same steps");
    expect(acted).toHaveLength(3);
    expect(result.stats.aiCalls).toBe(3);
  });

  it("tells the AI which replayed steps already happened when replay breaks", async () => {
    const histories: string[][] = [];
    const { deps } = harness(
      [plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } })],
      {
        routes: [savedRoute()],
        match: { routeId: "route-1", values: { size: "M" } },
        missingTargets: ["Add to cart"],
      },
    );
    const originalPlan = deps.plan;

    deps.plan = async (input) => {
      histories.push([...input.history]);
      return originalPlan(input);
    };

    await runTask("Add size M to my cart", deps);

    expect(histories[0]?.[0]).toContain("These steps already happened: did click");
    expect(histories[0]?.[0]).toContain("Check the page before redoing");
  });
});

describe("runTask tier 3, looking at a screenshot", () => {
  const seatPage: Snapshot = {
    url: "https://maps.example/",
    title: "Seat map",
    headings: [],
    elements: ['[0] button "Menu"'],
    omitted: 0,
  };
  const stuck = plan({ status: "stuck", summary: "The seats are a picture." });
  const clickSeat = plan({ actions: [{ kind: "click_at", x: 300, y: 200, risk: "safe" }] });
  const done = plan({ status: "done", check: { kind: "text_present", text: "Seat 12A" } });

  it("never sends a screenshot while the AI can work from the snapshot", async () => {
    const { deps, planInputs } = harness([done], { canLook: true, snapshot: seatPage });

    const result = await runTask("Pick seat 12A", deps);

    expect(result.outcome).toBe("success");
    expect(planInputs[0]?.screenshot).toBeUndefined();
    expect(result.stats.screenshots).toBe(0);
  });

  it("looks at the page once before giving up when the AI is stuck", async () => {
    const { deps, planInputs } = harness([stuck, clickSeat, done], {
      canLook: true,
      snapshot: seatPage,
    });

    const result = await runTask("Pick seat 12A", deps);

    expect(result.outcome).toBe("success");
    expect(planInputs[0]?.screenshot).toBeUndefined();
    expect(planInputs[1]?.screenshot?.width).toBe(800);
    expect(planInputs[1]?.history.at(-1)).toContain("you were stuck");
    expect(planInputs[2]?.screenshot).toBeUndefined();
    expect(result.stats.screenshots).toBe(1);
  });

  it("never sends a screenshot when no vision model is set", async () => {
    const { deps, planCalls } = harness([stuck], { snapshot: seatPage });

    const result = await runTask("Pick seat 12A", deps);

    expect(result.outcome).toBe("stuck");
    expect(planCalls()).toBe(1);
    expect(result.stats.screenshots).toBe(0);
  });

  it("stops when it is still stuck after looking", async () => {
    const { deps, planCalls } = harness([stuck, stuck], { canLook: true, snapshot: seatPage });

    const result = await runTask("Pick seat 12A", deps);

    expect(result.outcome).toBe("stuck");
    expect(planCalls()).toBe(2);
  });

  it("checks what is under a position click and asks before a risky one", async () => {
    const { deps, acted, confirmations } = harness([stuck, clickSeat], {
      canLook: true,
      snapshot: seatPage,
      pointLabel: 'button "Pay now"',
    });

    const result = await runTask("Pick seat 12A", deps);

    expect(result.outcome).toBe("declined");
    expect(confirmations[0]?.description).toBe('clicking button "Pay now" at (300, 200)');
    expect(acted).toEqual([]);
  });

  it("does not save a route that needed a position click", async () => {
    const { deps, saved } = harness([stuck, clickSeat, done], {
      canLook: true,
      snapshot: seatPage,
    });

    const result = await runTask("Pick seat 12A", deps);

    expect(result).toMatchObject({ outcome: "success", routeSaved: false });
    expect(saved).toEqual([]);
  });

  it("caps screenshots per run", async () => {
    const replies = [stuck, clickSeat, stuck, clickSeat, stuck, clickSeat, stuck];
    const { deps } = harness(replies, { canLook: true, snapshot: seatPage });

    const result = await runTask("Pick seat 12A", deps);

    expect(result.outcome).toBe("stuck");
    expect(result.stats.screenshots).toBe(maxScreenshots);
  });
});

describe("runTask asks instead of guessing", () => {
  const sizes: Choice[] = [
    { index: 1, name: "M" },
    { index: 5, name: "L" },
  ];
  const pickM: Answer = { kind: "option", option: { index: 1, label: "M" } };
  const done = plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } });

  it("replays and asks at the size step when the request didn't give a size", async () => {
    const { deps, acted, questions } = harness([], {
      routes: [savedRoute()],
      match: { routeId: "route-1", values: {} },
      choices: sizes,
      answers: [pickM],
    });

    const result = await runTask("Add a dress to my cart", deps);

    expect(result).toMatchObject({ outcome: "success", replayed: true });
    expect(result.stats).toMatchObject({ aiCalls: 1, questionsAsked: 1 });
    expect(questions[0]?.text).toBe("Which size?");
    expect(questions[0]?.options.map((option) => option.label)).toEqual(["M", "L"]);
    expect(acted).toEqual([[{ kind: "click", index: 1 }], [{ kind: "click", index: 2 }]]);
  });

  it("turns a page option like 'Size L' back into the blank's value", async () => {
    const route = savedRoute({
      steps: [
        {
          action: { kind: "click", index: 0 },
          fingerprint: { role: "radio", name: "Size {size}", tag: "button" },
          risk: "safe",
        },
      ],
    });
    const { deps, questions } = harness([], {
      routes: [route],
      match: { routeId: "route-1", values: {} },
      choices: [
        { index: 3, name: "Size M" },
        { index: 4, name: "Size L" },
      ],
      answers: [{ kind: "stop" }],
    });

    await runTask("Add a dress to my cart", deps);

    expect(questions[0]?.options.map((option) => option.label)).toEqual(["M", "L"]);
  });

  it("asks before the run for a missing typed value", async () => {
    const route = savedRoute({
      blanks: ["item"],
      steps: [
        {
          action: { kind: "type", index: 0, text: "{item}" },
          fingerprint: { role: "textbox", name: "Search", tag: "input" },
          risk: "safe",
        },
      ],
    });
    const { deps, acted, questions } = harness([], {
      routes: [route],
      match: { routeId: "route-1", values: {} },
      answers: [{ kind: "details", values: { item: "red dress" }, selfFill: [] }],
    });

    const result = await runTask("Search the shop", deps);

    expect(result.outcome).toBe("success");
    expect(questions[0]).toMatchObject({
      text: "Before I start",
      details: [{ name: "item", label: "Item", kind: "text" }],
      continueLabel: "Start",
    });
    expect(questions[0]?.canSelfFill).toBeUndefined();
    expect(acted[0]).toEqual([{ kind: "type", index: 0, text: "red dress" }]);
  });

  it("asks every missing typed value in one form", async () => {
    const searchBox = { role: "textbox", name: "Search", tag: "input" };
    const route = savedRoute({
      blanks: ["item", "note"],
      steps: [
        {
          action: { kind: "type", index: 0, text: "{item}" },
          fingerprint: searchBox,
          risk: "safe",
        },
        {
          action: { kind: "type", index: 0, text: "{note}" },
          fingerprint: searchBox,
          risk: "safe",
        },
      ],
    });
    const { deps, acted, questions } = harness([], {
      routes: [route],
      match: { routeId: "route-1", values: {} },
      answers: [{ kind: "details", values: { item: "red dress", note: "gift" }, selfFill: [] }],
    });

    const result = await runTask("Search the shop", deps);

    expect(result.outcome).toBe("success");
    expect(questions).toHaveLength(1);
    expect(questions[0]?.details?.map((detail) => detail.name)).toEqual(["item", "note"]);
    expect(acted.flat()).toEqual([
      { kind: "type", index: 0, text: "red dress" },
      { kind: "type", index: 0, text: "gift" },
    ]);
  });

  it("asks before the run for a value that is typed first and clicked later", async () => {
    const route = savedRoute({
      blanks: ["item", "size"],
      steps: [
        {
          action: { kind: "type", index: 0, text: "{item}" },
          fingerprint: { role: "textbox", name: "Search", tag: "input" },
          risk: "safe",
        },
        {
          action: { kind: "click", index: 0 },
          fingerprint: { role: "button", name: "{item}", tag: "button" },
          risk: "safe",
        },
        sizeStep,
      ],
    });
    const { deps, questions } = harness([], {
      routes: [route],
      match: { routeId: "route-1", values: { size: "M" } },
      choices: [{ index: 0, name: "Search" }],
      answers: [{ kind: "details", values: { item: "red dress" }, selfFill: [] }],
    });

    await runTask("Add something in size M to my cart", deps);

    expect(questions).toHaveLength(1);
    expect(questions[0]?.details).toEqual([{ name: "item", label: "Item", kind: "text" }]);
  });

  it("stops cleanly from a question without counting it against the route", async () => {
    const { deps, acted, recorded } = harness([], {
      routes: [savedRoute()],
      match: { routeId: "route-1", values: {} },
      choices: sizes,
      answers: [{ kind: "stop" }],
    });

    const result = await runTask("Add a dress to my cart", deps);

    expect(result.outcome).toBe("stopped");
    expect(acted).toEqual([]);
    expect(recorded).toEqual([]);
  });

  it("asks during planning and learns the user's pick as a blank", async () => {
    const { deps, acted, questions, saved } = harness(
      [
        plan({ status: "ask", question: "Which size?", blank: "size", options: [1] }),
        plan({ actions: [{ kind: "click", index: 2, risk: "reversible" }] }),
        done,
      ],
      { answers: [pickM] },
    );

    const result = await runTask("Add this dress to my cart", deps);

    expect(result.outcome).toBe("success");
    expect(questions[0]?.options).toEqual([{ index: 1, label: "M" }]);
    expect(acted[0]).toEqual([{ kind: "click", index: 1 }]);
    expect(saved[0]?.blanks).toEqual(["size"]);
    expect(saved[0]?.steps[0]?.fingerprint?.name).toBe("{size}");
    expect(JSON.stringify(saved[0])).not.toContain('"M"');
  });

  it("passes a typed answer back to the planner", async () => {
    const { deps, planInputs } = harness(
      [plan({ status: "ask", question: "Which colour?", blank: "color", options: [] }), done],
      { answers: [{ kind: "text", text: "navy" }] },
    );

    await runTask("Add this dress to my cart", deps);

    expect(planInputs[1]?.history.at(-1)).toContain('the user answered "navy"');
  });
});

describe("runTask with popups that come and go", () => {
  const acceptCookies: RouteStep = {
    action: { kind: "click", index: 0 },
    fingerprint: { role: "button", name: "Accept all", tag: "button" },
    risk: "safe",
    optional: true,
  };
  const match = { routeId: "route-1", values: { size: "M" } };
  const done = plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } });
  const popupPage: Snapshot = {
    ...shopPage,
    elements: [...shopPage.elements, '[4] button "Accept all"', '[5] button "No thanks"'],
  };

  it("skips an optional popup step that doesn't show, without a repair call", async () => {
    const { deps, acted, repairCalls, targetWaits } = harness([], {
      routes: [savedRoute({ steps: [acceptCookies, sizeStep, cartStep] })],
      match,
      missingTargets: ["Accept all"],
    });

    const result = await runTask("Add size M to my cart", deps);

    expect(result).toMatchObject({ outcome: "success", replayed: true });
    expect(result.stats).toMatchObject({ aiCalls: 1, skippedSteps: 1 });
    expect(repairCalls()).toBe(0);
    expect(targetWaits[0]).toBe(1500);
    expect(acted).toEqual([[{ kind: "click", index: 1 }], [{ kind: "click", index: 2 }]]);
  });

  it("clicks an optional popup step when the popup does show", async () => {
    const { deps, acted } = harness([], {
      routes: [savedRoute({ steps: [acceptCookies, sizeStep, cartStep] })],
      match,
    });

    await runTask("Add size M to my cart", deps);

    expect(acted[0]).toEqual([{ kind: "click", index: 4 }]);
  });

  it("closes a late popup with the route's known close, at no AI cost", async () => {
    const { deps, acted } = harness([], {
      routes: [savedRoute({ steps: [acceptCookies, sizeStep, cartStep] })],
      match,
      popup: { opensAfterActs: 1, names: ["Accept all"], blocks: ["Add to cart"] },
    });

    const result = await runTask("Add size M to my cart", deps);

    expect(result.outcome).toBe("success");
    expect(result.stats).toMatchObject({ aiCalls: 1, skippedSteps: 1, closedPopups: 1 });
    expect(acted).toEqual([
      [{ kind: "click", index: 1 }],
      [{ kind: "click", index: 2 }],
      [{ kind: "click", index: 4 }],
      [{ kind: "click", index: 2 }],
    ]);
  });

  it("closes an unknown popup with its own close button, at no AI cost", async () => {
    const { deps, acted } = harness([], {
      routes: [savedRoute()],
      match,
      popup: {
        opensAfterActs: 1,
        names: ["No thanks"],
        blocks: ["Add to cart"],
        closeControl: { index: 5, label: 'button "No thanks"' },
      },
    });

    const result = await runTask("Add size M to my cart", deps);

    expect(result.outcome).toBe("success");
    expect(result.stats).toMatchObject({ aiCalls: 1, closedPopups: 1 });
    expect(acted.at(-2)).toEqual([{ kind: "click", index: 5 }]);
  });

  it("never clicks a risky button to close a popup, and tries Escape instead", async () => {
    const { deps, acted } = harness([], {
      routes: [savedRoute()],
      match,
      popup: {
        opensAfterActs: 1,
        names: [],
        blocks: ["Add to cart"],
        closeControl: { index: 3, label: 'button "Proceed to checkout"' },
      },
    });

    const result = await runTask("Add size M to my cart", deps);

    expect(result.replayed).toBe(false);
    expect(acted.flat()).not.toContainEqual({ kind: "click", index: 3 });
    expect(acted.flat()).toContainEqual({ kind: "press", key: "Escape" });
  });

  it("saves popup clicks as optional when the AI or the page says so", async () => {
    const { deps, saved } = harness(
      [
        plan({
          actions: [
            { kind: "click", index: 4, optional: true, risk: "safe" },
            { kind: "click", index: 5, risk: "safe" },
            { kind: "click", index: 1, blank: "size", value: "M", risk: "safe" },
            { kind: "click", index: 2, risk: "reversible" },
          ],
        }),
        done,
      ],
      { closeControlNames: ["No thanks"], snapshot: popupPage },
    );

    await runTask("Add size M to my cart", deps);

    expect(saved[0]?.steps.map((step) => step.optional ?? false)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it("drops popup clicks that come after the last task step", async () => {
    const { deps, saved } = harness(
      [
        plan({
          actions: [
            { kind: "click", index: 1, blank: "size", value: "M", risk: "safe" },
            { kind: "click", index: 2, risk: "reversible" },
            { kind: "click", index: 5, optional: true, risk: "safe" },
          ],
        }),
        done,
      ],
      { snapshot: popupPage },
    );

    await runTask("Add size M to my cart", deps);

    expect(saved[0]?.steps.map((step) => step.fingerprint?.name)).toEqual([
      "{size}",
      "Add to cart",
    ]);
  });
});

describe("runTask hands the page to the user", () => {
  const match = { routeId: "route-1", values: { size: "M" } };
  const proceed: Answer = { kind: "continue" };
  const done = plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } });
  const passwordStep: RouteStep = {
    action: { kind: "type", index: 0, text: "{text1}" },
    fingerprint: { role: "textbox", name: "Search", tag: "input" },
    risk: "safe",
  };

  it("lets the user sign in at a replay step that would type a password", async () => {
    const route = savedRoute({
      blanks: ["size", "text1"],
      steps: [sizeStep, passwordStep, cartStep],
    });
    const { deps, acted, questions, saved } = harness([], {
      routes: [route],
      match: { routeId: "route-1", values: { size: "M", text1: "typed value" } },
      secretFields: { 0: "sign_in" },
      answers: [proceed],
    });

    const result = await runTask("Add size M to my cart", deps);

    expect(result).toMatchObject({ outcome: "success", replayed: true });
    expect(result.summary).not.toContain("repaired");
    expect(result.stats).toMatchObject({ actions: 2, handoffs: 1 });
    expect(questions[0]?.text).toBe("Please sign in yourself.");
    expect(acted[1]).toEqual([{ kind: "type", index: 0, text: "typed value" }]);
    expect(acted[2]).toEqual([{ kind: "click", index: 2 }]);
    expect(saved[0]?.steps).toEqual([sizeStep, cartStep]);
    expect(saved[0]?.blanks).toEqual(["size"]);
  });

  it("lets the user sign in during planning and never saves the refused step", async () => {
    const { deps, planInputs, questions, saved } = harness(
      [
        plan({
          actions: [
            { kind: "type", index: 0, text: "me@example.com", blank: "email", risk: "safe" },
            { kind: "type", index: 1, text: "hunter2", risk: "safe" },
            { kind: "click", index: 2, risk: "safe" },
          ],
        }),
        plan({ actions: [{ kind: "click", index: 2, risk: "reversible" }] }),
        done,
      ],
      { secretFields: { 1: "sign_in" }, answers: [proceed] },
    );

    const result = await runTask("Sign in and add the dress to my cart", deps);

    expect(result.outcome).toBe("success");
    expect(result.stats).toMatchObject({ actions: 2, handoffs: 1 });
    expect(questions[0]?.text).toBe("Please sign in yourself.");
    expect(planInputs[1]?.history.at(-1)).toBe("  The user signed in themselves.");
    expect(saved[0]?.steps.map((step) => step.action)).toEqual([
      { kind: "type", index: 0, text: "{email}" },
      { kind: "click", index: 2 },
    ]);
    expect(JSON.stringify(saved[0])).not.toContain("hunter2");
  });

  it("tells the AI which step it didn't do and which fields changed meanwhile", async () => {
    const { deps, planInputs, fieldPhases } = harness(
      [plan({ actions: [{ kind: "type", index: 0, text: "14/Mar/1994", risk: "safe" }] }), done],
      {
        secretFields: { 0: "sign_in" },
        answers: [proceed],
        changedFields: ['textbox "Middle Name" (filled)'],
      },
    );

    const result = await runTask("Fill in the passenger form", deps);
    const history = planInputs[1]?.history ?? [];

    expect(result.outcome).toBe("success");
    expect(history).toContain(
      "  ✗ Type into a secret field: not done by Waymark (the user does this), so the user takes over on the page.",
    );
    expect(history.at(-1)).toBe(
      '  While the user had the page, these fields changed: textbox "Middle Name" (filled). Check them before going on.',
    );
    expect(fieldPhases).toEqual(["remember", "compare"]);
  });

  it("stops when the user presses Stop instead of entering the code", async () => {
    const { deps, planCalls } = harness(
      [plan({ actions: [{ kind: "type", index: 1, text: "123456", risk: "safe" }] })],
      { secretFields: { 1: "code" }, answers: [{ kind: "stop" }] },
    );

    const result = await runTask("Sign in", deps);

    expect(result.outcome).toBe("stopped");
    expect(planCalls()).toBe(1);
  });

  it("hands the page over when the AI says the user is needed, then plans on", async () => {
    const { deps, acted, planInputs, questions } = harness(
      [plan({ status: "handoff", handoff: "code", summary: "The site sent a code." }), done],
      { answers: [proceed] },
    );

    const result = await runTask("Add the dress to my cart", deps);

    expect(result.outcome).toBe("success");
    expect(questions[0]).toMatchObject({
      text: "Enter the code yourself.",
      detail: "Waymark never types security codes. Enter it on the page, then press Continue.",
    });
    expect(acted).toEqual([]);
    expect(planInputs[1]?.history).toEqual([
      "Turn 1: you handed the page to the user. The site sent a code.",
      "  The user entered the code themselves.",
    ]);
  });

  it("hands a field the user will fill in back to them by its label", async () => {
    const { deps, questions, planInputs } = harness(
      [plan({ status: "handoff", handoff: "fill", question: "Gender" }), done],
      { answers: [proceed] },
    );

    const result = await runTask("Book the flight", deps);

    expect(result.outcome).toBe("success");
    expect(questions[0]).toMatchObject({
      text: "Please fill in Gender yourself.",
      detail: "Fill it in on the page, then press Continue.",
      continueLabel: "Continue",
    });
    expect(planInputs[1]?.history.at(-1)).toBe("  The user filled in Gender themselves.");
  });
});

describe("runTask with a route the user picked", () => {
  it("replays it with the user's values and no AI call at all", async () => {
    const route = savedRoute();
    const { deps, planCalls, recorded } = harness([]);
    const result = await runTask("Add size M to my cart", deps, { route, values: { size: "M" } });

    expect(result).toMatchObject({ outcome: "success", replayed: true });
    expect(result.stats.aiCalls).toBe(0);
    expect(planCalls()).toBe(0);
    expect(recorded).toEqual([{ id: "route-1", succeeded: true }]);
  });

  it("stops with a clear reason when a step broke and no AI is set up", async () => {
    const route = savedRoute({ steps: [sizeStep, renamedCartStep] });
    const { deps, planCalls, repairCalls } = harness([], { missingTargets: ["Add to bag"] });
    const result = await runTask("Add size M to my cart", withoutAi(deps), {
      route,
      values: { size: "M" },
    });

    expect(result.outcome).toBe("failed");
    expect(result.summary).toContain("No AI is set up");
    expect(result.stats.aiCalls).toBe(0);
    expect(planCalls()).toBe(0);
    expect(repairCalls()).toBe(0);
  });
});

describe("waitForCheck", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("checks again for a while, because some sites finish a few seconds after the click", async () => {
    vi.useFakeTimers();

    const results = [false, false, true];
    const run = vi.fn(async () => {
      const passed = results.shift() ?? false;

      return { ok: true as const, data: { passed, detail: passed ? "found" : "still on /new" } };
    });
    const pending = waitForCheck(run);

    await vi.runAllTimersAsync();

    expect(await pending).toEqual({ ok: true, data: { passed: true, detail: "found" } });
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("gives up with the last failure once the grace period is over", async () => {
    vi.useFakeTimers();

    const run = vi.fn(async () => ({
      ok: true as const,
      data: { passed: false, detail: "not found" },
    }));
    const pending = waitForCheck(run, 2000);

    await vi.runAllTimersAsync();

    expect(await pending).toEqual({ ok: true, data: { passed: false, detail: "not found" } });
    expect(run.mock.calls.length).toBeGreaterThan(1);
    expect(run.mock.calls.length).toBeLessThanOrEqual(6);
  });
});

describe("runTask with full access", () => {
  const repoPage: Snapshot = {
    url: "https://github.com/new",
    title: "Create a new repository",
    headings: [],
    elements: ['[0] button "Create repository"'],
    omitted: 0,
  };

  it("does a risky step without asking", async () => {
    const { deps, acted, confirmations } = harness(
      [
        plan({ actions: [{ kind: "click", index: 0, risk: "consequential" }] }),
        plan({ status: "done", check: { kind: "text_present", text: "created" } }),
      ],
      { fullAccess: true, snapshot: repoPage },
    );

    const result = await runTask("Create a repository", deps);

    expect(result.outcome).toBe("success");
    expect(confirmations).toHaveLength(0);
    expect(acted).toEqual([[{ kind: "click", index: 0 }]]);
  });

  it("still asks before spending money", async () => {
    const { deps, acted, confirmations } = harness(
      [plan({ actions: [{ kind: "click", index: 3, risk: "safe" }] })],
      { fullAccess: true },
    );

    const result = await runTask("Buy the dress", deps);

    expect(result.outcome).toBe("declined");
    expect(confirmations).toHaveLength(1);
    expect(acted).toHaveLength(0);
  });
});

describe("runTask asks for details up front", () => {
  const flightDetails: DetailRequest[] = [
    { name: "full-name", label: "Full name as on the ID", kind: "text" },
    { name: "gender", label: "Gender", kind: "text" },
  ];
  const done = plan({ status: "done", check: { kind: "text_present", text: "Added to cart" } });

  it("asks once before planning and gives the planner the answers", async () => {
    const { deps, questions, planInputs } = harness([done], {
      intake: flightDetails,
      answers: [
        { kind: "details", values: { "full-name": "Victor Jayeoba" }, selfFill: ["gender"] },
      ],
    });

    const result = await runTask("Book the cheapest flight to Abuja", deps);

    expect(result.outcome).toBe("success");
    expect(result.stats).toMatchObject({ aiCalls: 2, questionsAsked: 1 });
    expect(questions[0]).toMatchObject({
      text: "Before I start",
      detail: "Book the cheapest flight to Abuja",
      details: flightDetails,
      canSelfFill: true,
      continueLabel: "Start",
    });
    expect(planInputs[0]?.details).toEqual([
      { ...flightDetails[0], value: "Victor Jayeoba" },
      flightDetails[1],
    ]);
  });

  it("shows no card when the request already has everything", async () => {
    const { deps, questions } = harness([done], { intake: [] });

    const result = await runTask("Add size M to cart", deps);

    expect(result.stats.aiCalls).toBe(2);
    expect(questions).toEqual([]);
  });

  it("stops on the form's Stop before any planning", async () => {
    const { deps, planCalls } = harness([done], {
      intake: flightDetails,
      answers: [{ kind: "stop" }],
    });

    const result = await runTask("Book the cheapest flight to Abuja", deps);

    expect(result.outcome).toBe("stopped");
    expect(planCalls()).toBe(0);
  });

  it("never asks up front for a saved route, even one that breaks", async () => {
    const match = { routeId: "route-1", values: { size: "M" } };
    const replayed = harness([], { routes: [savedRoute()], match, intake: flightDetails });
    const broken = harness([done], {
      routes: [savedRoute()],
      match,
      missingTargets: ["Add to cart"],
      intake: flightDetails,
    });

    await runTask("Add size M to my cart", replayed.deps);
    await runTask("Add size M to my cart", broken.deps);

    expect(replayed.intakeCalls()).toBe(0);
    expect(broken.intakeCalls()).toBe(0);
  });

  it("carries on without the form when the intake call fails", async () => {
    const { deps, intakeCalls } = harness([done]);

    const result = await runTask("Add size M to cart", deps);

    expect(intakeCalls()).toBe(1);
    expect(result.outcome).toBe("success");
    expect(result.stats.aiCalls).toBe(1);
  });
});
