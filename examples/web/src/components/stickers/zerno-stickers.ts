import type { ZernoUnsentFile } from "@/service"
import goodNight from "./zerno/good-night.webp"
import hi from "./zerno/hi.webp"
import hmm from "./zerno/hmm.webp"
import letsGo from "./zerno/lets-go.webp"
import lol from "./zerno/lol.webp"
import love from "./zerno/love.webp"
import nope from "./zerno/nope.webp"
import ok from "./zerno/ok.webp"
import sleep from "./zerno/sleep.webp"
import tea from "./zerno/tea.webp"
import working from "./zerno/working.webp"
import yay from "./zerno/yay.webp"

export interface ZernoSticker {
  name: string
  src: string
  /** SHA-256 of the file, as in `ZernoFile.sticker` */
  hash: string
}

/** The stickers that come with the app */
export const ZERNO_STICKERS: ZernoSticker[] = [
  {
    name: "Hi",
    src: hi,
    hash: "f104f1704f6e9f047ef8521987ad0e9a80ccf84390609625f1f5cd179ce8eb7f",
  },
  {
    name: "OK",
    src: ok,
    hash: "377c52a71ed05b2a8ced9d15a653c849c21682653c6d73e455c11ae17e4c6ed3",
  },
  {
    name: "LOL",
    src: lol,
    hash: "08dd168307d88578948b1f41cd9811978c09cda829e14bb843c62c9803b9ea6e",
  },
  {
    name: "Love",
    src: love,
    hash: "54ee9ac0a181b4075dade3042fe8e5d6cfc114f9312cfcddf85333da8a4fc063",
  },
  {
    name: "Yay",
    src: yay,
    hash: "cf41f0f3aafe9753f7db9448747036f5c9a6d5a405e35092ed69c694abcbaf08",
  },
  {
    name: "Let's go",
    src: letsGo,
    hash: "3369d3dccb3d2f3fc06736b426769267357f323b076a31adf33f3880a3d6b627",
  },
  {
    name: "Hmm",
    src: hmm,
    hash: "b0412c5b3623fd1957adcf375e6f851a821f24219ef18eee7a5deedb36d97538",
  },
  {
    name: "Nope",
    src: nope,
    hash: "20ef44d46f1ee5cec4111f622aef322ddb3ab44e4b8648610fe2c46cfa18030a",
  },
  {
    name: "Tea",
    src: tea,
    hash: "5bd37174393f04a72f5e6551f2dba1c7dc68a499a4660fd15f32b66d128bbd22",
  },
  {
    name: "Working",
    src: working,
    hash: "c5a08794d35b2e6ee4db7152bc4e6f8b490fde020bbe9cbfc21a00d3c4ab49ab",
  },
  {
    name: "Sleep",
    src: sleep,
    hash: "ec685e5cb88a21554579e1f1936ca912cd9b7acb9e2b8f9d4c28accf16625f63",
  },
  {
    name: "Good night",
    src: goodNight,
    hash: "1c438f83252422117e4a52d1f448694469de596f790086444787e28775ea5f6b",
  },
]

/** A usual picture from then on, so any build shows it */
export async function loadZernoSticker({
  name,
  src,
  hash,
}: ZernoSticker): Promise<ZernoUnsentFile> {
  const response = await fetch(src)
  if (!response.ok) throw new Error(`The sticker answered ${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  return {
    id: crypto.randomUUID(),
    name: `${name}.webp`,
    type: "image/webp",
    bytes,
    photo: { width: 512, height: 512, preview: new Uint8Array() },
    sticker: hash,
  }
}
