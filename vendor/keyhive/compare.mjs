// UPSTREAM(keyhive-speed)
// compare.mjs <dist of the release> <dist of our build> [documents] [people] [removed devices]
// Opens one archive with both builds: how long it takes, and whether everyone gets the same events
import { createHash } from "node:crypto"
import path from "node:path"
import { pathToFileURL } from "node:url"

const [release, ours, documents = 60, people = 5, removed = 8] = process.argv.slice(2)
const load = (dist) => import(pathToFileURL(path.resolve(dist, "esm/node.js")).href)
const builds = { release: await load(release), ours: await load(ours) }

const random = () => crypto.getRandomValues(new Uint8Array(32))
const hex = (bytes) => Buffer.from(bytes).toString("hex")
const key = random()
const agents = []

async function makeArchive(k) {
  const start = (secret) =>
    k.Keyhive.init(k.Signer.memorySignerFromBytes(secret), k.CiphertextStore.newInMemory(), () => {})
  const me = await start(key)
  const meet = async () => {
    const other = await start(random())
    const id = (await me.receiveContactCard(await other.contactCard())).toIdentifier()
    agents.push(id.toBytes())
    return id
  }
  const add = (id, group, power) => me.addMember(id, k.MemberedId.group(group), power)

  const relay = await meet()
  const account = await me.generateGroup([])
  const channel = await me.generateGroup([account.toIdentifier()])
  const guest = await me.generateGroup([])
  await add(await meet(), guest, k.Power.admin())
  await add(guest.toIdentifier(), channel, k.Power.edit())
  for (let i = 0; i < people; i++) await add(await meet(), channel, k.Power.edit())
  for (let i = 0; i < documents; i++) {
    const id = await me.generateDocument([channel.toIdentifier()], new k.ChangeId(random()), [])
    await me.addMember(relay, k.MemberedId.document(id), k.Power.relay())
  }
  for (let i = 0; i < removed; i++) {
    const device = await meet()
    const group = i % 3 === 2 ? channel : account
    await add(device, group, k.Power.admin())
    await me.revokeMember(device, true, k.MemberedId.group(group))
  }
  return (await me.toArchive()).toBytes()
}

async function open(name, bytes) {
  const k = builds[name]
  const agent = (id) => keyhive.getPrincipal(new k.Identifier(id))

  const began = performance.now()
  const keyhive = await new k.Archive(bytes).tryToKeyhive(
    k.CiphertextStore.newInMemory(),
    k.Signer.memorySignerFromBytes(key),
    () => {}
  )
  const opened = performance.now()
  await keyhive.cachedEventsForAgent(await agent(agents[0]))
  const cached = performance.now()

  const hash = createHash("sha256")
  for (const id of agents) {
    for (const method of ["cachedEventsForAgent", "membershipOpsForAgent"]) {
      const events = await keyhive[method](await agent(id))
      const lines = []
      for (const event of events.values()) lines.push(hex(event.toBytes ? event.toBytes() : event))
      hash.update(`${method} ${lines.sort().join()}\n`)
    }
  }
  const { totalOps } = await keyhive.stats()
  console.log(
    `${name.padEnd(8)} ${totalOps} operations, opened in ${(opened - began).toFixed()} ms, cache in ${(cached - opened).toFixed()} ms`
  )
  return { result: `${totalOps} ${hash.digest("hex")}`, saved: (await keyhive.toArchive()).toBytes() }
}

const archive = await makeArchive(builds.release)
const runs = []
for (const name of ["release", "ours", "release", "ours"]) runs.push(await open(name, archive))
console.log("Each opens what the other saved:")
runs.push(await open("release", runs[1].saved), await open("ours", runs[0].saved))

const isSame = new Set(runs.map((run) => run.result)).size === 1
console.log(isSame ? "The same events for everyone" : "DIFFERENT EVENTS")
process.exit(isSame ? 0 : 1)
