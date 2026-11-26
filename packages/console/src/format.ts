/** Money is stored as integer micro-dollars so a sub-cent model call never rounds away. */
export const MICROS = 1_000_000

export function toMicros(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.round(value * MICROS))
}

export function fromMicros(value: number): number {
  return value / MICROS
}

/** Accepts "12", "12.50", "$12.50", "1,200". */
export function parseUSD(input: string): number | undefined {
  const cleaned = input.trim().replace(/^\$/, "").replaceAll(",", "")
  if (!cleaned) return undefined
  if (!/^\d*(\.\d{0,6})?$/.test(cleaned)) return undefined
  const value = Number(cleaned)
  if (!Number.isFinite(value) || value < 0) return undefined
  return toMicros(value)
}

/** `$0` stays short, real spend keeps cents, and sub-cent spend keeps enough digits to be honest. */
export function money(micros: number): string {
  const value = fromMicros(micros)
  if (value === 0) return "$0"
  if (value < 0.001) return `$${value.toFixed(5)}`
  if (value < 0.01) return `$${value.toFixed(4)}`
  if (value < 1) return `$${value.toFixed(3)}`
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Axis ticks and dense tables: 1.2k, 3.4m, 1.1b. */
export function compact(value: number): string {
  if (value >= 1_000_000_000) return `${trim(value / 1_000_000_000)}b`
  if (value >= 1_000_000) return `${trim(value / 1_000_000)}m`
  if (value >= 1_000) return `${trim(value / 1_000)}k`
  return Math.round(value).toLocaleString("en-US")
}

function trim(value: number) {
  return value.toFixed(1).replace(/\.0$/, "")
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

/** A UTC day key, the same shape a sync sends. */
export function dayKey(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

export function dayStart(day: string): number {
  return Date.parse(`${day}T00:00:00.000Z`)
}

export function dayEnd(day: string): number {
  return dayStart(day) + 86_400_000
}

export function dayLabel(day: string): string {
  const value = new Date(dayStart(day))
  return value.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
}

export function date(time: number): string {
  return new Date(time).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
}

export function timeAgo(time: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000))
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

/** Days from `days` ago through today, as day keys. */
export function recentDays(days: number, now = Date.now()): string[] {
  return Array.from({ length: days }, (_, index) => dayKey(now - (days - 1 - index) * 86_400_000))
}

export function monthKey(time: number): string {
  return new Date(time).toISOString().slice(0, 7)
}

/** First instant of the next month, used to reset monthly credit lots. */
export function nextMonth(time: number): number {
  const value = new Date(time)
  return Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 1)
}
