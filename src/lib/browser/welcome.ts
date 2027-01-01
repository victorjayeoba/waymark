import { browser } from "#imports";

export function openWelcome() {
  void browser.tabs.create({ url: browser.runtime.getURL("/welcome.html") });
}
