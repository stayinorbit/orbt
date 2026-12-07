import { createMemo, onCleanup } from "solid-js"
import { usePlatform } from "@/runtime/platform/platform"
import { useServerSDK } from "@/runtime/server/client"
import { ServerConnection } from "@/runtime/server/registry"
import { createExtensionLoad } from "@/settings/extension-load"

/**
 * The plugin list of the server this settings page shows, and whether this window runs that server's
 * plugin GUIs. The Plugins tab and the Marketplace both read it; it follows plugin.updated, so an
 * install or a removal shows up without a refresh.
 */
export function usePluginList() {
  const serverSdk = useServerSDK()
  const platform = usePlatform()

  const load = createExtensionLoad({
    key: () => serverSdk.scope,
    task: (_, signal) => serverSdk.api.plugin.list(undefined, { signal }).then((result) => result.data),
  })

  onCleanup(
    serverSdk.event.on("plugin.updated", (event) => {
      if (!event.location) load.invalidate()
    }),
  )

  return {
    load,
    list: createMemo(() => {
      const current = load.view()

      return current.status === "ready" ? current.value : undefined
    }),
    own: () => !!platform.plugins && ServerConnection.builtin(serverSdk.server),
  }
}
