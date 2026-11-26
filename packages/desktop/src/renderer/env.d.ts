import type { ElectronNative } from "../preload/types"

declare global {
  interface ImportMetaEnv {
    readonly ORBT_TEST_ONBOARDING: boolean
  }

  interface Window {
    electron: ElectronNative
    __ORBT__?: {
      deepLinks?: string[]
    }
  }
}
