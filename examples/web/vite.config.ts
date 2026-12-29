import { execSync } from "child_process"
import { createHash } from "crypto"
import { readdirSync, readFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

import { FileStore, fileStoreHandler } from "./file-store.js"
import { pushProxy } from "./push-proxy.js"

const SW_PATH = path.resolve(import.meta.dirname, "sw.js")

function serviceWorker(): Plugin {
  return {
    name: "zerno-service-worker",
    apply: "build",
    generateBundle(_, bundle) {
      const files = new Set(["index.html"])
      for (const file of Object.keys(bundle)) files.add(file)
      const publicDir = path.resolve(import.meta.dirname, "public")
      for (const file of readdirSync(publicDir)) files.add(file)

      const assets: string[] = []
      for (const file of files) assets.push(`/${file}`)
      assets.sort()

      const hash = createHash("sha256")
      hash.update(assets.join(" "))
      const version = hash.digest("hex").slice(0, 12)

      let source = readFileSync(SW_PATH, "utf8")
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

/** Notifications while the app is closed, also without any server of ours */
function push(): Plugin {
  return {
    name: "zerno-push",
    configureServer({ middlewares }) {
      middlewares.use("/push", pushProxy)
      // A build has it from serviceWorker()
      middlewares.use("/sw.js", (_, response) => {
        response.setHeader("Content-Type", "text/javascript")
        response.end(readFileSync(SW_PATH))
      })
    },
    configurePreviewServer({ middlewares }) {
      middlewares.use("/push", pushProxy)
    },
  }
}

/** Large files, also without a server of ours */
function files(): Plugin {
  const open = async () => {
    const dir = path.join(tmpdir(), "zerno-files")
    const space = 2 * 1024 ** 3
    const store = new FileStore({ dir, space, days: 1, share: 1 })
    await store.open()
    return fileStoreHandler(store)
  }
  return {
    name: "zerno-files",
    async configureServer({ middlewares }) {
      middlewares.use("/files", await open())
    },
    async configurePreviewServer({ middlewares }) {
      middlewares.use("/files", await open())
    },
  }
}

function fill(source: string, placeholder: string, value: string) {
  if (!source.includes(placeholder)) {
    throw new Error(`sw.js has no "${placeholder}"`)
  }
  return source.replace(placeholder, () => value)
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
    plugins: [react(), tailwindcss(), serviceWorker(), push(), files()],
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
      ],
    },
  }
})
