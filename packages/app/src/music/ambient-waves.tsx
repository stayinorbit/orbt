import { createEffect, on, onCleanup, onMount } from "solid-js"
import { musicStore } from "./model"
import { useSettings } from "@/settings/model"

export function AmbientWaves() {
  const store = musicStore
  const settings = useSettings()
  let canvasRef: HTMLCanvasElement | undefined

  onMount(() => {
    const canvas = canvasRef

    if (!canvas) return
    const ctx = canvas.getContext("2d")

    if (!ctx) return

    let width = (canvas.width = window.innerWidth)
    let height = (canvas.height = window.innerHeight)

    let mouseX = -1000
    let mouseY = -1000
    let mouseActive = false
    let mouseTimeout: ReturnType<typeof setTimeout> | undefined

    const handleResize = () => {
      width = canvas.width = window.innerWidth
      height = canvas.height = window.innerHeight

      // A still grid would otherwise stay cleared until the music started.
      if (frame === undefined) draw()
    }

    const handlePointerMove = (e: PointerEvent) => {
      mouseX = e.clientX
      mouseY = e.clientY
      mouseActive = true
      clearTimeout(mouseTimeout)
      mouseTimeout = setTimeout(() => {
        mouseActive = false
      }, 3000)
    }

    window.addEventListener("resize", handleResize, { passive: true })
    window.addEventListener("pointermove", handlePointerMove, { passive: true })

    const dotSpacing = 36
    let time = 0

    const visible = () => settings.appearance.clickWave() && store.waveEnabled() && store.waveOpacity() > 0

    // One frame. The caller decides when the next one starts, so nothing paints while the grid is still.
    const draw = () => {
      ctx.clearRect(0, 0, width, height)

      const isPlaying = store.isPlaying()
      const opacity = store.waveOpacity()

      if (!visible()) return

      ctx.save()
      ctx.globalAlpha = opacity

      const cols = Math.ceil(width / dotSpacing) + 2
      const rows = Math.ceil(height / dotSpacing) + 2

      // Music wave amplitude
      const waveAmp = isPlaying ? 14 : 4
      const waveFreq = isPlaying ? 0.015 : 0.008

      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const baseX = i * dotSpacing
          const baseY = j * dotSpacing

          // Audio-reactive sine displacement
          let waveOffset =
            Math.sin(baseX * waveFreq + time * (isPlaying ? 2.5 : 1.0)) *
            Math.cos(baseY * waveFreq + time * 1.5) *
            waveAmp

          // Mouse ripple displacement
          let mouseDist = 9999
          let mouseFactor = 0

          if (mouseActive) {
            const dx = baseX - mouseX
            const dy = baseY - mouseY
            mouseDist = Math.sqrt(dx * dx + dy * dy)

            if (mouseDist < 240) {
              mouseFactor = Math.sin((mouseDist / 240) * Math.PI * 4 - time * 6) * (1 - mouseDist / 240) * 16
            }
          }

          const x = baseX
          const y = baseY + waveOffset + mouseFactor

          // Subtle dot rendering
          const dotRadius = mouseDist < 180 ? 1.8 : isPlaying ? 1.4 : 1.1
          ctx.beginPath()
          ctx.arc(x, y, dotRadius, 0, Math.PI * 2)

          if (mouseDist < 180) {
            ctx.fillStyle = "#60a5fa" // light sky blue highlight near mouse
          } else if (isPlaying) {
            ctx.fillStyle = "#a1a1aa" // neutral soft grey
          } else {
            ctx.fillStyle = "#52525b"
          }

          ctx.fill()
        }
      }

      // Draw subtle connective wave lines across bottom area when playing
      if (isPlaying) {
        ctx.beginPath()
        ctx.strokeStyle = "rgba(96, 165, 250, 0.25)"
        ctx.lineWidth = 1.2

        for (let x = 0; x <= width; x += 10) {
          const y =
            height * 0.85 +
            Math.sin(x * 0.008 + time * 2) * 20 +
            Math.cos(x * 0.02 + time * 3) * 10

          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }

        ctx.stroke()

        ctx.beginPath()
        ctx.strokeStyle = "rgba(168, 85, 247, 0.2)"
        ctx.lineWidth = 1.0

        for (let x = 0; x <= width; x += 12) {
          const y =
            height * 0.88 +
            Math.sin(x * 0.006 - time * 1.8) * 16 +
            Math.cos(x * 0.015 + time * 2.2) * 8

          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }

        ctx.stroke()
      }

      ctx.restore()
    }

    let frame: number | undefined

    const stop = () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      frame = undefined
    }

    const loop = () => {
      time += 0.02
      draw()
      frame = requestAnimationFrame(loop)
    }

    // The grid animates only while the music plays. Idle, it is one still frame, so no frame is scheduled behind
    // typing, scrolling or switching sessions; waves switched off clear it.
    createEffect(
      on(
        () => visible() && store.isPlaying(),
        (animating) => {
          stop()

          if (!animating) return draw()
          frame = requestAnimationFrame(loop)
        },
      ),
    )

    onCleanup(() => {
      stop()
      window.removeEventListener("resize", handleResize)
      window.removeEventListener("pointermove", handlePointerMove)
      clearTimeout(mouseTimeout)
    })
  })

  return (
    <canvas
      ref={canvasRef}
      class="fixed inset-0 pointer-events-none z-0"
      aria-hidden="true"
    />
  )
}

