import { browser, defineContentScript } from "#imports";
import { evaluateCheck, findListOption, pageTotal, scrollPage, selectOption } from "@/lib/dom/act";
import { calendarStep, dateShownIn } from "@/lib/dom/calendar";
import {
  choicesLike,
  describeElementAt,
  elementAt,
  rememberElements,
  targetFingerprint,
} from "@/lib/dom/elements";
import {
  changedFields,
  isPhoneField,
  phoneTextFor,
  rememberFields,
  selectText,
  typedState,
} from "@/lib/dom/fields";
import { fileTarget, filesSet } from "@/lib/dom/files";
import { withSecret } from "@/lib/dom/handoff";
import { closeControlFor, deepElementFromPoint, inspectPoint, locate } from "@/lib/dom/locate";
import { keepInTab } from "@/lib/dom/same-tab";
import { performSynthetic } from "@/lib/dom/synthetic";
import { waitForSettle } from "@/lib/dom/wait";
import { claudeStopMessage, isContentRequest, overlayRestoreMessage } from "@/lib/messages";
import { buildSnapshot } from "@/lib/dom/page";
import { afterPaint, moveCursor, placeCursor, setOverlay } from "@/lib/dom/overlay";
import { changedSinceWatch, watchChanges } from "@/lib/dom/watch";
import type { ContentRequest, OverlayState, Point } from "@/lib/types";

export default defineContentScript({
  matches: ["<all_urls>"],
  main() {
    browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
      if (!isContentRequest(message)) {
        return;
      }

      void handle(message).then(sendResponse);

      return true;
    });

    void restoreOverlay();
  },
});

// A new page in a running task gets its outline and cursor back straight away.
async function restoreOverlay() {
  const shown: { state: OverlayState; cursor?: Point } | null = await browser.runtime
    .sendMessage(overlayRestoreMessage)
    .catch(() => null);

  if (!shown) {
    return;
  }

  setOverlay(shown.state, stopTask);

  if (shown.cursor) {
    placeCursor(shown.cursor.x, shown.cursor.y);
  }
}

async function handle(request: ContentRequest): Promise<unknown> {
  if (request.type === "snapshot") {
    const result = buildSnapshot(document);

    rememberElements(result.elements);

    return result.snapshot;
  }

  if (request.type === "file-target") {
    return fileTarget(request.index);
  }

  if (request.type === "files-set") {
    return filesSet(request.token);
  }

  if (request.type === "locate") {
    return await locate(request.index);
  }

  if (request.type === "select") {
    return selectOption(request.index, request.option);
  }

  if (request.type === "scroll") {
    return scrollPage(request.direction);
  }

  if (request.type === "settle") {
    return await waitForSettle();
  }

  if (request.type === "check") {
    return evaluateCheck(request.check);
  }

  if (request.type === "describe") {
    return withSecret(describeElementAt(request.index), elementAt(request.index));
  }

  if (request.type === "target") {
    return targetFingerprint(request.fingerprint, request.waitMilliseconds);
  }

  if (request.type === "viewport") {
    return { width: window.innerWidth, height: window.innerHeight };
  }

  if (request.type === "point") {
    return inspectPoint(request);
  }

  if (request.type === "choices") {
    return choicesLike(request.fingerprint);
  }

  if (request.type === "close-control") {
    return closeControlFor(request.index);
  }

  if (request.type === "typed") {
    const element = elementAt(request.index);

    return element ? typedState(element, request.text) : "matches";
  }

  if (request.type === "find-option") {
    return await findListOption(request.index, request.option, request.waitMilliseconds);
  }

  if (request.type === "total") {
    return pageTotal();
  }

  if (request.type === "calendar-step") {
    return calendarStep(request.index, request.date, request.useArrows);
  }

  if (request.type === "date-shown") {
    return dateShownIn(request.index, request.date);
  }

  if (request.type === "select-text") {
    const element = elementAt(request.index);

    return element ? selectText(element) : false;
  }

  if (request.type === "phone-text") {
    const element = elementAt(request.index);

    return element && isPhoneField(element) ? phoneTextFor(element, request.text) : null;
  }

  if (request.type === "overlay") {
    setOverlay(request.state, stopTask);

    if (request.state === "capture") {
      await afterPaint();
    }

    return null;
  }

  if (request.type === "cursor") {
    await moveCursor(request.x, request.y, stopTask);
    keepInTab(deepElementFromPoint(request.x, request.y));
    return null;
  }

  if (request.type === "watch") {
    return watchChanges(request.index);
  }

  if (request.type === "watched") {
    return await changedSinceWatch();
  }

  if (request.type === "fields") {
    if (request.phase === "remember") {
      rememberFields();
      return [];
    }

    return changedFields();
  }

  return await performSynthetic(request.action);
}

function stopTask() {
  setOverlay("hidden", stopTask);
  void browser.runtime.sendMessage(claudeStopMessage).catch(() => undefined);
}
