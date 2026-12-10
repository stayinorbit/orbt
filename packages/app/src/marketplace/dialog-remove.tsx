import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { useLanguage } from "@/runtime/i18n/language"

/**
 * The confirmation before removing something the user built. Removing a skill deletes its folder, so the dialog
 * names the path and says the deletion cannot be undone.
 */
export function DialogMarketplaceRemove(props: {
  name: string
  path: string
  description: string
  action: string
  onConfirm: () => void
}) {
  const dialog = useDialog()
  const language = useLanguage()

  return (
    <Dialog fit>
      <DialogHeader>
        <DialogTitleGroup
          title={language.t("settings.marketplace.remove.title", { name: props.name })}
          description={props.description}
        />
      </DialogHeader>
      <DialogBody class="flex flex-col gap-4">
        <dl class="flex flex-col gap-2 text-13-regular">
          <div class="flex gap-3">
            <dt class="w-20 shrink-0 text-v2-text-text-muted">{language.t("settings.marketplace.fact.path")}</dt>
            <dd class="min-w-0 break-all font-mono text-11-regular">{props.path}</dd>
          </div>
        </dl>
        <p class="text-13-regular text-v2-text-text-muted">{language.t("settings.marketplace.remove.warning")}</p>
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
          {props.action}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
