import { browser, defineContentScript } from "#imports";
import { evaluateCheck, scrollPage, selectOption } from "@/lib/dom/act";
import {
  choicesLike,
  describeElementAt,
  elementAt,
  rememberElements,
  targetFingerprint,
} from "@/lib/dom/elements";
import { detectCheck, withSecret } from "@/lib/dom/handoff";
import { closeControlFor, inspectPoint, locate } from "@/lib/dom/locate";
import { performSynthetic } from "@/lib/dom/synthetic";
import { waitForSettle } from "@/lib/dom/wait";
import { isContentRequest } from "@/lib/messages";
import { buildSnapshot } from "@/lib/dom/page";
import type { ContentRequest } from "@/lib/types";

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
  },
});

async function handle(request: ContentRequest): Promise<unknown> {
  if (request.type === "snapshot") {
    const result = buildSnapshot(document);

    rememberElements(result.elements);

    return result.snapshot;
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

  if (request.type === "human-check") {
    return detectCheck(document);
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

  return await performSynthetic(request.action);
}
