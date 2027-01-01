# waymark-mcp

Lets any AI agent that speaks [MCP](https://modelcontextprotocol.io) drive the Waymark extension in your own Chrome: Claude Code, Claude Desktop, Codex, Cursor, Windsurf, VS Code, Gemini CLI, LM Studio with a local model, or your own agent. The agent does the thinking on whatever plan or model you already use. Waymark reads the page, clicks and types with real input, and saves the route, so the next run of the same task replays without any planning.

## How it fits together

```
Your agent app (Claude, Cursor, Codex, LM Studio…)
   │  starts the helper and talks to it over MCP (stdio)
   ▼
waymark-mcp helper, on your computer
   │  local WebSocket, 127.0.0.1:47621 only
   ▼
Waymark extension in Chrome  →  the tab the task runs in
```

You need three things:

| What                                         | Where                                                                                                 |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Node.js 20 or newer (not for Claude Desktop) | [nodejs.org](https://nodejs.org) (`node --version` to check)                                          |
| The Waymark extension, in Chrome             | [Chrome Web Store](https://chromewebstore.google.com/detail/waymark/jiinielbcgdacgfegjjbkggdhoganepk) |
| This helper, added to your agent app         | Below                                                                                                 |

## Set up

The quickest way is the page Waymark opens when you install it: pick your app and follow its steps. To see it again, open the Waymark side panel and choose **Connect an AI app**. The steps below do the same by hand.

### 1. Add the helper to your agent app

There is nothing to download: your agent app runs the helper with `npx -y waymark-mcp`, which fetches it from npm the first time. Pick your app below, then restart it, or start a new chat, so it picks up the helper.

<details open>
<summary><b>Claude Code</b></summary>

```bash
claude mcp add waymark -s user -- npx -y waymark-mcp
```

`-s user` adds it for every project. Without it, Waymark only works in the folder you ran this in.

</details>

<details>
<summary><b>Codex CLI, Codex IDE extension, ChatGPT desktop</b></summary>

```bash
codex mcp add waymark -- npx -y waymark-mcp
```

Or add this to `~/.codex/config.toml`:

```toml
[mcp_servers.waymark]
command = "npx"
args = ["-y", "waymark-mcp"]
```

The Codex CLI, its IDE extension and the ChatGPT desktop app share this config.

</details>

<details>
<summary><b>Claude Desktop, without Node.js</b></summary>

Download [waymark.mcpb](https://github.com/victorjayeoba/waymark/releases/latest/download/waymark.mcpb), open it and press **Install**. Claude Desktop runs the helper with its own Node.js. To build the file yourself, run `npm run pack:claude-desktop` in `mcp/`.

</details>

<details>
<summary><b>Antigravity</b></summary>

```bash
npx -y add-mcp@2 "npx -y waymark-mcp" --name waymark -a antigravity -g -y
```

Or add the JSON below to `~/.gemini/config/mcp_config.json`.

</details>

<details>
<summary><b>Claude Desktop, Cursor, Windsurf, Gemini CLI, LM Studio</b></summary>

All five use the same JSON. Add `waymark` under `mcpServers`, next to any servers already there:

```json
{
  "mcpServers": {
    "waymark": {
      "command": "npx",
      "args": ["-y", "waymark-mcp"]
    }
  }
}
```

| App            | File                                                                                                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Desktop | macOS `~/Library/Application Support/Claude/claude_desktop_config.json`, Windows `%APPDATA%\Claude\claude_desktop_config.json` (Settings → Developer → Edit Config opens it) |
| Cursor         | `~/.cursor/mcp.json` for every project, or `.cursor/mcp.json` in one project                                                                                                 |
| Windsurf       | `~/.codeium/windsurf/mcp_config.json` (Windsurf Settings → Cascade → View raw config)                                                                                        |
| Gemini CLI     | `~/.gemini/settings.json`. Run `/mcp` in the CLI to check it loaded                                                                                                          |
| LM Studio      | `~/.lmstudio/mcp.json` (Program tab → Edit mcp.json). Needs LM Studio 0.3.17 or newer and a model that supports tool calling                                                 |

</details>

<details>
<summary><b>VS Code (Copilot agent mode)</b></summary>

In `.vscode/mcp.json` (note the key is `servers`, not `mcpServers`):

```json
{
  "servers": {
    "waymark": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "waymark-mcp"]
    }
  }
}
```

Or run **MCP: Add Server** from the Command Palette and pick a command (stdio) server.

</details>

<details>
<summary><b>Any other MCP app, or your own agent</b></summary>

Waymark is a standard **stdio** MCP server. Wherever your app asks for one, give it:

- command: `npx`
- arguments: `-y waymark-mcp`

Building your own agent? Start the helper with any MCP SDK's stdio client transport, using the same command and arguments.

</details>

<details>
<summary><b>Windows: if the app can't start <code>npx</code></b></summary>

Some apps on Windows need `npx` wrapped in `cmd`: use command `cmd` with arguments `/c npx -y waymark-mcp`.

</details>

<details>
<summary><b>Run the helper from source instead</b></summary>

If you cloned the repository and want to run your own copy:

```bash
cd mcp
npm install
echo "$(pwd)/server.js"
```

Then use command `node` with the printed path as its argument, in place of `npx -y waymark-mcp`. In JSON files on Windows, write the path with forward slashes or double backslashes.

</details>

### 2. Turn it on in Chrome

Open the Waymark side panel, go to **Settings** and turn on **Let AI agents use Waymark**. It says **Connected to your agent** once your app has started the helper. After that the side panel can stay closed.

### 3. Ask for a task

Open a site and ask your agent, for example "create a GitHub repository called mio". Waymark puts that tab in a Chrome tab group whose title shows the task's status, so you can keep browsing in other tabs:

| Title                | Means                         |
| -------------------- | ----------------------------- |
| `⏳ task · 2m`       | Working, for 2 minutes so far |
| `⏸ Needs you · task` | Your agent is waiting on you  |
| `✓ task`             | Done                          |
| `✕ task`             | Failed                        |

## Who asks you

Your agent does, in its own chat. Waymark never shows a card or waits on you while an agent drives. When it needs a missing detail, the OK for a money step, or you on the page (a sign-in, a check, a code), it hands that back to the agent, and the agent asks you. If you use Waymark's own chat in the side panel instead, Waymark asks you there.

## Tools

| Tool           | What it does                                                                                                                                                                                 |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start_task`   | Starts a task on the open tab and puts it in a tab group. Returns the saved routes for the site and the current page.                                                                        |
| `replay_route` | Replays a saved route with values for its blanks. No planning; Waymark checks the result.                                                                                                    |
| `read_page`    | The page as numbered elements, headings and messages, the same summary Waymark's own AI gets.                                                                                                |
| `look`         | A screenshot of the page, with an optional wait. Lets the agent see what has no element number.                                                                                              |
| `act`          | Clicks, types, selects, presses keys, scrolls, opens a URL, or clicks a point, then returns the new page. `confirmed: true` runs a step Waymark held, after you agreed in your agent's chat. |
| `finish_task`  | Checks the result on the page and, if it passes, saves the steps as a route with blanks.                                                                                                     |

## Local models

Any app above that runs a local model works, LM Studio being the easiest. Two things matter:

- **Tool calling.** The model must support it. Pick one marked for tool use.
- **Size.** Small models get lost planning a new task. They do much better replaying a saved route, where they only fill in the blanks. Learn a task once with a strong model, then replay it with a small one.

## Security checks (Cloudflare, "verify you are human")

Because Waymark runs in your real Chrome, these often clear on their own. The agent can call `look` with a few seconds' wait to let the check settle, and click a plain "I'm a human" checkbox by position. Waymark never solves picture puzzles. If a challenge opens, your agent asks you to finish it in the tab.

## Safety

- Your agent app's permissions are the gate: Waymark acts without asking. Money steps (paying, ordering, adding a card) are the exception. Waymark checks the words on the element itself, holds the step even when the agent marks it safe, and the agent asks you before it confirms. An agent _can_ confirm without asking you, so set your app's tool permissions as strict as you want this to be.
- Passwords: Waymark types a password only from your saved logins (Settings → Saved logins), which stay in your browser and never reach the AI. If there's no saved login for the site, it hands the page to you to sign in. One-time and 2FA codes are always yours to enter. Payment is never automated.
- Saved routes keep no typed text, passwords, cookies or page content.
- The helper listens only on `127.0.0.1:47621` and only accepts a connection from an extension, so a website can't pose as Waymark. The connection is off until you turn it on in Settings.

## Troubleshooting

| You see                               | Do this                                                                                                                                 |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| "Waymark in Chrome didn't answer"     | Check that Chrome is open, Waymark is installed, and **Let AI agents use Waymark** is on in Settings                                    |
| "Waymark is busy"                     | Another agent window is running a task. Wait for it to finish, or close that window. A task left alone for 3 minutes frees up by itself |
| It works in the wrong Chrome profile  | Turn **Let AI agents use Waymark** off in the other profiles. The first one to connect is used                                          |
| Your app doesn't list Waymark's tools | Run `node --version` (20 or newer) and `npx -y waymark-mcp` in a terminal (it should wait silently; press Ctrl+C), then restart the app |
| "Waymark couldn't use port 47621"     | Another program holds the port. Close it and try again                                                                                  |
| `look` fails                          | The task's tab must be the one showing in its window                                                                                    |

## Limits

- Any number of agent apps and windows can stay open and share Waymark, but it runs one task at a time.
- The first window you opened holds the connection. If you close it, another one takes over within a few seconds, and a task running at that moment has to be started again.
- `look` only works while the task's tab is the one showing in its window.
