import { snapshot } from "~/skills/registry"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
}

/**
 * The skill registry the app's Marketplace reads, beside /plugins.json. A skill's source is a
 * site-relative directory: it holds index.json and the skill's files, which a server pulls when the
 * source URL is configured.
 */
export async function GET() {
  return new Response(JSON.stringify({ skills: snapshot() }), {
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
