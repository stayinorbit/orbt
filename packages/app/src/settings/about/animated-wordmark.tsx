import { createEffect, For, on, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { prefersReducedMotion } from "@opencode/ui/motion"

const target = ["o", "r", "b", "t"] as const

const choices = ["o", "r", "b", "t"] as const

export function AnimatedWordmark(props: { active: boolean }) {
  const [state, setState] = createStore({ letters: [...target] })
  const timers = new Set<ReturnType<typeof setTimeout>>()

  createEffect(
    on(
      () => props.active,
      (active) => {
        timers.forEach(clearTimeout)
        timers.clear()

        if (!active || prefersReducedMotion()) {
          setState("letters", [...target])

          return
        }

        const starts = target.map(() => choices[Math.floor(Math.random() * choices.length)])
        const settles = target.map(() => 6 + Math.floor(Math.random() * 8))
        const last = Math.max(...settles)
        setState("letters", starts)

        Array.from({ length: last }, (_, index) => index + 1).forEach((tick) => {
          const timer = setTimeout(() => {
            setState(
              "letters",
              target.map((letter, index) =>
                tick >= settles[index] ? letter : choices[Math.floor(Math.random() * choices.length)],
              ),
            )
            timers.delete(timer)
          }, tick * 75)

          timers.add(timer)
        })
      },
    ),
  )

  onCleanup(() => timers.forEach(clearTimeout))

  return (
    <svg class="settings-about-wordmark" viewBox="0 0 234 42" aria-hidden="true">
      <defs>
        <symbol id="settings-about-letter-o" viewBox="0 0 48 42">
          <path class="settings-about-letter-shadow" d="M36 11H12V31H36Z" />
          <path d="M0 6h12v5h-12zM12 6h12v5h-12zM24 6h12v5h-12zM36 6h12v5h-12zM0 11h12v5h-12zM36 11h12v5h-12zM0 16h12v5h-12zM36 16h12v5h-12zM0 21h12v5h-12zM36 21h12v5h-12zM0 26h12v5h-12zM36 26h12v5h-12zM0 31h12v5h-12zM12 31h12v5h-12zM24 31h12v5h-12zM36 31h12v5h-12z" />
        </symbol>
        <symbol id="settings-about-letter-r" viewBox="0 0 48 42">
          <path class="settings-about-letter-shadow" d="M36 11H12V21H36Z" />
          <path d="M0 6h12v5h-12zM12 6h12v5h-12zM24 6h12v5h-12zM36 6h12v5h-12zM0 11h12v5h-12zM36 11h12v5h-12zM0 16h12v5h-12zM36 16h12v5h-12zM0 21h12v5h-12zM12 21h12v5h-12zM24 21h12v5h-12zM36 21h12v5h-12zM0 26h12v5h-12zM24 26h12v5h-12zM0 31h12v5h-12zM36 31h12v5h-12z" />
        </symbol>
        <symbol id="settings-about-letter-b" viewBox="0 0 48 42">
          <path class="settings-about-letter-shadow" d="M36 11H12V21H36ZM36 26H12V36H36Z" />
          <path d="M0 6h12v5h-12zM12 6h12v5h-12zM24 6h12v5h-12zM36 6h12v5h-12zM0 11h12v5h-12zM36 11h12v5h-12zM0 16h12v5h-12zM36 16h12v5h-12zM0 21h12v5h-12zM12 21h12v5h-12zM24 21h12v5h-12zM36 21h12v5h-12zM0 26h12v5h-12zM36 26h12v5h-12zM0 31h12v5h-12zM12 31h12v5h-12zM24 31h12v5h-12zM36 31h12v5h-12z" />
        </symbol>
        <symbol id="settings-about-letter-t" viewBox="0 0 48 42">
          <path d="M0 6h12v5h-12zM12 6h12v5h-12zM24 6h12v5h-12zM36 6h12v5h-12zM12 11h12v5h-12zM24 11h12v5h-12zM12 16h12v5h-12zM24 16h12v5h-12zM12 21h12v5h-12zM24 21h12v5h-12zM12 26h12v5h-12zM24 26h12v5h-12zM12 31h12v5h-12zM24 31h12v5h-12z" />
        </symbol>
      </defs>
      <For each={state.letters}>
        {(letter, index) => (
          <use href={`#settings-about-letter-${letter}`} x={index() * 62} width="48" height="42" />
        )}
      </For>
    </svg>
  )
}
