/**
 * Rooms in one step: a new one beside another, one divided in two, two made one. Like `moveWall` they give a list of ops
 * as `edit` takes them: ordinary walls, rooms, doors and roofs, each of which can be changed by itself afterwards.
 */
import { type Op, OPENING_DEFAULTS, slug } from './edit.js'
import { entries, find } from './find.js'
import {
  dedupeOutline,
  floorElevation,
  groundFloor,
  pointInPolygon,
  roomAt,
  SIDE_VECTOR,
  wallDirection,
  wallLength,
} from './plan.js'
import { roofAt } from './roof.js'
import type { Floor, House, Opening, P2, Rect, Room, Side, Wall } from './schema.js'
import { obstaclesOf } from './ways.js'
import { stairOpenings } from './place.js'
import { along, cross, distance, dot, go, JOINT, minus, straight, tidy } from './walls.js'

type Fields = Record<string, unknown>

export interface RoomChange {
  ops: Op[]
  /** What one may not expect, and what to do about it. */
  notes: string[]
  /** The new room, or the one that is left. */
  id: string
}

/** `true`: one where there is room for it; its type, or its fields. */
export type DoorWish = boolean | Opening['type'] | Fields

/** Beside these all fields of a room can be given: name, id, floor, walls, from. */
export interface NewRoom extends Fields {
  /** The id of a room. */
  beside: string
  side: Side
  /** From west to east and from south to north, up to the middle of its walls; or only how far it goes out. */
  size?: P2 | number
  /** Metres from the southern or western end of that side to where it begins. */
  at?: number
  door?: DoorWish
  /** A flat one is put on where nothing is over it. */
  roof?: boolean
}
export interface Division extends Fields {
  /** Where the new room is, */
  side: Side
  /** and how far it reaches from there, up to the middle of the new wall; half without it. */
  size?: number
  door?: DoorWish
}

/** No room is narrower, from the middle of one wall to that of the next. */
const LEAST = 0.8
/** As a room outside where nothing is said. */
const USUAL = 4
/** An outline runs so near to the middle of its wall, or along its face. */
const NEAR = 0.08
/** Between a door and the next wall, or the next opening. */
const FRAME = 0.08
/** From the end of the stretch: half a wall and the frame. */
const CORNER = 0.23
/** No new wall stands nearer to another one that runs the same way. */
const BESIDE = 0.2
/** So much stays free before a door. */
const BEFORE = 0.75
/** A wider opening that names no type is a passage. */
const WIDEST = 1.4
/** Steps in which another size is looked for. */
const STEP = 0.1
const FLAT = { overhang: 0.1, thickness: 0.2 }

const round = (n: number) => Math.round(n * 100) / 100 + 0
const quoted = (ids: string[]) => ids.map((id) => `"${id}"`).join(', ')

function roomOf(house: House, id: unknown, what: string): { floor: Floor; room: Room } {
  const found = find(house, String(id), 'room')
  if (found?.kind === 'room') return { floor: found.floor, room: found.item }
  const all = house.floors.flatMap(({ rooms }) => rooms.map((one) => one.id))
  throw new Error(`${what}: there is no room "${String(id)}"; there are ${quoted(all)}`)
}

function sideIn(side: unknown, what: string): P2 {
  if (typeof side !== 'string' || !Object.hasOwn(SIDE_VECTOR, side))
    throw new Error(`${what}: side is "north", "east", "south" or "west", not ${JSON.stringify(side)}`)
  return SIDE_VECTOR[side as Side]
}

/** Ids nothing has yet. */
class Ids {
  readonly #taken: Set<string>
  constructor(house: House) {
    this.#taken = new Set(entries(house).map(({ id }) => id))
  }

  /** This one, or with a number. */
  take(id: string): string {
    let free = id
    for (let i = 2; this.#taken.has(free); i++) free = `${id}-${i}`
    this.#taken.add(free)
    return free
  }
}

/** What a new room is called: what is given, else after its furniture or the room it comes from. */
const namedAs = ({ id, name, from }: Fields, else_: string, ids: Ids): string =>
  typeof id === 'string'
    ? id
    : ids.take(
        slug(typeof name === 'string' ? name : typeof from === 'string' ? from.replace(/\..*$/, '') : '') || else_,
      )

const widthOf = ({ width, type }: Fields): number =>
  typeof width === 'number' ? width : (OPENING_DEFAULTS[type as Opening['type']]?.width ?? 0.9)

function doorOf(wish: DoorWish | undefined, id: string): (Fields & { type: string }) | undefined {
  if (wish === false) return undefined
  const given: Fields = typeof wish === 'string' ? { type: wish } : typeof wish === 'object' && wish ? wish : {}
  return { id, type: Number(given.width) > WIDEST ? 'passage' : 'door', ...given }
}

/** Puts it where there is a place, or says where it could be when the place that was asked for is beside the room. */
function placeDoor(door: Fields, house: House, floor: Floor, shared: Shared, what: string): void {
  const half = widthOf(door) / 2
  if (door.at === undefined) {
    door.at = placeFor(half * 2, house, floor, shared)
    if (door.at === undefined) throw new Error(`${what}: there is no place for a door in ${shared.wall.id}: ${what === 'split' ? '' : 'make the room larger, or '}say door: false`) // prettier-ignore
  } else if (typeof door.at === 'number' && (door.at - half < shared.start || door.at + half > shared.end))
    throw new Error(
      `${what}: a door at ${door.at} in ${shared.wall.id} is not between the two rooms: at ${round(shared.start + half)} to ${round(shared.end - half)}, or leave at out`,
    )
}

/** Floor and walls of a new room: as in one like it, another bath for example, else as in the room beside it. */
function surfacesFor(house: House, { from }: Fields, beside: Room): Pick<Room, 'floor' | 'walls'> {
  const kind = typeof from === 'string' ? slug(from.replace(/\..*$/, '')) : undefined
  const all = house.floors.flatMap(({ rooms }) => rooms).filter(({ open }) => !open)
  const alike = kind && (all.find((one) => one.from === from) ?? all.find(({ id }) => id === kind))
  const { floor, walls } = alike || beside
  return { floor, walls }
}

// ---------------------------------------------------------------- one becomes two

/** Divides a room by a wall across it. */
export function splitRoom(house: House, given: string, options: Division): RoomChange {
  const { side, size, door, ...fields } = options ?? {}
  const { floor, room } = roomOf(house, given, 'split')
  const dir = sideIn(side, 'split')
  if (room.open) throw new Error(`split: "${room.id}" is open, no wall goes through it: give each part an outline`)
  const outline = dedupeOutline(room.outline)
  const far = Math.max(...outline.map((p) => dot(p, dir)))
  const wide = far - Math.min(...outline.map((p) => dot(p, dir)))
  if (size !== undefined && !(typeof size === 'number' && Number.isFinite(size)))
    throw new Error('split: size is a number, metres from that side to the new wall')
  const most = round(wide - LEAST)
  if (most < LEAST) throw new Error(`split: "${room.id}" is only ${round(wide)} m from there to the other side`)
  const asked = size ?? wide / 2
  if (asked < LEAST - 1e-6 || asked > most + 1e-6)
    throw new Error(`split: size must be ${LEAST} to ${most} m, "${room.id}" is ${round(wide)} m that way`)
  const ids = new Ids(house)
  const id = namedAs(fields, room.id, ids)
  const wall = ids.take(`${room.id}-${id}`)
  const opening = doorOf(door, ids.take(`${id}-door`))
  const wells = stairOpenings(house, house.floors.indexOf(floor))
  const isShort = ({ from, to }: { from: P2; to: P2 }) =>
    opening !== undefined && Math.hypot(...minus(to, from)) < widthOf(opening) + 2 * CORNER
  /** Along a side of the room that is as good as there: no wall right beside another one. */
  const snapped = (size: number) =>
    size - (outline.map((p) => size - (far - dot(p, dir))).find((off) => Math.abs(off) < BESIDE) ?? 0)
  /** Openings in which the new wall would end, and the stairs that come up where it would stand. */
  const inTheWay = (at: number): string[] | undefined => {
    const cut = cutAt(outline, dir, far - at)
    if (!cut) return undefined
    if (wells.some((well) => crosses(well, cut.from, cut.to))) return ['the opening of the stairs']
    return floor.walls.flatMap((wall) =>
      wall.openings
        .filter((one) =>
          [cut.from, cut.to].some(
            (p) =>
              distance(p, wall) < wall.thickness / 2 + NEAR &&
              Math.abs(dot(minus(p, wall.from), wallDirection(wall)) - one.at) < one.width / 2 + JOINT + 0.06,
          ),
        )
        .map(({ id }) => id),
    )
  }
  const wanted = snapped(asked)
  const blocked = inTheWay(wanted)
  let at = wanted
  if (!blocked || blocked.length) {
    const fits = [-1, 1].flatMap((way) => {
      for (let other = wanted + way * STEP; other >= LEAST && other <= most; other += way * STEP)
        if (inTheWay(other)?.length === 0 && !isShort(cutAt(outline, dir, far - other)!)) return [round(other)]
      return []
    })
    const nearest = fits.toSorted((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0]
    // Nobody said where: beside the window will do.
    if (size === undefined && nearest !== undefined) at = nearest
    else
      throw new Error(
        `split: ${blocked ? `the new wall would end in ${blocked.join(' and ')}` : `a wall there would cut "${room.id}" into more than two`}${fits.length ? `; size ${fits.join(' or ')} fits` : ''}`,
      )
  }
  const { from, to, beyond, rest } = cutAt(outline, dir, far - at)!
  if (opening) {
    const shared = { wall: { id: wall, from, to }, start: 0, end: Math.hypot(...minus(to, from)), openings: [] }
    placeDoor(opening, house, floor, shared, 'split')
  }
  return {
    id,
    notes: [],
    ops: [
      { op: 'set', id: room.id, item: { outline: rest } },
      { op: 'add', to: floor.id, item: { kind: 'wall', id: wall, from, to, exterior: false } },
      { op: 'add', to: floor.id, item: { kind: 'room', ...surfacesFor(house, fields, room), ...fields, id, outline: beyond } }, // prettier-ignore
      ...(opening ? [{ op: 'add' as const, to: wall, item: opening }] : []),
    ],
  }
}

/** An outline cut by a line across a direction, so many metres along it; undefined when there are not just two parts. */
function cutAt(outline: P2[], dir: P2, at: number): { from: P2; to: P2; beyond: P2[]; rest: P2[] } | undefined {
  const [beyond, rest, ends]: [P2[], P2[], P2[]] = [[], [], []]
  for (const [i, p] of outline.entries()) {
    const q = outline[(i + 1) % outline.length]!
    const [a, b] = [dot(p, dir) - at, dot(q, dir) - at]
    ;(a > 0 ? beyond : rest).push(p)
    if (a > 0 === b > 0) continue
    const meet = tidy([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)])
    ends.push(meet)
    beyond.push(meet)
    rest.push(meet)
  }
  if (ends.length !== 2) return undefined
  const [one, other] = [beyond, rest].map(withoutSpikes) as [P2[], P2[]]
  if (one.length < 3 || other.length < 3) return undefined
  // Where the line runs along a side of the room for a while there is a wall already: only what both parts share is new.
  const across: P2 = [-dir[1], dir[0]]
  const shared = together(one, other)
    .shared.map((line) => line.toSorted((p, q) => dot(p, across) - dot(q, across)))
    .toSorted(([p], [q]) => dot(p!, across) - dot(q!, across))
  if (!shared.length || shared.some(([p], i) => i > 0 && Math.hypot(...minus(p!, shared[i - 1]![1]!)) > NEAR))
    return undefined
  return { from: shared[0]![0]!, to: shared.at(-1)![1]!, beyond: one, rest: other }
}

/** An outline without points on straight edges and without edges that go back on themselves. */
function withoutSpikes(outline: P2[]): P2[] {
  const points = straight(dedupeOutline(outline))
  for (let i = 0; i < points.length && points.length > 2; i++) {
    const [a, p, b] = [points.at(i - 1)!, points[i]!, points[(i + 1) % points.length]!]
    const [u, v] = [minus(p, a), minus(b, p)]
    if (Math.abs(cross(u, v)) > 1e-3 * Math.hypot(...u) * Math.hypot(...v)) continue
    points.splice(i, 1)
    i = -1
  }
  return dedupeOutline(points)
}

/** Whether a line runs through a convex outline, not only along its edge. */
function crosses(outline: P2[], from: P2, to: P2): boolean {
  const dir = go([0, 0], minus(to, from), 1 / Math.hypot(...minus(to, from)))
  const [sides, places] = [outline.map((p) => cross(dir, minus(p, from))), outline.map((p) => dot(minus(p, from), dir))]
  return (
    Math.min(...sides) < -JOINT &&
    Math.max(...sides) > JOINT &&
    Math.max(...places) > JOINT &&
    Math.min(...places) < Math.hypot(...minus(to, from)) - JOINT
  )
}

// ---------------------------------------------------------------- two become one

/** Takes the walls between two rooms away. The first one stays, with its name and surfaces, and gets the place of both. */
export function joinRooms(house: House, first: string, second: string, fields: Fields = {}): RoomChange {
  const [{ floor, room }, { floor: there, room: other }] = [roomOf(house, first, 'join'), roomOf(house, second, 'join')]
  if (room === other) throw new Error('join: name two rooms, join("kitchen", "dining")')
  if (floor !== there) throw new Error(`join: "${room.id}" and "${other.id}" are on different storeys`)
  if (!!room.open !== !!other.open) throw new Error('join: one of them is open: remove the wall between them instead')
  const both = together(room.outline, other.outline)
  if (!both.shared.length) {
    const near = floor.rooms.filter((one) => one !== room && together(room.outline, one.outline).shared.length)
    throw new Error(
      `join: "${other.id}" isn't beside "${room.id}"${near.length ? `; beside it are ${quoted(near.map(({ id }) => id))}` : ''}`,
    )
  }
  if (!both.outline)
    throw new Error(`join: "${room.id}" and "${other.id}" would lie around another room, and an outline has no holes`)
  const ids = new Ids(house)
  const [ops, notes, gone]: [Op[], string[], string[]] = [[], [], []]
  for (const wall of floor.walls) {
    const parts = stretchesOf(wall, both.shared)
    if (!parts.length) continue
    const dir = wallDirection(wall)
    const isIn = (one: Opening) => parts.some(({ start, end }) => one.at > start && one.at < end)
    const left = leftOf(parts, wallLength(wall))
    gone.push(...wall.openings.filter(isIn).map(({ id }) => id))
    if (cabled(house, floor, wall, parts)) notes.push(`cables or pipes ran in ${wall.id}: they need another way`)
    const [stays, ...more] = left
    if (!stays) {
      ops.push({ op: 'remove', id: wall.id })
      continue
    }
    const at = (metres: number) => tidy(go(wall.from, dir, metres))
    const inside = ({ start, end }: Stretch) =>
      wall.openings.filter((one) => one.at > start && one.at < end && !isIn(one))
    for (const part of left)
      for (const one of inside(part))
        if (one.at - one.width / 2 < part.start - 1e-6 || one.at + one.width / 2 > part.end + 1e-6)
          throw new Error(`join: ${one.id} reaches into the part of ${wall.id} that goes: move or remove it first`)
    for (const one of wall.openings) if (isIn(one)) ops.push({ op: 'remove', id: one.id })
    for (const part of more) {
      const id = ids.take(`${wall.id}-2`)
      const { openings: _, ...rest } = wall
      ops.push({ op: 'add', to: floor.id, item: { ...rest, kind: 'wall', id, from: at(part.start), to: at(part.end) } })
      for (const one of inside(part))
        ops.push({ op: 'remove', id: one.id }, { op: 'add', to: id, item: { ...one, at: round4(one.at - part.start) } })
    }
    if (stays.start)
      for (const one of inside(stays)) ops.push({ op: 'set', id: one.id, item: { at: round4(one.at - stays.start) } })
    ops.push({ op: 'set', id: wall.id, item: { from: at(stays.start), to: at(stays.end) } })
  }
  if (gone.length) notes.push(`gone with the wall: ${gone.join(', ')}`)
  return {
    id: room.id,
    notes,
    ops: [
      { op: 'remove', id: other.id },
      { op: 'set', id: room.id, item: { ...fields, outline: both.outline } },
      ...ops,
    ],
  }
}
const round4 = (n: number) => Math.round(n * 1e4) / 1e4

interface Stretch {
  start: number
  end: number
}
type Line = [from: P2, to: P2]

/** Where these lines lie along a wall, in metres from its first point. */
function stretchesOf(wall: Wall, lines: Line[]): Stretch[] {
  const dir = wallDirection(wall)
  const length = wallLength(wall)
  return lines
    .flatMap(([from, to]) => {
      if (Math.hypot(...minus(to, from)) < 1e-6 || !along(wall, from, to, wall.thickness / 2 + NEAR)) return []
      const ends = [from, to].map((p) => dot(minus(p, wall.from), dir))
      return [{ start: Math.max(0, Math.min(...ends)), end: Math.min(length, Math.max(...ends)) }]
    })
    .sort((a, b) => a.start - b.start)
    .reduce<Stretch[]>((all, one) => {
      const last = all.at(-1)
      if (last && one.start - last.end < 0.1) last.end = Math.max(last.end, one.end)
      else all.push({ ...one })
      return all
    }, [])
}

/** What is left of a length without these; nothing so short that it is only the corner. */
function leftOf(parts: Stretch[], length: number): Stretch[] {
  const cuts = [{ start: 0, end: 0 }, ...parts, { start: length, end: length }]
  return cuts
    .slice(1)
    .map(({ start }, i) => ({ start: cuts[i]!.end, end: start }))
    .filter(({ start, end }) => end - start > 0.2)
}

const cabled = (house: House, floor: Floor, wall: Wall, parts: Stretch[]): boolean =>
  (house.lines ?? []).some(
    ({ floor: on, path }) =>
      on === floor.id &&
      path.slice(1).some((p, i) => {
        const ends: P2[] = [[path[i]![0], path[i]![1]], [p[0], p[1]]] // prettier-ignore
        const places = ends.map((q) => dot(minus(q, wall.from), wallDirection(wall)))
        const [low, high] = [Math.min(...places), Math.max(...places)]
        return (
          ends.every((q) => Math.abs(cross(minus(q, wall.from), wallDirection(wall))) < wall.thickness / 2 + JOINT) &&
          parts.some(({ start, end }) => high > start && low < end)
        )
      }),
  )

/** The outline of both, and the lines on which they met. No outline when it would have a hole. */
function together(one: P2[], other: P2[]): { outline: P2[] | undefined; shared: Line[] } {
  const a = dedupeOutline(one)
  const isAt = (p: P2, q: P2) => Math.hypot(...minus(p, q)) < NEAR
  /** The nearest point of the first outline, when it is that near. */
  const onto = (p: P2): P2 => {
    const corner = a.find((q) => isAt(p, q))
    if (corner) return corner
    for (const [i, from] of a.entries()) {
      const foot = footOn(p, from, a[(i + 1) % a.length]!)
      if (foot && isAt(foot, p)) return tidy(foot)
    }
    return p
  }
  const b = dedupeOutline(other.map(onto))
  /** Each edge in parts, from one corner on it to the next. */
  const cut = (outline: P2[], corners: P2[]): Line[] =>
    outline.flatMap((from, i) => {
      const to = outline[(i + 1) % outline.length]!
      const on = corners
        .filter((p) => !isAt(p, from) && !isAt(p, to))
        .filter((p) => {
          const foot = footOn(p, from, to)
          return foot && isAt(foot, p)
        })
        .sort((p, q) => Math.hypot(...minus(p, from)) - Math.hypot(...minus(q, from)))
      const points = [from, ...on, to]
      return points.slice(1).map((p, k): Line => [points[k]!, p])
    })
  const [mine, theirs] = [cut(a, b), cut(b, a)]
  const isBack = ([p, q]: Line, [r, s]: Line) => isAt(p, s) && isAt(q, r)
  const shared = mine.filter((line) => theirs.some((back) => isBack(line, back)))
  const left = [
    ...mine.filter((line) => !shared.includes(line)),
    ...theirs.filter((line) => !shared.some((s) => isBack(s, line))),
  ]
  const ring: P2[] = []
  let line = left.shift()
  while (line) {
    ring.push(line[0])
    const [, to] = line
    const next = left.findIndex(([from]) => isAt(from, to))
    if (next < 0) return { shared, outline: left.length || !isAt(to, ring[0]!) ? undefined : straight(ring).map(tidy) }
    ;[line] = left.splice(next, 1)
  }
  return { shared, outline: undefined }
}

/** The point of a line nearest to this one; undefined beyond its ends. */
function footOn(p: P2, from: P2, to: P2): P2 | undefined {
  const d = minus(to, from)
  const t = dot(minus(p, from), d) / (dot(d, d) || 1)
  return t > 0 && t < 1 ? go(from, d, t) : undefined
}

// ---------------------------------------------------------------- one more

/** A room beside another one: it shares the wall that is there, and gets those that are missing, a door and a roof. */
export function addRoom(house: House, options: NewRoom): RoomChange {
  const { beside, side, size, at = 0, door, roof, ...fields } = options ?? {}
  const { floor, room } = roomOf(house, beside, 'addRoom')
  const dir = sideIn(side, 'addRoom')
  const isAcross = dir[0] !== 0
  const outline = dedupeOutline(room.outline)
  const edges = outline
    .map((from, i): Line => [from, outline[(i + 1) % outline.length]!])
    .filter(([from, to]) => {
      const d = minus(to, from)
      // Slanted by a few centimetres it would leave a gap.
      return cross(dir, d) / Math.hypot(...d) > 0.99995
    })
    .sort(([a], [b]) => dot(b, dir) - dot(a, dir))
  const [edge] = edges
  if (!edge) throw new Error(`addRoom: "${room.id}" has no straight side to the ${side}`)
  const [low, high] = [0, 1].map((i) => edge[i]![isAcross ? 1 : 0]).sort((a, b) => a - b) as [number, number]
  const sharing = floor.walls.find((wall) => along(wall, ...edge, wall.thickness / 2 + NEAR))
  const line = dot(sharing ? sharing.from : edge[0], dir)
  const { out, wide } = sizeOf(size, isAcross, high - low)
  if (typeof at !== 'number' || !Number.isFinite(at))
    throw new Error('addRoom: at is how many metres from the southern or western end of that side it begins')
  const start = low + at
  if (start > high - LEAST || start + wide < low + LEAST)
    throw new Error(`addRoom: at ${round(at)} it isn't beside "${room.id}", that side is ${round(high - low)} m long`)
  const rectFor = (far: number, long: number): Rect => {
    const [near, end] = [line, line + far].map((n) => n * (dir[0] + dir[1])).sort((a, b) => a - b) as [number, number]
    return (isAcross ? [near, start, end, start + long] : [start, near, start + long, end]).map(
      (n) => Math.round(n * 1e4) / 1e4 + 0,
    ) as Rect
  }
  const thick = floor.walls.find(({ exterior }) => exterior)?.thickness ?? 0.3
  const why = (rect: Rect) => takenBy(house, floor, rect, thick) ?? endsIn(floor, rect, thick)
  const rect = rectFor(out, wide)
  const wrong = why(rect)
  if (wrong) {
    const fits = largest((far) => !why(rectFor(far, wide)), out)
    const long = fits ? undefined : largest((metres) => !why(rectFor(out, metres)), wide)
    const said = (far: number, metres: number) => (isAcross ? [far, metres] : [metres, far]).map(round).join(', ')
    const other = fits ? said(fits, wide) : long ? said(out, long) : undefined
    throw new Error(`addRoom: ${wrong}${other ? `; size: [${other}] fits` : ''}`)
  }

  const ids = new Ids(house)
  const id = namedAs(fields, 'room', ids)
  const [w, s, e, n] = rect
  const corners: P2[] = [[w, s], [e, s], [e, n], [w, n]] // prettier-ignore
  const sides = corners.map((from, i): Line => [from, corners[(i + 1) % 4]!])
  const [ops, notes]: [Op[], string[]] = [[], []]
  /** Where the door goes. */
  let shared: Shared | undefined
  for (const [from, to] of sides) {
    const length = Math.hypot(...minus(to, from))
    const way = go([0, 0], minus(to, from), 1 / length)
    const isShared = Math.abs(dot(from, dir) - line) < 1e-3 && Math.abs(dot(to, dir) - line) < 1e-3
    const covered = floor.walls.flatMap((wall) => {
      const stretch = along(wall, from, to, NEAR)
      if (!stretch) return []
      const mine = stretchesOf(wall, [[from, to]])[0]
      if (!mine) return []
      const windows: Opening[] = []
      for (const one of wall.openings.filter(({ type }) => type === 'window')) {
        const at = besideOf(one, mine, wall, thick / 2)
        if (at === one.at) continue
        if (at === undefined) {
          windows.push(one)
          ops.push({ op: 'remove', id: one.id })
        } else {
          notes.push(`${one.id} moved ${round(Math.abs(at - one.at))} m aside: the new wall would have ended in it`)
          ops.push({ op: 'set', id: one.id, item: { at } })
        }
      }
      if (windows.length)
        notes.push(`${windows.map((one) => one.id).join(', ')} looked out where the room is now: gone`)
      if (isShared) {
        const [a, b] = [low, high].map((t) => dot(minus(isAcross ? [line * dir[0], t] : [t, line * dir[1]], wall.from), wallDirection(wall))) // prettier-ignore
        const [first, last] = [Math.max(mine.start, Math.min(a!, b!)), Math.min(mine.end, Math.max(a!, b!))]
        if (last - first > (shared ? shared.end - shared.start : 0.3))
          shared = { wall, openings: wall.openings.filter((one) => !windows.includes(one)), start: first, end: last }
      }
      return [stretch]
    })
    for (const { start: a, end: b } of leftOf(
      covered.sort((p, q) => p.start - q.start),
      length,
    )) {
      const wall = ids.take(`${id}-${sideName(way)}`)
      const [p, q] = [tidy(go(from, way, a)), tidy(go(from, way, b))]
      ops.push({ op: 'add', to: floor.id, item: { kind: 'wall', id: wall, from: p, to: q, exterior: true } })
      if (isShared && !shared) shared = { wall: { id: wall, from: p, to: q }, openings: [], start: 0, end: b - a }
    }
  }
  const like = room.open ? (floor.rooms.find((one) => !one.open) ?? room) : room
  ops.push({ op: 'add', to: floor.id, item: { kind: 'room', ...surfacesFor(house, fields, like), ...fields, id, outline: corners } }) // prettier-ignore

  const wish = doorOf(door, ids.take(`${id}-door`))
  if (shared) {
    const { wall, start: first, end: last, openings } = shared
    const there = openings.filter((one) => one.at > first && one.at < last)
    if (there.length) notes.push(`${there.map((one) => one.id).join(', ')} leads into it`)
    if (wish && (door !== undefined || !there.length)) {
      placeDoor(wish, house, floor, shared, 'addRoom')
      ops.push({ op: 'add', to: wall.id, item: wish })
    }
  }

  const i = house.floors.indexOf(floor)
  const middle: P2 = [(w + e) / 2, (s + n) / 2]
  const top = floorElevation(house, floor.id) + floor.height
  if (fields.open !== true) notes.push(`"${id}" has no window yet`)
  if (roof !== false && fields.open !== true) {
    const free = uncovered(house, i, rect, top)
    if (free === 'parts')
      notes.push(`only a part of "${id}" lies under another storey or roof: add a roof over the rest`)
    else if (free) {
      const half = thick / 2
      const flat = house.roofs.find((one) => one.type === 'flat')
      // Over the walls of the room, up to the face of what is there: the house beside it, the storey over a part of it.
      const outer = free.map((n, edge) => {
        const out = edge < 2 ? -1 : 1
        const isAtHouse = sharing && Math.abs(n * Math.abs(dir[edge % 2]!) - line * dir[edge % 2]!) < 1e-3 && dir[edge % 2] === -out // prettier-ignore
        const beside = isAtHouse ? sharing.thickness / 2 : half
        return round4(n + (isAtHouse || Math.abs(n - rect[edge]!) > 1e-3 ? -out * beside : out * half))
      }) as Rect
      ops.push({
        op: 'add',
        to: 'roofs',
        item: {
          id: ids.take(`${id}-roof`),
          type: 'flat',
          rect: outer,
          eaves: round4(top),
          pitch: 0,
          ...FLAT,
          surface: flat?.surface ?? 'gravel',
        },
      })
    }
  }
  const below = house.floors[i - 1]
  if (below && floor !== groundFloor(house) && !roomAt(below, middle))
    notes.push(`nothing is under "${id}" on "${below.id}"`)
  if (floor === groundFloor(house)) {
    const garden = house.objects.filter((one) => one.floor === undefined && pointInPolygon(one.position, corners))
    if (garden.length)
      notes.push(`${garden.map((one) => one.id).join(', ')} stood where the room is now: move or remove`)
  }
  return { ops, notes, id }
}

/**
 * Where a window is once a room lies along this stretch of its wall: where it was, or a little further when one of the
 * new walls would end in it. Undefined when it looks into the room, or has no space beside it.
 */
function besideOf(one: Opening, { start, end }: Stretch, wall: Wall, half: number): number | undefined {
  const reach = one.width / 2 + half + FRAME
  if (one.at <= start - reach || one.at >= end + reach) return one.at
  if (one.at > start && one.at < end) return undefined
  const isBefore = one.at <= start
  const at = round(isBefore ? Math.floor((start - reach) * 100) / 100 : Math.ceil((end + reach) * 100) / 100)
  const isFree =
    at - one.width / 2 > CORNER &&
    at + one.width / 2 < wallLength(wall) - CORNER &&
    wall.openings.every((other) => {
      // Not over another one either, on the way there.
      const isBeyond = isBefore ? other.at < one.at : other.at > one.at
      return other === one || !isBeyond || Math.abs(other.at - at) >= (other.width + one.width) / 2 + FRAME
    })
  return isFree ? at : undefined
}

/**
 * The part of a new room that has nothing over it: a rectangle, nothing, or 'parts' when it is no rectangle. Between the
 * lines on which storeys and roofs above begin and end, all is alike.
 */
function uncovered(house: House, index: number, rect: Rect, top: number): Rect | 'parts' | undefined {
  const [w, s, e, n] = rect
  const above = house.floors.slice(index + 1)
  const points = [
    ...above.flatMap(({ rooms }) => rooms.flatMap(({ outline }) => outline)),
    ...house.roofs.flatMap(({ rect: [a, b, c, d] }): P2[] => [[a, b], [c, d]]), // prettier-ignore
  ]
  const cuts = [0, 1].map((axis) => {
    const [low, high] = axis ? [s, n] : [w, e]
    // Something that overlaps only by a wall covers nothing.
    const inside = points.map((p) => p[axis]!).filter((v) => v > low + 0.35 && v < high - 0.35)
    return [low, ...new Set(inside.toSorted((a, b) => a - b)), high]
  }) as [number[], number[]]
  const cells: Rect[] = []
  let all = 0
  for (const [i, x] of cuts[0].slice(1).entries())
    for (const [j, y] of cuts[1].slice(1).entries()) {
      const cell: Rect = [cuts[0][i]!, cuts[1][j]!, x, y]
      const middle: P2 = [(cell[0] + cell[2]) / 2, (cell[1] + cell[3]) / 2]
      if (above.some((one) => roomAt(one, middle)) || (roofAt(house, ...middle) ?? 0) > top - 0.3) continue
      cells.push(cell)
      all += (cell[2] - cell[0]) * (cell[3] - cell[1])
    }
  if (!cells.length) return undefined
  const [a, b, c, d] = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...cells.map((cell) => cell[k]!))) as Rect
  return Math.abs((c - a) * (d - b) - all) < 1e-3 ? [a, b, c, d] : 'parts'
}

function sizeOf(size: unknown, isAcross: boolean, long: number): { out: number; wide: number } {
  const isFine = (n: unknown): n is number => typeof n === 'number' && n >= LEAST && n <= 100
  const given = Array.isArray(size) ? (isAcross ? size : size.toReversed()) : [size ?? USUAL, long]
  const [out, wide] = given as unknown[]
  if (given.length !== 2 || !isFine(out) || !isFine(wide))
    throw new Error(
      `addRoom: size is [west to east, south to north] in metres, at least ${LEAST}, or only how far out it goes`,
    )
  return { out, wide }
}

/** The side of the room on which a wall lies that runs around it against the clock. */
const sideName = ([dx, dy]: P2): Side => (Math.abs(dx) > 0.5 ? (dx > 0 ? 'south' : 'north') : dy > 0 ? 'east' : 'west')

/** The largest below this that fits, in steps. */
function largest(fits: (metres: number) => boolean, below: number): number | undefined {
  for (let metres = Math.ceil(below / STEP - 1) * STEP; metres >= 1; metres -= STEP)
    if (fits(metres)) return round(metres)
  return undefined
}

/** Why no room can be there. */
function takenBy(house: House, floor: Floor, rect: Rect, thick: number): string | undefined {
  const [w, s, e, n] = rect
  const [pw, ps, pe, pn] = house.scene.plot
  const half = thick / 2 - 1e-6
  if (!house.building && (w - half < pw || s - half < ps || e + half > pe || n + half > pn))
    return `the plot ends there, it goes from [${pw}, ${ps}] to [${pe}, ${pn}]`
  const met = new Set<string>()
  const count = (long: number) => Math.max(2, Math.ceil(long / 0.2))
  const [across, up] = [count(e - w), count(n - s)]
  for (let i = 0; i < across; i++)
    for (let j = 0; j < up; j++) {
      const inset = (from: number, to: number, share: number) => from + 0.1 + (to - from - 0.2) * share
      const there = roomAt(floor, [inset(w, e, i / (across - 1)), inset(s, n, j / (up - 1))])
      if (there) met.add(there.id)
    }
  return met.size ? `${quoted([...met])} is there already` : undefined
}

/** Which door a wall of the new room would end in; windows move aside, a door is where it is for a reason. */
function endsIn(floor: Floor, [w, s, e, n]: Rect, thick: number): string | undefined {
  const corners: P2[] = [[w, s], [e, s], [e, n], [w, n]] // prettier-ignore
  const sides = corners.map((from, i): Line => [from, corners[(i + 1) % 4]!])
  for (const wall of floor.walls)
    for (const { start, end } of sides.flatMap((side) => stretchesOf(wall, [side])))
      for (const one of wall.openings)
        if (
          one.type !== 'window' &&
          // At its own end the wall meets another one already.
          [start, end]
            .filter((at) => at > CORNER && at < wallLength(wall) - CORNER)
            .some((at) => Math.abs(one.at - at) < (one.width + thick) / 2)
        )
          return `a wall of it would end in ${one.id}`
  return undefined
}

interface Shared extends Stretch {
  wall: Pick<Wall, 'id' | 'from' | 'to'>
  openings: Opening[]
}

/** Where a door may be in a stretch of a wall: before no things if there is such a place, and as near to the middle as possible. */
function placeFor(
  width: number,
  house: House,
  floor: Floor,
  { wall, start, end, openings }: Shared,
): number | undefined {
  const dir = wallDirection(wall as Wall)
  const on = (p: P2) => dot(minus(p, wall.from), dir)
  const met = floor.walls
    .filter((other) => other.id !== wall.id && Math.abs(cross(wallDirection(other), dir)) > 0.1)
    .flatMap((other) => [other.from, other.to].map((p) => ({ p, half: other.thickness / 2 })))
    .filter(({ p }) => Math.abs(cross(minus(p, wall.from), dir)) < 0.2)
    .map(({ p, half }) => ({ at: on(p), half }))
  const taken = [...met, ...openings.map((one) => ({ at: one.at, half: one.width / 2 }))]
  const [from, to] = [start + CORNER + width / 2, end - CORNER - width / 2]
  if (to < from) return undefined
  const middle = (start + end) / 2
  const all = Array.from({ length: Math.floor((to - from) / 0.05) + 1 }, (_, i) => from + i * 0.05)
  const places = [middle, ...all]
    .filter((at) => taken.every((one) => Math.abs(one.at - at) >= one.half + width / 2 + FRAME))
    .toSorted((a, b) => Math.abs(a - middle) - Math.abs(b - middle))
  const things = house.objects
    .filter((one) => one.floor === floor.id)
    .flatMap((one) => obstaclesOf(house, one))
    .map(({ outline }) => ({ along: outline.map(on), off: outline.map((p) => cross(dir, minus(p, wall.from))) }))
    .filter(({ off }) => Math.min(...off) < BEFORE && Math.max(...off) > -BEFORE)
  const isFree = (at: number) =>
    things.every(({ along: a }) => Math.min(...a) > at + width / 2 || Math.max(...a) < at - width / 2)
  const place = places.find(isFree) ?? places[0]
  return place === undefined ? undefined : round(place)
}
