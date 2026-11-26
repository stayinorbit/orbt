import type { FileRow } from "./db"

export type MergeAction = "keep" | "take" | "remove" | "conflict"

export type MergeEntry = {
  path: string
  action: MergeAction
  /** The incoming side. */
  source: FileRow | null
  /** The branch being merged into. */
  target: FileRow | null
}

/** The first version both ancestry chains share, newest first. */
export function mergeBaseID(left: string[], right: string[]): string | null {
  const seen = new Set(right)
  return left.find((id) => seen.has(id)) ?? null
}

/**
 * A file-level three-way merge. A file only one side touched follows that side; a file both
 * sides touched differently becomes a conflict the caller has to settle.
 */
export function planMerge(base: FileRow[], target: FileRow[], source: FileRow[]): MergeEntry[] {
  const index = (files: FileRow[]) => new Map(files.map((file) => [file.path, file]))
  const before = index(base)
  const ours = index(target)
  const theirs = index(source)
  const same = (a?: FileRow | null, b?: FileRow | null) => (a?.blobHash ?? null) === (b?.blobHash ?? null)

  return [...new Set([...before.keys(), ...ours.keys(), ...theirs.keys()])].sort().map((path) => {
    const entry = { path, source: theirs.get(path) ?? null, target: ours.get(path) ?? null }
    if (same(entry.source, entry.target)) return { ...entry, action: "keep" as const }
    if (same(entry.source, before.get(path))) return { ...entry, action: "keep" as const }
    if (same(entry.target, before.get(path))) {
      return { ...entry, action: entry.source ? ("take" as const) : ("remove" as const) }
    }
    return { ...entry, action: "conflict" as const }
  })
}

export function countConflicts(plan: MergeEntry[]): number {
  return plan.filter((entry) => entry.action === "conflict").length
}

/**
 * The files the merged version contains. Conflicting paths default to the target side; a path
 * in `takeSource` takes the incoming side instead. Nothing else is dropped.
 */
export function mergedFiles(plan: MergeEntry[], takeSource: Set<string>): FileRow[] {
  return plan.flatMap((entry) => {
    if (entry.action === "keep") return entry.target ? [entry.target] : []
    if (entry.action === "take") return entry.source ? [entry.source] : []
    if (entry.action === "remove") return []
    const side = takeSource.has(entry.path) ? entry.source : entry.target
    return side ? [side] : []
  })
}
