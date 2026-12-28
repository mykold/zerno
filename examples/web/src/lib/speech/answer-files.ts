import { desktop } from "@/lib/desktop"
import type { FileAnswer, FileCall } from "./app-files"

async function callApp(call: FileCall): Promise<unknown> {
  switch (call.type) {
    case "list":
      return await desktop.models.list()
    case "load":
      return await desktop.models.load(call.name)
    case "save":
      return await desktop.models.save(call.name, call.bytes)
    case "remove":
      return await desktop.models.remove(call.name)
  }
}

/** Does what the worker asks of the desktop app */
export async function answerFiles(
  worker: Worker,
  { call, file }: { call: number; file: FileCall }
) {
  let answer: FileAnswer
  try {
    answer = { call, result: await callApp(file) }
  } catch (e) {
    // The app rejects with a text
    answer = { call, error: e instanceof Error ? e : new Error(String(e)) }
  }
  worker.postMessage(answer)
}
