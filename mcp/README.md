# waymark-mcp

Lets Claude Code or Claude Desktop drive the Waymark extension in your own Chrome. Claude does the thinking on your Claude plan; Waymark reads the page, clicks and types with real input, asks you before anything risky, and saves the route so the next run of the same task replays without any planning.

## Set up

1. Install the helper's two dependencies:

   ```bash
   cd mcp
   npm install
   ```

2. Add it to Claude.

   Claude Code:

   ```bash
   claude mcp add waymark -- node /full/path/to/waymark/mcp/server.js
   ```

   Claude Desktop, in `claude_desktop_config.json`:

   ```json
   {
     "mcpServers": {
       "waymark": {
         "command": "node",
         "args": ["/full/path/to/waymark/mcp/server.js"]
       }
     }
   }
   ```

3. In Chrome, open the Waymark side panel, go to **Settings** and turn on **Let Claude use Waymark**. It says **Connected to Claude** once Claude has started the helper. After that the panel can stay closed.

Then ask Claude for a task on the tab you have open, for example "create a GitHub repository called mio". Waymark puts that tab in a Chrome tab group whose title shows the task's status: `⏳` while it works (with minutes), `⏸ Needs you` when Claude is waiting on you, `✓` when done, `✕` when it failed. You can keep browsing in other tabs meanwhile.

## Who asks you

Claude does, in its own chat. Waymark never shows a card or waits on you while Claude drives: when it needs a missing detail, a money step's OK, or you on the page (a sign-in, a check, a code), it returns that to Claude, and Claude asks you. If you use Waymark's own chat in the side panel instead, Waymark asks you there.

## Tools

| Tool           | What it does                                                                                                                                                                             |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start_task`   | Starts a task on the open tab. Returns the saved routes for the site and the current page.                                                                                               |
| `replay_route` | Replays a saved route with values for its blanks. No planning; Waymark checks the result.                                                                                                |
| `read_page`    | The page as numbered elements, headings and messages, the same summary Waymark's own AI gets.                                                                                            |
| `look`         | A screenshot of the page, with an optional wait. Lets Claude see what has no element number.                                                                                             |
| `act`          | Clicks, types, selects, presses keys, scrolls, opens a URL, or clicks a point, then returns the new page. `confirmed: true` runs a step Waymark held, after you agreed in Claude's chat. |
| `finish_task`  | Checks the result on the page and, if it passes, saves the steps as a route with blanks.                                                                                                 |

## Security checks (Cloudflare, "verify you are human")

Because Waymark runs in your real Chrome, these often clear on their own. Claude can call `look` with a few seconds' wait to let the check settle and see it, and click a plain "I'm a human" checkbox by position. Waymark never solves picture puzzles — if a challenge opens, Claude asks you to finish it in the tab.

## Safety

- When Claude drives, Claude's own permissions are the gate, the same as Claude in Chrome: Waymark acts without asking. Money steps (paying, ordering, adding a card) are the exception: Waymark checks the words on the element itself, holds the step even when Claude marks it safe, and Claude asks you before it confirms. Claude _can_ confirm without asking you, so keep its permission settings as strict as you want this to be.
- Passwords: Waymark types a password only from your saved logins (Settings → Saved logins), which stay in your browser and never reach the AI. If there's no saved login for the site, it hands off so you sign in. One-time / 2FA codes are always yours to enter. Payment is never automated.
- Saved routes keep no typed text, passwords, cookies or page content.
- The helper listens only on `127.0.0.1:47621` and only accepts a connection from an extension page, so a website can't pose as Waymark. The connection is off until you turn it on in Settings.

## Limits

- `look` only works while the task's tab is the one showing in its window.
- When the helper isn't running, Waymark checks for it every 30 seconds, so a new Claude chat can take up to 30 seconds to connect.
- One window drives Waymark at a time. Open a task in another Claude window and it **takes over** the connection — Waymark reconnects to the newest window, and the older one hands off. So use whichever window you like; just not two at once.
