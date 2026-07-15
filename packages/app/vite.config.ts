import { sentryVitePlugin } from "@sentry/vite-plugin"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig, searchForWorkspaceRoot, type Plugin } from "vite"
import desktopPlugin from "./vite"

const sentry =
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT
    ? sentryVitePlugin({
        authToken: process.env.SENTRY_AUTH_TOKEN,
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        telemetry: false,
        release: {
          name: process.env.SENTRY_RELEASE ?? process.env.VITE_SENTRY_RELEASE,
        },
        sourcemaps: {
          assets: "./dist/**",
          filesToDeleteAfterUpload: "./dist/**/*.map",
        },
      })
    : false

// ── @edgejs/integrations (edgejs example glue) ────────────────────────────────
// This checkout is a git worktree at edgejs/examples/opencode-v2/opencode; the
// shared integrations package lives in the surrounding edgejs repo. Aliased to
// its TS source instead of a file: dependency so the fork's package.json and
// lockfile stay untouched (rebasable); vite-plugin-solid compiles its ./solid
// TSX exactly like our own source.
const integrationsSrc = fileURLToPath(new URL("../../../../../packages/edge-integrations/src", import.meta.url))

// OAuth callback page from @edgejs/integrations, emitted into the build output
// at /oauth/callback.html (the default redirect URI path). CSP-safe: opencode's
// server serves HTML under `script-src 'self'` (only its own theme-preload gets
// a hash), so the page's single inline <script> is externalized to a sibling
// same-origin .js file. Derived from the ONE shipped source at build time — no
// checked-in copy to drift.
function oauthCallbackPlugin(): Plugin {
  const load = () => {
    const html = readFileSync(join(integrationsSrc, "oauth-callback.html"), "utf8")
    const match = html.match(/<script>([\s\S]*?)<\/script>/)
    if (!match) throw new Error("oauth-callback.html: expected one inline <script> to externalize")
    return {
      html: html.replace(match[0], '<script src="/oauth/callback.js"></script>'),
      js: match[1],
    }
  }
  return {
    name: "edge-integrations:oauth-callback",
    buildStart() {
      const page = load()
      this.emitFile({ type: "asset", fileName: "oauth/callback.html", source: page.html })
      this.emitFile({ type: "asset", fileName: "oauth/callback.js", source: page.js })
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0]
        if (url !== "/oauth/callback.html" && url !== "/oauth/callback.js") return next()
        const page = load()
        res.setHeader("content-type", url.endsWith(".js") ? "text/javascript" : "text/html")
        res.end(url.endsWith(".js") ? page.js : page.html)
      })
    },
  }
}

export default defineConfig({
  plugins: [desktopPlugin, oauthCallbackPlugin(), sentry] as any,
  resolve: {
    // solid-js must resolve ONCE (this app's copy) even for the aliased
    // out-of-tree integrations source (which has its own node_modules), or
    // two solid runtimes get bundled and reactivity silently splits.
    dedupe: ["solid-js"],
    alias: [
      { find: /^@edgejs\/integrations\/solid$/, replacement: join(integrationsSrc, "solid/index.tsx") },
      { find: /^@edgejs\/integrations$/, replacement: join(integrationsSrc, "index.ts") },
    ],
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: true,
    port: 3000,
    fs: {
      // keep vite's default workspace allow-list + the out-of-tree integrations source
      allow: [searchForWorkspaceRoot(process.cwd()), integrationsSrc],
    },
  },
  build: {
    target: "esnext",
    sourcemap: true,
  },
})
