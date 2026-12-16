import { execSync } from "child_process"
import { createHash } from "crypto"
import { existsSync, readdirSync, readFileSync } from "fs"
import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

function serviceWorker(): Plugin {
  return {
    name: "zerno-service-worker",
    apply: "build",
    generateBundle(_, bundle) {
      const files = new Set(["index.html"])
      for (const file of Object.keys(bundle)) {
        if (!file.startsWith("emoji/")) files.add(file)
      }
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

const TWEMOJI_DIR = path.resolve(
  import.meta.dirname,
  "node_modules/@discordapp/twemoji/dist/svg"
)

function twemoji(): Plugin {
  return {
    name: "zerno-twemoji",
    configureServer(server) {
      server.middlewares.use("/emoji/", (req, res, next) => {
        const file = path.join(TWEMOJI_DIR, path.basename(req.url ?? ""))
        if (!existsSync(file)) return next()
        res.setHeader("Content-Type", "image/svg+xml")
        res.end(readFileSync(file))
      })
    },
    generateBundle() {
      for (const file of readdirSync(TWEMOJI_DIR)) {
        this.emitFile({
          type: "asset",
          fileName: `emoji/${file}`,
          source: readFileSync(path.join(TWEMOJI_DIR, file)),
        })
      }
    },
  }
}

function git(args: string) {
  return execSync(`git ${args}`, { encoding: "utf8" }).trim()
}

// Uncommitted changes mean the build is not what its commit says
function buildVersion() {
  let version = git("rev-parse --short HEAD")
  if (git("status --porcelain --untracked-files=no")) version += "-dirty"
  return version
}

function repoUrl() {
  try {
    const url = git("remote get-url origin")
      .replace(/^git@([^:]+):/, "https://$1/")
      .replace(/\.git$/, "")
    return url.startsWith("http") ? url : ""
  } catch {
    return ""
  }
}

const ENVIRONMENTS = ["production", "development"]

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  if (!ENVIRONMENTS.includes(mode)) {
    throw new Error(`Unknown mode "${mode}", use ${ENVIRONMENTS.join(" or ")}`)
  }

  return {
    plugins: [react(), tailwindcss(), twemoji(), serviceWorker()],
    define: {
      "import.meta.env.ENVIRONMENT": JSON.stringify(mode),
      "import.meta.env.BUILD_VERSION": JSON.stringify(buildVersion()),
      "import.meta.env.BUILD_DATE": JSON.stringify(Date.now()),
      "import.meta.env.REPO_URL": JSON.stringify(repoUrl()),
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
