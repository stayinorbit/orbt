import { onCleanup, onMount } from "solid-js"
import { useDialogLayer } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import "./rest-overlay.css"

type Star = { x: number; y: number; radius: number; phase: number }

type Planet = { orbit: number; angle: number; speed: number; radius: number }

type FallingWord = { text: string; x: number; y: number; speed: number; alpha: number }

const STAR_COUNT = 140

const WORD_COUNT = 26

const PLANET_COUNT = 4

const EXIT_DURATION_MS = 180

const between = (min: number, max: number) => min + Math.random() * (max - min)

export function RestOverlay() {
  const language = useLanguage()
  const layer = useDialogLayer()

  const words = language
    .t("rest.overlay.words")
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean)

  let canvasRef: HTMLCanvasElement | undefined

  onMount(() => {
    layer?.setExitDuration(EXIT_DURATION_MS)

    const canvas = canvasRef

    if (!canvas) return

    const ctx = canvas.getContext("2d")

    if (!ctx) return

    const rootStyle = getComputedStyle(document.documentElement)
    const canvasStyle = getComputedStyle(canvas)
    const fontFamily = canvasStyle.fontFamily
    const muted = rootStyle.getPropertyValue("--v2-text-text-faint").trim() || canvasStyle.color
    const accent = rootStyle.getPropertyValue("--v2-text-text-accent").trim() || canvasStyle.color
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches

    let width = 0
    let height = 0
    let stars: Star[] = []
    let planets: Planet[] = []
    let falling: FallingWord[] = []
    let frame = 0
    let time = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      stars = Array.from({ length: STAR_COUNT }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: between(0.3, 1.2),
        phase: Math.random() * Math.PI * 2,
      }))

      planets = Array.from({ length: PLANET_COUNT }, (_, index) => ({
        orbit: (index + 1) / PLANET_COUNT,
        angle: Math.random() * Math.PI * 2,
        speed: between(0.0008, 0.0024) * (index % 2 === 0 ? 1 : -1),
        radius: between(1.5, 3.5),
      }))

      falling = Array.from({ length: WORD_COUNT }, (_, index) => ({
        text: words[index % words.length] ?? "",
        x: between(24, Math.max(24, width - 24)),
        y: Math.random() * height,
        speed: between(0.18, 0.7),
        alpha: between(0.12, 0.55),
      }))
    }

    const draw = () => {
      time += reducedMotion ? 0 : 1
      ctx.clearRect(0, 0, width, height)

      const centerX = width / 2
      const centerY = height / 2
      const maxOrbit = Math.min(width, height) * 0.36

      ctx.save()
      ctx.strokeStyle = muted
      ctx.lineWidth = 1

      for (let index = 1; index <= PLANET_COUNT; index++) {
        const radiusX = maxOrbit * (index / PLANET_COUNT)
        const radiusY = radiusX * 0.42
        ctx.globalAlpha = 0.08 + index * 0.015
        ctx.beginPath()
        ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, Math.PI * 2)
        ctx.stroke()
      }

      ctx.globalAlpha = 0.42
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.arc(centerX, centerY, 3, 0, Math.PI * 2)
      ctx.fill()

      for (const planet of planets) {
        const radiusX = maxOrbit * planet.orbit
        const radiusY = radiusX * 0.42
        const angle = planet.angle + time * planet.speed
        ctx.globalAlpha = 0.28
        ctx.fillStyle = muted
        ctx.beginPath()
        ctx.arc(centerX + Math.cos(angle) * radiusX, centerY + Math.sin(angle) * radiusY, planet.radius, 0, Math.PI * 2)
        ctx.fill()
      }

      for (const star of stars) {
        ctx.globalAlpha = 0.1 + (Math.sin(time * 0.02 + star.phase) + 1) * 0.14
        ctx.fillStyle = muted
        ctx.beginPath()
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2)
        ctx.fill()
      }

      ctx.font = `13px ${fontFamily}`
      ctx.textAlign = "center"

      for (const [index, word] of falling.entries()) {
        if (!reducedMotion) {
          word.y += word.speed

          if (word.y > height + 24) {
            word.y = -24
            word.x = between(24, Math.max(24, width - 24))
          }
        }

        ctx.globalAlpha = word.alpha
        ctx.fillStyle = index % 5 === 0 ? accent : muted
        ctx.fillText(word.text, word.x, word.y)
      }

      ctx.restore()

      if (!reducedMotion) frame = requestAnimationFrame(draw)
    }

    resize()
    draw()
    window.addEventListener("resize", resize, { passive: true })

    onCleanup(() => {
      cancelAnimationFrame(frame)
      window.removeEventListener("resize", resize)
    })
  })

  return (
    <div
      class="rest-overlay"
      data-closing={layer?.closing() ? "true" : "false"}
      role="dialog"
      aria-modal="true"
      aria-label={language.t("rest.overlay.label")}
    >
      <canvas ref={canvasRef} class="rest-overlay__canvas" aria-hidden="true" />
      <div class="rest-overlay__content">
        <div class="rest-overlay__card">
          <span class="rest-overlay__label">{language.t("rest.overlay.label")}</span>
          <span class="rest-overlay__hint">{language.t("rest.overlay.hint")}</span>
        </div>
      </div>
    </div>
  )
}
