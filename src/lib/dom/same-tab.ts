// A task lives in one tab, so a link or form that would open another tab opens in this one instead.
// shortcut: tabs opened by a script (window.open) still open apart, follow them when sites need it.
export function keepInTab(hit: Element | null) {
  const opener = hit?.closest("a[target], area[target], form[target]");
  const target = opener?.getAttribute("target") ?? "";

  if (!opener || ["", "_self", "_top", "_parent"].includes(target.toLowerCase())) {
    return;
  }

  const frames = Array.from(opener.ownerDocument.querySelectorAll("iframe[name]"));

  if (!frames.some((frame) => frame.getAttribute("name") === target)) {
    opener.setAttribute("target", "_self");
  }
}
