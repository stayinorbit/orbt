import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { installSpec, type CatalogPlugin } from "./catalog"

/**
 * The confirmation before an install. Plugins run unsandboxed in the server, the Electron main
 * process and the app window, so the dialog names the package, who publishes it and what it declares
 * it touches before any code is fetched.
 */
export function DialogMarketplaceInstall(props: { plugin: CatalogPlugin; onConfirm: () => void }) {
  const dialog = useDialog()
  const language = useLanguage()

  // Declared permissions are disclosure, not enforcement: a plugin can do more than it lists.
  const access = () => {
    const declared = props.plugin.permissions

    const parts = [
      ...(declared?.network?.length
        ? [language.t("settings.marketplace.confirm.network", { hosts: declared.network.join(", ") })]
        : []),
      ...(declared?.filesystem ? [language.t("settings.marketplace.confirm.files")] : []),
      ...(declared?.shell ? [language.t("settings.marketplace.confirm.shell")] : []),
    ]

    return parts.length ? parts.join(" · ") : language.t("settings.marketplace.confirm.none")
  }

  return (
    <Dialog fit>
      <DialogHeader>
        <DialogTitleGroup
          title={language.t("settings.marketplace.confirm.title", { name: props.plugin.name })}
          description={language.t("settings.marketplace.confirm.description")}
        />
      </DialogHeader>
      <DialogBody class="flex flex-col gap-4">
        <dl class="flex flex-col gap-2 text-13-regular">
          <div class="flex gap-3">
            <dt class="w-20 shrink-0 text-v2-text-text-muted">
              {language.t("settings.marketplace.confirm.package")}
            </dt>
            <dd class="min-w-0 break-all font-mono text-11-regular">{installSpec(props.plugin)}</dd>
          </div>
          <div class="flex gap-3">
            <dt class="w-20 shrink-0 text-v2-text-text-muted">
              {language.t("settings.marketplace.confirm.publisher")}
            </dt>
            <dd class="min-w-0">{props.plugin.publisher}</dd>
          </div>
          <div class="flex gap-3">
            <dt class="w-20 shrink-0 text-v2-text-text-muted">{language.t("settings.marketplace.confirm.access")}</dt>
            <dd class="min-w-0">{access()}</dd>
          </div>
        </dl>
        <p class="text-13-regular text-v2-text-text-muted">{language.t("settings.marketplace.confirm.warning")}</p>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" autofocus onClick={() => dialog.close()}>
          {language.t("common.cancel")}
        </Button>
        <Button
          variant="contrast"
          onClick={() => {
            props.onConfirm()
            dialog.close()
          }}
        >
          {language.t("settings.marketplace.confirm.action")}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
