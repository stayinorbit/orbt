/**
 * Application-wide constants and configuration
 */
export const config = {
  consoleMarketingEnabled: import.meta.env.VITE_CONSOLE_MARKETING_ENABLED === "true",

  // Base URL. Set VITE_SITE_URL to the domain the site is deployed on.
  baseUrl: import.meta.env.VITE_SITE_URL ?? "https://orbt.dev",

  // GitHub
  github: {
    repoUrl: "https://github.com/stayinorbit/orbt",
    starsFormatted: {
      compact: "",
      full: "",
    },
  },

  // Social links
  social: {
    twitter: "",
  },

  // Static stats (used on landing page)
  stats: {
    contributors: "1,000+",
    contributorsCompact: "1K+",
    commits: "20,000",
    monthlyUsers: "22M",
  },
} as const
