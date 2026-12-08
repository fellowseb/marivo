/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Webapp URL the "try-out" button links to (issue #282). */
  readonly VITE_APP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
