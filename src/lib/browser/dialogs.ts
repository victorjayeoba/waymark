import { browser } from "#imports";

type PageDialog = {
  message: string;
  refused: boolean;
};

type DialogWatch = {
  accept: boolean;
  seen?: PageDialog;
};

const maxMessageLength = 200;
const watches = new Map<number, DialogWatch>();

// A page's alert or confirm box freezes the page until it's answered, so Waymark answers it. Only
// while it acts: the user answers the ones they open themselves.
export function listenForDialogs() {
  browser.debugger.onEvent.addListener((source, method, params) => {
    const watch = source.tabId === undefined ? undefined : watches.get(source.tabId);

    if (!watch || method !== "Page.javascriptDialogOpening") {
      return;
    }

    const { type, message, defaultPrompt } = params as {
      type: string;
      message: string;
      defaultPrompt?: string;
    };
    const accept = watch.accept || type === "alert";

    if (!watch.seen?.refused) {
      watch.seen = { message: dialogText(type, message), refused: !accept };
    }

    void browser.debugger
      .sendCommand({ tabId: source.tabId }, "Page.handleJavaScriptDialog", {
        accept,
        promptText: defaultPrompt,
      })
      .catch(() => undefined);
  });
}

export function watchDialogs(tabId: number, accept: boolean) {
  watches.set(tabId, { accept });
}

export function dialogSeen(tabId: number): PageDialog | undefined {
  return watches.get(tabId)?.seen;
}

export function stopWatchingDialogs(tabId: number) {
  watches.delete(tabId);
}

function dialogText(type: string, message: string): string {
  return type === "beforeunload"
    ? "Leave this page? Changes may not be saved."
    : message.slice(0, maxMessageLength);
}
