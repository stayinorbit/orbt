import { Command, MenuItem, Panel, type PanelTab, type Plugin } from "@opencode/plugin/gui"
import type Marketplace from "./plugin"
import { MarketplaceBrowser } from "./browser"

const TAB = "browse"

/**
 * The Marketplace beside Review, Browser and the terminal: one tab per session, opened from the side region's "+"
 * menu or its command. It shows the same browser as the Marketplace page, with what this machine holds first.
 */
const setup: Plugin.Setup<typeof Marketplace> = (ctx) => {
  const sessions = ctx.sessions
  const layout = ctx.layout
  const key = `${ctx.id}:${TAB}`
  const title = ctx.t("tab.title")
  const tab: PanelTab = { id: TAB, title }

  ctx.add(Panel, {
    id: TAB,
    region: "side",
    width: 640,
    mobile: { title, order: 60, kind: "menu", icon: "extensions" },
    list: (input) => (input.open.includes(TAB) ? [tab] : []),
    render: () => <MarketplaceBrowser />,
  })

  const show = () => {
    const session = sessions.current()

    if (session) layout.open(key, session, { tab: "select" })
  }

  ctx.add(
    Command,
    (): Command => ({
      id: "panel",
      title: ctx.t("command.panel"),
      group: ctx.t("command.category"),
      section: "navigation",
      enabled: !!sessions.current(),
      run: show,
    }),
  )

  // The side region's "+" menu lists it beside the other panels; opening it selects the tab without replacing a
  // preview tab.
  ctx.add(MenuItem, (): MenuItem | undefined => {
    const session = sessions.current()

    if (!session) return undefined

    return {
      menu: "session.panel",
      id: "browse",
      title,
      icon: "extensions",
      order: 60,
      opened: layout.state(key, session) !== "closed",
      run: show,
    }
  })
}

export default setup
