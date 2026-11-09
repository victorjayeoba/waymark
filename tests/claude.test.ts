import { describe, expect, it } from "vitest";
import { callSession, startSession, stopSession, toClaudeReply } from "../src/lib/engine/claude";
import { harness, renamedCartStep, savedRoute, sizeStep } from "./agent-harness";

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

  it("asks the user before a risky step even when Claude calls it safe, and ends on a no", async () => {
    const { deps, confirmations, acted } = harness([], { approve: false });
    const { session } = await startSession("Check out", deps);
    const reply = await callSession(session, "act", {
      actions: [{ do: "click", el: 3, risk: "safe" }],
    });

    expect(confirmations).toHaveLength(1);
    expect(acted).toHaveLength(0);
    expect(reply.ended?.outcome).toBe("declined");
    expect(reply.text).toContain("Don't try to do it another way.");
    expect(await callSession(session, "read_page", {})).toMatchObject({ isError: true });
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
