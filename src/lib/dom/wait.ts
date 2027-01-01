import type { PageInfo } from "../types";

const quietMilliseconds = 500;
const settleCapMilliseconds = 4000;
export const retryIntervalMilliseconds = 250;

export function waitForSettle(): Promise<PageInfo> {
  return new Promise((done) => {
    let quietTimer = setTimeout(finish, quietMilliseconds);
    const capTimer = setTimeout(finish, settleCapMilliseconds);
    const observer = new MutationObserver((changes) => {
      if (changes.every(isMotion)) {
        return;
      }

      clearTimeout(quietTimer);
      quietTimer = setTimeout(finish, quietMilliseconds);
    });

    observer.observe(document, { subtree: true, childList: true, attributes: true });

    function finish() {
      observer.disconnect();
      clearTimeout(quietTimer);
      clearTimeout(capTimer);
      done({ url: location.href, title: document.title });
    }
  });
}

// Sliders and animated icons never stop moving, and nothing a step needs depends on them.
function isMotion(change: MutationRecord): boolean {
  return (
    change.type === "attributes" &&
    (change.attributeName === "style" || change.target instanceof SVGElement)
  );
}

export async function waitFor<T>(
  find: () => T | null,
  timeoutMilliseconds: number,
): Promise<T | null> {
  const deadline = Date.now() + timeoutMilliseconds;
  let found = find();

  while (!found && Date.now() < deadline) {
    await delay(retryIntervalMilliseconds);
    found = find();
  }

  return found;
}

export function delay(milliseconds: number): Promise<void> {
  return new Promise((done) => setTimeout(done, milliseconds));
}
