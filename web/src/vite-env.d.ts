/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SIGNALLING_URL?: string
  readonly VITE_DEBUG_TRACKING_LOG?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
