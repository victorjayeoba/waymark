import { describe, expect, it } from "vitest";
import { classifyRisk, needsApproval, riskReason } from "../src/lib/engine/risk";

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

  it("flags creating, changing or revoking keys, tokens, secrets and webhooks", () => {
    for (const line of [
      '[1] button "Create API Key"',
      '[1] button "Create new secret key"',
      '[1] button "Generate new token"',
      '[1] button "Generate token"',
      '[1] button "Create personal access token"',
      '[1] button "Regenerate secret"',
      '[1] button "Roll key"',
      '[1] button "Rotate secret"',
      '[1] button "Add deploy key"',
      '[1] button "Add SSH key"',
      '[1] button "Add webhook"',
      '[1] button "Revoke"',
      '[1] button "Revoke all tokens"',
    ]) {
      expect(classifyRisk(click, line, "safe"), line).toBe("consequential");
    }
  });

  it("flags deploying, publishing and rolling back a live site", () => {
    for (const line of [
      '[1] button "Deploy"',
      '[1] menuitem "Redeploy"',
      '[1] menuitem "Promote to Production"',
      '[1] button "Publish"',
      '[1] button "Publish release"',
      '[1] button "Unpublish"',
      '[1] button "Instant Rollback"',
      '[1] button "Rollback"',
      '[1] button "Roll back"',
      'button "Redeploy"',
    ]) {
      expect(classifyRisk(click, line, "safe"), line).toBe("consequential");
    }
  });

  it("flags buttons that create something on the account", () => {
    for (const line of [
      '[1] button "Create repository"',
      '[1] button "Create project"',
      '[1] link "Create account" href="/signup"',
      '[1] button "Create"',
      '[1] button "Create issue"',
    ]) {
      expect(classifyRisk(click, line, "safe"), line).toBe("consequential");
    }
  });

  it("flags booking, reserving and scheduling", () => {
    for (const line of [
      '[1] button "Book now"',
      '[1] button "Confirm booking"',
      '[1] button "Book appointment"',
      '[1] button "Book this slot"',
      '[1] button "Reserve a table"',
      '[1] button "Schedule Event"',
      '[1] button "Confirm your reservation"',
      '[1] button "Complete booking"',
      '[1] button "Cancel booking"',
    ]) {
      expect(classifyRisk(click, line, "safe"), line).toBe("consequential");
    }
  });

  it("keeps navigation to keys, deployments, projects and bookings safe", () => {
    for (const line of [
      '[1] link "API keys" href="/keys"',
      '[1] link "Tokens" href="/settings/tokens"',
      '[1] link "Personal access tokens" href="/settings/tokens"',
      '[1] link "Webhooks" href="/settings/hooks"',
      '[1] link "Deploy keys" href="/settings/keys"',
      '[1] link "Deploy Hooks" href="/settings/git"',
      '[1] tab "Deployments" href="/project/deployments"',
      '[1] link "Docs: how to deploy" href="/docs/deploy"',
      '[1] link "Published posts" href="/posts"',
      '[1] link "Rollbacks" href="/rollbacks"',
      '[1] link "Projects" href="/projects"',
      '[1] link "Created by you" href="/create"',
      '[1] link "How to create a project" href="/docs/projects"',
      '[1] link "Bookings" href="/bookings"',
      '[1] link "Upcoming bookings" href="/bookings/upcoming"',
      '[1] link "Scheduled events" href="/events"',
      '[1] link "Book a demo" href="/demo"',
      '[1] radio "Public" group="Create a new repository"',
    ]) {
      expect(classifyRisk(click, line, "safe"), line).toBe("safe");
    }
  });

  it("flags changing who can see or own a repository or project", () => {
    for (const line of [
      '[1] button "Change visibility"',
      '[1] button "Change repository visibility"',
      '[1] button "Make public"',
      '[1] button "Make this repository private"',
      '[1] button "Transfer ownership"',
      '[1] button "Archive this repository"',
      '[1] button "Unarchive repository"',
    ]) {
      expect(classifyRisk(click, line, "safe"), line).toBe("consequential");
    }

    for (const line of [
      '[1] link "Visibility" href="/settings"',
      '[1] radio "Private" group="Visibility"',
      '[1] link "Archived repositories" href="/archived"',
    ]) {
      expect(classifyRisk(click, line, "safe"), line).toBe("safe");
    }

    expect(riskReason('[1] button "Transfer ownership"')).toContain("who can see or own");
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
    expect(riskReason('[3] button "Create API key"')).toContain("access your account");
    expect(riskReason('[3] button "Revoke"')).toContain("access your account");
    expect(riskReason('[3] menuitem "Redeploy"')).toContain("live site");
    expect(riskReason('[3] button "Publish"')).toContain("live site");
    expect(riskReason('[3] button "Create repository"')).toContain("creates something");
    expect(riskReason('[3] button "Confirm booking"')).toContain("booking");
    expect(riskReason('[3] button "Schedule Event"')).toContain("booking");
  });

  it("keeps the money reason first for paid steps", () => {
    expect(riskReason('[3] button "Pay and book now"')).toContain("money");
    expect(riskReason('[3] button "Checkout"')).toContain("money");
  });

  it("falls back to a general reason when only the AI flagged the step", () => {
    expect(riskReason('[3] button "Continue"')).toContain("can't easily be undone");
    expect(riskReason(undefined)).toContain("can't easily be undone");
  });
});

describe("full access", () => {
  it("skips approval for risky steps but still asks before money", () => {
    const risky = [
      '[1] button "Delete this repository"',
      '[1] button "Create repository"',
      '[1] button "Send message"',
      '[1] button "Redeploy"',
    ];
    const money = [
      '[1] button "Pay $40.00"',
      '[1] button "Proceed to checkout"',
      '[1] button "Add a card"',
      '[1] button "Add payment method"',
      '[1] button "Upgrade to Pro"',
    ];

    for (const line of risky) {
      expect(needsApproval(click, line, "consequential", true)).toBe(false);
      expect(needsApproval(click, line, "consequential", false)).toBe(true);
    }

    for (const line of money) {
      expect(classifyRisk(click, line, undefined)).toBe("consequential");
      expect(needsApproval(click, line, "consequential", true)).toBe(true);
    }
  });

  it("never asks about steps that aren't risky", () => {
    expect(needsApproval(click, '[1] button "Search"', "safe", false)).toBe(false);
    expect(needsApproval(click, '[1] button "Add to cart"', "reversible", true)).toBe(false);
  });
});
