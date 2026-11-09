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
[![Status](https://img.shields.io/badge/status-stage%201-8A86A3?style=flat-square&labelColor=16151F)](#status)

</div>

---

## See it working

<table>
<tr>
<td width="42%" valign="top">
<img src="brand/screenshots/side-panel-runs.png" alt="Waymark side panel showing a repaired replay at 2 AI calls, a normal replay at 1 AI call and a seat picked from a screenshot at 5 AI calls" /><br/>
<sub><b>Replay, repair, look</b> · Top to bottom: the same shop request after the site renamed "Add to cart" to "Add to bag" (2 AI calls, 1 step repaired, route updated), the next replay at 1 AI call, then "Pick seat 12A" on a canvas page (5 AI calls).</sub>
</td>
<td width="58%" valign="top">
<img src="brand/screenshots/seat-map-tier3.png" alt="A canvas seat map with seat 12A selected" /><br/>
<sub><b>Tier 3 on a canvas</b> · The seat map has no clickable elements, so after the text plan said it was stuck, the vision turn clicked seat 12A by position and the done check found "Seat 12A selected".</sub>
</td>
</tr>
</table>

<sub>Both screenshots come from the built extension in Chromium during the browser check: a local test shop driven by a scripted test AI (the model chip reads <code>fake-text</code>). Runs on real stores with a real model come next.</sub>

---

## Four tiers, cheapest first

Every task climbs only as far as it has to.

| Tier           | When                                                    | What happens                                                                                   | AI calls                  |
| -------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------- |
| **0 · Replay** | A saved route on this site fits the request             | Fill the blanks (`{item}`, `{size}`) and replay the steps, checking each element before acting | **1** (to pick the route) |
| **1 · Plan**   | No route fits, or a replay broke                        | Read a short summary of the page and plan a batch of actions for it                            | 1 per page                |
| **2 · Repair** | A saved element can't be found any more                 | Ask the AI about **that one step only**, then save the fixed step back into the route          | +1 per broken step        |
| **3 · Look**   | The AI says it's stuck (a canvas, an odd custom widget) | Send a screenshot of the visible page to a vision model. **Off unless you set a vision model** | +1, max 3 per run         |

The AI never sees raw HTML. It gets a compact list of the page's interactive elements (role, name, state; at most 150), and every prompt says that page text is data, not instructions.

---

## How a run works

```mermaid
flowchart LR
    Request(["Your request"]) --> Routes{"Saved route<br/>for this site?"}
    Routes -- "yes · MATCH, 1 call" --> Start["Open the page<br/>the route starts on"]
    Start --> Replay["Replay the steps<br/><sub>fill blanks · find each element</sub>"]
    Replay -- "element gone" --> Repair["REPAIR<br/><sub>1 call for that step</sub>"]
    Repair --> Replay
    Replay --> Verify{"Done check<br/>passes?"}
    Routes -- "no" --> Plan["PLAN<br/><sub>1 call per page, batched actions</sub>"]
    Repair -- "no match" --> Plan
    Plan -- "stuck" --> Look["LOOK<br/><sub>opt-in screenshot</sub>"]
    Look --> Plan
    Plan --> Verify
    Verify -- "yes" --> Save[("Save or update<br/>the route")]
    Verify -- "no" --> Plan

    classDef step fill:#16151F,stroke:#8A86A3,color:#EEECF7;
    classDef ai fill:#FD9014,stroke:#FD9014,color:#0A0A0F,stroke-width:2px;
    classDef io fill:#0A0A0F,stroke:#FD9014,color:#EEECF7,stroke-width:2px;
    class Start,Replay,Routes,Verify step
    class Repair,Plan,Look ai
    class Request,Save io
```

A task only counts as done when its **done check** passes on the real page (text that only appears after success, like "Added to cart", or a URL pattern). The AI saying "done" is not enough.

---

## How a route survives a redesign

Websites change all the time. A saved route has to survive a renamed button without paying for a whole new run.

```mermaid
sequenceDiagram
    autonumber
    participant P as Side panel (engine)
    participant C as Content script
    participant A as AI
    participant B as Browser input

    P->>C: find the saved element (fingerprint)
    Note over C: tries test id, id, name attribute,<br/>role + label, text (CSS path breaks ties)
    C-->>P: not found (label and id changed)
    P->>C: fresh page summary
    P->>A: REPAIR · "this step clicked button 'Add to cart'. Which element does that now?"
    A-->>P: { "el": 17 }
    P->>P: risk check on element 17's real label
    P->>B: real click via chrome.debugger
    B-->>P: clicked "Add to bag"
    P->>P: save the new fingerprint, blanks kept as blanks
```

- **No AI if it isn't needed.** Each step is saved as a fingerprint (role, label, text, stable attributes, the nearest heading, and a CSS path that only breaks ties). If only the label changes but the id stays, the element is still found and the replay costs nothing extra.
- **One call for one step.** When nothing matches, the AI gets the old step and a fresh page summary and answers with one element number, or `null` if nothing does the same job. If that also fails, the run drops to planning from the current page.
- **The fix is saved.** After the whole replay passes its done check, the repaired fingerprint goes back into the route, so the next replay is back to 1 call. Blank values are turned back into `{blanks}` before saving.
- **A repair can't sneak past safety.** The new element goes through the same risk check as any other step, and a saved route can never lower a step's risk.

Measured in the browser check: the shop renames "Add to cart" to "Add to bag" and changes its id → the replay repairs it with **2 calls** (match + repair) → the next replay is back to **1 call**.

---

## Guardrails

| Rule                               | How it is enforced                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Consequential steps ask first**  | Paying, ordering, checking out, submitting, sending, deleting, cancelling, changing passwords. A keyword check in [`risk.ts`](src/lib/engine/risk.ts) runs on the element's real label even if the AI marked the step safe, so a fooled AI still can't click "Pay now" without you. Turn on **Full access** in Settings to skip these, except money steps, which always ask. |
| **Routes never store your data**   | Typed text and request values become blanks (`{item}`), the start page is stored without its query, and nothing is stored if the address itself carries one of your values. See [`route-builder.ts`](src/lib/memory/route-builder.ts) and its tests.                                                                                                                         |
| **Page text is data**              | Every prompt says so; the AI only ever sees the short page summary, never raw HTML.                                                                                                                                                                                                                                                                                          |
| **Screenshots are opt-in**         | Tier 3 only runs if you set a vision model, only after the AI says it's stuck, at most 3 per run, and screenshots are never stored.                                                                                                                                                                                                                                          |
| **Verify, don't assume**           | Success needs a passing done check on the page. Loops and repeats are capped (12 planning turns, 40 actions, 3 identical batches).                                                                                                                                                                                                                                           |
| **Every run is logged**            | AI calls, tokens, time, actions, repaired steps and screenshots, stored locally in IndexedDB.                                                                                                                                                                                                                                                                                |
| **Real input, only while working** | Clicks and typing go through `chrome.debugger` input events, attached only while a task runs, with a synthetic-event fallback.                                                                                                                                                                                                                                               |

---

## Status

Waymark is in **Stage 1**: route memory in a single browser. What has been measured so far comes from the built extension in Chromium, driven by a scripted test AI on a local test shop:

| Run                                          | AI calls | Result                                       |
| -------------------------------------------- | -------- | -------------------------------------------- |
| First run: search, pick size M, add to cart  | 4        | Route learned and saved                      |
| Same request again                           | **1**    | Replayed, verified on the page               |
| Started mid-way, on a product page           | **1**    | Opened the route's start page, then replayed |
| Shop redesigned (button renamed, id changed) | **2**    | One step repaired, route updated             |
| Same request after the repair                | **1**    | Fixed route replayed                         |

**Not measured yet:** runs on real stores with a real model. That is the next step, along with a benchmark of 15–20 tasks.

---

## Tech stack

| Layer           | Technology                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Extension       | Chrome Manifest V3, side panel, built with [WXT](https://wxt.dev/) 0.21                                                                    |
| UI              | React 19, plain CSS with the Waymark brand tokens, [lucide-react](https://lucide.dev/) icons                                               |
| Language        | TypeScript 5.9, `strict`, no `any`                                                                                                         |
| Validation      | [Zod](https://zod.dev/) 4 for every AI reply and provider response                                                                         |
| AI              | Any OpenAI-compatible chat API over plain `fetch`: Groq, OpenAI, OpenRouter or a custom endpoint. Your own key, stored only in the browser |
| Page reading    | Content script that builds the element list and fingerprints                                                                               |
| Page acting     | `chrome.debugger` input events, synthetic-event fallback                                                                                   |
| Storage         | IndexedDB for routes and run logs, `chrome.storage.local` for settings                                                                     |
| Tests           | [Vitest](https://vitest.dev/) 5 + happy-dom; [Playwright](https://playwright.dev/) for real-browser checks                                 |
| Agent framework | None. A plain loop, on purpose                                                                                                             |

---

## Project structure

```
src/
├── entrypoints/
│   ├── background.ts      # message router, real input, screenshots
│   ├── content.ts         # runs in the page: snapshot, find, act, check
│   └── sidepanel/         # the chat UI
├── components/            # Header, chat (run cards, confirm dialog), settings
├── hooks/                 # useChat runs tasks and logs them
└── lib/
    ├── types.ts           # every shared type
    ├── engine/
    │   ├── agent.ts       # ★ the run: replay → plan → look, limits, verify
    │   ├── replay.ts      # ★ tier 0 + tier 2: match, start page, replay, repair
    │   ├── claude.ts      # Claude drives: start, replay, act, finish, over MCP
    │   ├── prompts.ts     # MATCH, PLAN, REPAIR prompts and strict reply parsing
    │   ├── planner.ts     # prompt → AI → validated reply
    │   └── risk.ts        # the keyword safety net and confirm wording
    ├── ai/                # OpenAI-compatible client, providers, settings
    ├── dom/               # page summary, fingerprints, finding and acting on elements
    ├── browser/           # chrome.debugger input, action runner, screenshots
    └── memory/            # IndexedDB routes and runs, route builder (blanks, privacy)
tests/                     # unit tests + HTML fixtures, including the test shop
mcp/                       # waymark-mcp: lets Claude Code or Claude Desktop drive Waymark
brand/                     # logo, icons, README screenshots
```

---

## Getting started

### Prerequisites

- Node.js 22 or newer
- Chrome (or another Chromium browser with side panels)
- An API key for an OpenAI-compatible provider, for example [Groq](https://console.groq.com/)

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

Optional: add a **vision model** to allow tier 3 screenshots. Leave it empty and Waymark never sends a screenshot.

### First run

Open a website, describe the task in the side panel ("search for a red dress and add size M to my cart") and watch the steps. Chrome shows a "started debugging this browser" bar while Waymark acts; that is the real input. Run the same kind of request again and it replays.

Or open **Saved routes** from the menu (or tap the site name at the top), fill in a route's blanks and press **Run**. That replays it with no AI call at all, so it works even without an AI key.

### Use it from Claude

Claude Code or Claude Desktop can drive Waymark through the [`waymark-mcp`](mcp/README.md) helper, so Claude does the planning on your Claude plan and no AI key is needed. Waymark still runs every step, asks you before risky ones in the side panel and saves the route, so the next run replays it without planning. Set-up takes three steps, in [mcp/README.md](mcp/README.md).

### Develop

```bash
npm run dev          # extension with hot reload
npm test             # unit tests
npm run typecheck    # tsc --noEmit
npm run format       # Prettier
```

---

## License

MIT, see [`LICENSE`](./LICENSE).

<div align="center">
<sub>Built by Victor Jayeoba · November 2026</sub>
</div>
