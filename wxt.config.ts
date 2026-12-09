import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "Waymark",
    description: "Browser automation that gets faster and cheaper every time.",
    permissions: [
      "sidePanel",
      "storage",
      "unlimitedStorage",
      "scripting",
      "tabs",
      "tabGroups",
      "alarms",
      "debugger",
    ],
    host_permissions: ["<all_urls>"],
    action: {
      default_title: "Open Waymark",
    },
  },
});
