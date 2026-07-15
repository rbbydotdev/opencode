import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { sentryVitePlugin } from "@sentry/vite-plugin"
import { defineConfig, type Plugin } from "vite"
import desktopPlugin from "./vite"

// edgejs fork addition: wire the repo-local @edgejs/integrations package
// (ships TS/TSX source; solid-js is a peer dep) without touching the bun
// workspace — alias to the source, dedupe solid-js so the package compiles
// against THIS app's (patched) solid runtime, and emit its OAuth callback page
// into the build at the registered redirect URI path (/oauth/callback.html).
const integrationsPkg = fileURLToPath(new URL("../../../../../packages/edge-integrations", import.meta.url))
const edgeIntegrationsPlugin: Plugin = {
  name: "edge-integrations",
  config() {
    return {
      resolve: {
        alias: {
          "@edgejs/integrations/solid": join(integrationsPkg, "src/solid/index.tsx"),
          "@edgejs/integrations": join(integrationsPkg, "src/index.ts"),
        },
        dedupe: ["solid-js"],
      },
    }
  },
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "oauth/callback.html",
      source: readFileSync(join(integrationsPkg, "src/oauth-callback.html"), "utf8"),
    })
  },
  configureServer(server) {
    // Dev parity with the emitted asset: the OAuth redirect URI (and the mock
    // consent flow's Approve) must resolve before any build has run.
    server.middlewares.use((req, res, next) => {
      if ((req.url ?? "").split("?")[0] !== "/oauth/callback.html") return next()
      res.setHeader("content-type", "text/html")
      res.end(readFileSync(join(integrationsPkg, "src/oauth-callback.html"), "utf8"))
    })
  },
}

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

export default defineConfig({
  plugins: [desktopPlugin, edgeIntegrationsPlugin, sentry] as any,
  server: {
    host: "0.0.0.0",
    allowedHosts: true,
    port: 3000,
  },
  build: {
    target: "esnext",
    sourcemap: true,
  },
})
