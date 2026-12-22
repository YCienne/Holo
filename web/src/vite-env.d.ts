/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SIGNALLING_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
