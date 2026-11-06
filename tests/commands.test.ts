import { describe, expect, it } from "vitest";
import { parseCommands } from "../src/lib/browser/commands";

describe("parseCommands", () => {
  it("parses each single command", () => {
    expect(parseCommands("click 12")).toEqual([{ kind: "click", index: 12 }]);
    expect(parseCommands("type 5 Linen Shirt")).toEqual([
      { kind: "type", index: 5, text: "Linen Shirt" },
    ]);
    expect(parseCommands("select 7 M")).toEqual([{ kind: "select", index: 7, option: "M" }]);
    expect(parseCommands("press enter")).toEqual([{ kind: "press", key: "Enter" }]);
    expect(parseCommands("press Esc")).toEqual([{ kind: "press", key: "Escape" }]);
    expect(parseCommands("scroll up")).toEqual([{ kind: "scroll", direction: "up" }]);
  });

  it("adds https to goto addresses and rejects other schemes", () => {
    expect(parseCommands("goto example.com/shop")).toEqual([
      { kind: "goto", url: "https://example.com/shop" },
    ]);
    expect(parseCommands("goto javascript:alert(1)")).toBeNull();
    expect(parseCommands("goto file:///etc/passwd")).toBeNull();
  });

  it("chains commands with semicolons or new lines", () => {
    expect(parseCommands("type 2 shirt; press enter\nclick 4")).toEqual([
      { kind: "type", index: 2, text: "shirt" },
      { kind: "press", key: "Enter" },
      { kind: "click", index: 4 },
    ]);
  });

  it("treats normal sentences as chat, not commands", () => {
    expect(parseCommands("click the add to cart button")).toBeNull();
    expect(parseCommands("Find the account settings")).toBeNull();
    expect(parseCommands("click 3; and then buy it")).toBeNull();
    expect(parseCommands("   ")).toBeNull();
  });
});
