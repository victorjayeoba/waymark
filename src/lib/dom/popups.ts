import { collectInteractive, isVisible, nameOf } from "./page";

const dialogSelector = "dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true]";
const cookieContainerPattern = /cookie|consent|onetrust|gdpr/i;
const closeLabelPattern =
  /^(close|close (this )?(dialog|popup|pop-up|banner|modal|window|message)|dismiss|×|✕|✖|x|no,? thanks|no thank you|not now|maybe later|later|skip|skip for now|continue without\b.*|got it)$/i;
const acceptLabelPattern =
  /^(accept|accept all|accept all cookies|accept cookies|allow all|allow all cookies|allow cookies|i agree|agree|agree and close|ok|okay|got it)$/i;
const rejectLabelPattern =
  /^(reject|reject all|reject all cookies|decline|decline all|necessary only|only necessary|use necessary cookies only)$/i;

export function isCloseControl(element: Element): boolean {
  const overlay = overlayOf(element);

  return overlay !== null && closeRank(element, overlay) !== null;
}

export function blockingCloseControl(hit: Element | null, doc: Document): Element | null {
  const dialogs = Array.from(doc.querySelectorAll(dialogSelector)).filter(isVisible);
  const overlays = [hit ? overlayOf(hit) : null, ...dialogs];

  for (const overlay of overlays) {
    const control = overlay ? closeControlIn(overlay) : null;

    if (control) {
      return control;
    }
  }

  return null;
}

function overlayOf(element: Element): Element | null {
  const dialog = element.closest(dialogSelector);

  if (dialog) {
    return dialog;
  }

  for (let current: Element | null = element; current; current = current.parentElement) {
    if (current === current.ownerDocument.body) {
      return null;
    }

    if (isCookieContainer(current) || isFloating(current)) {
      return current;
    }
  }

  return null;
}

function closeControlIn(overlay: Element): Element | null {
  const ranked = collectInteractive(overlay.ownerDocument)
    .filter((candidate) => overlay.contains(candidate) && isVisible(candidate))
    .map((candidate) => ({ candidate, rank: closeRank(candidate, overlay) }))
    .filter((entry): entry is { candidate: Element; rank: number } => entry.rank !== null)
    .sort((first, second) => first.rank - second.rank);

  return ranked[0]?.candidate ?? null;
}

// Cookie banners are accepted by default (owner's decision, EXECUTION.md §9.21).
function closeRank(element: Element, overlay: Element): number | null {
  const name = nameOf(element);
  const cookieBanner = isCookieContainer(overlay);

  if (cookieBanner && acceptLabelPattern.test(name)) {
    return 0;
  }

  if (closeLabelPattern.test(name)) {
    return 1;
  }

  return cookieBanner && rejectLabelPattern.test(name) ? 2 : null;
}

function isCookieContainer(element: Element): boolean {
  const markers = `${element.id} ${element.getAttribute("class") ?? ""} ${element.getAttribute("aria-label") ?? ""}`;

  return cookieContainerPattern.test(markers);
}

function isFloating(element: Element): boolean {
  const position = element.ownerDocument.defaultView?.getComputedStyle(element).position;

  return position === "fixed" || position === "sticky";
}
