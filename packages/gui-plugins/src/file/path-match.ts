/** Compares workspace paths from different sources (events use OS separators, tabs use `/`). */
export function sameFilePath(a: string, b: string): boolean {
  const canonical = (value: string) => value.replace(/\\/g, "/").replace(/\/{2,}/g, "/").toLowerCase()

  return canonical(a) === canonical(b)
}
