// The app runs in one tab, so a link opened in a second one goes to the first
const CHANNEL = "zerno-web.open"

type Signal = { path: string } | { isOpened: true }

/** Resolves once the tab that runs the app has opened `path` */
export function openInOtherTab(path: string): Promise<void> {
  const tabs = new BroadcastChannel(CHANNEL)
  return new Promise((resolve) => {
    tabs.onmessage = ({ data }: MessageEvent<Signal>) => {
      if (!("isOpened" in data)) return
      tabs.close()
      resolve()
    }
    tabs.postMessage({ path } satisfies Signal)
  })
}

export function onOpenFromOtherTab(open: (path: string) => void): () => void {
  const tabs = new BroadcastChannel(CHANNEL)
  tabs.onmessage = ({ data }: MessageEvent<Signal>) => {
    if (!("path" in data)) return
    open(data.path)
    tabs.postMessage({ isOpened: true } satisfies Signal)
  }
  return () => tabs.close()
}
