import { redirect } from "@solidjs/router"

// The app used to point here for its chat server; its bug reports now go to the site's form.
export async function GET() {
  return redirect("/bugs")
}
