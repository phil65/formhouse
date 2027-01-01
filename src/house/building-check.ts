/**
 * Whether a building holds together: one gets in and into every room, rooms have walls around them, walls meet, stairs
 * can be climbed. Every finding is a hint, so what may be meant is not told: old houses are crooked.
 */
import { objectSize } from './catalog.js'
import { liftOf } from './rests.js'
import {
  area,
  bounds,
  dedupeOutline,
  floorElevation,
  groundFloor,
  pointInPolygon,
  roomAt,
  sideOf,
  wallDirection,
  wallLength,
  wallPoint,
} from './plan.js'
import { isFlight, takesRoom } from './meant.js'
import type { Fault, WarningKind } from './problem.js'
import { roofAt } from './roof.js'
import type { Floor, House, HouseObject, P2, Room, Side, Wall } from './schema.js'
import { flightOf, isStairs, stepCount, wayUp } from './stairs.js'
import { distance, GAP, JOINT } from './walls.js'

interface Finding {
  kind: WarningKind
  /** The same in two houses when it is the same fault. */
  key: string
  item: object
  /** The other one, when it is about two. */
  other?: object
  message: string
  /** Of several of a group it is one line, made from the names of all. */
  group?: { key: string; name: string; metres?: number; text: (names: string, metres: number) => string }
}

const round = (n: number) => Math.round(n * 100) / 100 + 0
export const label = ({ id, name }: { id: string; name?: string }) =>
  name && name.toLowerCase() !== id ? `${name} (${id})` : id
export const listed = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('')

/**
 * What is wrong with the building; with the house as it was `before` only what is new since then: a house is unfinished
 * between two programs, and what the person lives with needs no second word. `ids`: only what is about these things.
 */
export function buildingFaults(house: House, before?: House, ids?: readonly string[]): Fault[] {
  const old = new Set(before && findingsIn(before).map(({ key }) => key))
  const isAsked = (thing?: object) => thing !== undefined && ids!.includes((thing as { id: string }).id)
  const found = findingsIn(house).filter(
    ({ key, item, other }) => !old.has(key) && (!ids || isAsked(item) || isAsked(other)),
  )
  const told = new Set<string>()
  return found.flatMap(({ kind, item, message, group }) => {
    if (group) {
      if (told.has(group.key)) return []
      told.add(group.key)
      const all = found.flatMap((one) => (one.group?.key === group.key ? [one.group] : []))
      const metres = all.reduce((sum, one) => sum + (one.metres ?? 0), 0)
      message = group.text(listed([...new Set(all.map(({ name }) => name))]), metres)
    }
    return [{ kind, item, message }]
  })
}

/** Whether anything is another way now that is looked at here. */
export function isBuildingChanged(before: House, after: House, ids: Iterable<string>): boolean {
  const shell = ({ floors, roofs, building }: House) =>
    JSON.stringify([floors.map(({ walls, rooms, ...floor }) => [floor, walls, rooms.map(planOf)]), roofs, building])
  // Its name says whether it is an attic.
  const planOf = ({ id, name, outline, open }: Room) => [id, name, outline, open]
  if (shell(before) !== shell(after) || isShell(before) !== isShell(after)) return true
  const only = new Set(ids)
  const leads = (house: House) =>
    house.objects.filter((one) => only.has(one.id) && (isFlight(one) || isCalledSo(one) || reachesUp(house, one, 2)))
  return JSON.stringify(leads(before)) !== JSON.stringify(leads(after))
}

function findingsIn(house: House): Finding[] {
  const sides = new Map(house.floors.map((floor) => [floor, sidesIn(house, floor)]))
  return [
    ...waysIn(house, sides),
    ...house.floors.flatMap((floor) => [
      ...missingWalls(floor, sides.get(floor)!),
      ...twice(floor),
      ...gaps(floor),
      ...kinks(floor),
    ]),
    ...steepStairs(house),
  ]
}

// ---------------------------------------------------------------- what is beside a room

/** Metres between two points that are looked at along the side of a room. */
const STEP = 0.1
/** Nobody gets through less, and it is a corner where walls don't quite meet. */
const PASSAGE = 0.55

/** A piece of a room's side without a wall. `beyond`: the room there, or whether nothing is. */
interface Bare {
  room: Room
  side: Side
  /** The line the side lies on, the same for all rooms along it. */
  line: string
  metres: number
  beyond: Room | 'outside' | 'void'
  /** Where it begins and ends. */
  from: P2
  to: P2
}

/** The pieces of the rooms' sides that have no wall. */
export function sidesIn(house: House, floor: Floor, rooms = floor.rooms): Bare[] {
  if (!floor.walls.length) return []
  const below = house.floors[house.floors.indexOf(floor) - 1]
  const elevation = floorElevation(house, floor.id)
  const beyondOf = (room: Room, p: P2, [nx, ny]: P2): Bare['beyond'] | undefined => {
    for (const off of [0.05, 0.25]) {
      const at: P2 = [p[0] + nx * off, p[1] + ny * off]
      const other = floor.rooms.find((one) => one !== room && pointInPolygon(at, one.outline))
      if (other) return other
    }
    const out: P2 = [p[0] + nx * 0.4, p[1] + ny * 0.4]
    if (pointInPolygon(out, room.outline)) return undefined
    // Over a hall that goes through two storeys is a railing, and where the roof comes down to the floor is no wall.
    if (below && roomAt(below, out)) return 'void'
    if ((roofAt(house, ...p) ?? Infinity) - elevation < 1) return 'void'
    return 'outside'
  }
  return rooms.flatMap((room) => {
    const outline = dedupeOutline(room.outline)
    return outline.flatMap((from, i) => {
      const to = outline[(i + 1) % outline.length]!
      const length = Math.hypot(to[0] - from[0], to[1] - from[1])
      const dir: P2 = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
      const out: P2 = [dir[1], -dir[0]]
      const [w, s, e, n] = bounds([from, to])
      const near = floor.walls.filter((wall) => {
        const reach = wall.thickness / 2 + 0.12
        const [a, b, c, d] = bounds([wall.from, wall.to])
        return a - reach < e && c + reach > w && b - reach < n && d + reach > s
      })
      const side = sideOf(out)
      const line = `${side} ${Math.round((from[0] * out[0] + from[1] * out[1]) * 5)}`
      const count = Math.ceil(length / STEP)
      const found: Bare[] = []
      let last: Bare['beyond'] | undefined
      for (let k = 0; k < count; k++) {
        const t = ((k + 0.5) / count) * length
        const p: P2 = [from[0] + dir[0] * t, from[1] + dir[1] * t]
        const isWall = near.some((wall) => distance(p, wall) < wall.thickness / 2 + 0.12)
        const beyond = isWall ? undefined : beyondOf(room, p, out)
        if (beyond && beyond === last)
          Object.assign(found.at(-1)!, { metres: found.at(-1)!.metres + length / count, to: p })
        else if (beyond) found.push({ room, side, line, metres: length / count, beyond, from: p, to: p })
        last = beyond
      }
      return found.filter(({ metres }) => metres >= PASSAGE)
    })
  })
}

function missingWalls(floor: Floor, sides: Bare[]): Finding[] {
  return sides.flatMap(({ room, side, line, metres, beyond, from }): Finding[] => {
    if (beyond !== 'outside' || room.open) return []
    const text = (names: string, length: number) =>
      `${names} ${names.includes(' and ') ? 'have' : 'has'} no wall on the ${side}, ${round(length)} m are open: add it from corner to corner of the outline, or set open: true for a balcony or terrace`
    return [
      {
        kind: 'plan',
        key: `side ${room.id} ${line} ${from.map((n) => Math.round(n * 2)).join(' ')} ${Math.round(metres)}`,
        item: room,
        message: '',
        group: { key: `${floor.id} ${line}`, name: label(room), metres, text },
      },
    ]
  })
}

// ---------------------------------------------------------------- ways through the house

/** How people call what leads up without being stairs, and rooms one hardly goes to. */
const LEADS_UP =
  /stair|\bsteps|ladder|hatch|\blift|elevator|escalator|trepp|stieg|leiter|luke|aufzug|fahrstuhl|escal|échelle|ascens/i
const HATCH = /hatch|luke|trapdoor|falltür|trappe/i
const ATTIC =
  /attic|loft|crawl|roof ?space|void|shaft|duct|dachboden|spitzboden|speicher|abseite|kriech|schacht|luftraum|grenier|soffitta|desván/i
/** Square metres: less is a shaft or a niche. */
const TINY = 1.2
/** One room of so much at the top of a house is a tower or lies under the roof. */
const SMALL = 14

/** Metres: from a door upstairs to the middle of what leads up to it from the garden. */
const FLIGHT = 6

type Node = Room | 'outside'
type Join = (a: Node, b: Node) => void
/** From each room to those one gets into from there. */
type Graph = Map<Node, Set<Node>>

const closedIn = ({ rooms }: Floor) => rooms.filter((room) => !room.open)

/** Nobody has begun with its inside: no doors in there, and no things. */
const isShell = ({ objects, floors }: House): boolean =>
  !objects.some(({ floor }) => floor !== undefined) &&
  floors.every(({ walls }) => walls.every(({ exterior, openings }) => exterior || !openings.length))

/** What nobody gets into on one storey. */
interface Shut {
  floor: Floor
  /** Nothing leads to this storey: no door into the lowest, no stairs to another. */
  isCut: boolean
  /** Rooms without a way from the rest of the storey. */
  rooms: Room[]
}

/** What nobody gets into, storey by storey from the ground; nothing of a house whose inside is not begun. */
export function shutIn(
  house: House,
  sides = new Map(house.floors.map((floor) => [floor, sidesIn(house, floor)])),
): Shut[] {
  const ground = groundFloor(house)
  // Into a tent of cloth one gets everywhere.
  if (!ground || !house.floors.some(({ walls }) => walls.length)) return []
  const isBare = isShell(house)
  const { ways, led } = joined(house, ground, sides)
  const reached = new Set<Node>()
  walk(ways, reached, ['outside'])

  const found: Shut[] = []
  const level = house.floors.indexOf(ground)
  const count = house.floors.reduce((sum, floor) => sum + closedIn(floor).length, 0)
  for (const floor of [ground, ...house.floors.slice(level + 1), ...house.floors.slice(0, level).reverse()]) {
    const rooms = closedIn(floor)
    if (!rooms.length || !floor.walls.length || (isBare && floor !== ground)) continue
    let isCut = false
    if (!rooms.some((room) => reached.has(room))) {
      // A flat is entered from a stairwell, of which nobody knows how one gets there.
      isCut = floor === ground ? count > 1 && !house.building : !led.has(floor) && !isAttic(house, floor)
      // That is told: now it is about the ways within.
      walk(ways, reached, largest(ways, rooms))
    }
    const shut = isBare ? [] : rooms.filter((room) => !reached.has(room) && isLivedIn(room, floor))
    if (isCut || shut.length) found.push({ floor, isCut, rooms: shut })
  }
  return found
}

function waysIn(house: House, sides: Map<Floor, Bare[]>): Finding[] {
  const ground = groundFloor(house)
  return shutIn(house, sides).flatMap(({ floor, isCut, rooms }) => [
    ...(isCut ? [floor === ground ? noEntry(floor) : noStairs(house, floor, house.floors.indexOf(ground!))] : []),
    ...rooms.map((room) => noDoor(floor, room)),
  ])
}

const noEntry = (floor: Floor): Finding => ({
  kind: 'plan',
  key: 'way in',
  item: floor,
  message: `no way leads into the house: put a door into an outer wall of "${floor.id}"`,
})

function noStairs(house: House, floor: Floor, level: number): Finding {
  const i = house.floors.indexOf(floor)
  const [from, to] = i < level ? [floor, house.floors[i + 1]!] : [house.floors[i - 1]!, floor]
  return {
    kind: 'plan',
    key: `storey ${floor.id}`,
    item: floor,
    message: `no stairs lead ${i < level ? 'down ' : ''}to "${floor.id}": add stairs on "${from.id}", up to "${to.id}"`,
  }
}

const noDoor = (floor: Floor, room: Room): Finding => ({
  kind: 'plan',
  key: `way ${room.id}`,
  item: room,
  message: '',
  group: {
    key: `ways ${floor.id}`,
    name: label(room),
    text: (names) => `no way leads into ${names}: put a door or a passage into a wall to the next room`,
  },
})

function walk(ways: Graph, reached: Set<Node>, from: Iterable<Node>): void {
  const next = [...from]
  for (const node of next) {
    if (reached.has(node)) continue
    reached.add(node)
    next.push(...(ways.get(node) ?? []))
  }
}

/** The most rooms of a storey that hang together. */
function largest(ways: Graph, rooms: Room[]): Set<Node> {
  let most = new Set<Node>()
  for (const room of rooms) {
    if (most.has(room)) continue
    const all = new Set<Node>()
    walk(ways, all, [room])
    if (all.size > most.size) most = all
  }
  return most
}

/** `led`: the storeys to which something leads from the one nearer to the ground. */
function joined(house: House, ground: Floor, sides: Map<Floor, Bare[]>): { ways: Graph; led: Set<Floor> } {
  const ways: Graph = new Map()
  const add = (from: Node, to: Node) => ways.set(from, (ways.get(from) ?? new Set()).add(to))
  const join: Join = (a, b) => {
    add(a, b)
    add(b, a)
  }
  for (const floor of house.floors) {
    joinFloor(house, floor, ground, sides.get(floor)!, join)
    // Of a room that is there twice only that is told.
    for (const [a, b] of doubles(floor)) join(a, b)
  }
  return { ways, led: joinStoreys(house, join) }
}

/** Doors, passages and sides without a wall. */
function joinFloor(house: House, floor: Floor, ground: Floor, sides: Bare[], join: Join): void {
  const isLow = floorElevation(house, floor.id) <= floorElevation(house, ground.id) && !house.building?.storey
  for (const wall of floor.walls)
    for (const { type, at, width } of wall.openings) {
      if (type === 'window') continue
      const reach = wall.thickness / 2 + 0.15
      // A wide one may lead into two rooms.
      for (const along of [at - width * 0.3, at, at + width * 0.3]) {
        const [a, b] = [reach, -reach].map((off) => roomAt(floor, wallPoint(wall, along, off)))
        if (a && b) join(a, b)
        // Behind an inner wall is something nobody has drawn as a room.
        else if ((a || b) && (isLow || !wall.exterior || isClimbed(house, floor, wallPoint(wall, along))))
          join((a ?? b)!, 'outside')
      }
    }
  for (const { room, beyond } of sides) {
    if (typeof beyond === 'object') join(room, beyond)
    else if (beyond === 'outside' && isLow) join(room, 'outside')
  }
  if (isLow) for (const room of floor.rooms) if (room.open) join(room, 'outside')
}

/** Whether something outside leads up to a door upstairs. */
const isClimbed = (house: House, floor: Floor, [x, y]: P2): boolean =>
  house.objects.some((one) => {
    if (one.floor !== undefined || !takesRoom(one) || !(isStairs(one.type) || one.type === 'custom')) return false
    const off = Math.hypot(one.position[0] - x, one.position[1] - y)
    // How large a piece made of parts is takes long to say.
    if (off > FLIGHT) return false
    const [w, d] = objectSize(one)
    const isNear = off < Math.hypot(w, d) / 2 + 1.5
    return isNear && Math.abs(liftOf(house, one) + objectSize(one)[2] - floorElevation(house, floor.id)) < 1.2
  })

/**
 * Stairs, and pieces of one's own that lead up; the storeys to which some lead from the one nearer to the ground. Nobody
 * climbs what takes no room.
 */
function joinStoreys(house: House, join: Join): Set<Floor> {
  const led = new Set<Floor>()
  const level = house.floors.indexOf(groundFloor(house)!)
  for (const [i, floor] of house.floors.entries()) {
    const above = house.floors[i + 1]
    if (!above) continue
    for (const one of climbsFrom(house, floor, above)) {
      led.add(i < level ? floor : above)
      const line = isStairs(one.type) ? wayUp(one) : [one.position]
      const from = roomNear(floor, line)
      const to = roomNear(above, line.toReversed())
      if (from && to) join(from, to)
    }
  }
  return led
}

/** Stairs on a storey and what else leads up from it to the next. */
export function climbsFrom(house: House, floor: Floor, above: Floor): HouseObject[] {
  const rise = floorElevation(house, above.id) - floorElevation(house, floor.id)
  const here = house.objects.filter((one) => one.floor === floor.id)
  const stairs = here.filter((one) => isFlight(one) || isNamedSo(house, one, rise))
  // How high a piece made of parts is takes long to say: only where nothing else leads up.
  return stairs.length ? stairs : here.filter((one) => reachesUp(house, one, rise))
}

const isCalledSo = (object: HouseObject) =>
  object.type === 'custom' && takesRoom(object) && LEADS_UP.test(`${object.id} ${object.name ?? ''}`)

/** And no railing beside them. */
const isNamedSo = (house: House, object: HouseObject, rise: number): boolean =>
  isCalledSo(object) && (HATCH.test(`${object.id} ${object.name ?? ''}`) || reachesUp(house, object, rise * 0.6))

const reachesUp = (house: House, object: HouseObject, rise: number): boolean =>
  object.type === 'custom' && takesRoom(object) && liftOf(house, object) + objectSize(object)[2] > rise - 0.05

const roomNear = (floor: Floor, points: P2[]): Room | undefined => {
  for (const point of points) {
    const room = roomAt(floor, point)
    if (room) return room
  }
  return undefined
}

/** Under the roof, a tower, or what somebody calls an attic: a hatch leads there, or nothing. */
function isAttic(house: House, floor: Floor): boolean {
  const isSo = ({ id, name }: { id: string; name: string }) => ATTIC.test(`${id} ${name}`)
  if (isSo(floor) || closedIn(floor).every(isSo)) return true
  const above = house.floors.slice(house.floors.indexOf(floor)).map(closedIn)
  return above.every((rooms) => rooms.length < 2 && rooms.every(({ outline }) => area(outline) < SMALL))
}

const isLivedIn = (room: Room, floor: Floor): boolean =>
  area(room.outline) >= TINY && !ATTIC.test(`${room.id} ${room.name}`) && !isAlone(room, floor)

/** A shed or a room by itself: no other one is behind any of its walls. */
const isAlone = (room: Room, floor: Floor): boolean => {
  const [w, s, e, n] = bounds(room.outline)
  return !floor.rooms.some((other) => {
    if (other === room || other.open) return false
    const [a, b, c, d] = bounds(other.outline)
    return a < e + 0.3 && c > w - 0.3 && b < n + 0.3 && d > s - 0.3
  })
}

// ---------------------------------------------------------------- outlines and walls

/** Rooms in the same place. Outlines may be off by a wall. */
function doubles(floor: Floor): [Room, Room][] {
  const boxes = floor.rooms.map(({ outline }) => bounds(outline))
  const inside = ([x, y]: P2, { outline }: Room) =>
    [-0.2, 0.2].every((dx) => [-0.2, 0.2].every((dy) => pointInPolygon([x + dx, y + dy], outline)))
  return floor.rooms.flatMap((a, i) =>
    floor.rooms.slice(i + 1).flatMap((b, k): [Room, Room][] => {
      const [one, other] = [boxes[i]!, boxes[i + 1 + k]!]
      const [w, s] = [Math.max(one[0], other[0]), Math.max(one[1], other[1])]
      const [e, n] = [Math.min(one[2], other[2]), Math.min(one[3], other[3])]
      if (e - w < 0.5 || n - s < 0.5) return []
      const step = Math.max(0.1, (e - w) / 40, (n - s) / 40)
      let hits = 0
      for (let x = w + step / 2; x < e; x += step)
        for (let y = s + step / 2; y < n; y += step) if (inside([x, y], a) && inside([x, y], b)) hits++
      return hits * step * step < 0.25 ? [] : [[a, b]]
    }),
  )
}

const twice = (floor: Floor): Finding[] =>
  doubles(floor).map(([a, b]) => ({
    kind: 'plan',
    key: `twice ${a.id} ${b.id}`,
    item: b,
    other: a,
    message: `${label(b)} lies on ${label(a)}: change the outline of one of them, or remove it if it is there twice`,
  }))

/** Metres between a wall's end and the next wall: less is a joint, more is meant. */
const SHORT = [JOINT, GAP] as const

function gaps(floor: Floor): Finding[] {
  const found = new Map<string, Finding>()
  for (const wall of floor.walls) {
    const [dx, dy] = wallDirection(wall)
    for (const [end, way] of [
      [wall.from, -1],
      [wall.to, 1],
    ] as const) {
      const others = floor.walls.filter((other) => other !== wall)
      if (others.some((other) => distance(end, other) < other.thickness / 2 + SHORT[0])) continue
      for (const other of others) {
        const gap = ahead(end, [dx * way, dy * way], wall.thickness / 2, other)
        if (gap === undefined || gap < SHORT[0] || gap > SHORT[1]) continue
        const key = `gap ${[wall.id, other.id].sort().join(' ')}`
        if (found.has(key)) continue
        found.set(key, {
          kind: 'plan',
          key,
          item: wall,
          other,
          message: `wall ${wall.id} stops ${Math.round(gap * 100)} cm short of ${other.id}: walls that meet share the exact point, so move its end [${end.join(', ')}] onto that one`,
        })
      }
    }
  }
  return [...found.values()]
}

/** How far it is from a wall's end, straight on, to the side or the end of another wall; undefined = that is not there. */
function ahead([x, y]: P2, [dx, dy]: P2, half: number, other: Wall): number | undefined {
  const [ox, oy] = wallDirection(other)
  const [length, thick] = [wallLength(other), other.thickness / 2]
  for (let off = 0; off <= SHORT[1] + 0.01; off += 0.01) {
    const [px, py] = [x + dx * off - other.from[0], y + dy * off - other.from[1]]
    const [along, across] = [px * ox + py * oy, Math.abs(px * -oy + py * ox)]
    // At the corner of two walls it may be the edge that meets the other one.
    if (along > -half && along < length + half && across < thick) return off
  }
  return undefined
}

/** Degrees between two walls that go on into each other: less is rounding, more is meant. */
const KINK = [0.5, 6] as const

function kinks(floor: Floor): Finding[] {
  const { walls } = floor
  const isSame = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05
  /** By how much one turns who walks along a wall to this end and on along another one. */
  const turn = (wall: Wall, end: P2, next: Wall): number => {
    const [ax, ay] = wallDirection(wall)
    const [bx, by] = wallDirection(next)
    const [a, b] = [isSame(end, wall.to) ? 1 : -1, isSame(end, next.from) ? 1 : -1]
    return (Math.atan2((ax * by - ay * bx) * a * b, (ax * bx + ay * by) * a * b) * 180) / Math.PI
  }
  const at = (end: P2, not: Wall) =>
    walls.filter((one) => one !== not && [one.from, one.to].some((p) => isSame(p, end)))
  /** A bend in several pieces goes on beyond one of the two. */
  const goesOn = (wall: Wall, joint: P2) => {
    const far = isSame(wall.to, joint) ? wall.from : wall.to
    return at(far, wall).some((next) => {
      const by = Math.abs(turn(wall, far, next))
      return by > KINK[0] && by < 25
    })
  }
  return walls.flatMap((wall, i) =>
    [wall.from, wall.to].flatMap((end) =>
      at(end, wall).flatMap((next): Finding[] => {
        if (walls.indexOf(next) < i) return []
        const off = Math.abs(turn(wall, end, next))
        if (off < KINK[0] || off > KINK[1] || goesOn(wall, end) || goesOn(next, end)) return []
        return [
          {
            kind: 'plan',
            key: `kink ${wall.id} ${next.id}`,
            item: wall,
            other: next,
            message: `walls ${wall.id} and ${next.id} are almost in line, ${Math.round(off * 10) / 10}° off: put their ends on one line, unless the bend is real`,
          },
        ]
      }),
    ),
  )
}

// ---------------------------------------------------------------- stairs

/** Metres from one step to the next: old houses are steep, but below this one climbs on hands and feet. */
const STEEP = 0.16
const USUAL = 0.25
/** Around a pole one treads on wedges, and everybody knows them to be tight. */
const STEEP_ROUND = 0.1

function steepStairs(house: House): Finding[] {
  return house.objects.flatMap((stairs): Finding[] => {
    if (!isFlight(stairs) || /ladder|hatch|leiter|luke|échelle/i.test(`${stairs.id} ${stairs.name ?? ''}`)) return []
    const [width, , height] = objectSize(stairs)
    const { length, round: isRound } = flightOf(stairs)
    // As narrow as a ladder it is meant as one.
    if (height < 1 || (!isRound && width < 0.6)) return []
    const count = stepCount(height)
    const tread = length / count
    if (tread >= (isRound ? STEEP_ROUND : STEEP)) return []
    const run = round(Math.ceil(count * USUAL * 4) / 4)
    const fix = isRound
      ? 'make them wider or let them turn further'
      : stairs.type === 'stairs'
        ? `${round(height)} m up need a run of about ${run} m, or type "windingstairs", or "spiralstairs" where there is no room`
        : `${round(height)} m up need about ${run} m to walk: make them deeper, or take type "spiralstairs"`
    return [
      {
        kind: 'stairs',
        key: `steep ${stairs.id} ${Math.round(tread * 100)}`,
        item: stairs,
        message: `${label(stairs)}: treads of ${Math.round(tread * 100)} cm, steep as a ladder: ${fix}`,
      },
    ]
  })
}
