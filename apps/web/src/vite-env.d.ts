/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_HITSTER_API?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
