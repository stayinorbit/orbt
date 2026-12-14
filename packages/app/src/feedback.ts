import { siteUrl } from "@/settings/marketplace/catalog"

/** The Orbt site, where feedback and bug reports are collected. */
export const SITE_URL = siteUrl

/** The bug report form on the Orbt site. */
export const BUG_REPORT_URL = `${SITE_URL}/bugs`

/** The site's "what we are building next" section, where the app sends people for the roadmap. */
export const ROADMAP_URL = `${SITE_URL}/#whats-next`

/** The Help menu and the project list open the bug form. */
export const FEEDBACK_URL = BUG_REPORT_URL

/** A bug report link carrying the app's context so the form arrives prefilled. */
export function bugReportUrl(context: { version?: string; os?: string; title?: string; source?: string }) {
  const url = new URL(BUG_REPORT_URL)
  if (context.title) url.searchParams.set("title", context.title)
  if (context.version) url.searchParams.set("version", context.version)
  if (context.os) url.searchParams.set("os", context.os)
  if (context.source) url.searchParams.set("source", context.source)

  return url.toString()
}
