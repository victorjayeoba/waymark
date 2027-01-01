import { browser, defineBackground } from "#imports";
import { endClaudeTask, startClaudeLink } from "@/lib/browser/claude-link";
import { listenForDialogs } from "@/lib/browser/dialogs";
import { listenForDetach, overlayFor } from "@/lib/browser/input";
import { handlePageRequest } from "@/lib/browser/page-requests";
import { openWelcome } from "@/lib/browser/welcome";
import { isClaudeStop, isOverlayRestore, isPanelRequest } from "@/lib/messages";

export default defineBackground(() => {
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  listenForDetach();
  listenForDialogs();
  startClaudeLink();

  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === "install") {
      openWelcome();
    }
  });

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (isOverlayRestore(message)) {
      sendResponse(sender.tab?.id === undefined ? null : overlayFor(sender.tab.id));
      return;
    }

    if (isClaudeStop(message)) {
      endClaudeTask("Stopped by you.");
      return;
    }

    if (!isPanelRequest(message)) {
      return;
    }

    void handlePageRequest(message).then(sendResponse);

    return true;
  });
});
