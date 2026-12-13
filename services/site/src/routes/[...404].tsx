import { HttpStatusCode } from "@solidjs/start"
import "./orbit-404.css"

export default function NotFound() {
  return (
    <div class="nf-page">
      <HttpStatusCode code={404} />
      <span class="nf-code">404</span>
      <p class="nf-msg">This page doesn't exist.</p>
      <a href="/" class="nf-back">← Back to Orbit</a>
    </div>
  )
}
