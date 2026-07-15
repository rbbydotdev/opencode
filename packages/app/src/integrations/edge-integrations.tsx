// @edgejs/integrations glue for the opencode-on-edge example (fork-local, additive).
//
// Mounts the shared IntegrationsBar (GitHub + Cloudflare OAuth connect/disconnect,
// tokens in IndexedDB on this origin) above the opencode GUI, and hands the
// resulting env vars to the IN-EDGE opencode server through opencode's OWN
// control surface (`PUT /auth/:providerID` -> auth.json in the durable edge fs).
// The edge boot entry (examples/opencode/edge/server-entry.js) reads that entry
// on the NEXT boot and injects GITHUB_TOKEN / CLOUDFLARE_API_TOKEN /
// CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_BASE_URL into process.env before the
// server starts — so in-edge wrangler/git/gh inherit them. Boot-time injection
// only: post-boot connects surface a "Reload to apply" hint here.
//
// The auth entry id is NOT a models.dev provider id, so opencode's provider
// loader ignores it (mergeProvider drops ids missing from the catalog); it is
// plain durable storage reachable from this (preview-origin) page.
//
// Config comes from Vite env — all optional; missing config degrades to the
// dialog's "Not configured" state (never a crash, never a fake connection):
//   VITE_INTEGRATIONS_PROXY_URL  base URL of @edgejs/integrations-proxy
//   VITE_GITHUB_CLIENT_ID        GitHub OAuth app client id
//   VITE_CLOUDFLARE_CLIENT_ID    Cloudflare self-managed public OAuth client id
//   VITE_INTEGRATIONS_MOCK       "1" forces mock mode on, "0" forces it off;
//                                unset = "auto" (mock only in dev builds with
//                                no real config). The UI shows a MOCK badge and
//                                mock tokens carry a "mock_" prefix.
// redirectUri is the package default: `${location.origin}/oauth/callback.html`
// (the callback page is emitted into the build by vite.config.ts).

import {
  createIntegrations,
  integrationEnv,
  type Connection,
  type EnvConnection,
  type Integrations,
} from "@edgejs/integrations"
import { IntegrationsBar } from "@edgejs/integrations/solid"
import { createSignal, onCleanup, Show, type JSX } from "solid-js"

/** auth.json key for the pushed env — must match server-entry.js. */
const AUTH_ENTRY_ID = "edge-integrations"

const optional = (value: string | undefined) => (value ? value : undefined)
const mockFlag = (value: string | undefined): boolean | "auto" => (value === "1" ? true : value === "0" ? false : "auto")

function makeIntegrations(): Integrations {
  return createIntegrations({
    proxyUrl: optional(import.meta.env.VITE_INTEGRATIONS_PROXY_URL),
    github: { clientId: optional(import.meta.env.VITE_GITHUB_CLIENT_ID) },
    cloudflare: { clientId: optional(import.meta.env.VITE_CLOUDFLARE_CLIENT_ID) },
    mock: mockFlag(import.meta.env.VITE_INTEGRATIONS_MOCK),
    dev: import.meta.env.DEV, // the package never reads build env itself
  })
}

// integrationEnv's EnvConnection.account is cloudflare-shaped ({accountId?}),
// which TS weak-type checking rejects for GithubConnection — map explicitly.
const toEnvConnection = (connection: Connection): EnvConnection => ({
  provider: connection.provider,
  accessToken: connection.accessToken,
  account: connection.provider === "cloudflare" ? { accountId: connection.account.accountId } : undefined,
})

function currentEnv(integrations: Integrations): Promise<Record<string, string>> {
  return integrations
    .list()
    .then((connections) =>
      integrationEnv(connections.map(toEnvConnection), { proxyUrl: integrations.config.proxyUrl }),
    )
}

/** Persist the env into the in-edge server's auth.json (or clear it when empty). */
async function pushEnv(env: Record<string, string>): Promise<void> {
  const url = `/auth/${AUTH_ENTRY_ID}`
  const response = Object.keys(env).length
    ? await fetch(url, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "api", key: AUTH_ENTRY_ID, metadata: env }),
      })
    : await fetch(url, { method: "DELETE" })
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`)
}

export function EdgeIntegrationsBar(): JSX.Element {
  const integrations = makeIntegrations()
  const [needsReload, setNeedsReload] = createSignal(false)

  // Boot baseline = what this page load's server boot could have injected.
  // Re-seed it idempotently (covers a fresh durable image with surviving
  // IndexedDB connections); skip the write when there is nothing to store.
  let bootEnv: string | null = null
  void currentEnv(integrations)
    .then(async (env) => {
      bootEnv = JSON.stringify(env)
      if (Object.keys(env).length) await pushEnv(env)
    })
    .catch((error: unknown) => console.warn("[edge-integrations] env seed failed:", error))

  // Store change events (this tab + other tabs) → re-push, and show the reload
  // hint whenever the effective env differs from what this boot injected.
  onCleanup(
    integrations.store.subscribe(() => {
      void currentEnv(integrations)
        .then(async (env) => {
          await pushEnv(env)
          if (bootEnv !== null) setNeedsReload(JSON.stringify(env) !== bootEnv)
        })
        .catch((error: unknown) => console.warn("[edge-integrations] env push failed:", error))
    }),
  )

  return (
    <IntegrationsBar integrations={integrations}>
      <Show when={needsReload()}>
        <span class="text-xs text-neutral-500">connections changed —</span>
        <button
          type="button"
          class="rounded-md border border-emerald-400/60 px-2.5 py-1 text-xs font-medium text-emerald-400 hover:border-emerald-400 hover:text-white"
          onClick={() => window.location.reload()}
        >
          Reload to apply
        </button>
      </Show>
    </IntegrationsBar>
  )
}
