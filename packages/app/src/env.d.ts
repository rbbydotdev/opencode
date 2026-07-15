interface ImportMetaEnv {
  readonly VITE_OPENCODE_SERVER_HOST: string
  readonly VITE_OPENCODE_SERVER_PORT: string
  readonly VITE_OPENCODE_CHANNEL?: "dev" | "beta" | "prod"

  readonly VITE_SENTRY_DSN?: string
  readonly VITE_SENTRY_ENVIRONMENT?: string
  readonly VITE_SENTRY_RELEASE?: string

  // @edgejs/integrations (edgejs example glue) — all optional; missing values
  // surface as the dialog's "Not configured" state, never a crash.
  readonly VITE_INTEGRATIONS_PROXY_URL?: string
  readonly VITE_GITHUB_CLIENT_ID?: string
  readonly VITE_CLOUDFLARE_CLIENT_ID?: string
  /** "1" forces mock mode on, "0" off; unset = "auto" (dev + unconfigured only). */
  readonly VITE_INTEGRATIONS_MOCK?: string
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
  }
}
