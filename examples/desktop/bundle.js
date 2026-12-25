// Builds the apps for Windows, here, and for Linux, in Docker, and what the
// running ones look for to update themselves. Everything in `release/` goes to
// `/desktop/` on the site
import { execFileSync, execSync } from "node:child_process"
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"

const SITE = "https://zerno.mykold.xyz/desktop"
const run = { stdio: "inherit" }

function git(args) {
  return execSync(`git ${args}`, { encoding: "utf8" }).trim()
}

// Named like a build of the site, by its commit and its time. An update needs
// a number that grows, so the time is one too: 26.1225.1531
const now = new Date()
const monthAndDay = (now.getUTCMonth() + 1) * 100 + now.getUTCDate()
const time = now.getUTCHours() * 100 + now.getUTCMinutes()
const version = `${now.getUTCFullYear() % 100}.${monthAndDay}.${time}`
let commit = git("rev-parse --short HEAD")
if (git("status --porcelain --untracked-files=no")) commit += "-dirty"

const env = {
  ZERNO_COMMIT: commit,
  ZERNO_DATE: String(now.getTime()),
  // Apps install only what is signed with it. Without it nobody gets updates
  TAURI_SIGNING_PRIVATE_KEY: readFileSync(
    path.join(process.env.APPDATA, "zerno/update.key"),
    "utf8"
  ),
  TAURI_SIGNING_PRIVATE_KEY_PASSWORD: "",
}
Object.assign(process.env, env)

writeFileSync("release.conf.json", JSON.stringify({ version }))
execSync("tauri build --bundles nsis --config release.conf.json", run)

execSync("docker build -t zerno-desktop - < linux.Dockerfile", run)
const container = ["run", "--rm", "-v", `${process.cwd()}:/desktop`]
container.push("-v", "zerno-target:/target", "-e", "CARGO_TARGET_DIR=/target")
container.push("-v", "zerno-cargo:/root/.cargo/registry")
container.push("-v", "zerno-cache:/root/.cache")
// With one for each core it runs out of memory and takes Docker down
container.push("-e", "CARGO_BUILD_JOBS=4")
// Only the names, the values come from this process
for (const name of Object.keys(env)) container.push("-e", name)
const build = "tauri build --bundles appimage --config release.conf.json"
const copy = "cp /target/release/bundle/appimage/Zerno_* release/"
container.push("zerno-desktop", "sh", "-c", `${build} && ${copy}`)

rmSync("release", { recursive: true, force: true })
mkdirSync("release")
execFileSync("docker", container, run)
rmSync("release.conf.json")

const windows = `Zerno_${version}_x64-setup.exe`
const linux = `Zerno_${version}_amd64.AppImage`
for (const file of [windows, `${windows}.sig`]) {
  const built = path.join("src-tauri/target/release/bundle/nsis", file)
  copyFileSync(built, path.join("release", file))
}

function update(file) {
  const signature = readFileSync(`release/${file}.sig`, "utf8")
  rmSync(`release/${file}.sig`)
  return { signature, url: `${SITE}/${file}` }
}
const latest = {
  version,
  pub_date: now.toISOString(),
  platforms: {
    "windows-x86_64": update(windows),
    "linux-x86_64": update(linux),
  },
}
writeFileSync("release/latest.json", JSON.stringify(latest, null, 2))
copyFileSync(`release/${windows}`, "release/ZernoSetup.exe")
copyFileSync(`release/${linux}`, "release/Zerno.AppImage")
