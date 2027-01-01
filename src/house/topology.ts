/**
 * Pure architectural & spatial topology extracted from a `House`: storeys, compass zones, room metrics, daylight,
 * circulation links, stairs, reachability, roof envelope and utility systems. Shared foundation for compact text,
 * Mermaid, Markdown and JSON Canvas representations.
 */
import { sidesIn } from './building-check.js'
import { CATALOG, objectSize } from './catalog.js'
import { outerSide } from './doors.js'
import { lineLength } from './lines.js'
import { isFlight, takesRoom } from './meant.js'
import { openingRooms, roomArea, stairOpenings } from './place.js'
import {
  area,
  bounds,
  clearSize,
  floorElevation,
  groundFloor,
  houseBounds,
  isBox,
  pointInPolygon,
  roomAt,
  sideOf,
  wallDirection,
  wallPoint,
} from './plan.js'
import { capacity, powerOf, type Trouble } from './power.js'
import type { FilledHouse } from './props.js'
import { quantities } from './quantities.js'
import { liftOf } from './rests.js'
import { emptySpot, floorWays, floorWindows, freeFloor } from './room-free.js'
import type { Floor, House, HouseObject, LineType, Opening, P2, Rect, Roof, Room, Side, Wall } from './schema.js'
import { isStairs, wayUp } from './stairs.js'
import { cmp, compassBox, type CompassZone, countBy, roundTo, shortNote, SIDE_ORDER } from './text-utils.js'

export type { CompassZone }

export interface TypeCount {
  type: string
  count: number
}

export interface RoomSummary {
  id: string
  name: string
  floor: string
  /** Net floor area in m² (excluding stair opening from below). */
  area: number
  /** Clear interior dimensions [width, depth] in metres. */
  clearSize: [number, number]
  isBox: boolean
  /** True for an open balcony or roof terrace. */
  open: boolean
  /** Outline bounds [west, south, east, north] in metres. */
  bounds: Rect
  /** Qualitative compass sector within the storey. */
  zone: CompassZone
  /** Exterior compass sides with windows or glass doors, sorted N/E/S/W. */
  windows: Side[]
  windowCount: number
  isEntry: boolean
  /** Rooms crossed from the storey's entry (`[]` = direct/entry, `undefined` = unreachable). */
  through: string[] | undefined
  /** Rooms on the same storey that must pass through this room from the entry. */
  walkthroughFor: string[]
  surfaces: { floor: string; walls: string }
  use?: string
  from?: string
  note?: string
  objects: TypeCount[]
  objectCount: number
  /** Optional free-floor ratio (0..1) and widest empty circle (m); only computed when `freeFloor: true`. */
  free?: { ratio: number; emptySpot: number }
}

export interface FloorSummary {
  id: string
  name: string
  index: number
  elevation: number
  height: number
  bounds: Rect
  /** Total indoor room area in m². */
  area: number
  /** Total open balcony/terrace area in m². */
  openArea: number
  entry?: string
  /** Whether this storey is reachable from outside or via stairs from a connected storey. */
  connected: boolean
  rooms: RoomSummary[]
  /** Objects placed on this floor outside every room. */
  outsideObjects: TypeCount[]
}

export type RoomLinkKind = 'door' | 'glassdoor' | 'passage' | 'garage' | 'open'

export interface RoomLink {
  id: string
  floor: string
  kind: RoomLinkKind
  from: string
  /** Room id on the same storey, or `'outside'` for exterior openings. */
  to: string
  width: number
  /** Exterior wall compass side when `to === 'outside'`. */
  side?: Side
}

export interface StairLink {
  id: string
  type: string
  fromFloor: string
  fromRoom?: string
  toFloor: string
  toRoom?: string
  rise: number
}

export interface RoofSummary {
  id: string
  type: Roof['type']
  pitch: number
  surface: string
  items: TypeCount[]
}

export interface CircuitSummary {
  id: string
  name: string
  fuse: number
  wire: number
  phases: 1 | 3
  capacity: number
  load: number
  feed: number
  length?: number
  rooms: string[]
  outlets: string[]
  devices: { id: string; watts: number; guessed: boolean; room?: string }[]
  troubles: string[]
}

export interface SystemsSummary {
  circuits: CircuitSummary[]
  looseGroups: number
  bareOutlets: number
  unpluggedDevices: number
  lines: { type: LineType; count: number; length: number }[]
}

export interface QuantitiesSummary {
  floorArea: number
  wallArea: number
  exteriorWallArea: number
  roofArea: number
  ceilingArea: number
  slopedArea: number
  skirting: number
  massKg: number
}

export interface HouseTopology {
  name: string
  building?: { storey: number; storeys: number }
  footprint: [number, number]
  totalArea: number
  openArea: number
  floors: FloorSummary[]
  links: RoomLink[]
  stairs: StairLink[]
  unreachable: { floor: string; room: string }[]
  roofs: RoofSummary[]
  setting: {
    time: string
    season: string
    ground: string
    plot: [number, number]
    zones: { id: string; name: string; surface: string; area: number }[]
    outdoorObjects: TypeCount[]
  }
  systems?: SystemsSummary
  quantities?: QuantitiesSummary
}

export interface TopologyOptions {
  /** Include `freeFloor` and `emptySpot` per room (requires a filled house; adds ~5–15 ms per room). */
  freeFloor?: boolean
  /** Include aggregated material/surface quantities from `quantities(house)`. */
  quantities?: boolean
}

const toTypeCounts = (items: readonly { type: string }[]): TypeCount[] =>
  countBy(items, (one) => one.type).map(({ key, count }) => ({ type: key, count }))

/** Architectural importance of one object: standing floor furniture > flat rugs > wall-hung/ceiling/tabletop decor. */
function objectWeight(o: HouseObject): { tier: number; score: number } {
  const entry = CATALOG[o.as ?? o.type]
  const [w, d, h] = objectSize(o)
  const footprint = w * d
  if (o.solid === false || o.stands || entry?.stands === 'ceiling' || entry?.stands === 'hung') {
    return { tier: 1, score: footprint }
  }
  if (entry?.flat) return { tier: 2, score: footprint }
  // Tall architectural fixtures (wardrobe, fireplace, fridge, kitchen) get a height factor alongside footprint area.
  const heightBoost = 0.5 + (0.5 * Math.min(h, 2)) / 2
  return { tier: 3, score: footprint * heightBoost }
}

/** Group objects by type ranked by architectural importance so anchor pieces appear ahead of small decor. */
function rankObjects(objects: readonly HouseObject[]): TypeCount[] {
  const groups = new Map<string, { count: number; tier: number; best: number; total: number }>()
  for (const o of objects) {
    const { tier, score } = objectWeight(o)
    const prev = groups.get(o.type)
    if (prev) {
      prev.count++
      if (tier > prev.tier) prev.tier = tier
      if (score > prev.best) prev.best = score
      prev.total += score
    } else {
      groups.set(o.type, { count: 1, tier, best: score, total: score })
    }
  }
  return [...groups.entries()]
    .map(([type, g]) => ({
      type,
      count: g.count,
      tier: g.tier,
      // Single anchor weight plus a damped contribution for multiples (e.g. a dining set of 4 chairs).
      rank: roundTo(g.best + 0.25 * (g.total - g.best), 4),
    }))
    .sort((a, b) => b.tier - a.tier || b.rank - a.rank || b.count - a.count || cmp(a.type, b.type))
    .map(({ type, count }) => ({ type, count }))
}

/** Bounds of one storey from its walls and room outlines. */
function floorBounds(floor: Floor, fallback: Rect): Rect {
  const pts = [...floor.walls.flatMap((w) => [w.from, w.to]), ...floor.rooms.flatMap((r) => r.outline)]
  return pts.length ? bounds(pts) : fallback
}

/** Count exterior windows and glass doors touching each indoor room on a floor. */
function countRoomWindows(floor: Floor): Map<Room, number> {
  const counts = new Map<Room, number>()
  for (const wall of floor.walls) {
    if (!wall.exterior) continue
    for (const o of wall.openings) {
      if (o.type !== 'window' && o.type !== 'glassdoor') continue
      const [a, b] = openingRooms(floor, wall, o)
      const room = a && !a.open ? a : b && !b.open ? b : undefined
      if (room) counts.set(room, (counts.get(room) ?? 0) + 1)
    }
  }
  return counts
}

const LEADS_UP =
  /stair|\bsteps|ladder|hatch|\blift|elevator|escalator|trepp|stieg|leiter|luke|aufzug|fahrstuhl|escal|échelle|ascens/i

/** Whether an outdoor flight or custom piece climbs up to a door on an upper storey (matches `building-check.ts`). */
function isClimbedOutside(house: House, floor: Floor, [x, y]: P2): boolean {
  const elev = floorElevation(house, floor.id)
  return house.objects.some((one) => {
    if (one.floor !== undefined || !takesRoom(one) || !(isStairs(one.type) || one.type === 'custom')) return false
    const [dx, dy] = [one.position[0] - x, one.position[1] - y]
    const d2 = dx * dx + dy * dy
    if (d2 > 36) return false
    const [w, d, h] = objectSize(one)
    const reach = Math.sqrt(w * w + d * d) / 2 + 1.5
    return d2 < reach * reach && Math.abs(liftOf(house, one) + h - elev) < 1.2
  })
}

/** Whether a door to outside on `floor` at `point` provides real access into the building. */
function isAccessibleExterior(house: House, floor: Floor, wall: Wall, point: P2): boolean {
  if (!wall.exterior) return true
  const ground = groundFloor(house)
  const isLow =
    ground !== undefined &&
    floorElevation(house, floor.id) <= floorElevation(house, ground.id) &&
    !house.building?.storey
  return isLow || isClimbedOutside(house, floor, point)
}

/** Extract all door, glassdoor, passage, garage and wall-less open links on one storey. */
function floorLinks(house: House, floor: Floor): { links: RoomLink[]; entryLinks: Set<string> } {
  const links: RoomLink[] = []
  const entryLinks = new Set<string>()
  for (const wall of floor.walls) {
    const [dx, dy] = wallDirection(wall)
    for (const o of wall.openings) {
      if (o.type === 'window') continue
      const pairs = openingPairs(floor, wall, o)
      const seen = new Set<string>()
      for (const [a, b] of pairs) {
        if (a && b && a !== b) {
          const [from, to] = cmp(a.id, b.id) <= 0 ? [a.id, b.id] : [b.id, a.id]
          const key = `${from}|${to}`
          if (seen.has(key)) continue
          seen.add(key)
          links.push({ id: o.id, floor: floor.id, kind: o.type, from, to, width: roundTo(o.width) })
        } else if (a || b) {
          // Exterior wall door/garage/glassdoor, OR an inner-wall door with a room on only one side (e.g. a flat's stairwell door).
          if (!wall.exterior && !house.building && o.id !== 'front-door') continue
          const room = (a ?? b)!
          const key = `${room.id}|outside`
          if (seen.has(key)) continue
          seen.add(key)
          const left = outerSide(floor, wall, o.at)
          const side = sideOf([-dy * left, dx * left])
          links.push({
            id: o.id,
            floor: floor.id,
            kind: o.type,
            from: room.id,
            to: 'outside',
            width: roundTo(o.width),
            side,
          })
          if (isAccessibleExterior(house, floor, wall, wallPoint(wall, o.at))) {
            entryLinks.add(`${floor.id}\0${room.id}`)
          }
        }
      }
    }
  }
  // Open boundaries where two rooms meet with no wall between them.
  const openPairs = new Map<string, { from: string; to: string; width: number }>()
  for (const { room, beyond, metres } of sidesIn(house, floor)) {
    if (typeof beyond !== 'object' || room === beyond) continue
    const [from, to] = cmp(room.id, beyond.id) <= 0 ? [room.id, beyond.id] : [beyond.id, room.id]
    const key = `${from}|${to}`
    const prev = openPairs.get(key)
    if (prev) prev.width = Math.max(prev.width, metres)
    else openPairs.set(key, { from, to, width: metres })
  }
  for (const { from, to, width } of openPairs.values()) {
    links.push({ id: `open:${from}-${to}`, floor: floor.id, kind: 'open', from, to, width: roundTo(width) })
  }
  return { links, entryLinks }
}

/** Rooms on either side of an opening, probing three points for wide passages so every joined room is captured. */
function openingPairs(floor: Floor, wall: Wall, o: Opening): [Room | undefined, Room | undefined][] {
  if (o.width <= 0.4) return [openingRooms(floor, wall, o)]
  const reach = wall.thickness / 2 + 0.15
  return [o.at - o.width * 0.3, o.at, o.at + o.width * 0.3].map((at) => [
    roomAt(floor, wallPoint(wall, at, reach)),
    roomAt(floor, wallPoint(wall, at, -reach)),
  ])
}

/** Vertical stair, ladder and lift links connecting storeys from bottom to top. */
function stairLinks(house: House): StairLink[] {
  const result: StairLink[] = []
  for (const [index, floor] of house.floors.entries()) {
    const above = house.floors[index + 1]
    if (!above) continue
    const rise = roundTo(floorElevation(house, above.id) - floorElevation(house, floor.id))
    const onFloor = house.objects.filter((o) => o.floor === floor.id && takesRoom(o))
    const isCustomClimb = (o: HouseObject) =>
      o.type === 'custom' &&
      (o.as === 'stairs' ||
        LEADS_UP.test(`${o.id} ${o.name ?? ''}`) ||
        liftOf(house, o) + objectSize(o)[2] >= rise - 0.5)
    for (const obj of onFloor) {
      const flight = isFlight(obj)
      if (!flight && !isCustomClimb(obj)) continue
      const points = flight ? wayUp(obj) : [obj.position]
      const fromRoom =
        points.map((p) => roomAt(floor, p)).find((r) => r && !r.open)?.id ?? roomAt(floor, obj.position)?.id
      let toRoom = points
        .toReversed()
        .map((p) => roomAt(above, p))
        .find((r) => r && !r.open)?.id
      if (!toRoom && flight) {
        for (const hole of stairOpenings(house, index + 1)) {
          const [w, s, e, n] = bounds(hole)
          const hit = roomAt(above, [(w + e) / 2, (s + n) / 2])
          if (hit && !hit.open) {
            toRoom = hit.id
            break
          }
        }
      }
      toRoom ??= roomAt(above, obj.position)?.id
      result.push({
        id: obj.id,
        type: obj.type === 'custom' ? (obj.as ?? 'stairs') : obj.type,
        fromFloor: floor.id,
        ...(fromRoom && { fromRoom }),
        toFloor: above.id,
        ...(toRoom && { toRoom }),
        rise,
      })
    }
  }
  return result
}

function troubleLabel(t: Trouble): string {
  switch (t.kind) {
    case 'device':
      return `${t.id} (${t.watts} W) exceeds circuit capacity`
    case 'sum':
      return 'combined load exceeds fuse'
    case 'thin':
      return `wire too thin (needs ${t.wire} mm²)`
    case 'long':
      return `voltage drop over ${roundTo(t.length, 1)} m`
    case 'overfed':
      return 'feed-in exceeds fuse capacity'
    case 'fed':
      return 'high feed-in shares circuit with loads'
  }
}

/** Extract electrical circuits and cable/pipe runs when any are present. */
function extractSystems(house: House): SystemsSummary | undefined {
  const hasCircuits = (house.circuits?.length ?? 0) > 0
  const hasLines = (house.lines?.length ?? 0) > 0
  if (!hasCircuits && !hasLines) return undefined

  const power = powerOf(house)
  const roomOfObject = (id: string): string | undefined => {
    const obj = house.objects.find((o) => o.id === id)
    if (!obj?.floor) return undefined
    const floor = house.floors.find((f) => f.id === obj.floor)
    return floor ? roomAt(floor, obj.position)?.id : undefined
  }
  const circuits: CircuitSummary[] = power.circuits.map((group) => {
    const c = group.circuit!
    const rooms = new Set<string>()
    for (const id of [...group.outlets, ...group.devices]) {
      const r = roomOfObject(id)
      if (r) rooms.add(r)
    }
    return {
      id: c.id,
      name: c.name,
      fuse: c.fuse,
      wire: c.wire,
      phases: c.phases ?? 1,
      capacity: capacity(c),
      load: Math.round(group.load),
      feed: Math.round(group.feed),
      ...(group.length !== undefined && { length: roundTo(group.length, 1) }),
      rooms: [...rooms].sort(cmp),
      outlets: [...group.outlets],
      devices: group.devices.map((id) => {
        const dev = power.devices.get(id)!
        const room = roomOfObject(id)
        return { id, watts: Math.round(dev.watts), guessed: dev.guessed, ...(room && { room }) }
      }),
      troubles: group.troubles.map(troubleLabel),
    }
  })

  const linesByType = new Map<LineType, { count: number; length: number }>()
  for (const line of house.lines ?? []) {
    const prev = linesByType.get(line.type) ?? { count: 0, length: 0 }
    prev.count++
    prev.length += lineLength(line.path)
    linesByType.set(line.type, prev)
  }
  const lines = [...linesByType.entries()]
    .map(([type, { count, length }]) => ({ type, count, length: roundTo(length, 1) }))
    .sort((a, b) => cmp(a.type, b.type))

  return {
    circuits,
    looseGroups: power.loose.length,
    bareOutlets: power.bare.length,
    unpluggedDevices: power.unplugged.length,
    lines,
  }
}

/** Which storeys are reachable from outside (at street level or via an outdoor climb) or by stairs from a connected storey. */
function connectedFloors(house: House, entryLinks: ReadonlySet<string>, stairs: StairLink[]): Set<string> {
  const ok = new Set<string>()
  if (!house.floors.length) return ok
  if (house.building) ok.add(house.floors[0]!.id)
  else {
    const ground = groundFloor(house) ?? house.floors[0]!
    ok.add(ground.id)
  }
  for (const key of entryLinks) ok.add(key.slice(0, key.indexOf('\0')))
  let grew = true
  while (grew) {
    grew = false
    for (const s of stairs) {
      if (ok.has(s.fromFloor) && !ok.has(s.toFloor)) {
        ok.add(s.toFloor)
        grew = true
      } else if (ok.has(s.toFloor) && !ok.has(s.fromFloor)) {
        ok.add(s.fromFloor)
        grew = true
      }
    }
  }
  return ok
}

/**
 * Shortest paths and true walkthrough bottlenecks (graph dominators) on one storey.
 * Starts interior paths from `interiorEntries` (the storey's main entry and stair landings) so back patio doors or
 * garage doors don't hide interior walkthroughs, while any disconnected component that has its own accessible exterior
 * door (`exteriorEntries`, e.g. a detached-door garage or duplex unit) is still reached with `through = []`.
 */
function floorAccess(
  floor: Floor,
  links: readonly RoomLink[],
  interiorEntries: ReadonlySet<string>,
  exteriorEntries: ReadonlySet<string>,
): { through: Map<string, string[]>; walkthroughFor: Map<string, string[]> } {
  const openSet = new Set(floor.rooms.filter((r) => r.open).map((r) => r.id))
  const adj = new Map<string, Set<string>>()
  const connect = (a: string, b: string) => {
    if (a === b) return
    adj.set(a, (adj.get(a) ?? new Set()).add(b))
    adj.set(b, (adj.get(b) ?? new Set()).add(a))
  }
  for (const l of links) if (l.to !== 'outside') connect(l.from, l.to)

  const bfs = (seeds: ReadonlySet<string>, skip?: string): Map<string, string[]> => {
    const ways = new Map<string, string[]>()
    const queue: string[] = []
    for (const e of seeds) {
      if (e === skip) continue
      ways.set(e, [])
      queue.push(e)
    }
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i]!
      if (!seeds.has(cur) && openSet.has(cur)) continue
      const path = ways.get(cur)!
      for (const next of adj.get(cur) ?? []) {
        if (next === skip || ways.has(next)) continue
        ways.set(next, seeds.has(cur) ? [] : [...path, cur])
        queue.push(next)
      }
    }
    return ways
  }

  const through = bfs(interiorEntries)
  // Any component disconnected from the main interior entry but owning an accessible exterior door is reachable on its own.
  const ownExteriors = new Set([...exteriorEntries].filter((id) => !through.has(id)))
  if (ownExteriors.size) {
    for (const [id, path] of bfs(ownExteriors)) {
      if (!through.has(id)) through.set(id, path)
    }
  }
  const allSeeds = new Set([...interiorEntries, ...ownExteriors])
  const walkthroughFor = new Map<string, string[]>()
  const candidates = new Set<string>()
  for (const path of through.values()) for (const hop of path) candidates.add(hop)
  for (const u of candidates) {
    const withoutU = bfs(allSeeds, u)
    const blocked: string[] = []
    for (const room of floor.rooms) {
      if (room.id === u || room.open) continue
      if (through.has(room.id) && !withoutU.has(room.id)) blocked.push(room.id)
    }
    if (blocked.length) walkthroughFor.set(u, blocked)
  }
  return { through, walkthroughFor }
}

const sumAreas = (areas: Record<string, number>): number => roundTo(Object.values(areas).reduce((sum, v) => sum + v, 0))

/** Extract a compact, deterministic architectural topology from any `House`. */
export function houseTopology(house: House, options: TopologyOptions = {}): HouseTopology {
  const box = houseBounds(house)
  const footprint: [number, number] = [roundTo(box[2] - box[0]), roundTo(box[3] - box[1])]
  const links: RoomLink[] = []
  const entryLinks = new Set<string>()
  for (const floor of house.floors) {
    const res = floorLinks(house, floor)
    links.push(...res.links)
    for (const k of res.entryLinks) entryLinks.add(k)
  }
  const stairs = stairLinks(house)
  const connected = connectedFloors(house, entryLinks, stairs)
  const unreachable: { floor: string; room: string }[] = []

  let totalArea = 0
  let openArea = 0

  const floors: FloorSummary[] = house.floors.map((floor, index) => {
    const fBox = floorBounds(floor, box)
    const ways = floorWays(house, floor)
    const wins = floorWindows(floor)
    const winCounts = countRoomWindows(floor)
    const primaryEntry = [...ways.entries()].find(([, path]) => path.length === 0)?.[0]

    const interiorEntries = new Set<string>()
    if (primaryEntry) interiorEntries.add(primaryEntry.id)
    for (const s of stairs) {
      if (s.fromFloor === floor.id && s.fromRoom) interiorEntries.add(s.fromRoom)
      if (s.toFloor === floor.id && s.toRoom) interiorEntries.add(s.toRoom)
    }
    const exteriorEntries = new Set<string>()
    for (const r of floor.rooms) {
      if (entryLinks.has(`${floor.id}\0${r.id}`)) exteriorEntries.add(r.id)
    }
    const flLinks = links.filter((l) => l.floor === floor.id)
    const { through: accessPaths, walkthroughFor } = floorAccess(floor, flLinks, interiorEntries, exteriorEntries)

    const stairIds = new Set(stairs.filter((s) => s.fromFloor === floor.id).map((s) => s.id))
    const floorObjects = house.objects.filter((o) => o.floor === floor.id && !isFlight(o) && !stairIds.has(o.id))
    const byRoom = new Map<Room, HouseObject[]>()
    const lost: HouseObject[] = []
    for (const obj of floorObjects) {
      const room = floor.rooms.find((r) => pointInPolygon(obj.position, r.outline))
      if (room) {
        const list = byRoom.get(room)
        if (list) list.push(obj)
        else byRoom.set(room, [obj])
      } else {
        lost.push(obj)
      }
    }

    let floorIndoor = 0
    let floorOpen = 0
    const rooms: RoomSummary[] = floor.rooms.map((room) => {
      const rArea = roundTo(roomArea(house, floor, room))
      if (room.open) floorOpen += rArea
      else floorIndoor += rArea
      const [cw, cd] = clearSize(floor, room)
      const rBounds = bounds(room.outline)
      const rWins = (wins.get(room) ?? []).toSorted((a, b) => SIDE_ORDER.indexOf(a) - SIDE_ORDER.indexOf(b))
      const through = accessPaths.get(room.id)
      if (through === undefined && !room.open) unreachable.push({ floor: floor.id, room: room.id })
      const objs = byRoom.get(room) ?? []
      const note = shortNote(room.note)
      return {
        id: room.id,
        name: room.name,
        floor: floor.id,
        area: rArea,
        clearSize: [roundTo(cw), roundTo(cd)],
        isBox: isBox(room.outline),
        open: Boolean(room.open),
        bounds: rBounds,
        zone: compassBox(rBounds, fBox),
        windows: rWins,
        windowCount: winCounts.get(room) ?? 0,
        isEntry: room === primaryEntry,
        through,
        walkthroughFor: walkthroughFor.get(room.id) ?? [],
        surfaces: { floor: room.floor, walls: room.walls },
        ...(room.use && { use: room.use }),
        ...(room.from && { from: room.from }),
        ...(note && { note }),
        objects: rankObjects(objs),
        objectCount: objs.length,
        ...(options.freeFloor &&
          !room.open && {
            free: {
              ratio: freeFloor(house as FilledHouse, room.id),
              emptySpot: emptySpot(house as FilledHouse, room.id),
            },
          }),
      }
    })

    totalArea += floorIndoor
    openArea += floorOpen

    return {
      id: floor.id,
      name: floor.name,
      index,
      elevation: roundTo(floorElevation(house, floor.id)),
      height: roundTo(floor.height),
      bounds: fBox,
      area: roundTo(floorIndoor),
      openArea: roundTo(floorOpen),
      ...(primaryEntry && { entry: primaryEntry.id }),
      connected: connected.has(floor.id),
      rooms,
      outsideObjects: rankObjects(lost),
    }
  })

  const roofs: RoofSummary[] = house.roofs.map((roof) => ({
    id: roof.id,
    type: roof.type,
    pitch: roundTo(roof.pitch, 1),
    surface: roof.surface,
    items: toTypeCounts(roof.items),
  }))

  const [pw, ps, pe, pn] = house.scene.plot
  const outdoorObjects = rankObjects(house.objects.filter((o) => !o.floor))
  const zones = house.scene.zones.map((z) => ({
    id: z.id,
    name: z.name,
    surface: z.surface,
    area: roundTo(area(z.outline)),
  }))

  const systems = extractSystems(house)
  let qty: QuantitiesSummary | undefined
  if (options.quantities) {
    const q = quantities(house)
    qty = {
      floorArea: sumAreas(q.floors),
      wallArea: sumAreas(q.walls),
      exteriorWallArea: sumAreas(q.outside.walls),
      roofArea: sumAreas(q.outside.roofs),
      ceilingArea: q.ceiling,
      slopedArea: q.sloped,
      skirting: q.skirting,
      massKg: q.mass.kg,
    }
  }

  return {
    name: house.name,
    ...(house.building && { building: { storey: house.building.storey, storeys: house.building.storeys } }),
    footprint,
    totalArea: roundTo(totalArea),
    openArea: roundTo(openArea),
    floors,
    links,
    stairs,
    unreachable,
    roofs,
    setting: {
      time: house.scene.time,
      season: house.scene.season,
      ground: house.scene.ground,
      plot: [roundTo(pe - pw), roundTo(pn - ps)],
      zones,
      outdoorObjects,
    },
    ...(systems && { systems }),
    ...(qty && { quantities: qty }),
  }
}
