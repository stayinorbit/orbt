import { secret } from "~/lib/secret"
import type { Bug } from "./schema"

/**
 * Tells maintainers about a new report. Slack-compatible webhooks and Resend email are both optional;
 * a failure never fails the report itself. Secrets are Worker secrets in production.
 */
export async function notifyNewBug(report: Bug) {
  const jobs: Promise<unknown>[] = []

  const webhook = secret("BUG_SLACK_WEBHOOK_URL")
  if (webhook) jobs.push(post(webhook, { text: slackText(report) }))

  const key = secret("BUG_EMAIL_API_KEY")
  const to = secret("BUG_EMAIL_TO")
  if (key && to)
    jobs.push(
      post("https://api.resend.com/emails", {
        from: secret("BUG_EMAIL_FROM") ?? "Orbt Bugs <bugs@orbt.dev>",
        to,
        subject: `New Orbt bug: ${report.title}`,
        text: emailText(report),
      }, { Authorization: `Bearer ${key}` }),
    )

  if (!jobs.length) return
  const results = await Promise.allSettled(jobs)
  for (const result of results)
    if (result.status === "rejected") console.error("bug notification failed", result.reason)
}

function post(url: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5_000),
  }).then((response) => {
    if (!response.ok) throw new Error(`Notification endpoint answered ${response.status}`)
  })
}

function details(report: Bug) {
  return [report.version && `v${report.version}`, report.os, report.source && `from ${report.source}`, report.email && `reply to ${report.email}`]
    .filter(Boolean)
    .join(" · ")
}

export function slackText(report: Bug) {
  const meta = details(report)
  return `New Orbt bug: *${report.title}*${meta ? `\n${meta}` : ""}\n${report.details}`
}

export function emailText(report: Bug) {
  const meta = details(report)
  return `Title: ${report.title}\n${meta ? `Details: ${meta}\n` : ""}\n${report.details}\n\n${report.url ?? ""}`
}
