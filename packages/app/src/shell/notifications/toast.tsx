import { Icon, type IconProps } from "@opencode/ui/icon"
import { Toast, showToast, type ToastOptions } from "@opencode/ui/toast"
import { createEffect, type JSX } from "solid-js"
import { Predicate, Schema } from "effect"
import { ROADMAP_URL, bugReportUrl } from "@/feedback"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { Persist, acknowledgeLocalStorageNotice, localStorageNoticePending, persisted } from "@/runtime/persistence/storage"

type AppToastOptions = Omit<ToastOptions, "icon"> & {
  icon?: IconProps["name"]
}

const BugReportNotice = Schema.Struct({ dismissedVersion: Schema.String })

const RoadmapNotice = Schema.Struct({ dismissedVersion: Schema.String })

export function ToastRegion() {
  const language = useLanguage()
  const platform = usePlatform()
  const [bugReportNotice, setBugReportNotice] = persisted(Persist.global("bug-report-notice"), BugReportNotice, {
    dismissedVersion: "",
  })
  const [roadmapNotice, setRoadmapNotice] = persisted(Persist.global("roadmap-notice"), RoadmapNotice, {
    dismissedVersion: "",
  })

  // A write can fail before this region mounts, so the notice waits in storage state until shown once.
  createEffect(() => {
    if (!localStorageNoticePending()) return
    acknowledgeLocalStorageNotice()
    showAppToast({
      variant: "error",
      title: language.t("toast.storage.writeFailed.title"),
      description: language.t("toast.storage.writeFailed.description"),
    })
  })

  // Once per version: this is where a user learns that bugs go to the Orbt site, not a chat server.
  createEffect(() => {
    const version = platform.version
    if (!version || bugReportNotice.dismissedVersion === version) return
    setBugReportNotice((notice) => ({ ...notice, dismissedVersion: version }))
    showAppToast({
      icon: "help",
      title: language.t("toast.bugReport.title"),
      description: language.t("toast.bugReport.description"),
      persistent: true,
      actions: [
        {
          label: language.t("toast.bugReport.action"),
          onClick: () => platform.openExternal(bugReportUrl({ version, os: platform.os, source: "startup" })),
        },
        { label: language.t("toast.bugReport.dismiss"), onClick: "dismiss" },
      ],
    })
  })

  // Once per version: what is still being built, so the app says where it is going instead of looking finished.
  createEffect(() => {
    const version = platform.version
    if (!version || roadmapNotice.dismissedVersion === version) return
    setRoadmapNotice((notice) => ({ ...notice, dismissedVersion: version }))
    showAppToast({
      icon: "info",
      title: language.t("toast.roadmap.title"),
      description: language.t("toast.roadmap.description"),
      persistent: true,
      actions: [
        { label: language.t("toast.roadmap.action"), onClick: () => platform.openExternal(ROADMAP_URL) },
        { label: language.t("toast.roadmap.dismiss"), onClick: "dismiss" },
      ],
    })
  })

  return <Toast.Region />
}

function showAppToast(options: AppToastOptions | string) {
  if (Predicate.isString(options)) return showToast(options)

  return showToast({
    ...options,
    icon: resolveIcon(options.icon, options.variant),
    actions: options.actions?.map((action) => ({
      ...action,
      variant: action.onClick === "dismiss" ? "secondary" : "primary",
    })),
  })
}

export { showAppToast as showToast }

function resolveIcon(icon: IconProps["name"] | undefined, variant: ToastOptions["variant"]) {
  const name = icon ?? (variant === "success" ? "check" : undefined)

  if (!name) return undefined

  // SAFETY: Solid resolves a function child as a JSX accessor under the toast's render owner, not this imperative
  // call site, so the accessor stands in for the element.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- see SAFETY above
  return (() => <Icon name={name} />) as unknown as JSX.Element
}
