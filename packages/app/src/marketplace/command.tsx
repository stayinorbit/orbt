import { useNavigate } from "@solidjs/router"
import { useLanguage } from "@/runtime/i18n/language"
import { useCommand } from "@/shell/commands/command"

export const marketplaceOpenCommand = { id: "marketplace.open", keybind: "mod+shift+x" }

/** Opens the Marketplace page, from the command palette or a title bar button. */
export function useMarketplaceCommand() {
  const command = useCommand()
  const language = useLanguage()
  const navigate = useNavigate()
  const open = () => navigate("/marketplace")

  command.register("marketplace", () => [
    {
      ...marketplaceOpenCommand,
      title: language.t("command.marketplace.open"),
      category: language.t("command.category.view"),
      onSelect: open,
    },
  ])

  return open
}
