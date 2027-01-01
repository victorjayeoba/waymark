import { describe, expect, it } from "vitest";
import { agentApps } from "../src/lib/agent-apps";

function hrefOf(id: string): string {
  const setup = agentApps.find((app) => app.id === id)?.setup;

  return setup && "href" in setup ? setup.href : "";
}

describe("install links", () => {
  it("carry the helper's command in the form each app reads", () => {
    const cursor = new URL(hrefOf("cursor")).searchParams;
    const vscode = hrefOf("vscode").replace("vscode:mcp/install?", "");

    expect(cursor.get("name")).toBe("waymark");
    expect(JSON.parse(atob(cursor.get("config") ?? ""))).toEqual({
      command: "npx",
      args: ["-y", "waymark-mcp"],
    });
    expect(JSON.parse(decodeURIComponent(vscode))).toEqual({
      name: "waymark",
      command: "npx",
      args: ["-y", "waymark-mcp"],
    });
  });
});
