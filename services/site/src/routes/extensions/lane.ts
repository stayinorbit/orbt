import type { APIEvent } from "@solidjs/start/server"
import { redirect } from "@solidjs/router"
import { localeFromRequest, route } from "~/lib/language"

// Lane is no longer listed; its old page goes to the home page, which carries the downloads.
export async function GET(event: APIEvent) {
  return redirect(`${route(localeFromRequest(event.request), "/")}`, 301)
}
