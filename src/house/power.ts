/**
 * What needs electricity, where it is plugged in, and which circuit that is on: whether the fuse holds and the cable is
 * thick enough. Rules of thumb for a house (DIN 18015-1, VDE 0100-520), for planning; an electrician has the last word.
 */
import { CATALOG } from './catalog.js'
import { anchorOf, isOutlet, isPlug, nearestOn } from './lines.js'
import { distance } from './measure.js'
import { floorElevation, roomAt } from './plan.js'
import type { Circuit, House, HouseObject, Line, P3, Room } from './schema.js'
import { WIRES } from './schema.js'

/** How far a cord reaches, seen from above. */
export const CORD = 3
const LAMP_CORD = 1.5
/** Closer than this a cable ends at a thing. */
const AT = 0.1

// ---------------------------------------------------------------- what things take

/** Furniture that only has the name of a machine: "Waschmaschinenschrank", "coffee table". */
const FURNITURE =
  /(tisch|regal|schrank|bank|board|ständer|halter|tasse|kanne|table|shelf|cabinet|cupboard|rack|stand|mug|cup)$/i
const COOLING = /(kühl|gefrier|kuehl)schrank$/i

/** Watts by the name of a designed piece; the first that fits. */
const BY_NAME: [RegExp, number][] = [
  [/balkonkraftwerk|balcony (solar|power)|(solar|pv)[- ]?(modul|panel|anlage|zelle)|photovoltai/i, -800],
  [/wallbox|car charger|ev charger/i, 11000],
  // A phone has one, too.
  [
    /^(e-)?ladestation$|(auto|fahrzeug|garagen?|carport)[- ]?ladestation|ladestation.*(autos?|fahrzeuge?|garage|carport)\b/i,
    11000,
  ],
  [/durchlauferhitzer|instant(aneous)? water heater|tankless/i, 21000],
  [/wärmepumpe|heat pump/i, 3000],
  [/sauna/i, 8000],
  [/whirlpool|hot tub|jacuzzi/i, 3000],
  [/kochfeld|induktion|elektroherd|\bherd\b|cooktop|\bhob\b|electric stove/i, 7400],
  [/backofen|\boven\b/i, 3000],
  [/geschirrspüler|spülmaschine|dishwasher/i, 2200],
  [/föhn|\bfön\b|haartrockner|hair ?dryer/i, 2000],
  [/trockner|\bdryer\b/i, 2500],
  [/waschmaschine|washing machine/i, 2200],
  [/wasserkocher|\b(tea)?kettle\b/i, 2200],
  [/mikrowelle|microwave/i, 1200],
  [/kaffee(maschine|vollautomat)|espresso|coffee (machine|maker)/i, 1500],
  [/toaster/i, 900],
  // Iron alone is mostly what something is made of.
  [/bügeleisen|(steam|clothes|travel) iron\b|flatiron|^(flat )?iron$/i, 2400],
  [/heizlüfter|heizstrahler|elektroheizung|fan heater|electric heater|space heater/i, 2000],
  [/klimaanlage|klimagerät|air condition/i, 1000],
  [/staubsauger|vacuum cleaner/i, 800],
  [/kühlschrank|gefrier|kühltruhe|fridge|freezer/i, 120],
  [/fernseher|\btv\b|beamer|projector|television/i, 120],
  [/computer|\bpc\b|spielkonsole|playstation|xbox|game console/i, 300],
  [/aquarium|terrarium/i, 100],
  [/drucker|printer|monitor|laptop/i, 60],
  [/lichterkette|lampe|leuchte|\blamp\b|fairy lights|chandelier|kronleuchter/i, 10],
]

/** What a thing takes when it runs, in watts; negative: it feeds in. `guessed`: nobody has said so. */
export function wattsOf(o: Pick<HouseObject, 'type' | 'as' | 'name' | 'power'>): { watts: number; guessed: boolean } {
  if (o.power !== undefined) return { watts: o.power, guessed: false }
  const type = o.as ?? o.type
  const usual = CATALOG[type]?.power
  if (usual !== undefined) return { watts: usual, guessed: true }
  const name = o.name?.trim() ?? ''
  if (type !== 'custom' || (FURNITURE.test(name) && !COOLING.test(name))) return { watts: 0, guessed: true }
  return { watts: BY_NAME.find(([words]) => words.test(name))?.[1] ?? 0, guessed: true }
}

// ---------------------------------------------------------------- what a circuit can take

/** The largest fuse for a wire, laid in a wall. */
const MOST: Record<number, number> = { 1.5: 16, 2.5: 20, 4: 25, 6: 32, 10: 50, 16: 63 }
/** Conductivity of copper, m / (Ω mm²). */
const COPPER = 56
/** How much of the voltage may be lost on the way. */
const LOSS = 0.03

/** Watts a fuse lets through. */
export const capacity = ({ fuse, phases = 1 }: Pick<Circuit, 'fuse' | 'phases'>): number => fuse * 230 * phases

export const largestFuse = (wire: number): number => MOST[wire] ?? 0

/** How long a cable may be, in metres, when the fuse is used to the full. */
export function longest({ fuse, wire, phases = 1 }: Pick<Circuit, 'fuse' | 'wire' | 'phases'>): number {
  // One phase: there and back again; three: the voltage between two of them.
  const [volts, ways] = phases === 3 ? [400, Math.sqrt(3)] : [230, 2]
  return (LOSS * volts * COPPER * wire) / (ways * fuse)
}

/** The thinnest wire that is enough for a fuse and a length. */
export function wireFor(fuse: number, length = 0, phases?: 1 | 3): number {
  return WIRES.find((wire) => largestFuse(wire) >= fuse && longest({ fuse, wire, phases }) >= length) ?? WIRES.at(-1)!
}

/** From here on what feeds in needs a circuit of its own (what may be plugged into any socket in Germany). */
export const FEEDS_ALONE = 800

// ---------------------------------------------------------------- what hangs on what

export interface Device {
  id: string
  watts: number
  guessed: boolean
  /** The outlet it is plugged into; its own id when a cable goes right to it. */
  outlet?: string
  /** Somebody has said so; else it is the nearest one. */
  chosen: boolean
}

export type Trouble =
  /** One thing alone is too much for the fuse. */
  | { kind: 'device'; id: string; watts: number }
  /** Not everything at the same time. */
  | { kind: 'sum' }
  /** The fuse would let more through than the cable stands; `wire` would be enough. */
  | { kind: 'thin'; wire: number }
  /** On the way too much voltage is lost; `wire` would be enough for the `length`, if there is one. */
  | { kind: 'long'; wire?: number; length: number }
  /** Feeds in more than the fuse and the cable are for. */
  | { kind: 'overfed' }
  /** Feeds in so much that nothing else may hang there: the fuse knows nothing of what comes from the other side. */
  | { kind: 'fed' }

/** What a cable joins, whether it has a fuse here or not yet. */
export interface CircuitGroup {
  circuit?: Circuit
  /** Ids of the power lines. */
  lines: string[]
  /** Ids of sockets, switches, lamp outlets, and of things a cable goes right to. */
  outlets: string[]
  /** Ids of what is plugged in there. */
  devices: string[]
  /** Watts of everything that takes some, and of everything that feeds in (positive). */
  load: number
  feed: number
  /** Metres of cable from the fuse box to the end that is farthest from it; undefined: no cable goes there yet. */
  length?: number
  troubles: Trouble[]
}

export interface Power {
  /** One for every circuit of the house, in their order. */
  circuits: CircuitGroup[]
  /** Outlets that a cable joins, but nobody has said to which fuse they belong. */
  loose: CircuitGroup[]
  /** Outlets that no cable goes to and that have no circuit. */
  bare: string[]
  /** What cables join, and every outlet without one, whatever circuit somebody has said. */
  cabled: CircuitGroup[]
  devices: Map<string, Device>
  /** What needs a socket and has none near it. */
  unplugged: string[]
}

const known = new WeakMap<House, Power>()

/** A house is never changed in place: what was found for one stays. */
export function powerOf(house: House): Power {
  let found = known.get(house)
  if (!found) known.set(house, (found = readPower(house)))
  return found
}

interface Node {
  id: string
  at: P3
}

function readPower(house: House): Power {
  const ground = new Map(house.floors.map((f) => [f.id, floorElevation(house, f.id)]))
  const up = ([x, y, z]: P3, floor: string | undefined): P3 => [x, y, z + (ground.get(floor ?? '') ?? 0)]
  const inside = house.objects.filter((o) => o.floor === undefined || ground.has(o.floor))
  const lines = (house.lines ?? [])
    .filter((line) => line.type === 'power' && ground.has(line.floor) && line.path.length > 1)
    .map((line) => ({ id: line.id, path: line.path.map((p) => up(p, line.floor)) }))
  const ends = lines.flatMap(({ path }) => [path[0]!, path.at(-1)!])
  const node = (o: HouseObject): Node => ({ id: o.id, at: up(anchorOf(house, o), o.floor) })
  const boxes = inside.filter((o) => o.type === 'fusebox').map(node)
  const outlets = inside.filter((o) => isOutlet(o.type) && o.type !== 'fusebox')
  // A lamp or a stove that a cable goes right to is its own outlet.
  const direct = inside.filter((o) => {
    if (isOutlet(o.type) || o.outlet) return false
    if (o.circuit) return true
    if (!wattsOf(o).watts) return false
    const { at } = node(o)
    return ends.some((end) => distance(end, at) < AT)
  })
  const nodes = [...outlets, ...direct].map(node)
  const { groups, links } = joined(nodes, boxes, lines)

  // --- What is plugged in where ---
  const plugs = outlets.filter((o) => isPlug(o.type))
  const wired = new Set(direct.map((o) => o.id))
  const devices = new Map<string, Device>()
  for (const o of inside) {
    if (isOutlet(o.type)) continue
    const { watts, guessed } = wattsOf(o)
    const chosen = o.outlet !== undefined
    // In the garden only what somebody has thought of; there is no room whose sockets would be meant.
    if ((!watts && !o.circuit) || (guessed && !o.floor && !chosen && !wired.has(o.id))) continue
    const outlet = wired.has(o.id) ? o.id : (o.outlet ?? nearestPlug(house, o, plugs)?.id)
    devices.set(o.id, { id: o.id, watts, guessed, chosen, ...(outlet !== undefined && { outlet }) })
  }

  // --- The fuses ---
  const byId = new Map(house.objects.map((o) => [o.id, o]))
  const circuits = (house.circuits ?? []).map((circuit): Found => ({ circuit, lines: [], outlets: [] }))
  const loose: Found[] = []
  const bare: string[] = []
  for (const group of groups) {
    const said = group.outlets.flatMap((id) => {
      const of = byId.get(id)?.circuit
      return of ? [of] : []
    })
    const [first] = said
    if (first === undefined) {
      if (group.lines.length && group.outlets.length) loose.push(group)
      else bare.push(...group.outlets)
      continue
    }
    // On one cable with two names: every outlet as somebody said, the rest with the first. The cable is there for both.
    for (const id of group.outlets) {
      const goal = byId.get(id)!.circuit ?? first
      circuits.find(({ circuit }) => circuit!.id === goal)?.outlets.push(id)
    }
    for (const { circuit, lines: own } of circuits) if (said.includes(circuit!.id)) own.push(...group.lines)
  }
  const complete = (found: Found): CircuitGroup => {
    const own = [...devices.values()].filter((d) => d.outlet !== undefined && found.outlets.includes(d.outlet))
    const sum = (list: number[]) => list.reduce((all, one) => all + one, 0)
    const parts = lines.filter((line) => found.lines.includes(line.id))
    const group: CircuitGroup = {
      ...found,
      devices: own.map((d) => d.id),
      load: sum(own.map((d) => Math.max(0, d.watts))),
      feed: sum(own.map((d) => Math.max(0, -d.watts))),
      troubles: [],
    }
    const length = farthest(boxes, parts, links, found.outlets)
    if (length !== undefined) group.length = length
    if (group.circuit) group.troubles = troublesOf(group.circuit, group, own)
    return group
  }
  return {
    circuits: circuits.map(complete),
    loose: loose.map(complete),
    bare,
    cabled: groups.map(complete),
    devices,
    unplugged: [...devices.values()].filter((d) => d.outlet === undefined).map((d) => d.id),
  }
}

type Found = Pick<CircuitGroup, 'circuit' | 'lines' | 'outlets'>
type Path = Pick<Line, 'id' | 'path'>

function nearestPlug(house: House, o: HouseObject, plugs: HouseObject[]): HouseObject | undefined {
  const floor = house.floors.find((f) => f.id === o.floor)
  const room = floor && roomAt(floor, o.position)
  if (!room) return undefined
  const hangs = CATALOG[o.as ?? o.type]?.stands === 'ceiling'
  const type = hangs ? 'lampoutlet' : 'socket'
  let best: { plug: HouseObject; off: number } | undefined
  for (const plug of plugs) {
    if (plug.type !== type || plug.floor !== o.floor || roomAt(floor, plug.position) !== room) continue
    const off = Math.hypot(plug.position[0] - o.position[0], plug.position[1] - o.position[1])
    if (off <= (hangs ? LAMP_CORD : CORD) && (!best || off < best.off)) best = { plug, off }
  }
  return best?.plug
}

/**
 * The outlets that cables join. All cables run in the same zones of a wall, so one that only goes past an outlet says
 * nothing as long as another one ends there. At the fuse box every cable is one of its own. `links`: for every cable the
 * places where it is connected to something, so that a way never changes over to a cable that only lies beside it.
 */
function joined(nodes: Node[], boxes: Node[], lines: Path[]): { groups: Found[]; links: Map<string, Node[]> } {
  const parent = new Map<string, string>()
  const root = (id: string): string => {
    const up = parent.get(id)
    return up === undefined || up === id ? id : root(up)
  }
  // The ids of things and lines are different ones: they are unique in the whole house.
  const join = (a: string, b: string) => parent.set(root(a), root(b))
  const links = new Map<string, Node[]>(lines.map(({ id }) => [id, []]))
  const link = (line: Path, node: Node) => void links.get(line.id)!.push(node)
  const endsOf = ({ path }: Path) => [path[0]!, path.at(-1)!]
  const touches = (line: Path, at: P3) => endsOf(line).some((end) => distance(end, at) < AT)
  const off = (line: Path, at: P3) => distance(nearestOn(line.path, at).at, at)

  const ended = new Set<string>()
  /** Ends in the middle of nowhere: another cable goes on from there. */
  const open: { line: Path; node: Node }[] = []
  for (const line of lines) {
    for (const box of boxes) if (off(line, box.at) < AT) link(line, box)
    endsOf(line).forEach((end, i) => {
      if (boxes.some((box) => distance(box.at, end) < AT)) return
      const here = nodes.filter((one) => distance(one.at, end) < AT)
      for (const node of here) {
        ended.add(node.id)
        join(line.id, node.id)
        link(line, node)
      }
      if (!here.length) open.push({ line, node: { id: `${line.id} ${i}`, at: end } })
    })
  }
  for (const { line, node } of open) {
    link(line, node)
    for (const other of lines) {
      if (other === line || !touches(other, node.at)) continue
      join(line.id, other.id)
      link(other, node)
    }
  }
  // A branch: from somewhere along a cable, unless it gets its electricity from its other end.
  for (const { line, node } of open) {
    const fed = lines.some((one) => root(one.id) === root(line.id) && boxes.some((box) => touches(one, box.at)))
    if (fed) continue
    const [trunk] = lines
      .filter((one) => root(one.id) !== root(line.id) && off(one, node.at) < AT / 2)
      .sort((a, b) => off(a, node.at) - off(b, node.at))
    if (!trunk) continue
    join(line.id, trunk.id)
    link(trunk, node)
  }
  for (const node of nodes) {
    if (ended.has(node.id)) continue
    // Rather one that has a corner there than one that goes straight past.
    const cost = (line: Path) => off(line, node.at) + (line.path.some((p) => distance(p, node.at) < AT) ? 0 : AT)
    const [best] = lines.filter((line) => off(line, node.at) < AT).sort((a, b) => cost(a) - cost(b))
    if (!best) continue
    join(node.id, best.id)
    link(best, node)
  }
  const groups = new Map<string, Found>()
  const groupOf = (id: string) => {
    const key = root(id)
    if (!groups.has(key)) groups.set(key, { lines: [], outlets: [] })
    return groups.get(key)!
  }
  for (const { id } of nodes) groupOf(id).outlets.push(id)
  for (const { id } of lines) groupOf(id).lines.push(id)
  return { groups: [...groups.values()], links }
}

/** How far along a path the place nearest to a point is. */
function along(path: P3[], at: P3): number {
  const near = nearestOn(path, at)
  const before = path.slice(0, near.piece + 1)
  return before.reduce((sum, p, i) => sum + distance(p, before[i + 1] ?? near.at), 0)
}

/** Metres of cable from the fuse box to the farthest of the outlets; undefined when none is reached. */
function farthest(boxes: Node[], lines: Path[], links: Map<string, Node[]>, outlets: string[]): number | undefined {
  const ways = new Map<string, { to: string; length: number }[]>()
  const way = (from: string, to: string, length: number) => {
    if (!ways.has(from)) ways.set(from, [])
    ways.get(from)!.push({ to, length })
  }
  for (const { id, path } of lines) {
    const stops = links.get(id)!.map((node) => ({ id: node.id, at: along(path, node.at) }))
    stops.sort((a, b) => a.at - b.at)
    stops.slice(1).forEach((stop, i) => {
      const last = stops[i]!
      way(last.id, stop.id, stop.at - last.at)
      way(stop.id, last.id, stop.at - last.at)
    })
  }
  const far = new Map<string, number>(boxes.map(({ id }) => [id, 0]))
  const open = new Set(far.keys())
  while (open.size) {
    const next = [...open].reduce((a, b) => (far.get(a)! <= far.get(b)! ? a : b))
    open.delete(next)
    for (const { to, length } of ways.get(next) ?? []) {
      const sum = far.get(next)! + length
      if (sum >= (far.get(to) ?? Infinity)) continue
      far.set(to, sum)
      open.add(to)
    }
  }
  const reached = outlets.flatMap((id) => far.get(id) ?? [])
  return reached.length ? Math.max(...reached) : undefined
}

function troublesOf(circuit: Circuit, group: CircuitGroup, devices: Device[]): Trouble[] {
  const { fuse, wire, phases } = circuit
  const most = capacity(circuit)
  const { load, feed, length = 0 } = group
  const troubles: Trouble[] = []
  if (fuse > largestFuse(wire)) troubles.push({ kind: 'thin', wire: wireFor(fuse, length, phases) })
  else if (length > longest(circuit)) {
    const enough = wireFor(fuse, length, phases)
    const better = longest({ fuse, wire: enough, phases }) >= length
    troubles.push({ kind: 'long', length, ...(better && { wire: enough }) })
  }
  const big = devices.filter((d) => d.watts > most)
  troubles.push(...big.map((d): Trouble => ({ kind: 'device', id: d.id, watts: d.watts })))
  if (!big.length && load > most) troubles.push({ kind: 'sum' })
  if (feed > most) troubles.push({ kind: 'overfed' })
  else if (feed > FEEDS_ALONE && load > 0) troubles.push({ kind: 'fed' })
  return troubles
}

/** What must not stay so; the rest is only good to know. */
export const isBad = ({ kind }: Trouble): boolean => kind !== 'sum' && kind !== 'long'

// ---------------------------------------------------------------- the usual fuse

/** So much takes nothing but a stove, a wallbox or a water heater. */
const HUGE = 2900
/** A washing machine, a dryer or a dishwasher: a circuit of its own when its cable goes to nothing else. */
const LARGE = 2000

/** The one thing a group is there for. */
export function mainOf(group: CircuitGroup, devices: Map<string, Device>): Device | undefined {
  const own = group.devices.map((id) => devices.get(id)!).sort((a, b) => Math.abs(b.watts) - Math.abs(a.watts))
  const [first] = own
  const least = group.outlets.length === 1 ? LARGE : HUGE
  return first && Math.abs(first.watts) >= least ? first : undefined
}

/** The room most of a group is in. */
export function roomOf(house: House, outlets: string[]): Room | undefined {
  const count = new Map<Room, number>()
  for (const id of outlets) {
    const object = house.objects.find((o) => o.id === id)
    const floor = object && house.floors.find((f) => f.id === object.floor)
    const room = floor && roomAt(floor, object.position)
    if (room) count.set(room, (count.get(room) ?? 0) + 1)
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/**
 * Cables without a fuse as one would give them some: often one goes to every single socket, and those of a room belong
 * together. What takes much stays alone.
 */
export function byRoom(house: House): CircuitGroup[] {
  const { loose, devices } = powerOf(house)
  const rooms = new Map<Room, CircuitGroup>()
  return loose.flatMap((group) => {
    const room = mainOf(group, devices) ? undefined : roomOf(house, group.outlets)
    const same = room && rooms.get(room)
    if (!same) {
      const own = { ...group }
      if (room) rooms.set(room, own)
      return [own]
    }
    same.lines = [...same.lines, ...group.lines]
    same.outlets = [...same.outlets, ...group.outlets]
    same.devices = [...same.devices, ...group.devices]
    same.load += group.load
    same.feed += group.feed
    if (group.length !== undefined) same.length = Math.max(same.length ?? 0, group.length)
    return []
  })
}

/** A fuse and a cable for what hangs on a group now: for one that has none yet. */
export function usualFuse(
  group: CircuitGroup,
  devices: Map<string, Device>,
): Pick<Circuit, 'fuse' | 'wire' | 'phases'> {
  const biggest = Math.max(0, group.feed, ...group.devices.map((id) => Math.abs(devices.get(id)?.watts ?? 0)))
  const single = biggest <= capacity({ fuse: 16 })
  const fuse = single
    ? 16
    : ([16, 20, 25, 32, 35, 50, 63].find((a) => capacity({ fuse: a, phases: 3 }) >= biggest) ?? 63)
  const phases = single ? undefined : (3 as const)
  return { fuse, wire: wireFor(fuse, group.length, phases), ...(phases && { phases }) }
}
