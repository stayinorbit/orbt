import { Plugin } from "@opencode/plugin/gui"

/**
 * The Marketplace's declarations. Its UI lives in the app rather than a built-in plugin package because it reads the
 * app's server, platform and dialog APIs: the window setup is attached where the app lists its built-ins.
 */
export default Plugin.define({
  i18n: {
    en: {
      "tab.title": "Marketplace",
      "command.panel": "Open the Marketplace panel",
      "command.category": "View",
    },
  },
})
