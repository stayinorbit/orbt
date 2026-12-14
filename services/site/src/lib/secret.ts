import { Resource } from "./resource"

/** A secret from the environment, or `undefined` when it is not set. */
export function secret(name: string) {
  try {
    return Resource[name].value
  } catch {
    return undefined
  }
}
