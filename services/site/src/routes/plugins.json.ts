import { readRegistry, snapshot } from "~/plugins/store"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
}

/**
 * The plugin registry the desktop app reads, beside /changelog.json. It never fails: when a configured
 * GitHub backend is unreachable the bundled snapshot answers, so a temporary outage never empties the
 * Marketplace.
 */
export async function GET() {
  const plugins = await readRegistry().then(
    (registry) => registry.plugins,
    () => snapshot(),
  )
  return new Response(JSON.stringify({ plugins }), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=300, stale-if-error=86400",
      ...cors,
    },
  })
}

export function OPTIONS() {
  return new Response(null, { status: 200, headers: cors })
}
