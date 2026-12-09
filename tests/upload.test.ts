import { beforeEach, describe, expect, it } from "vitest";
import { blockedUploadReason } from "../src/lib/browser/files";
import { parseCommands } from "../src/lib/browser/commands";
import { fileInputFor } from "../src/lib/dom/files";
import { parsePlan } from "../src/lib/engine/prompts";
import { buildRoute, fillStep } from "../src/lib/memory/route-builder";

describe("blockedUploadReason", () => {
  it("allows ordinary files", () => {
    expect(blockedUploadReason("/Users/v/Documents/resume.pdf")).toBeNull();
    expect(blockedUploadReason("C:\\Users\\v\\photo.png")).toBeNull();
    expect(blockedUploadReason("/Users/v/notes/environment.txt")).toBeNull();
  });

  it("refuses paths that aren't full", () => {
    expect(blockedUploadReason("resume.pdf")).toMatch(/full path/);
    expect(blockedUploadReason("~/resume.pdf")).toMatch(/full path/);
  });

  it("never uploads keys or credentials", () => {
    for (const path of [
      "/Users/v/.ssh/id_ed25519",
      "/Users/v/keys/id_rsa.pub",
      "/Users/v/app/.env",
      "/Users/v/app/.env.local",
      "/Users/v/.aws/credentials",
      "/Users/v/Library/Keychains/login.keychain-db",
      "/Users/v/certs/server.pem",
      "/Users/v/.npmrc",
    ]) {
      expect(blockedUploadReason(path), path).toMatch(/keys or credentials/);
    }
  });
});

describe("upload actions", () => {
  it("parses one path or a list into files", () => {
    const result = parsePlan(
      JSON.stringify({
        thought: "Attach the CV.",
        status: "continue",
        actions: [
          { do: "upload", el: 4, files: "/Users/v/cv.pdf", blank: "file", risk: "safe" },
          { do: "upload", el: 5, files: ["/Users/v/a.png", "/Users/v/b.png"] },
        ],
      }),
    );

    expect(result.ok && result.data.actions).toEqual([
      { kind: "upload", index: 4, files: ["/Users/v/cv.pdf"], blank: "file", risk: "safe" },
      { kind: "upload", index: 5, files: ["/Users/v/a.png", "/Users/v/b.png"] },
    ]);
  });

  it("rejects an upload with no file", () => {
    const result = parsePlan(
      JSON.stringify({ status: "continue", actions: [{ do: "upload", el: 4, files: [] }] }),
    );

    expect(result.ok).toBe(false);
  });

  it("reads upload commands", () => {
    expect(parseCommands("upload 3 /Users/v/cv.pdf")).toEqual([
      { kind: "upload", index: 3, files: ["/Users/v/cv.pdf"] },
    ]);
  });
});

describe("upload routes", () => {
  const route = buildRoute({
    id: "r1",
    task: "Apply with my CV",
    domain: "jobs.example",
    steps: [
      {
        action: { kind: "upload", index: 2, files: ["/Users/v/cv.pdf", "/Users/v/letter.pdf"] },
        fingerprint: { role: "button", name: "Upload", tag: "button" },
        risk: "safe",
      },
    ],
    check: { kind: "text_present", text: "Uploaded" },
    now: 1_700_000_000_000,
  });

  it("stores a file blank, never the path", () => {
    expect(route?.blanks).toEqual(["file"]);
    expect(route?.steps[0]?.action).toEqual({ kind: "upload", index: 2, files: ["{file}"] });
    expect(JSON.stringify(route)).not.toContain("cv.pdf");
  });

  it("fills new files on replay, one per line", () => {
    const step = route?.steps[0];
    const filled = step && fillStep(step, { file: "/Users/v/new.pdf\n/Users/v/other.pdf" });

    expect(filled?.ok && filled.data.action).toEqual({
      kind: "upload",
      index: 2,
      files: ["/Users/v/new.pdf", "/Users/v/other.pdf"],
    });
  });
});

describe("fileInputFor", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("finds the hidden input behind a styled button", () => {
    document.body.innerHTML = `
      <div class="drop"><button id="pick">Upload resume</button><input type="file" hidden></div>`;

    expect(fileInputFor(document.getElementById("pick")!)?.type).toBe("file");
  });

  it("follows a label to its input", () => {
    document.body.innerHTML = `<label for="cv" id="l">Attach CV</label><input id="cv" type="file">`;

    expect(fileInputFor(document.getElementById("l")!)?.id).toBe("cv");
  });

  it("won't guess between two file inputs", () => {
    document.body.innerHTML = `
      <form><button id="pick">Upload</button><input type="file"><input type="file"></form>`;

    expect(fileInputFor(document.getElementById("pick")!)).toBeNull();
  });
});
