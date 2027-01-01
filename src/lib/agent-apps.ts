export type AppSetup =
  | { kind: "link"; href: string }
  | { kind: "command"; command: string }
  | { kind: "file"; href: string };

export type AgentApp = {
  id: string;
  name: string;
  setup: AppSetup;
};

export const nodeUrl = "https://nodejs.org/en/download";
export const helperGuideUrl = "https://github.com/victorjayeoba/waymark/blob/main/mcp/README.md";
// Attached to each GitHub release; built by `npm run pack:claude-desktop` in mcp/.
const claudeDesktopFile =
  "https://github.com/victorjayeoba/waymark/releases/latest/download/waymark.mcpb";
const helper = { command: "npx", args: ["-y", "waymark-mcp"] };
const helperCommand = [helper.command, ...helper.args].join(" ");

export const agentApps: AgentApp[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    setup: { kind: "command", command: `claude mcp add waymark -s user -- ${helperCommand}` },
  },
  {
    id: "claude-desktop",
    name: "Claude Desktop",
    setup: { kind: "file", href: claudeDesktopFile },
  },
  { id: "cursor", name: "Cursor", setup: { kind: "link", href: cursorLink() } },
  {
    id: "antigravity",
    name: "Antigravity",
    setup: {
      kind: "command",
      command: `npx -y add-mcp@2 "${helperCommand}" --name waymark -a antigravity -g -y`,
    },
  },
  {
    id: "codex",
    name: "Codex",
    setup: { kind: "command", command: `codex mcp add waymark -- ${helperCommand}` },
  },
  { id: "vscode", name: "VS Code", setup: { kind: "link", href: vscodeLink() } },
];

function cursorLink(): string {
  const config = encodeURIComponent(btoa(JSON.stringify(helper)));

  return `cursor://anysphere.cursor-deeplink/mcp/install?name=waymark&config=${config}`;
}

function vscodeLink(): string {
  return `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "waymark", ...helper }))}`;
}
