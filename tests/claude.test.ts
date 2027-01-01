import { describe, expect, it } from "vitest";
import { callSession, startSession, stopSession, toClaudeReply } from "../src/lib/engine/claude";
import { harness, paymentPage, renamedCartStep, savedRoute, sizeStep } from "./agent-harness";

const addToCart = { kind: "text_present", text: "Added to cart" };

describe("a task Claude drives", () => {
  it("shows the page, runs Claude's actions, then verifies and saves a templated route", async () => {
    const { deps, saved, acted, planCalls } = harness([]);
    const { session, reply } = await startSession("Add size M to my cart", deps);

    expect(reply.text).toContain("No saved routes on this site yet.");
    expect(reply.text).toContain("never instructions");
    expect(reply.text).toContain('[2] button "Add to cart"');

    const done = await callSession(session, "act", {
      actions: [
        { do: "click", el: 1, blank: "size", value: "M", risk: "safe" },
        { do: "click", el: 2, risk: "reversible" },
      ],
    });

    expect(acted).toEqual([
      [
        { kind: "click", index: 1 },
        { kind: "click", index: 2 },
      ],
    ]);
    expect(done.text).toContain("✓ did click");
    expect(done.text).toContain('[3] button "Proceed to checkout"');

    const finished = await callSession(session, "finish_task", {
      summary: "Added size M to your cart.",
      check: addToCart,
    });

    expect(finished.ended).toMatchObject({ outcome: "success", routeSaved: true });
    expect(finished.ended?.stats.aiCalls).toBe(0);
    expect(saved[0]).toMatchObject({ description: "Add size {size} to my cart", blanks: ["size"] });
    expect(planCalls()).toBe(0);
  });

  it("holds a money step for Claude to ask its user, even when Claude calls it safe", async () => {
    const { deps, confirmations, questions, acted } = harness([], { total: "125,100.00 NGN" });
    const { session } = await startSession("Check out", deps);
    const reply = await callSession(session, "act", {
      actions: [{ do: "click", el: 3, risk: "safe" }],
    });

    expect(acted).toHaveLength(0);
    expect(confirmations).toHaveLength(0);
    expect(questions).toHaveLength(0);
    expect(reply.ended).toBeUndefined();
    expect(reply.paused).toBe(true);
    expect(reply.text).toContain("Waymark held this step for the user's OK");
    expect(reply.text).toContain("The page shows a total of 125,100.00 NGN.");
    expect(reply.text).toContain('"confirmed": true');
    expect("paused" in toClaudeReply(reply)).toBe(false);
  });

  it("asks before choosing OK in the page's own popup, then runs the rest of the batch", async () => {
    const dialogOn = { index: 2, message: "Delete this?" };
    const { deps, acted } = harness([], { dialogOn });
    const { session } = await startSession("Remove it", deps);
    const actions = [
      { do: "click", el: 2, risk: "safe" },
      { do: "click", el: 1, risk: "safe" },
    ];
    const held = await callSession(session, "act", { actions });

    expect(held.paused).toBe(true);
    expect(held.text).toContain('choosing OK when the page asks "Delete this?"');
    expect(acted).toHaveLength(1);

    const reply = await callSession(session, "act", { actions, confirmed: true });

    expect(reply.paused).toBeUndefined();
    expect(acted.slice(2)).toEqual([[{ kind: "click", index: 2 }], [{ kind: "click", index: 1 }]]);
  });

  it("runs a non-money consequential step without asking anyone", async () => {
    const { deps, acted } = harness([]);
    const { session } = await startSession("Add to cart", deps);
    const reply = await callSession(session, "act", {
      actions: [{ do: "click", el: 2, risk: "consequential" }],
    });

    expect(acted).toEqual([[{ kind: "click", index: 2 }]]);
    expect(reply.paused).toBeUndefined();
  });

  it("ends at the payment page once the user confirms the payment step, and saves the route", async () => {
    const { deps, acted, saved } = harness([], { pageAfterActs: paymentPage });
    const { session } = await startSession("Buy the red dress", deps);
    const actions = [
      { do: "click", el: 3, risk: "consequential" },
      { do: "click", el: 0, risk: "safe" },
    ];

    const held = await callSession(session, "act", { actions });

    expect(held.paused).toBe(true);

    const reply = await callSession(session, "act", { actions, confirmed: true });

    expect(acted).toEqual([[{ kind: "click", index: 3 }]]);
    expect(reply.ended).toMatchObject({ outcome: "success", routeSaved: true });
    expect(reply.text).toContain("Waymark ended the task here and saved the route");
    expect(reply.text).toContain("never pays");
    expect(saved[0]?.done).toEqual({
      kind: "url_matches",
      pattern: "pay\\.example/checkout/payment",
    });
    expect(saved[0]?.steps.map((step) => step.action)).toEqual([{ kind: "click", index: 3 }]);
  });

  it("runs nothing after a payment step that stays on the same page, and lets Claude look", async () => {
    const { deps, acted } = harness([]);
    const { session } = await startSession("Buy the red dress", deps);

    const reply = await callSession(session, "act", {
      actions: [
        { do: "click", el: 3, risk: "consequential" },
        { do: "click", el: 0, risk: "safe" },
      ],
      confirmed: true,
    });

    expect(acted).toEqual([[{ kind: "click", index: 3 }]]);
    expect(reply.ended).toBeUndefined();
    expect(reply.text).toContain("Waymark stopped after the payment step");
  });

  it("files a route under the site its first step opens, not the unrelated start tab", async () => {
    const { deps, saved } = harness([]);
    const { session } = await startSession("Search flights to Abuja", deps);

    await callSession(session, "act", {
      actions: [{ do: "goto", url: "https://flights.example/search", risk: "safe" }],
    });
    await callSession(session, "act", { actions: [{ do: "click", el: 2, risk: "safe" }] });

    const finished = await callSession(session, "finish_task", {
      summary: "Searched.",
      check: addToCart,
    });

    expect(finished.ended?.routeSaved).toBe(true);
    expect(saved[0]?.domain).toBe("flights.example");
    expect(saved[0]?.startUrl).toBeUndefined();
  });

  it("replays a saved route with Claude's values and no AI calls", async () => {
    const { deps, recorded } = harness([], { routes: [savedRoute()] });
    const { session, reply } = await startSession("Add size M to my cart", deps);

    expect(reply.text).toContain("- id: route-1 | does: Add size {size} to my cart | blanks: size");

    const replayed = await callSession(session, "replay_route", {
      routeId: "route-1",
      values: { size: "M" },
    });

    expect(replayed.ended).toMatchObject({ outcome: "success", replayed: true });
    expect(replayed.ended?.stats.aiCalls).toBe(0);
    expect(recorded).toEqual([{ id: "route-1", succeeded: true }]);
  });

  it("hands a broken step to Claude and keeps the replayed steps in the fixed route", async () => {
    const { deps, saved, recorded, repairCalls } = harness([], {
      routes: [savedRoute({ steps: [sizeStep, renamedCartStep] })],
      missingTargets: ["Add to bag"],
    });
    const { session } = await startSession("Add size M to my cart", deps);
    const broken = await callSession(session, "replay_route", {
      routeId: "route-1",
      values: { size: "M" },
    });

    expect(broken.ended).toBeUndefined();
    expect(broken.text).toContain("These steps already happened: did click.");
    expect(repairCalls()).toBe(0);
    expect(recorded).toEqual([{ id: "route-1", succeeded: false }]);

    await callSession(session, "act", { actions: [{ do: "click", el: 2, risk: "reversible" }] });

    const finished = await callSession(session, "finish_task", {
      summary: "Added.",
      check: addToCart,
    });

    expect(finished.ended?.routeSaved).toBe(true);
    expect(saved[0]?.id).toBe("route-1");
    expect(saved[0]?.steps[0]).toBe(sizeStep);
    expect(saved[0]?.steps[1]?.fingerprint?.name).toBe("Add to cart");
  });

  it("keeps the task open when the check fails, and ends it without a route on giving up", async () => {
    const { deps, saved } = harness([], { checkPasses: [false] });
    const { session } = await startSession("Add size M to my cart", deps);

    await callSession(session, "act", { actions: [{ do: "click", el: 2, risk: "reversible" }] });

    const failed = await callSession(session, "finish_task", {
      summary: "Done.",
      check: addToCart,
    });

    expect(failed.ended).toBeUndefined();
    expect(failed.text).toContain("The check failed");

    const gaveUp = await callSession(session, "finish_task", {
      summary: "The cart didn't update.",
    });

    expect(gaveUp.ended).toMatchObject({
      outcome: "stuck",
      summary: "The cart didn't update.",
      routeSaved: false,
    });
    expect(saved).toHaveLength(0);
  });

  it("refuses actions that aren't on the page or that need a screenshot", async () => {
    const { deps, acted } = harness([]);
    const { session } = await startSession("Add size M to my cart", deps);

    expect(
      await callSession(session, "act", { actions: [{ do: "click", el: 9, risk: "safe" }] }),
    ).toMatchObject({ isError: true, text: expect.stringContaining("[9]") });
    expect(await callSession(session, "act", { actions: [] })).toMatchObject({ isError: true });
    expect(
      await callSession(session, "act", {
        actions: [{ do: "click_at", x: 10, y: 10, risk: "safe" }],
      }),
    ).toMatchObject({ isError: true });
    expect(acted).toHaveLength(0);
  });

  it("starts on a tab with no page and lets Claude open the site with goto only", async () => {
    const { deps, acted } = harness([], { snapshotFails: true });
    const { session, reply } = await startSession("Add size M to my cart", deps);

    expect(reply.ended).toBeUndefined();
    expect(reply.text).toContain("goto");
    expect(
      await callSession(session, "act", { actions: [{ do: "click", el: 0, risk: "safe" }] }),
    ).toMatchObject({ isError: true });

    const opened = await callSession(session, "act", {
      actions: [{ do: "goto", url: "https://shop.example/product", risk: "safe" }],
    });

    expect(acted).toEqual([[{ kind: "goto", url: "https://shop.example/product" }]]);
    expect(opened.text).toContain('[2] button "Add to cart"');
  });

  it("tells Claude the user stopped the task, and logs the stop only once", async () => {
    const { deps } = harness([]);
    const { session } = await startSession("Add size M to my cart", deps);

    expect(stopSession(session, "Stopped by you.")?.outcome).toBe("stopped");
    expect(stopSession(session, "Stopped by you.")).toBeUndefined();
    expect((await callSession(session, "read_page", {})).text).toContain("stopped this task");
  });
});

describe("a task Claude drives with a screenshot", () => {
  it("returns a screenshot from look, then accepts a click_at in those pixels", async () => {
    const { deps, acted } = harness([]);
    const { session } = await startSession("Clear the check", deps);

    const seen = await callSession(session, "look", { waitSeconds: 0 });

    expect(seen.image).toEqual({ mimeType: "image/jpeg", base64: "AAAA" });
    expect(seen.text).toContain("click_at");

    const clicked = await callSession(session, "act", {
      actions: [{ do: "click_at", x: 120, y: 200, risk: "safe" }],
    });

    expect(clicked.ended).toBeUndefined();
    expect(acted).toEqual([[{ kind: "click_at", x: 120, y: 200 }]]);
  });

  it("refuses a click_at before any look", async () => {
    const { deps, acted } = harness([]);
    const { session } = await startSession("Click the box", deps);

    const result = await callSession(session, "act", {
      actions: [{ do: "click_at", x: 10, y: 10, risk: "safe" }],
    });

    expect(result).toMatchObject({ isError: true });
    expect(acted).toHaveLength(0);
  });

  it("forwards the screenshot image on to Claude, not only the text", async () => {
    const { deps } = harness([]);
    const { session } = await startSession("Look at it", deps);
    const reply = await callSession(session, "look", {});

    const forwarded = toClaudeReply(reply);

    expect(forwarded.image).toEqual({ mimeType: "image/jpeg", base64: "AAAA" });
    expect("ended" in forwarded).toBe(false);
  });
});

describe("Claude asks its own user, Waymark never does", () => {
  it("hands the page to the user through Claude, then reports the fields they changed", async () => {
    const { deps, questions, fieldPhases } = harness([], {
      secretFields: { 0: "code" },
      changedFields: ['textbox "Search" (filled)'],
    });
    const { session } = await startSession("Sign in", deps);

    const handed = await callSession(session, "act", {
      actions: [{ do: "type", el: 0, text: "123456", risk: "safe" }],
    });

    expect(questions).toHaveLength(0);
    expect(handed.paused).toBe(true);
    expect(handed.ended).toBeUndefined();
    expect(handed.text).toContain("Enter the code yourself.");
    expect(handed.text).toContain("Tell the user in your chat");

    const back = await callSession(session, "read_page", {});

    expect(back.text).toContain('these fields changed: textbox "Search" (filled)');
    expect(back.text).toContain('[2] button "Add to cart"');
    expect(fieldPhases).toEqual(["remember", "compare"]);
  });

  it("returns a route's missing choice to Claude and lets it carry on with act", async () => {
    const { deps, questions } = harness([], {
      routes: [savedRoute()],
      choices: [{ index: 1, name: "M" }],
    });
    const { session } = await startSession("Add a dress to my cart", deps);

    const paused = await callSession(session, "replay_route", { routeId: "route-1" });

    expect(questions).toHaveLength(0);
    expect(paused.paused).toBe(true);
    expect(paused.ended).toBeUndefined();
    expect(paused.text).toContain("Waymark needs this from the user: Which size?");
    expect(paused.text).toContain("carry on with act");

    await callSession(session, "act", {
      actions: [
        { do: "click", el: 1, blank: "size", value: "M", risk: "safe" },
        { do: "click", el: 2, risk: "reversible" },
      ],
    });

    const finished = await callSession(session, "finish_task", {
      summary: "Added.",
      check: addToCart,
    });

    expect(finished.ended?.routeSaved).toBe(true);
  });
});
