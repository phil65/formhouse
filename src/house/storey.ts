/**
 * One more storey on top, in one step: the outer walls of the one below with their windows, the roof lifted, and stairs
 * that lead there. Like the rooms in one step it gives ordinary ops.
 */
import { stepOffs } from './blocked.js'
import { storeyAbove } from './building.js'
import { CATALOG, extentOfParts, objectSize } from './catalog.js'
import { clipExactly } from './clipping.js'
import { type Op, slug } from './edit.js'
import { isFlight } from './meant.js'
import { footprint, liftOf, normalRotation, penalty, placementFaults, roomFaces } from './place.js'
import {
  area,
  clearOutline,
  dedupeOutline,
  floorElevation,
  groundFloor,
  middleIn,
  pointInPolygon,
  wallPoint,
} from './plan.js'
import { floorUnder, roofAt } from './roof.js'
import { cutEdges, type Fields, Ids, isAt, type Line, namedAs, quoted, type RoomChange, sideName } from './room-ops.js'
import { findWay, shutRooms } from './route.js'
import { type Floor, type House, type HouseObject, type P2, type P3, type Roof, type Room, SLAB, type Wall } from './schema.js' // prettier-ignore
import { canMirror, floorElevations, isStairs, stepCount, turnOf, wayUp } from './stairs.js'
import { along, dot, go, minus, straight, tidy, toMiddles } from './walls.js'
import { doorsOf } from './ways.js'

export interface NewStorey {
  /** Of the storey. */
  id?: string
  name?: string
  /** Of its walls; without it as high as the one below. */
  height?: number
  /** The rooms of the topmost storey it goes over; without it all under the same roof as most of the house. */
  over?: string | string[]
  /** The one room it is at first: its name, or its fields, such as from and floor. */
  room?: string | Fields
  /** The room they begin in; its fields with `room`, `type` or a `position`; false: none. Without it where there is a place. */
  stairs?: boolean | string | Fields
  /** false: none. Without it there are some above those of the storey below. */
  windows?: boolean
}
const FIELDS = ['id', 'name', 'height', 'over', 'room', 'stairs', 'windows']

/** Lower than this a storey is no model for the next one, which is as high as usual then. */
const LOFT = 2.1
const USUAL = 2.5
/** From the edge of a roof to the inner side of the wall under it, at most. */
const WALL = 0.4
/** Two roofs begin at the same height. */
const SAME = 0.5
/** So much is free over somebody's head on the way up. */
const HEAD = 1.9
/** Of a step, from front to back, where stairs have to be longer than usual. */
const TREAD = 0.2
/** Between stairs and a wall. */
const GAP = 0.02
/** Places along a wall are tried in such steps. */
const SLIDE = 0.2
/** To walk through the house takes a while: only from the best places of each type, apart from each other, and not in each room. */
const WALKS = 3
const TRIES = 8
const APART = 0.8
const ROOMS = 4
const TYPES = ['stairs', 'cornerstairs', 'windingstairs', 'spiralstairs']

const isPoint = (p: unknown): p is P2 => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
const round = (n: number) => Math.round(n * 100) / 100 + 0

/** `isOwn`: whether a thing stands there by itself, or a room put it there that furnishes itself and goes around stairs. */
export function addStorey(
  house: House,
  options: NewStorey = {},
  isOwn: (id: string) => boolean = () => true,
): RoomChange {
  for (const key of Object.keys(options))
    if (!FIELDS.includes(key)) throw new Error(`addStorey takes ${FIELDS.join(', ')}, not "${key}"`)
  const below = house.floors.at(-1)
  if (!below) throw new Error('addStorey: there is no storey yet: build the first one from walls')
  const { building } = house
  if (building && storeyAbove(house) + 1 > building.storeys)
    throw new Error(`addStorey: the building has only ${building.storeys} storeys and the flat is at its top`)
  // Under a loft nobody would stand upright.
  const height = options.height ?? (below.height < LOFT ? USUAL : below.height)
  if (typeof height !== 'number' || !(height >= 1.5 && height <= 10))
    throw new Error('addStorey: height is that of its walls in metres, 1.5 to 10')

  const [notes, ops]: [string[], Op[]] = [[], []]
  const { rooms, roofs, left } = covered(house, below, options.over)
  if (left.length)
    notes.push(`${quoted(left.map(({ id }) => id))} has a roof of its own and stays as it is: over: ["${below.rooms[0]!.id}", …] says which rooms it goes over`) // prettier-ignore
  const outline = toMiddles(below, around(rooms))

  const ids = new Ids(house)
  const level = house.floors.length - Math.max(0, house.floors.indexOf(groundFloor(house)!)) + 1
  const id = options.id ?? ids.take(slug(String(options.name ?? '')) || `storey-${level}`)
  const name = options.name ?? id
  const given: Fields = typeof options.room === 'string' ? { name: options.room } : (options.room ?? {})
  const roomId = namedAs(given, `${id}-room`, ids)
  const like = rooms.toSorted((a, b) => area(b.outline) - area(a.outline))[0]!
  const room = { name, floor: like.floor, walls: like.walls, ...given, id: roomId, outline } as Room

  // The house as it is then, without the stairs: windows and stairs have to fit into that.
  const elevations = floorElevations(house)
  const lift = SLAB + height
  const ceiling = elevations.at(-1)! + below.height
  const storey: Floor = { id, name, height, walls: [], rooms: [room] }
  // A roof that began low over the walls below begins at the floor at least, else it would be that of the storey below.
  const raised = (roof: Roof) => round(Math.max(ceiling + SLAB, roof.eaves + lift))
  const then: House = {
    ...house,
    floors: [...house.floors, storey],
    roofs: house.roofs.map((roof) => (roofs.includes(roof) ? { ...roof, eaves: raised(roof) } : roof)),
  }
  storey.walls = wallsAround(outline, below, id, ids)
  if (options.windows !== false) {
    const gone = windowsAbove(then, storey, below, ids)
    if (gone) notes.push(`${gone} ${gone > 1 ? 'windows' : 'window'} of "${below.id}" would not fit under the roof up there and ${gone > 1 ? 'have' : 'has'} none above`) // prettier-ignore
  }
  ops.push({ op: 'add', to: 'floors', item: { id, name, height } })
  for (const { openings, ...wall } of storey.walls) {
    ops.push({ op: 'add', to: id, item: { kind: 'wall', ...wall } })
    for (const one of openings) ops.push({ op: 'add', to: wall.id, item: { ...one } })
  }
  ops.push({ op: 'add', to: id, item: { kind: 'room', ...room } })
  for (const { id: roof, eaves } of then.roofs.filter((roof, i) => roof !== house.roofs[i]))
    ops.push({ op: 'set', id: roof, item: { eaves } })
  notes.push(`"${id}" is one room, "${roomId}": divide it with split`)
  const upright = floorElevation(then, id) + height
  const low = then.roofs.filter((roof, i) => roof !== house.roofs[i] && roof.eaves < upright - 0.3)
  if (low.length)
    notes.push(`${quoted(low.map((roof) => roof.id))} begins ${round(low[0]!.eaves - floorElevation(then, id))} m above its floor, as it did above "${below.id}": eaves ${round(upright)} would give it upright walls`) // prettier-ignore

  onRoof(house, then, roofs, { ceiling, lift, ops, notes })

  if (options.stairs !== false) {
    const wish: Fields = typeof options.stairs === 'string' ? { room: options.stairs } : typeof options.stairs === 'object' ? (options.stairs ?? {}) : {} // prettier-ignore
    const { stairs, inRoom, why } = stairsTo(then, below, storey, rooms, wish, isOwn, ids.take('stairs'))
    ops.push({ op: 'add', to: below.id, item: { ...stairs } })
    notes.push(`"${stairs.id}" (${stairs.type}) lead up from "${inRoom.id}"`)
    if (why) notes.push(`nobody gets up there from that place: ${why}`)
  } else if (!building) notes.push(`no stairs lead to "${id}" yet`)
  return { ops, notes, id: roomId }
}

// ---------------------------------------------------------------- where it goes

/** How much of a room lies under a roof, in square metres; not what only the thickness of a wall is. */
function under({ rect: [w, s, e, n] }: Roof, { outline }: Room): number {
  const sides: ((p: P2) => number)[] = [([x]) => x - w - WALL, ([x]) => e - WALL - x, ([, y]) => y - s - WALL, ([, y]) => n - WALL - y] // prettier-ignore
  return area(sides.reduce(clipExactly, outline))
}
const isUnder = (roof: Roof, room: Room): boolean => under(roof, room) > 0.1

/** The rooms it goes over, the roofs that go up with it, and the rooms that keep theirs. */
function covered(house: House, below: Floor, over: unknown): { rooms: Room[]; roofs: Roof[]; left: Room[] } {
  const elevations = floorElevations(house)
  const all = house.roofs.filter((roof) => floorUnder(roof, elevations) === house.floors.length - 1)
  const closed = below.rooms.filter(({ open }) => !open)
  if (!closed.length) throw new Error(`addStorey: "${below.id}" has no rooms to stand on`)
  let rooms = closed
  if (over !== undefined) {
    const names = Array.isArray(over) ? over : [over]
    rooms = names.map((id) => {
      const room = below.rooms.find((one) => one.id === id)
      if (!room) throw new Error(`addStorey: over: there is no room "${String(id)}" on "${below.id}"; there are ${quoted(below.rooms.map((one) => one.id))}`) // prettier-ignore
      return room
    })
    if (!rooms.length) throw new Error('addStorey: over: name at least one room, or leave it out')
  } else if (all.length) {
    const sizeOf = (roof: Roof) => closed.reduce((sum, room) => sum + under(roof, room), 0)
    const main = all.toSorted((a, b) => sizeOf(b) - sizeOf(a))[0]!
    const alike = all.filter(({ type, eaves }) => type === main.type && Math.abs(eaves - main.eaves) < SAME)
    rooms = closed.filter(
      (room) => alike.some((roof) => isUnder(roof, room)) || !all.some((roof) => isUnder(roof, room)),
    )
  }
  const left = closed.filter((room) => !rooms.includes(room))
  const roofs = all.filter((roof) => rooms.some((room) => isUnder(roof, room)))
  for (const roof of roofs) {
    const more = left.filter((room) => isUnder(roof, room))
    if (more.length)
      throw new Error(`addStorey: "${roof.id}" lies over ${quoted(more.map(({ id }) => id))} as well: take these into over, or give them a roof of their own first`) // prettier-ignore
  }
  return { rooms, roofs, left: over === undefined ? left : [] }
}

/** The outline around several rooms. What nobody has drawn as a room between them, a shaft or a chimney, is inside. */
function around(rooms: Room[]): P2[] {
  const outlines: P2[][] = []
  for (const { outline } of rooms) {
    // Corners that nearly meet are one, else a sliver would be between two rooms.
    const known = outlines.flat()
    outlines.push(dedupeOutline(outline.map((p) => known.find((q) => isAt(p, q)) ?? p)))
  }
  const edges = outlines.flatMap((one) => cutEdges(one, outlines.filter((other) => other !== one).flat()))
  const left = edges.filter(([p, q]) => !edges.some(([r, s]) => isAt(p, s) && isAt(q, r)))
  const rings: P2[][] = []
  while (left.length) {
    const [first] = left.splice(0, 1) as [Line]
    const ring = [first[0]]
    let end = first[1]
    while (!isAt(end, ring[0]!)) {
      const next = left.findIndex(([from]) => isAt(from, end))
      if (next < 0) throw new Error(`addStorey: the outlines of ${quoted(rooms.map(({ id }) => id))} don't close: name fewer rooms in over`) // prettier-ignore
      const [line] = left.splice(next, 1) as [Line]
      ring.push(line[0])
      end = line[1]
    }
    rings.push(ring)
  }
  const [outer, ...more] = rings.map((ring) => straight(ring).map(tidy)).toSorted((a, b) => area(b) - area(a))
  if (more.some((ring) => !pointInPolygon(middleIn(ring), outer!)))
    throw new Error(`addStorey: ${quoted(rooms.map(({ id }) => id))} don't hang together: name rooms side by side in over`) // prettier-ignore
  return outer!
}

/** One wall for each side, as thick and in the color of what is under it. */
function wallsAround(outline: P2[], below: Floor, id: string, ids: Ids): Wall[] {
  const outer = below.walls.filter(({ exterior }) => exterior)
  return outline.map((from, i): Wall => {
    const to = outline[(i + 1) % outline.length]!
    const length = Math.hypot(...minus(to, from))
    const under = outer
      .flatMap((wall) => {
        const stretch = along(wall, from, to, wall.thickness / 2)
        return stretch ? [{ wall, metres: stretch.end - stretch.start }] : []
      })
      .toSorted((a, b) => b.metres - a.metres)[0]?.wall
    const { thickness, surface } = under ?? outer[0] ?? { thickness: 0.3 }
    return {
      id: ids.take(`${id}-${sideName(go([0, 0], minus(to, from), 1 / length))}`),
      from,
      to,
      thickness,
      exterior: true,
      ...(surface !== undefined && { surface }),
      openings: [],
    }
  })
}

/** Puts a window above each one below; how many have no place under the roof. */
function windowsAbove(then: House, storey: Floor, below: Floor, ids: Ids): number {
  let gone = 0
  for (const wall of storey.walls) {
    const length = Math.hypot(...minus(wall.to, wall.from))
    const dir = go([0, 0], minus(wall.to, wall.from), 1 / length)
    for (const under of below.walls) {
      if (!under.exterior || !along(under, wall.from, wall.to, under.thickness / 2)) continue
      for (const one of under.openings) {
        if (one.type !== 'window') continue
        const at = dot(minus(wallPoint(under, one.at), wall.from), dir)
        if (at - one.width / 2 < 0.2 || at + one.width / 2 > length - 0.2) continue
        // Not higher than its walls, when the storey is a lower one.
        const isLow = one.sill + one.height > storey.height - 0.05
        const window = { ...one, id: ids.take(`${storey.id}-window`), at: Math.round(at * 1e4) / 1e4 }
        wall.openings.push(window)
        if (!isLow && !placementFaults(then, [window.id]).length) continue
        wall.openings.pop()
        gone++
      }
    }
  }
  return gone
}

/** Where a thing begins, above its base: the parts of a dome may be made where it is, high above the ground. */
const lowestOf = ({ parts, size }: HouseObject): number =>
  parts?.length && !size ? Math.min(...extentOfParts(parts).boxes.map(({ min }) => min[2])) : 0

/** What stands on the roof goes up with it; what only reaches that high stays, which is told. */
function onRoof(
  house: House,
  then: House,
  roofs: Roof[],
  { ceiling, lift, ops, notes }: { ceiling: number; lift: number; ops: Op[]; notes: string[] },
): void {
  const stays: string[] = []
  then.objects = house.objects.map((one) => {
    if (one.floor !== undefined || one.stands !== undefined) return one
    const [x, y] = one.position
    const isOver = ({ rect: [w, s, e, n] }: Roof, o = 0) => x > w - o && x < e + o && y > s - o && y < n + o
    // Beside its walls only when it isn't on the roof next to it, that of a garage.
    const isElsewhere = house.roofs.some((roof) => !roofs.includes(roof) && isOver(roof))
    const eaves = roofs.filter((roof) => isOver(roof, isElsewhere ? 0 : roof.overhang)).map((roof) => roof.eaves)
    if (!eaves.length) return one
    const base = liftOf(house, one)
    // The parts of a dome may be made where it is, high above the ground.
    const from = base + lowestOf(one)
    if (from > Math.min(ceiling, ...eaves) - 0.3) {
      const up = round(base + lift)
      ops.push({ op: 'set', id: one.id, item: { lift: up } })
      return { ...one, lift: up }
    }
    if (base + objectSize(one)[2] > Math.min(ceiling, ...eaves) + 0.3) stays.push(one.id)
    return one
  })
  if (stays.length) notes.push(`${stays.slice(0, 5).join(', ')}${stays.length > 5 ? ` and ${stays.length - 5} more` : ''} reached as high as the old roof and stayed so`) // prettier-ignore
}

// ---------------------------------------------------------------- the stairs

/** Stairs on the storey below, in this room or where there is a place: somebody has gone up there. */
function stairsTo(
  then: House,
  below: Floor,
  storey: Floor,
  rooms: Room[],
  { room: wanted, ...fields }: Fields,
  isOwn: (id: string) => boolean,
  id: string,
): { stairs: HouseObject; inRoom: Room; why?: string } {
  const what = 'addStorey: stairs:'
  if (wanted !== undefined && !rooms.some((one) => one.id === wanted)) throw new Error(`${what} "${String(wanted)}" is none of the rooms it goes over: ${quoted(rooms.map((one) => one.id))}`) // prettier-ignore
  if (fields.type !== undefined && !isStairs(String(fields.type)))
    throw new Error(`${what} type is one of ${TYPES.join(', ')}`)
  if (fields.size !== undefined && !(Array.isArray(fields.size) && fields.size.length >= 2 && fields.size.every((n) => typeof n === 'number' && n >= 0.4 && n <= 20)))
    throw new Error(`${what} size is [width, depth] in metres; how high they are follows from the storeys`) // prettier-ignore
  const rise = round(floorElevation(then, storey.id) - floorElevation(then, below.id))
  const made = (more: Partial<HouseObject> & { type: string }): HouseObject => {
    const [w, d] = objectSize({ ...more, size: undefined })
    const deep = more.type === 'stairs' ? Math.max(d, round(stepCount(rise) * TREAD)) : d
    const own = Array.isArray(fields.size) ? (fields.size as P3) : [w, deep]
    return { position: [0, 0], rotation: 0, floor: below.id, ...more, ...fields, id: String(fields.id ?? id), size: [own[0]!, own[1]!, rise] } // prettier-ignore
  }
  const lead = then.objects.filter(
    (one) => isFlight(one) && one.floor !== undefined && one.floor === then.floors.at(-3)?.id,
  )
  const heads = lead.flatMap((one) => stepOffs(one)[1])
  if (fields.position !== undefined) {
    const stairs = made({ type: String(fields.type ?? 'stairs') })
    const { position } = stairs
    const inRoom = isPoint(position) ? rooms.find(({ outline }) => pointInPolygon(position, outline)) : undefined
    if (!inRoom) throw new Error(`${what} position ${JSON.stringify(position)} is in none of the rooms it goes over`)
    if (wanted !== undefined && inRoom.id !== wanted) throw new Error(`${what} [${position.join(', ')}] is in "${inRoom.id}", not in "${String(wanted)}"`) // prettier-ignore
    // Whoever names the place gets it, and hears what is wrong with it; the check of things tells the rest.
    const way = findWay({ ...then, objects: [...then.objects, stairs] }, inRoom.id, storey.rooms[0]!.id)
    return { stairs, inRoom, ...('why' in way && { why: way.why }) }
  }
  const entries = (room: Room) => doorsOf(below, roomFaces(below, room)).length
  /** Where one comes up already, else where the most doors are: a hall. */
  const isLed = (room: Room) => heads.some((p) => pointInPolygon(p, room.outline))
  const order = wanted === undefined ? rooms.toSorted((a, b) => +isLed(b) - +isLed(a) || entries(b) - entries(a) || area(b.outline) - area(a.outline)).slice(0, ROOMS) : rooms.filter((one) => one.id === wanted) // prettier-ignore
  for (const isTaken of [() => true, isOwn]) {
    // What a room has put there by itself goes around the stairs afterwards.
    const objects = then.objects.filter((one) => isTaken(one.id))
    if (isTaken === isOwn && objects.length === then.objects.length) break
    for (const inRoom of order) {
      const above = lead.map(({ type, position, rotation, turn }) => made({ type, position, rotation, ...(turn !== undefined && { turn }) })) // prettier-ignore
      const stairs = bestIn({ ...then, objects }, below, storey, inRoom, made, above, fields.type)
      if (stairs) return { stairs, inRoom }
    }
  }
  throw new Error(`${what} no place for ${fields.type ? String(fields.type) : 'any'} in ${quoted(order.map((one) => one.id))} from which one gets up and past them: name another room, take something away there, or say stairs: false`) // prettier-ignore
}

type Maker = (more: Partial<HouseObject> & { type: string }) => HouseObject

function bestIn(
  then: House,
  below: Floor,
  storey: Floor,
  room: Room,
  made: Maker,
  above: HouseObject[],
  type: unknown,
): HouseObject | undefined {
  const free = clearOutline(below, room)
  const faces = roomFaces(below, room)
  const lamps = then.objects.filter((one) => one.floor === below.id && CATALOG[one.type]?.stands === 'ceiling')
  const start = doorsOf(below, faces).find(({ opening }) => opening.type !== 'garage')?.opening.id ?? room.id // prettier-ignore
  let shut: Set<string> | undefined
  const isGood = (stairs: HouseObject): boolean => {
    const house = { ...then, objects: [...then.objects, stairs] }
    if ('why' in findWay(house, start, storey.rooms[0]!.id)) return false
    // Nobody may be cut off by them.
    shut ??= new Set(shutRooms(then, start).map(({ id }) => id))
    return shutRooms(house, start).every(({ id }) => shut!.has(id))
  }
  const wrongAt = (stairs: HouseObject): number => {
    if (!footprint(stairs).every((p) => pointInPolygon(p, free))) return Infinity
    if (lamps.some(({ position }) => pointInPolygon(position, footprint(stairs, 0.15)))) return Infinity
    if (!hasHeadroom(then, storey, stairs)) return Infinity
    return penalty({ ...then, objects: [...then.objects, stairs] }, stairs)
  }
  const types = type === undefined ? TYPES : [String(type)]
  const lists = [above.filter((one) => types.includes(one.type)), ...types.map((one) => placesFor(below, room, one, made))] // prettier-ignore
  const near = [
    ...doorsOf(below, faces).map(({ opening }) => opening.id),
    ...then.objects.filter((one) => one.floor === below.id && pointInPolygon(one.position, room.outline)).map((one) => one.id), // prettier-ignore
  ]
  const wrongs = (house: House) => placementFaults(house, near).map(({ message }) => message)
  const old = new Set(wrongs(then))
  /** Doors and drawers would open less far: only where there is no other place. */
  const narrow: HouseObject[] = []
  for (const list of lists) {
    const spots = list.map((stairs) => ({ stairs, wrong: wrongAt(stairs) })).filter(({ wrong }) => wrong < 1000)
    const tried: HouseObject[] = []
    let walks = 0
    for (const { stairs } of spots.toSorted((a, b) => a.wrong - b.wrong)) {
      const isSame = (one: HouseObject) =>
        one.rotation === stairs.rotation && Math.hypot(...minus(one.position, stairs.position)) < APART
      if (tried.some(isSame)) continue
      if (tried.push(stairs) > TRIES) break
      if (wrongs({ ...then, objects: [...then.objects, stairs] }).some((message) => !old.has(message))) {
        narrow.push(stairs)
        continue
      }
      if (isGood(stairs)) return stairs
      if (++walks >= WALKS) break
    }
  }
  return narrow.slice(0, WALKS).find(isGood)
}

/** All places along the walls of a room, those in its corners first; turned each way, and in a mirror. */
function placesFor(below: Floor, room: Room, type: string, made: Maker): HouseObject[] {
  const turns = canMirror(type) ? [undefined, -turnOf({ type })] : [undefined]
  const found: { stairs: HouseObject; off: number }[] = []
  for (const { origin, dir, out, depth, lo, hi } of roomFaces(below, room)) {
    const back = (Math.atan2(out[0], -out[1]) * 180) / Math.PI
    for (const turn of turns)
      for (const by of [90, 270, 0, 180]) {
        const stairs = made({ type, rotation: normalRotation(back + by), ...(turn !== undefined && { turn }) })
        const [w, d] = objectSize(stairs)
        const [long, deep] = by % 180 ? [d, w] : [w, d]
        const [first, last] = [lo + long / 2 + GAP, hi - long / 2 - GAP]
        if (last < first) continue
        const count = Math.ceil((last - first) / SLIDE)
        for (let i = 0; i <= count; i++) {
          const t = count ? first + ((last - first) * i) / count : first
          const position = tidy(go(go(origin, dir, t), out, depth + GAP + deep / 2))
          found.push({ stairs: { ...stairs, position }, off: Math.min(i, count - i) })
        }
      }
  }
  return found.toSorted((a, b) => a.off - b.off).map(({ stairs }) => stairs)
}

/** Whether nobody hits the roof on the way up, or where they step off. */
function hasHeadroom(then: House, storey: Floor, stairs: HouseObject): boolean {
  const line = wayUp(stairs)
  const top = floorElevation(then, storey.id)
  const rise = objectSize(stairs)[2]
  const lengths = line.map((p, i) => (i ? Math.hypot(...minus(p, line[i - 1]!)) : 0))
  const all = lengths.reduce((sum, n) => sum + n, 0)
  let gone = 0
  const steps = line.map((p, i): [P2, number] => [p, top - rise * (1 - (gone += lengths[i]!) / all)])
  return [
    ...steps,
    ...stepOffs(stairs)[1]
      .slice(1, 2)
      .map((p): [P2, number] => [p, top]),
  ].every(([[x, y], foot]) => (roofAt(then, x, y) ?? Infinity) - foot > HEAD)
}
