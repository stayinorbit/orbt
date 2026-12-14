// The site's runtime settings, in the shape SST's Resource had: `Resource.App.stage` and
// `Resource.NAME.value`. Every runtime supplies them as environment variables: STAGE picks the stage,
// and each secret is its own variable. Reading a name that is not set throws, so callers keep their
// fallbacks (lib/secret.ts turns that into `undefined`).
export type Resources = { App: { stage: "dev" | "production" } } & Record<string, { value: string }>

export const Resource = new Proxy({} as Resources, {
  get(_target, name: string) {
    if (name === "App") return { stage: process.env.STAGE === "production" ? "production" : "dev" }
    const value = process.env[name]
    if (!value) throw new Error(`"${name}" is not set in the environment`)
    return { value }
  },
})
