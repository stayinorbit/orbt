import { For, type ComponentProps } from "solid-js"

const LETTER_PATHS = [
  "M0 6h12v5h-12zM12 6h12v5h-12zM24 6h12v5h-12zM36 6h12v5h-12zM0 11h12v5h-12zM36 11h12v5h-12zM0 16h12v5h-12zM36 16h12v5h-12zM0 21h12v5h-12zM36 21h12v5h-12zM0 26h12v5h-12zM36 26h12v5h-12zM0 31h12v5h-12zM12 31h12v5h-12zM24 31h12v5h-12zM36 31h12v5h-12z",
  "M62 6h12v5h-12zM74 6h12v5h-12zM86 6h12v5h-12zM98 6h12v5h-12zM62 11h12v5h-12zM98 11h12v5h-12zM62 16h12v5h-12zM98 16h12v5h-12zM62 21h12v5h-12zM74 21h12v5h-12zM86 21h12v5h-12zM98 21h12v5h-12zM62 26h12v5h-12zM86 26h12v5h-12zM62 31h12v5h-12zM98 31h12v5h-12z",
  "M124 6h12v5h-12zM136 6h12v5h-12zM148 6h12v5h-12zM160 6h12v5h-12zM124 11h12v5h-12zM160 11h12v5h-12zM124 16h12v5h-12zM160 16h12v5h-12zM124 21h12v5h-12zM136 21h12v5h-12zM148 21h12v5h-12zM160 21h12v5h-12zM124 26h12v5h-12zM160 26h12v5h-12zM124 31h12v5h-12zM136 31h12v5h-12zM148 31h12v5h-12zM160 31h12v5h-12z",
  "M186 6h12v5h-12zM198 6h12v5h-12zM210 6h12v5h-12zM222 6h12v5h-12zM198 11h12v5h-12zM210 11h12v5h-12zM198 16h12v5h-12zM210 16h12v5h-12zM198 21h12v5h-12zM210 21h12v5h-12zM198 26h12v5h-12zM210 26h12v5h-12zM198 31h12v5h-12zM210 31h12v5h-12z",
]

/** The four pixel letters of the Orbt wordmark in the shared 234×42 box, pivoting from each letter's centre. */
export const wordmarkLetters = LETTER_PATHS.map((stem, i) => ({
  cx: 24 + i * 62,
  fill: "var(--icon-strong-base)",
  weak: "",
  stem,
}))

/** The planet and its orbit, drawn in a 24×24 box. The ring stops at the planet and a thin gap cuts across it. */
function Orbit(props: { id: string }) {
  return (
    <>
      <defs>
        <mask id={`${props.id}-ring`} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
          <rect width="24" height="24" fill="#fff" />
          <circle cx="10.78" cy="13.42" r="5.26" fill="#000" />
        </mask>
        <mask id={`${props.id}-gap`} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
          <rect width="24" height="24" fill="#fff" />
          <g transform="rotate(-20 10.78 13.42)">
            <path d="M19.68 13.42A8.9 2.9 0 0 1 1.88 13.42" fill="none" stroke="#000" stroke-width="1.7" />
          </g>
        </mask>
      </defs>
      <g mask={`url(#${props.id}-ring)`}>
        <ellipse
          cx="10.78"
          cy="13.42"
          rx="8.9"
          ry="2.9"
          transform="rotate(-20 10.78 13.42)"
          fill="none"
          stroke="var(--icon-strong-base)"
          stroke-width="1"
        />
      </g>
      <circle cx="10.78" cy="13.42" r="5.26" fill="var(--icon-strong-base)" mask={`url(#${props.id}-gap)`} />
      <g transform="rotate(-20 10.78 13.42)">
        <circle cx="16.735" cy="11.265" r="0.8" fill="var(--icon-strong-base)" />
      </g>
    </>
  )
}

export const Mark = (props: { class?: string }) => {
  return (
    <svg
      data-component="logo-mark"
      classList={{ [props.class ?? ""]: !!props.class }}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <Orbit id="logo-mark" />
    </svg>
  )
}

export const Splash = (props: Pick<ComponentProps<"svg">, "ref" | "class">) => {
  return (
    <svg
      ref={props.ref}
      data-component="logo-splash"
      classList={{ [props.class ?? ""]: !!props.class }}
      viewBox="0 0 80 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <g transform="translate(4 14) scale(3)">
        <Orbit id="logo-splash" />
      </g>
    </svg>
  )
}

export const Logo = (props: { class?: string }) => {
  return (
    <svg
      data-component="logo"
      classList={{ [props.class ?? ""]: !!props.class }}
      viewBox="0 0 234 42"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Orbt"
    >
      <For each={wordmarkLetters}>{(item) => <path d={item.stem} fill={item.fill} />}</For>
    </svg>
  )
}
