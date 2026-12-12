import type { CatalogSkill } from "./catalog"

/**
 * Skills the app can list without the registry, so the Marketplace still shows what it ships with when the site is
 * unreachable (offline, or a development build with no local site running). The registry wins for the same id.
 */
export const builtinSkills: readonly CatalogSkill[] = [
  {
    id: "code-coach",
    name: "Code Coach",
    publisher: "Orbt",
    summary: "Practice programming with a coach that never writes your solution.",
    description:
      "Turns Orbt into a hands-on practice coach. You get one theory concept, then one real problem in its own workspace, graded by real tests. Hints follow a fixed ladder, so you never get the answer handed to you, and solved problems, covered concepts, mastery and spaced reviews are tracked on disk. Works with JavaScript and TypeScript out of the box, and with Python, C, C++, Rust and Go when their toolchain is installed.",
    version: "1.0.0",
    categories: ["education", "practice"],
    source: "/skills/code-coach/",
  },
]
