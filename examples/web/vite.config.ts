import { createHash } from "crypto"
import { readdirSync, readFileSync } from "fs"
import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

function serviceWorker(): Plugin {
  return {
    name: "zerno-service-worker",
    apply: "build",
    generateBundle(_, bundle) {
      const files = new Set(["index.html", ...Object.keys(bundle)])
      const publicDir = path.resolve(import.meta.dirname, "public")
      for (const file of readdirSync(publicDir)) files.add(file)

      const assets: string[] = []
      for (const file of files) assets.push(`/${file}`)
      assets.sort()

      const hash = createHash("sha256")
      hash.update(assets.join(" "))
      const version = hash.digest("hex").slice(0, 12)

      const swPath = path.resolve(import.meta.dirname, "sw.js")
      let source = readFileSync(swPath, "utf8")
      source = fill(
        source,
        "const ASSETS = []",
        `const ASSETS = ${JSON.stringify(assets)}`
      )
      source = fill(
        source,
        'const VERSION = ""',
        `const VERSION = "${version}"`
      )

      this.emitFile({ type: "asset", fileName: "sw.js", source })
    },
  }
}

function fill(source: string, placeholder: string, value: string) {
  if (!source.includes(placeholder)) {
    throw new Error(`sw.js has no "${placeholder}"`)
  }
  return source.replace(placeholder, () => value)
}

const ENVIRONMENTS = ["production", "development"]

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  if (!ENVIRONMENTS.includes(mode)) {
    throw new Error(`Unknown mode "${mode}", use ${ENVIRONMENTS.join(" or ")}`)
  }

  return {
    plugins: [react(), tailwindcss(), serviceWorker()],
    define: {
      "import.meta.env.ENVIRONMENT": JSON.stringify(mode),
    },
    resolve: {
      alias: [
        // Every @automerge/automerge import gets the slim build, whose wasm
        // main.tsx loads as a file. The other builds inline it as base64
        {
          find: /^@automerge\/automerge$/,
          replacement: "@automerge/automerge/slim",
        },
        {
          find: "@",
          replacement: path.resolve(import.meta.dirname, "./src"),
        },
        // Shim the Node "ws" package: @automerge/react re-exports the (unused
        // in the browser) WebSocketServerAdapter, which imports "ws" statically.
        // See src/shims/ws.ts. Same approach as the keyhive-todo-app-demo.
        {
          find: "ws",
          replacement: path.resolve(import.meta.dirname, "./src/shims/ws.ts"),
        },
      ],
    },
  }
})
