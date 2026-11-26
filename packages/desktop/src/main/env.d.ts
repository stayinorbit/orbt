interface ImportMetaEnv {
  readonly ORBT_CHANNEL: string
  readonly ORBT_VERSION?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
