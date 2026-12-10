import { Show, createMemo } from "solid-js"
import { ServerProvider } from "@/runtime/server/current"
import { ServerConnection } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"
import { MarketplaceBrowser } from "./browser"

/**
 * The Marketplace as its own page. It reads the installed plugins and the global skill sources of the window's
 * own server, so it runs inside that server's scope the way the Settings pages do.
 */
export function MarketplaceScreen() {
  const global = useGlobal()

  const server = createMemo(
    () => global.servers.list().find((item) => ServerConnection.builtin(item)) ?? global.servers.list()[0],
  )

  return (
    <Show when={server()} keyed fallback={<div class="mkt" />}>
      {(connection) => (
        <ServerProvider conn={connection}>
          <MarketplaceBrowser />
        </ServerProvider>
      )}
    </Show>
  )
}
