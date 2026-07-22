/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  readonly VITE_DISPLAY_DECIMALS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
