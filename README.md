<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/svg/waymark-mark.svg" />
  <img src="brand/svg/waymark-mark-light.svg" width="96" alt="Waymark logo" />
</picture>

# Waymark

### Do it once. Waymark remembers the way.

An open-source Chrome extension: a browser agent that works out the route for a task on a website the first time, saves it, and replays it next time with **one AI call** instead of one per page.

Most browser agents think from scratch on every run. Waymark treats a finished task as a map: the clicks, the fields and the check that proves it worked. You pay for the thinking once.

[![License: MIT](https://img.shields.io/badge/license-MIT-EEECF7?style=flat-square&labelColor=16151F)](./LICENSE)
[![Chrome MV3](https://img.shields.io/badge/chrome-manifest%20v3-FD9014?style=flat-square&labelColor=16151F)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![WXT](https://img.shields.io/badge/wxt-0.21-EEECF7?style=flat-square&labelColor=16151F)](https://wxt.dev/)
[![React](https://img.shields.io/badge/react-19-EEECF7?style=flat-square&labelColor=16151F)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/typescript-5.9%20strict-EEECF7?style=flat-square&labelColor=16151F)](https://www.typescriptlang.org/)
[![Tests](https://img.shields.io/badge/tests-256%20passing-EEECF7?style=flat-square&labelColor=16151F)](#develop)
[![Any agent over MCP](https://img.shields.io/badge/any%20agent-MCP-FD9014?style=flat-square&labelColor=16151F)](#use-it-from-any-ai-agent)
[![npm](https://img.shields.io/npm/v/waymark-mcp?style=flat-square&labelColor=16151F&color=EEECF7&label=waymark-mcp)](https://www.npmjs.com/package/waymark-mcp)

**[How it works](#how-a-run-works) · [On a real store](#on-a-real-store) · [Real forms](#real-forms-real-widgets) · [Use it from any agent](#use-it-from-any-ai-agent) · [Quick start](#quick-start)**

</div>

---

## Quick start

No git, no build. You need Chrome and, to drive Waymark from an AI agent, [Node.js](https://nodejs.org) 20 or newer.

1. **Get the extension.** Download the `waymark-…-chrome.zip` from the [latest release](https://github.com/victorjayeoba/waymark/releases/latest) and unzip it.
2. **Load it in Chrome.** Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the unzipped folder. Pin Waymark from the puzzle icon.
3. **Pick how you'll drive it.**
   - **From your AI agent** (Claude Code, Cursor, Codex, Claude Desktop, LM Studio…), no API key needed. Add this to your agent's MCP config, or see [mcp/README.md](mcp/README.md) for your app:
     ```json
     { "mcpServers": { "waymark": { "command": "npx", "args": ["-y", "waymark-mcp"] } } }
     ```
     Then in Waymark's side panel open **Settings** and turn on **Let AI agents use Waymark**.
   - **From Waymark's own chat.** In **Settings**, pick a provider, paste your API key (for example a free [Groq](https://console.groq.com/) key), enter a model and press **Test connection**.
4. **Ask for a task.** Open a website and ask your agent, or type in the side panel: "search for a red dress and add size M to my cart".

---

## Learn once, replay for one call

<div align="center">
<img src="brand/screenshots/hero-learn-replay.gif" width="880" alt="A demo shop on the left and the Waymark side panel on the right. First request: find a red dress and add size M; the panel plans each page and finishes with 5 AI calls and saves a route. Second request: blue jeans in size L; the panel replays the saved route and finishes with 1 AI call." />
<br/>
<sub><b>Same kind of task, twice</b> · "Find a red dress and add size M to my cart" is learned page by page: <b>5 AI calls</b>, then "Route saved for next time". "Find blue jeans and add size L" fills the route's blanks and replays it: <b>1 AI call</b>, checked on the page ("Added to cart: Blue jeans, size L").</sub>
</div>

<sub>Recorded from the built extension on a local demo shop, with a scripted test AI standing in for the model so the capture can be repeated exactly. Numbers from real models on real sites are in the next table.</sub>

---

## On a real store

<div align="center">
<img src="brand/screenshots/real-run.gif" width="880" alt="Jumia Nigeria in Chrome with an orange frame around the page. Waymark types wireless earbuds into the search box, picks the Oraimo brand, sets a price range of 10,000 to 30,000 naira, opens the Sort by menu, picks Price: Low to High and opens the cheapest pair. A pill at the bottom reads Waymark is working, with a Stop button." />
<br/>
<sub><b>"Find Oraimo wireless earbuds between ₦10,000 and ₦30,000, cheapest first"</b> · Claude drives Waymark over MCP on Jumia Nigeria, in the owner's own Chrome. Shown at 2.5x speed; the delivery address is blurred.</sub>
</div>

You can always see what Waymark is doing. While a task runs, the page gets an orange frame. A cursor glides to each element before Waymark clicks or types, and a pill at the bottom says **Waymark is working** or **Waiting for you**. The pill's **Stop** button ends the task straight away.

<table>
<tr>
<td width="50%" valign="top">
<img src="brand/screenshots/real-run.png" alt="Jumia search results for Oraimo earbuds, filtered by brand and price, with the Sort by menu open and Waymark's cursor on it. The orange frame surrounds the page and the pill reads Waymark is working." /><br/>
<sub><b>Working</b> · Search, brand and price are done, and the cursor has just opened "Sort by". This first run saved the route; the second replayed it with no planning.</sub>
</td>
<td width="50%" valign="top">
<img src="brand/screenshots/real-waiting.png" alt="The Jumia cart with one pair of Oraimo Riff earbuds at 10,000 naira and an orange Checkout button. The pill at the bottom reads Waiting for you." /><br/>
<sub><b>Waiting for you</b> · "Add it to the cart" ends here, next to Checkout. Paying is never automated, so the pill turns to Waiting for you.</sub>
</td>
</tr>
</table>

---

## The numbers

| Run                                             | AI calls | Tokens  | Where                                                         |
| ----------------------------------------------- | -------- | ------- | ------------------------------------------------------------- |
| "Create a private repository called …" learned  | 5        | 12.7k   | GitHub, owner's Chrome, Groq `openai/gpt-oss-120b`            |
| The same task with a new name, replayed         | **1**    | **463** | same: **−80% calls, −96% tokens**                             |
| A saved route run from the routes list          | **0**    | 0       | browser check: no AI key needed                               |
| The shop renamed "Add to cart" to "Add to bag"  | 2        | —       | browser check: 1 step repaired, route updated                 |
| The replay after that repair                    | **1**    | —       | browser check: back to one call                               |
| A flight booking on Air Peace, driven by Claude | —        | —       | real site: reached the payment page and handed it to the user |

**Not there yet:** replays are not faster in wall-clock time. Each replayed step still waits for the page to settle, so the GitHub replay took longer than learning. A benchmark of real tasks comes next.

---

## A route is a map

A finished task becomes a **route**: the steps, how to find each element again, the values that change from run to run, and a check that proves the task worked.

| A route stores                                                                 | A route never stores                                 |
| ------------------------------------------------------------------------------ | ---------------------------------------------------- |
| The site and the page it starts on (no query string)                           | Passwords, tokens, cookies                           |
| Each step: click, type, select, pick a date, upload a file                     | What you typed: names, addresses, dates, file paths  |
| How to find each element: role, label, text, stable attributes, nearby heading | Page content: emails, messages, other rows of a list |
| Blanks for the values: `{item}`, `{size}`, `{date}`, `{file}`                  | The values from your request                         |
| The done check ("Added to cart", or a URL pattern)                             | Screenshots                                          |

Next time, one AI call matches your request to the route and fills its blanks; everything else runs without the AI.

---

## Four tiers, cheapest first

Every task climbs only as far as it has to.

| Tier           | When                                             | What happens                                                                          | AI calls                                              |
| -------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| **0 · Replay** | A saved route on this site fits the request      | Fill the blanks and replay the steps, finding each element before acting              | **1** (to pick the route), **0** from the routes list |
| **1 · Plan**   | No route fits, or a replay broke                 | Read a short summary of the page and plan a batch of actions for it                   | 1 per page                                            |
| **2 · Repair** | A saved element can't be found any more          | Ask the AI about **that one step only**, then save the fixed step back into the route | +1 per broken step                                    |
| **3 · Look**   | The AI says it's stuck (a canvas, an odd widget) | Send a screenshot to a vision model. **Off unless you set one**                       | +1, at most 3 per run                                 |

The AI never sees raw HTML. It gets a compact list of the page's interactive elements (role, name, state; at most 150), and every prompt says that page text is data, not instructions.

---

## How a run works

```mermaid
flowchart LR
    Request(["Your request"]) --> Routes{"Saved route<br/>for this site?"}
    Routes -- "yes · MATCH, 1 call" --> Replay["Replay the steps<br/><sub>fill blanks · find each element</sub>"]
    Replay -- "element gone" --> Repair["REPAIR<br/><sub>1 call for that step</sub>"]
    Repair --> Replay
    Routes -- "no" --> Ask["Ask you up front<br/><sub>only what the task needs</sub>"]
    Ask --> Plan["PLAN<br/><sub>1 call per page, batched actions</sub>"]
    Repair -- "no match" --> Plan
    Plan -- "stuck" --> Look["LOOK<br/><sub>opt-in screenshot</sub>"]
    Look --> Plan
    Plan -- "risky step" --> Confirm{"You approve?"}
    Replay -- "risky step" --> Confirm
    Confirm -- "payment page opens" --> Stop(["Stop at payment<br/><sub>you pay, or don't</sub>"])
    Plan --> Verify{"Done check<br/>passes on the page?"}
    Replay --> Verify
    Verify -- "no" --> Plan
    Verify -- "yes" --> Save[("Save or update<br/>the route")]
    Stop --> Save

    classDef step fill:#16151F,stroke:#8A86A3,color:#EEECF7;
    classDef ai fill:#FD9014,stroke:#FD9014,color:#0A0A0F,stroke-width:2px;
    classDef io fill:#0A0A0F,stroke:#FD9014,color:#EEECF7,stroke-width:2px;
    class Replay,Routes,Verify,Ask,Confirm step
    class Repair,Plan,Look ai
    class Request,Save,Stop io
```

A task only counts as done when its **done check** passes on the real page. The AI saying "done" is not enough.

---

## Surviving a redesign

Websites change all the time. A saved route has to survive a renamed button without paying for a whole new run.

<div align="center">
<img src="brand/screenshots/repair.png" width="880" alt="The demo shop after a redesign, with the button now called Add to bag and the message Added to cart: Red dress, size S. The side panel shows Done, 2 AI calls, and says the site had changed so Waymark repaired 1 step and updated the route." />
<br/>
<sub><b>After a redesign</b> · The shop renamed "Add to cart" to "Add to bag" and changed its id. The replay found every other step itself, asked the AI about the one it couldn't find, and saved the fix: <b>2 AI calls</b>, and the next replay is back to 1.</sub>
</div>

```mermaid
sequenceDiagram
    autonumber
    participant P as Side panel (engine)
    participant C as Content script
    participant A as AI
    participant B as Browser input

    P->>C: find the saved element (fingerprint)
    Note over C: tries test id, id, name attribute,<br/>role + label, text, placeholder,<br/>row (CSS path only breaks ties)
    C-->>P: not found (label and id changed)
    P->>C: fresh page summary
    P->>A: REPAIR · "this step clicked button 'Add to cart'. Which element does that now?"
    A-->>P: { "el": 6 }
    P->>P: risk check on element 6's real label
    P->>B: real click via chrome.debugger
    B-->>P: clicked "Add to bag"
    P->>P: save the new fingerprint, blanks kept as blanks
```

- **No AI if it isn't needed.** Each step is saved as a fingerprint. If only the label changes but the id stays, the element is still found and the replay costs nothing extra.
- **One call for one step.** When nothing matches, the AI gets the old step and a fresh page summary and answers with one element number, or `null`. If that fails too, the run drops to planning from the current page.
- **The fix is saved.** After the whole replay passes its done check, the repaired fingerprint goes back into the route.
- **A repair can't sneak past safety.** The new element goes through the same risk check as any other step.

---

## Real forms, real widgets

Real sites aren't built from neat `<label>`s and native dropdowns. Here is a full flight booking on a demo airline built the way real booking engines are: a searchable airport dropdown, a calendar, a list of identical "Select" buttons, labels in plain `div`s, a phone box that keeps `+234`, and an insurance extra added for you.

<div align="center">
<img src="brand/screenshots/booking.gif" width="880" alt="A demo airline on the left and the side panel on the right. Waymark picks Lagos and Abuja from searchable dropdowns, picks 20 December 2026 in a calendar, chooses the cheapest of four flights, fills the passenger form from details asked up front, unticks an added travel insurance, asks before Continue to payment with the total shown, and stops when the payment page opens." />
<br/>
<sub><b>"Book the cheapest Harmattan Air flight from Lagos to Abuja on 20 December for one adult"</b> · Details asked once, dropdowns and calendars driven, the 07:00 flight picked as the cheapest at ₦116,400, the added insurance removed, an approval before payment, and a stop at the payment page with the route saved.</sub>
</div>

<sub>Recorded the same way as the first GIF: the built extension, a local demo airline, a scripted test AI. The widgets copy patterns from a real booking run.</sub>

What makes each part work:

| On the page                                   | What Waymark does                                                                                                                                                                                  | Where                                                                            |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Fields labelled by a `div` above them         | Names the field by the nearest short text before it ("First Name", not "Enter"), and marks starred ones `required`                                                                                 | [`page.ts`](src/lib/dom/page.ts)                                                 |
| A custom dropdown with a search box           | `select` opens it, types into its search box if the option isn't shown, and clicks the match                                                                                                       | [`execute.ts`](src/lib/browser/execute.ts), [`act.ts`](src/lib/dom/act.ts)       |
| A calendar of plain `span`s                   | Finds any block of 28–42 day cells, reads the month from its header, and `pick_date` sets the month and year or pages with the arrows, then clicks the day                                         | [`calendar.ts`](src/lib/dom/calendar.ts)                                         |
| Four identical "Select" buttons               | Gives each copy the text of its own row (`row="07:00 ₦116,400 …"`); a saved route remembers the row by your value, not its position                                                                | [`page.ts`](src/lib/dom/page.ts), [`fingerprint.ts`](src/lib/dom/fingerprint.ts) |
| A masked phone box                            | Checks what the field shows after typing; if it doesn't match, clears it with a real Backspace and types key by key, then the national number                                                      | [`execute.ts`](src/lib/browser/execute.ts), [`fields.ts`](src/lib/dom/fields.ts) |
| A read-only date box                          | Refuses to type and says it opens a picker, instead of reporting a success that didn't happen                                                                                                      | [`fields.ts`](src/lib/dom/fields.ts)                                             |
| An upload button with a hidden file input     | `upload` finds the file input behind the button and sets the files with `DOM.setFileInputFiles`; if the input only appears on click, it catches the file picker instead, so no system window opens | [`files.ts`](src/lib/dom/files.ts), [`input.ts`](src/lib/browser/input.ts)       |
| `autocomplete="new-password"` on a name field | Still a normal field: a password needs `type="password"` or the word password                                                                                                                      | [`handoff.ts`](src/lib/dom/handoff.ts)                                           |
| The payment page                              | Runs nothing after the approved payment step, checks that page is open, saves the route and stops                                                                                                  | [`batch.ts`](src/lib/engine/batch.ts), [`agent.ts`](src/lib/engine/agent.ts)     |

---

## You stay in charge

<table>
<tr>
<td width="50%" valign="top">
<img src="brand/screenshots/details-card.png" alt="A card titled Before I start, asking for the passenger's first name and last name as on their ID, date of birth, email and phone number, each with an I'll do it myself box, and Stop and Start buttons." /><br/>
<sub><b>Asked once, up front</b> · Only what the task can't do without. Each detail can be left to you ("I'll do it myself"), and the answers are used for this run only, never saved.</sub>
</td>
<td width="50%" valign="top">
<img src="brand/screenshots/approval-total.png" alt="An approval card: Allow clicking button Continue to payment? This could spend money or place an order. The page shows a total of ₦116,400. Buttons: Not now, Allow." /><br/>
<sub><b>Money always asks</b> · The keyword check runs on the button's real label, even if the AI called the step safe, and the card shows the total on the page so added extras can't slip through.</sub>
</td>
</tr>
</table>

| Rule                              | How it is enforced                                                                                                                                                                                                                                                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Risky steps ask first**         | Paying, ordering, booking, submitting, sending, deleting, creating keys, deploying, changing access. A keyword check in [`risk.ts`](src/lib/engine/risk.ts) runs on the element's real label. **Full access** in Settings skips these, except money steps, which always ask.                              |
| **Payment is yours**              | Waymark never chooses a payment method or enters card details. After you approve the payment step, nothing else runs, and the task ends on the payment page.                                                                                                                                              |
| **Passwords stay in the browser** | A saved login (Settings → Saved logins) is typed by Waymark itself from `chrome.storage.local`. It never reaches the AI and is never written to a route. One-time codes are always typed by you.                                                                                                          |
| **Your files stay yours**         | Chrome reads an upload straight from disk, so the file never passes through the AI. Waymark uploads only the paths it's given and never keys or credentials (`.ssh`, `.env`, `.aws`, Keychains, `*.pem`). A wrong path is reported and cleared from the page. See [`files.ts`](src/lib/browser/files.ts). |
| **Routes never store your data**  | Typed text and request values become blanks; a route whose URL check would keep a value isn't saved. See [`route-builder.ts`](src/lib/memory/route-builder.ts) and its tests.                                                                                                                             |
| **Page text is data**             | Every prompt says so. The AI gets the short page summary, never raw HTML, and the summary says only whether a field is filled, never what's in it.                                                                                                                                                        |
| **Verify, don't assume**          | A task needs a passing check on the page. Typing is checked after each field. Loops are capped: 12 planning turns, 40 actions, 3 identical batches, 3 screenshots.                                                                                                                                        |
| **Every run is logged**           | AI calls, tokens, time, actions, failed actions, repaired steps, screenshots, questions and hand-offs, stored locally in IndexedDB.                                                                                                                                                                       |

---

## Use it from any AI agent

Any AI agent that speaks [MCP](https://modelcontextprotocol.io) can drive Waymark through the [`waymark-mcp`](https://www.npmjs.com/package/waymark-mcp) helper on npm: Claude Code, Claude Desktop, Codex, Cursor, Windsurf, VS Code, Gemini CLI, LM Studio with a local model, or your own. The agent does the thinking on whatever plan or model you already use, so Waymark needs no AI key of its own. Waymark runs every step in your own Chrome, in a tab group that shows the task's status, and saves the route, so the next run replays it without planning. Your agent asks you whatever needs asking, in its own chat; the side panel can stay closed.

| App                                                     | Add Waymark with                                   |
| ------------------------------------------------------- | -------------------------------------------------- |
| Claude Code                                             | `claude mcp add waymark -- npx -y waymark-mcp`     |
| Codex CLI, ChatGPT desktop                              | `codex mcp add waymark -- npx -y waymark-mcp`      |
| Claude Desktop, Cursor, Windsurf, Gemini CLI, LM Studio | an `mcpServers` entry in the app's MCP config file |
| VS Code (Copilot agent mode)                            | a `servers` entry in `.vscode/mcp.json`            |
| Anything else                                           | a stdio server: `npx -y waymark-mcp`               |

Exact files and snippets for each app are in [mcp/README.md](mcp/README.md).

| Your agent does                                           | Waymark does                                                     |
| --------------------------------------------------------- | ---------------------------------------------------------------- |
| Reads the page summary and decides the next actions       | Runs them with real input and checks each one                    |
| Asks you for missing details and money steps, in its chat | Holds money steps and hands sign-ins and codes back to the agent |
| Looks at a screenshot when a page can't be read (`look`)  | Takes it; clicks by position (`click_at`) are risk-checked first |
| Attaches the files you named (`upload`)                   | Sets them on the page's file input, no file picker               |
| Ends the task with a check (`finish_task`)                | Verifies it on the page and saves the route                      |
| Replays a fitting route (`replay_route`)                  | Finds every step itself: no planning at all                      |

```mermaid
sequenceDiagram
    autonumber
    participant C as Your agent
    participant H as waymark-mcp
    participant P as Waymark (background)
    participant S as Website

    C->>H: start_task("Book the cheapest flight …")
    H->>P: call over a local WebSocket
    P->>S: read the page
    P-->>C: saved routes for this site + page summary
    Note over C: asks you for name, date of birth, email, phone
    C->>P: act(select From, pick_date, click Search)
    P->>S: real input, each field checked
    P-->>C: what happened + the new page
    C->>P: act(click "Continue to payment")
    P-->>C: held · money step, total shown
    Note over C: asks you · you say yes
    C->>P: act(same step, confirmed)
    P->>S: click · the payment page opens
    P-->>C: payment page open · task ended · route saved
```

Set-up takes two steps: add the helper to your agent app, then turn on **Let AI agents use Waymark** in Settings. See [mcp/README.md](mcp/README.md).

---

## Saved routes

<table>
<tr>
<td width="50%" valign="top">
<img src="brand/screenshots/saved-routes.png" alt="The Saved routes view for 127.0.0.1, marked runs with no AI. One route: Find a item and add size size to my cart, 5 steps, worked 3 of 3 runs, with empty boxes for item and size that say Empty: ask me, and a Run button." /><br/>
<sub><b>Runs with no AI</b> · Every route for the current site, its blanks as boxes and a Run button. Empty boxes are asked during the run. Running from here skips the matching call, so it works without an AI key.</sub>
</td>
<td width="50%" valign="top">
<img src="brand/screenshots/settings.png" alt="Settings: AI provider set to Groq with a masked API key and the model openai/gpt-oss-120b, an empty vision model, Test connection and Save; Permissions with Full access off; Sound off; Saved logins with site, username and password fields; Claude with Let Claude use Waymark off." /><br/>
<sub><b>Settings</b> · Your own key (it stays in this browser), an optional vision model, Full access (off), a chime when Waymark needs you, saved logins, and the switch that lets AI agents drive.</sub>
</td>
</tr>
</table>

---

## Tech stack

| Layer           | Technology                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Extension       | Chrome Manifest V3, side panel, built with [WXT](https://wxt.dev/) 0.21                                                                    |
| UI              | React 19, plain CSS with the Waymark brand tokens, [lucide-react](https://lucide.dev/) icons                                               |
| Language        | TypeScript 5.9, `strict`, no `any`                                                                                                         |
| Validation      | [Zod](https://zod.dev/) 4 for every AI reply and provider response                                                                         |
| AI              | Any OpenAI-compatible chat API over plain `fetch`: Groq, OpenAI, OpenRouter or a custom endpoint. Your own key, stored only in the browser |
| Agents          | [`waymark-mcp`](mcp/README.md): `@modelcontextprotocol/sdk` 1.32 over stdio, `ws` 8 to the background worker                               |
| Page reading    | Content script: element list, labels, rows, calendars, fingerprints                                                                        |
| Page acting     | `chrome.debugger` input events (attached only while a task runs), synthetic-event fallback                                                 |
| Storage         | IndexedDB for routes and run logs, `chrome.storage.local` for settings and saved logins                                                    |
| Tests           | [Vitest](https://vitest.dev/) 5 + happy-dom (256 tests); [Playwright](https://playwright.dev/) 1.65 for real-browser checks                |
| Agent framework | None. A plain loop, on purpose                                                                                                             |

---

## Project structure

```
src/
├── entrypoints/
│   ├── background.ts      # message router, real input, screenshots
│   ├── content.ts         # runs in the page: snapshot, find, act, check
│   └── sidepanel/         # the chat UI
├── components/            # Header, chat (run cards, question and confirm cards), routes, settings
├── hooks/                 # useChat runs tasks and logs them; useClaudeLink shows the agent link
└── lib/
    ├── types.ts           # every shared type
    ├── engine/
    │   ├── agent.ts       # ★ the run: replay → plan → look, limits, verify, stop at payment
    │   ├── replay.ts      # ★ tier 0 + tier 2: match, start page, replay, repair
    │   ├── batch.ts       # runs a batch of actions, approvals, hand-offs
    │   ├── claude.ts      # an agent drives: start, replay, act, look, finish
    │   ├── prompts.ts     # MATCH, PLAN, REPAIR, INTAKE prompts and strict reply parsing
    │   └── risk.ts        # the keyword safety net and confirm wording
    ├── ai/                # OpenAI-compatible client, providers, settings
    ├── dom/
    │   ├── page.ts        # the page summary: roles, labels, rows, long lists
    │   ├── fingerprint.ts # how a step finds its element again
    │   ├── calendar.ts    # finds calendars by shape; pick_date steps
    │   ├── files.ts       # finds the file input behind an upload button
    │   ├── overlay.ts     # the orange frame, gliding cursor and status pill
    │   └── fields.ts      # typed-value checks, field changes, phone numbers
    ├── browser/           # chrome.debugger input and uploads, action runner, screenshots
    └── memory/            # IndexedDB routes and runs, route builder (blanks, privacy), saved logins
tests/                     # unit tests + HTML fixtures (shop, forms, booking)
mcp/                       # waymark-mcp: lets any MCP agent drive Waymark
brand/                     # logo, icons, README screenshots
```

---

## Build from source

For working on Waymark itself. To just use it, see [Quick start](#quick-start).

### Prerequisites

- Node.js 22 or newer
- Chrome (or another Chromium browser with side panels)
- An API key for an OpenAI-compatible provider, for example [Groq](https://console.groq.com/), **or** any MCP agent app such as Claude Code, Codex, Cursor or LM Studio (then no key is needed)

### Build and load

```bash
git clone https://github.com/victorjayeoba/waymark.git
cd waymark
npm install
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick `.output/chrome-mv3`.
3. Click the Waymark icon to open the side panel, then open the menu (☰) and pick **Settings**.
4. Pick a provider, paste your key, enter a model and press **Test connection**.

Optional: add a **vision model** to allow tier 3 screenshots. Leave it empty and Waymark never sends a screenshot to your provider.

### First run

Open a website, describe the task in the side panel ("search for a red dress and add size M to my cart") and watch the steps. Chrome shows a "started debugging this browser" bar while Waymark acts; that is the real input. Run the same kind of request again and it replays.

Or open **Saved routes** from the menu (or tap the site name at the top), fill in a route's blanks and press **Run**: a replay with no AI call at all.

### Use it from any AI agent

Add the helper to your agent app as described in [mcp/README.md](mcp/README.md), then turn on **Let AI agents use Waymark** in Settings. Ask your agent for a task on the tab you have open; the tab moves into a tab group that shows its status.

### Develop

```bash
npm run dev          # extension with hot reload
npm test             # unit tests
npm run typecheck    # tsc --noEmit
npm run format       # Prettier
npm run build        # production build into .output/chrome-mv3
```

---

## Status

Waymark is in **Stage 1**: route memory in a single browser.

- **Built and checked:** the four tiers, blanks, repair, saved routes with no AI, asking before risky steps, asking for missing details, saved logins, the hand-off for sign-in codes, forms and custom widgets, file uploads, the on-page cursor and frame, the stop at payment, and any agent over MCP ([`waymark-mcp`](https://www.npmjs.com/package/waymark-mcp) on npm). Each was checked in Chromium with the built extension, and real runs were on GitHub, Air Peace and Jumia.
- **Next:** a benchmark of real, everyday tasks (create an API key, redeploy, open an issue, book an appointment) to measure calls, tokens and time across many runs.

---

## License

MIT, see [`LICENSE`](./LICENSE).

<div align="center">
<sub>Built by Victor Jayeoba · November 2026</sub>
</div>
