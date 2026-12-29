// A connection from device to device, past the relay. Both see the network
// address of each other, so only the devices of one person make it, and only
// when it is on. No other server is asked for the address, so it works within
// one network

/** Not in every webview */
export const canLinkDirectly = typeof RTCPeerConnection !== "undefined"

/** The browser may never say that it knows all the addresses */
const GATHER_MS = 2000

export interface DirectLinkEvents {
  onOpen?: () => void
  onMessage: (bytes: Uint8Array) => void
  /** Also when it never opened */
  onClose: () => void
}

export class DirectLink {
  private readonly peer = new RTCPeerConnection()
  private readonly channel: RTCDataChannel
  private readonly events: DirectLinkEvents
  private isClosed = false

  constructor(events: DirectLinkEvents) {
    this.events = events
    // Both know the number, so neither waits for the channel of the other
    this.channel = this.peer.createDataChannel("file", {
      negotiated: true,
      id: 0,
    })
    this.channel.binaryType = "arraybuffer"
    this.channel.onopen = () => this.events.onOpen?.()
    this.channel.onmessage = ({ data }) => {
      if (data instanceof ArrayBuffer)
        this.events.onMessage(new Uint8Array(data))
    }
    this.channel.onclose = () => this.close()
    this.peer.onconnectionstatechange = () => {
      if (this.peer.connectionState === "failed") this.close()
    }
  }

  get isOpen(): boolean {
    return this.channel.readyState === "open"
  }

  /** The first side: what the other one needs for `answer` */
  async offer(): Promise<string> {
    await this.peer.setLocalDescription(await this.peer.createOffer())
    return await this.describe()
  }

  /** The second side: what the first one needs for `accept` */
  async answer(offer: string): Promise<string> {
    await this.peer.setRemoteDescription({ type: "offer", sdp: offer })
    await this.peer.setLocalDescription(await this.peer.createAnswer())
    return await this.describe()
  }

  async accept(answer: string) {
    if (this.peer.signalingState !== "have-local-offer") return
    await this.peer.setRemoteDescription({ type: "answer", sdp: answer })
  }

  send(bytes: Uint8Array) {
    if (this.isOpen) this.channel.send(new Uint8Array(bytes))
  }

  close() {
    if (this.isClosed) return
    this.isClosed = true
    this.peer.close()
    this.events.onClose()
  }

  /** With all addresses in it, so it is sent only once */
  private async describe(): Promise<string> {
    if (this.peer.iceGatheringState !== "complete") {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, GATHER_MS)
        this.peer.addEventListener("icegatheringstatechange", () => {
          if (this.peer.iceGatheringState === "complete") resolve()
        })
      })
    }
    return this.peer.localDescription!.sdp
  }
}
