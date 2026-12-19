// TODO(v2): delete this file once nobody is left on a build from before
// 2026-12-12.
// Zerno on automerge-repo 3 cannot read what the previous version stored, so
// the first start forgets it: the old databases, the workspace they held and
// the old relay setting. Imported before settings.ts reads the settings
const MARKER = "zerno-web.v3"

if (!localStorage.getItem(MARKER)) {
  indexedDB.deleteDatabase("keyhive")
  indexedDB.deleteDatabase("repo")
  localStorage.removeItem("zerno-web.workspace-url")

  const raw = localStorage.getItem("zerno-web.settings")
  if (raw) {
    const stored = JSON.parse(raw)
    delete stored.relay
    localStorage.setItem("zerno-web.settings", JSON.stringify(stored))
  }
  localStorage.setItem(MARKER, "1")
}
