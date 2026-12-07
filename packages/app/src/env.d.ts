interface ImportMetaEnv {
  readonly VITE_ORBT_SERVER_MODE?: "none" | "origin"
  readonly VITE_ORBT_SERVER_HOST: string
  readonly VITE_ORBT_SERVER_PORT: string
  readonly VITE_ORBT_CHANNEL?: "local" | "dev" | "beta" | "prod"
  /** The release of the CLI whose server embeds this build. Absent in the hosted web app. */
  readonly VITE_ORBT_VERSION?: string

  readonly VITE_SENTRY_DSN?: string
  readonly VITE_SENTRY_ENVIRONMENT?: string
  readonly VITE_SENTRY_RELEASE?: string

  /** The Orbt Hub base URL. Defaults to https://hub.orbt.dev when unset. */
  readonly VITE_HUB_URL?: string

  /** The site that publishes the plugin registry. Defaults to https://orbt.dev when unset. */
  readonly VITE_ORBT_SITE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module "*.png" {
  const src: string
  export default src
}

declare module "*.mp4" {
  const src: string
  export default src
}

export declare module "solid-js" {
  namespace JSX {
    interface Directives {
      sortable: true
    }

    // The Element Timing attribute, which Solid's DOM types do not list.
    interface ImgHTMLAttributes<T> {
      elementtiming?: string
    }
  }
}
