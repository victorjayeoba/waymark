// Builds ../.output/waymark.mcpb, the file Claude Desktop installs Waymark from. Claude Desktop
// brings its own Node, so the file carries the helper and its packages and nothing else is needed.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const output = join(here, "../.output/waymark.mcpb");
const details = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
const folder = mkdtempSync(join(tmpdir(), "waymark-mcpb-"));
// npm is a .cmd script on Windows, which needs a shell to start.
const run = (command, args) =>
  execFileSync(command, args, {
    cwd: folder,
    stdio: "inherit",
    shell: process.platform === "win32",
  });

const manifest = {
  manifest_version: "0.3",
  name: "waymark",
  display_name: "Waymark",
  version: details.version,
  description: "Does tasks on websites in your own Chrome, and replays them next time.",
  long_description:
    "Needs the Waymark extension in Chrome, with **Let AI agents use Waymark** turned on in its settings.",
  author: { name: details.author, url: "https://github.com/victorjayeoba" },
  repository: { type: "git", url: "https://github.com/victorjayeoba/waymark.git" },
  homepage: "https://github.com/victorjayeoba/waymark",
  support: details.bugs.url,
  license: details.license,
  icon: "icon.png",
  privacy_policies: ["https://github.com/victorjayeoba/waymark/blob/main/PRIVACY.md"],
  server: {
    type: "node",
    entry_point: "server.js",
    mcp_config: { command: "node", args: ["${__dirname}/server.js"] },
  },
  compatibility: {
    platforms: ["darwin", "win32", "linux"],
    runtimes: { node: details.engines.node },
  },
};

try {
  for (const file of ["server.js", "package.json", "package-lock.json"]) {
    cpSync(join(here, file), join(folder, file));
  }

  cpSync(join(here, "../brand/png/extension/512.png"), join(folder, "icon.png"));
  writeFileSync(join(folder, "manifest.json"), JSON.stringify(manifest, null, 2));
  mkdirSync(join(here, "../.output"), { recursive: true });
  run("npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"]);
  run("npx", ["-y", "@anthropic-ai/mcpb@2.1.2", "pack", ".", output]);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
