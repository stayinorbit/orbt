import { Resource } from "#resource"

/** A Worker secret or a process environment variable, whichever this runtime has. */
export function secret(name: string) {
  try {
    return Resource[name].value
  } catch {
    return undefined
  }
}
