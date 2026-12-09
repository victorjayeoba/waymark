import type { OverlayState } from "../types";

const glideMilliseconds = 260;
const pressMilliseconds = 380;
const orange = "#FD9014";
const yellow = "#E8B300";

// Closed shadow root: the page summary and the click checks never see Waymark's own overlay.
type Parts = {
  host: HTMLElement;
  frame: HTMLElement;
  pill: HTMLElement;
  label: HTMLElement;
  cursor: HTMLElement;
  ring: HTMLElement;
};

let parts: Parts | null = null;
let cursorShown = false;

const styles = `
  :host { all: initial; }
  .frame { position: fixed; inset: 0; border: 2px solid ${orange}; pointer-events: none; z-index: 2147483646; transition: border-color 200ms, opacity 200ms; }
  .frame.waiting { border-color: ${yellow}; }
  .pill { position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); display: flex; align-items: center; gap: 10px;
    padding: 6px 6px 6px 12px; border-radius: 999px; background: #16151F; color: #EEECF7; font: 500 13px/1 system-ui, sans-serif;
    pointer-events: auto; z-index: 2147483647; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25); }
  .dot { width: 8px; height: 8px; border-radius: 2px; background: ${orange}; }
  .pill.waiting .dot { background: ${yellow}; }
  button { all: unset; cursor: pointer; padding: 5px 10px; border-radius: 6px; background: #2A2836; color: #EEECF7; font: 600 12px/1 system-ui, sans-serif; }
  button:hover { background: #3A3848; }
  .cursor { position: fixed; left: 0; top: 0; width: 22px; height: 22px; margin: -2px 0 0 -3px; pointer-events: none; z-index: 2147483647; opacity: 0;
    transition: transform ${glideMilliseconds}ms cubic-bezier(0.3, 0, 0.2, 1), opacity 150ms; }
  .ring { position: fixed; left: 0; top: 0; width: 28px; height: 28px; margin: -14px 0 0 -14px; border: 2px solid ${orange};
    border-radius: 50%; pointer-events: none; z-index: 2147483647; opacity: 0; }
  .ring.press { animation: press ${pressMilliseconds}ms ease-out; }
  @keyframes press { from { opacity: 1; transform: scale(0.4); } to { opacity: 0; transform: scale(1.4); } }
  @media (prefers-reduced-motion: reduce) { .cursor { transition: opacity 150ms; } .ring.press { animation: none; } }
`;

const cursorSvg = `<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true">
  <path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13.5 19 L10.5 12.8 L16.5 12.8 Z" fill="${orange}" stroke="#16151F" stroke-width="1.5" stroke-linejoin="round"/>
</svg>`;

function build(onStop: () => void): Parts {
  const host = document.createElement("waymark-overlay");
  const root = host.attachShadow({ mode: "closed" });

  root.innerHTML = `<style>${styles}</style>
    <div class="frame"></div>
    <div class="pill" role="status"><span class="dot"></span><span class="label"></span><button type="button">Stop</button></div>
    <div class="ring"></div>
    <div class="cursor">${cursorSvg}</div>`;

  const find = (selector: string) => root.querySelector(selector) as HTMLElement;

  find("button").addEventListener("click", onStop);
  document.documentElement.append(host);

  return {
    host,
    frame: find(".frame"),
    pill: find(".pill"),
    label: find(".label"),
    cursor: find(".cursor"),
    ring: find(".ring"),
  };
}

export function setOverlay(state: OverlayState, onStop: () => void) {
  if (state === "hidden") {
    parts?.host.remove();
    parts = null;
    cursorShown = false;
    return;
  }

  if (state === "capture" || state === "restore") {
    if (parts) {
      parts.host.style.visibility = state === "capture" ? "hidden" : "";
    }
    return;
  }

  if (!parts || !parts.host.isConnected) {
    parts = build(onStop);
    cursorShown = false;
  }

  const waiting = state === "waiting";

  parts.frame.classList.toggle("waiting", waiting);
  parts.pill.classList.toggle("waiting", waiting);
  parts.label.textContent = waiting ? "Waiting for you" : "Waymark is working";
}

export async function moveCursor(x: number, y: number, onStop: () => void) {
  if (!parts || !parts.host.isConnected) {
    setOverlay("working", onStop);
  }

  const current = parts as Parts;

  if (!cursorShown) {
    // First appearance: start a little up-left of the target so the glide reads as movement.
    place(current.cursor, Math.max(0, x - 60), Math.max(0, y - 40));
    current.cursor.getBoundingClientRect();
    current.cursor.style.opacity = "1";
    cursorShown = true;
  }

  place(current.cursor, x, y);
  await wait(reducedMotion() ? 0 : glideMilliseconds);

  place(current.ring, x, y);
  current.ring.classList.remove("press");
  current.ring.getBoundingClientRect();
  current.ring.classList.add("press");
}

export function cursorPosition(): { x: number; y: number } | null {
  if (!parts || !cursorShown) {
    return null;
  }

  const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(parts.cursor.style.transform);

  return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
}

export function overlayLabel(): string | null {
  return parts?.label.textContent ?? null;
}

function place(element: HTMLElement, x: number, y: number) {
  element.style.transform = `translate(${x}px, ${y}px)`;
}

function reducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

// The screenshot must not start until the hidden overlay is off screen: two frames make sure it was painted.
export function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    const fallback = setTimeout(resolve, 100);

    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        clearTimeout(fallback);
        resolve();
      }),
    );
  });
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
