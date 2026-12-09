import { elementAt } from "./elements";
import { delay } from "./wait";

const changeWaitMilliseconds = 300;
// Choosing in these twice is harmless, so a click that changed nothing may be tried again.
const reselectable =
  "[role=gridcell], [role=option], [role=menuitem], [role=menuitemradio], [role=tab], [role=radio], [role=grid] *, [role=listbox] *, [role=menu] *";

let observer: MutationObserver | null = null;
let changed = false;
let startUrl = "";
let startFocus: Element | null = null;

export function watchChanges(index: number): boolean {
  observer?.disconnect();
  changed = false;
  startUrl = location.href;
  startFocus = document.activeElement;
  observer = new MutationObserver(() => {
    changed = true;
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });

  return elementAt(index)?.matches(reselectable) ?? false;
}

export async function changedSinceWatch(): Promise<boolean> {
  await delay(changeWaitMilliseconds);
  observer?.disconnect();
  observer = null;

  return changed || location.href !== startUrl || document.activeElement !== startFocus;
}
