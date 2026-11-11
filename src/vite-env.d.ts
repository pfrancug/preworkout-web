/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `false` hides all AI features (see src/constants/features.ts). */
  readonly VITE_AI_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
