// Builds the installer and what the running apps look for to update
// themselves. Everything in `release/` goes to `/desktop/` on the site
import { execSync } from "node:child_process"
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"

const { version } = JSON.parse(readFileSync("package.json", "utf8"))
const site = "https://zerno.mykold.xyz/desktop"

// Apps install only what is signed with it. Without it nobody gets updates
process.env.TAURI_SIGNING_PRIVATE_KEY ??= readFileSync(
  path.join(homedir(), ".tauri/zerno.key"),
  "utf8"
)
process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ??= ""
execSync("tauri build", { stdio: "inherit" })

const installer = `Zerno_${version}_x64-setup.exe`
const built = path.join("src-tauri/target/release/bundle/nsis", installer)
const latest = {
  version,
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": {
      signature: readFileSync(`${built}.sig`, "utf8"),
      url: `${site}/${installer}`,
    },
  },
}
mkdirSync("release", { recursive: true })
copyFileSync(built, path.join("release", installer))
copyFileSync(built, "release/ZernoSetup.exe")
writeFileSync("release/latest.json", JSON.stringify(latest, null, 2))
