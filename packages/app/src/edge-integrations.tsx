// @edgejs/integrations glue for the edgejs example (examples/opencode-v2): the
// shared IntegrationsBar mounted above the app root (see entry.tsx). Config is
// Vite env at build time; any missing value degrades to the dialog's own
// "Not configured" state — never a crash, never a fake connected state.
//
// Env plumbing: programs inside edge (wrangler, git, gh) read plain env vars.
// The example's in-edge server entry (examples/opencode-v2/edge/server-entry.js)
// exposes POST /__edge/integrations/env on the same origin this GUI is served
// from; we push integrationEnv(connections) once on load (right after the
// in-edge server boots — the boot-time injection) and again on every
// connect/disconnect. New spawns inherit process.env, so a landed push applies
// without a reload; a failed push surfaces the reload hint in the bar.
import { createIntegrations, integrationEnv } from "@edgejs/integrations"
import { IntegrationsBar } from "@edgejs/integrations/solid"
import { createSignal, onCleanup, Show, type JSX } from "solid-js"

const configured = (value: string | undefined) => (value ? value : undefined)
const mockFlag = (value: string | undefined): boolean | "auto" => (value === "1" ? true : value === "0" ? false : "auto")

export const integrations = createIntegrations({
  proxyUrl: configured(import.meta.env.VITE_INTEGRATIONS_PROXY_URL),
  github: { clientId: configured(import.meta.env.VITE_GITHUB_CLIENT_ID) },
  cloudflare: { clientId: configured(import.meta.env.VITE_CLOUDFLARE_CLIENT_ID) },
  // VITE_INTEGRATIONS_MOCK=1|0 forces mock mode; unset = "auto" (mock only in
  // dev builds with no real config). MOCK badge in the UI, "mock_" tokens.
  mock: mockFlag(import.meta.env.VITE_INTEGRATIONS_MOCK),
  dev: import.meta.env.DEV, // the package never reads build env itself
  // redirectUri stays the package default: `${location.origin}/oauth/callback.html`
  // (the page is emitted into this app's build output by vite.config.ts).
})

const ENV_ENDPOINT = "/__edge/integrations/env"
// Must match the server endpoint's ENV_KEYS (examples/opencode-v2/edge/server-entry.js).
const ENV_KEYS = [
  "GITHUB_TOKEN",
  "GIT_CORS_PROXY",
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_API_BASE_URL",
  "OPENROUTER_API_KEY",
  "OPENCODE_API_KEY",
] as const

async function pushEnvToEdge(): Promise<void> {
  // map Connection → EnvConnection explicitly: the github account meta has no
  // overlap with EnvConnection's `{ accountId? }`, which trips TS weak-type
  // checking on the direct pass-through.
  const connections = (await integrations.list()).map((connection) => ({
    provider: connection.provider,
    accessToken: connection.accessToken,
    account: connection.provider === "cloudflare" ? { accountId: connection.account.accountId } : undefined,
  }))
  const vars = integrationEnv(connections, { proxyUrl: integrations.config.proxyUrl })
  const env: Record<string, string | null> = {}
  for (const key of ENV_KEYS) env[key] = vars[key] ?? null // explicit null clears on disconnect
  const response = await fetch(ENV_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ env }),
  })
  // opencode's SPA fallback answers unknown paths with index.html (200), so
  // status alone can't confirm delivery — require the endpoint's JSON ack.
  const ack = response.headers.get("content-type")?.includes("application/json")
    ? await response.json().catch(() => null)
    : null
  if (!response.ok || ack?.ok !== true) throw new Error(`env endpoint answered ${response.status}`)
}

/** The example's top bar: shared IntegrationsBar (brand defaults to rbby.dev)
 *  plus the workspace env-sync state in its right-hand slot. */
export function EdgeIntegrationsBar(): JSX.Element {
  const [envSync, setEnvSync] = createSignal<"pending" | "applied" | "unreachable">("pending")
  const push = () => {
    pushEnvToEdge()
      .then(() => setEnvSync("applied"))
      .catch((error: unknown) => {
        console.warn("[edge-integrations] env push to the edge workspace failed:", error)
        setEnvSync("unreachable")
      })
  }
  push() // boot-time injection: this GUI loads right after the in-edge server starts
  onCleanup(integrations.store.subscribe(push)) // re-push on connect/disconnect (any tab)
  return (
    <IntegrationsBar integrations={integrations}>
      <Show when={envSync() === "unreachable"}>
        <span class="text-xs text-amber-400">workspace env not synced — reload to apply connections</span>
      </Show>
    </IntegrationsBar>
  )
}
