import { browser, defineBackground } from "#imports";
import { endClaudeTask, startClaudeLink } from "@/lib/browser/claude-link";
import { listenForDetach } from "@/lib/browser/input";
import { handlePageRequest } from "@/lib/browser/page-requests";
import { isClaudeStop, isPanelRequest } from "@/lib/messages";

export default defineBackground(() => {
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  listenForDetach();
  startClaudeLink();

  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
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
