import { describe, expect, it } from "vitest";
import { classifyRisk, riskReason } from "../src/lib/engine/risk";

const click = { kind: "click", index: 1 } as const;

describe("classifyRisk", () => {
  it("flags money, sending, deleting and security buttons as consequential", () => {
    for (const line of [
      '[1] button "Place order"',
      '[1] button "Proceed to checkout"',
      '[1] link "Checkout" href="/checkout"',
      '[1] button "Pay $40.00"',
      '[1] button "Buy now"',
      '[1] button "Send message"',
      '[1] button "Delete repository"',
      '[1] button "Cancel subscription"',
      '[1] button "Change password"',
      '[1] button "Submit"',
    ]) {
      expect(classifyRisk(click, line, "safe"), line).toBe("consequential");
    }
  });

  it("keeps the keyword safety net even when the AI says safe", () => {
    expect(classifyRisk(click, '[4] button "Complete order"', "safe")).toBe("consequential");
  });

  it("trusts the AI when it marks a step consequential", () => {
    expect(classifyRisk(click, '[4] button "Continue"', "consequential")).toBe("consequential");
    expect(classifyRisk({ kind: "type", index: 2, text: "x" }, undefined, "consequential")).toBe(
      "consequential",
    );
  });

  it("treats cart and wishlist buttons as reversible", () => {
    expect(classifyRisk(click, '[9] button "Add to cart"', "safe")).toBe("reversible");
    expect(classifyRisk(click, '[9] button "Add to bag"', undefined)).toBe("reversible");
  });

  it("does not match keywords inside other words", () => {
    expect(classifyRisk(click, '[2] link "PayPal help"', "safe")).toBe("safe");
    expect(classifyRisk(click, '[2] link "Sender details"', "safe")).toBe("safe");
  });

  it("checks the field a press of Enter would submit", () => {
    const press = { kind: "press", key: "Enter" } as const;

    expect(classifyRisk(press, '[3] textbox "Search"', "safe")).toBe("safe");
    expect(classifyRisk(press, '[3] textbox "Send a message"', "safe")).toBe("consequential");
  });

  it("checks the element under a position click", () => {
    const clickAt = { kind: "click_at", x: 10, y: 20 } as const;

    expect(classifyRisk(clickAt, 'button "Place order"', "safe")).toBe("consequential");
    expect(classifyRisk(clickAt, "canvas", "safe")).toBe("safe");
  });

  it("only looks at keywords for clicks and key presses", () => {
    const typing = { kind: "type", index: 3, text: "hello" } as const;

    expect(classifyRisk(typing, '[3] textbox "Message to send"', "safe")).toBe("safe");
  });
});

describe("riskReason", () => {
  it("explains the keyword that made a step consequential", () => {
    expect(riskReason('[3] button "Proceed to checkout"')).toContain("money");
    expect(riskReason('[3] button "Delete repository"')).toContain("delete");
    expect(riskReason('[3] button "Send message"')).toContain("sends");
    expect(riskReason('[3] button "Change password"')).toContain("security");
  });

  it("falls back to a general reason when only the AI flagged the step", () => {
    expect(riskReason('[3] button "Continue"')).toContain("can't easily be undone");
    expect(riskReason(undefined)).toContain("can't easily be undone");
  });
});
