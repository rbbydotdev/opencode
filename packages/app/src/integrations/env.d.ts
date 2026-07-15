// Vite env surface for the @edgejs/integrations glue (fork-local, additive).
// All optional: absence degrades to the dialog's "Not configured" state.
interface ImportMetaEnv {
  readonly VITE_INTEGRATIONS_PROXY_URL?: string
  readonly VITE_GITHUB_CLIENT_ID?: string
  readonly VITE_CLOUDFLARE_CLIENT_ID?: string
  /** "1" forces mock mode on, "0" off; unset = "auto" (dev + unconfigured only). */
  readonly VITE_INTEGRATIONS_MOCK?: string
}
