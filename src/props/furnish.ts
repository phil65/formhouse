/** Furnishes a room or places a furniture suite using one shared placement engine. */
import { chance, type OptionValues, valuesOf } from 'madmanscript/options'
import type { Column } from '../house/filled.js'
import { objectSize } from '../house/catalog.js'
import { entries, find, unknownId } from '../house/find.js'
import { BY_ITSELF, overlaid, readLook, rolled, type Rolled, withKind } from '../house/look.js'
import {
  checkPlace,
  depthAt,
  type Face,
  faceIn,
  faceOff,
  faceT,
  findPlace,
  footprint,
  holes,
  type Judge,
  liftOf,
  openingRooms,
  type Place,
  PLACE_FIELDS,
  PlaceError,
  type Places,
  roomFaces,
} from '../house/place.js'
import { bounds, clearArea, clearOutline, innerPoint, pointInPolygon, roomAt, wallPoint } from '../house/plan.js'
import { errorsIn, type FindProp, type NamedProp, type PropFault } from '../house/props.js'
import { readStands } from '../house/rests.js'
import { type Furnished, idIn, type Told } from '../house/rooms.js'
import type {
  Floor,
  House,
  HouseObject,
  Look,
  Opening,
  OptionValue,
  P2,
  Rect,
  Room,
  Side,
  Zone as SceneZone,
} from '../house/schema.js'
import { isRecord } from '../house/shapes.js'
import { isStairs } from '../house/stairs.js'
import { leavesDoors, leavesFurniture } from '../house/swing.js'
import { type Access, doorsOf, isInTheWay, Ways } from '../house/ways.js'
import type { OptionSchema, OptionsSchema } from '../sandbox/options.js'
import { colorSettings, namedSurface, optionSchema } from './colors.js'
import { controlsOf } from './controls.js'
import type { PropsOptions, Text } from './fill.js'
import { NoTime, ONE } from './program.js'
import {
  isListedSuite,
  type Listed,
  type ListedSuite,
  type RoomProgram,
  roomProgramOf,
  type RoomWhere,
  type Zone,
} from './room.js'
import { type SuiteProgram, suiteProgramOf, type SuiteRun, type SuiteWhere } from './suite.js'

const cm = (n: number) => Math.round(n * 100) / 100 + 0

// ---------------------------------------------------------------- what a program hears of its room

/** From this length on a part of a room has room for two groups of furniture. */
const LONG = 6
/** Of the longer half: there is where most happens. */
const SHARE = 0.57
/** Smaller than this in one direction no group fits. */
const SHORT = 1.7
/** Along each side of a room with slanting walls. */
const STEPS = 20
/** There a part that has a straight wall this long counts for more than one in the middle of the room: things stand against walls. */
const WALL = 1.8
const WALL_COUNTS = 1.35

/** The largest rectangles in an outline, one after the other. */
function rectsIn(outline: P2[]): Rect[] {
  const isStraight = outline.every((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    return Math.min(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) < 0.02
  })
  const [w, s, e, n] = bounds(outline)
  // Slanting walls: in small steps.
  const steps = (from: number, to: number) =>
    Array.from({ length: STEPS + 1 }, (_, i) => from + ((to - from) * i) / STEPS)
  const sort = (all: number[]) =>
    [...all].sort((a, b) => a - b).filter((one, i, list) => !i || one - list[i - 1]! > 0.05)
  // The long sides that are straight in a room where not all are, whole ones: a wall may have points on its way.
  const isOn = (axis: 0 | 1, ...points: P2[]) => points.every((p) => Math.abs(p[axis] - points[0]![axis]) < 1e-3)
  const corners = outline.filter((p, i) => {
    const [before, after] = [outline.at(i - 1)!, outline[(i + 1) % outline.length]!]
    return !isOn(0, before, p, after) && !isOn(1, before, p, after)
  })
  const sides = isStraight
    ? []
    : corners
        .map((p, i): [P2, P2] => [p, corners[(i + 1) % corners.length]!])
        .filter(([p, q]) => {
          const [dx, dy] = [Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])]
          return Math.min(dx, dy) < 0.02 && Math.max(dx, dy) > WALL
        })
  const linesOf = (axis: 0 | 1, from: number, to: number) => {
    if (isStraight) return sort(outline.map((p) => p[axis]))
    // The lines of the walls stay as they are, and a step close to one of them gives way.
    const own = sort(sides.flat().map((p) => p[axis]))
    const free = steps(from, to).filter((one) => own.every((line) => Math.abs(line - one) > 0.05))
    return [...own, ...free].sort((a, b) => a - b)
  }
  const xs = linesOf(0, w, e)
  const ys = linesOf(1, s, n)
  const isAtWall = (rect: Rect) =>
    sides.some(([p, q]) => {
      const axis = Math.abs(p[0] - q[0]) < 0.02 ? 1 : 0
      const off = p[1 - axis]!
      const shared =
        Math.min(rect[axis + 2]!, Math.max(p[axis], q[axis])) - Math.max(rect[axis]!, Math.min(p[axis], q[axis]))
      return shared > WALL && Math.min(Math.abs(rect[1 - axis]! - off), Math.abs(rect[3 - axis]! - off)) < 0.06
    })
  const inside = xs.slice(1).map((x, i) =>
    ys.slice(1).map((y, j) => {
      const [x0, y0] = [xs[i]!, ys[j]!]
      return [0.02, 0.5, 0.98].every((a) =>
        [0.02, 0.5, 0.98].every((b) => pointInPolygon([x0 + (x - x0) * a, y0 + (y - y0) * b], outline)),
      )
    }),
  )
  const found: Rect[] = []
  for (let count = 0; count < 3; count++) {
    let best: { size: number; at: [number, number, number, number] } | undefined
    for (let i = 0; i < inside.length; i++)
      for (let j = 0; j < ys.length - 1; j++) {
        let top = ys.length - 1
        for (let k = i; k < inside.length && top > j; k++) {
          let l = j
          while (l < top && inside[k]![l]) l++
          top = l
          const size =
            (xs[k + 1]! - xs[i]!) *
            (ys[top]! - ys[j]!) *
            (top > j && isAtWall([xs[i]!, ys[j]!, xs[k + 1]!, ys[top]!]) ? WALL_COUNTS : 1)
          if (top > j && size > (best?.size ?? 0)) best = { size, at: [i, j, k, top] }
        }
      }
    if (!best) break
    const [i, j, k, top] = best.at
    for (let x = i; x <= k; x++) for (let y = j; y < top; y++) inside[x]![y] = false
    const rect: Rect = [xs[i]!, ys[j]!, xs[k + 1]!, ys[top]!]
    if (!found.length || Math.min(rect[2] - rect[0], rect[3] - rect[1]) >= SHORT) found.push(rect)
  }
  // One that is narrower than all of that is a part as it is.
  return found.length ? found : [[w, s, e, n]]
}

/** A long one as two, the larger one where the windows are. */
function halves([w, s, e, n]: Rect, windows: P2[]): Rect[] {
  const [wide, deep] = [e - w, n - s]
  if (Math.max(wide, deep) < LONG) return [[w, s, e, n]]
  const across = wide >= deep
  const at = (p: P2) => (across ? (p[0] - w) / wide : (p[1] - s) / deep)
  const there = windows.filter(([x, y]) => x > w - 0.4 && x < e + 0.4 && y > s - 0.4 && y < n + 0.4)
  const late = there.filter((p) => at(p) > 0.5).length > there.length / 2
  const cut = late ? 1 - SHARE : SHARE
  const parts: Rect[] = across
    ? [
        [w, s, w + wide * cut, n],
        [w + wide * cut, s, e, n],
      ]
    : [
        [w, s, e, s + deep * cut],
        [w, s + deep * cut, e, n],
      ]
  return late ? parts.reverse() : parts
}

function wallsIn(floor: Floor, faces: Face[], rect: Rect): Zone['walls'] {
  const walls = faces.flatMap((face) => {
    const part = faceIn(face, rect)
    if (!part) return []
    const open = holes(floor, face).sort((a, b) => a[0] - b[0])
    const longest = (all: typeof open) => {
      let [free, at] = [0, part.lo]
      for (const [from, to] of all) {
        free = Math.max(free, Math.min(from, part.hi) - at)
        at = Math.max(at, to)
      }
      return cm(Math.max(0, free, part.hi - at))
    }
    const names = (isDoor: boolean) =>
      floor.walls.flatMap((wall) =>
        wall.openings.flatMap((one) => {
          const at = wallPoint(wall, one.at)
          const t = faceT(face, at)
          const isThere = Math.abs(faceOff(face, at)) < 0.06 && t > part.lo && t < part.hi
          return isThere && (one.type !== 'window') === isDoor ? [one.id] : []
        }),
      )
    return [
      {
        side: face.side,
        place: { against: face.side, within: rect.map(cm) as Rect },
        length: cm(part.hi - part.lo),
        free: longest(open),
        low: longest(open.filter(([, , sill]) => sill < 0.8)),
        windows: names(false),
        doors: names(true),
      },
    ]
  })
  return walls.sort((a, b) => b.free - a.free)
}

/** From west to east, or from south to north. */
const ENDS: Record<Side, [Side, Side]> = {
  north: ['west', 'east'],
  south: ['west', 'east'],
  east: ['south', 'north'],
  west: ['south', 'north'],
}
const cornersOf = (walls: Zone['walls']): Place[] =>
  walls.flatMap(({ side, place }) =>
    ENDS[side].flatMap((end, along) => (walls.some((one) => one.side === end) ? [{ ...place, along }] : [])),
  )

/** `house` has the parts of its pieces in it; all of it or `toldOf` a room, what is said is the same. */
export function whereOf(house: House, floor: Floor, room: Room): RoomWhere {
  const faces = roomFaces(floor, room)
  const openings = faces.flatMap((face) =>
    floor.walls.flatMap((wall) =>
      wall.openings.flatMap((one) => {
        const at = wallPoint(wall, one.at)
        const t = faceT(face, at)
        if (Math.abs(faceOff(face, at)) > 0.06 || t < face.lo || t > face.hi) return []
        return [{ ...one, at: at.map(cm) as P2 }]
      }),
    ),
  )
  const windows = openings.filter(({ type }) => type === 'window')
  const parts = rectsIn(clearOutline(floor, room)).flatMap((rect) =>
    halves(
      rect,
      windows.map(({ at }) => at),
    ),
  )
  const area = ([w, s, e, n]: Rect) => (e - w) * (n - s)
  return {
    name: room.name,
    high: floor.height,
    area: cm(clearArea(floor, room)),
    zones: parts
      .sort((a, b) => area(b) - area(a))
      .map((rect) => {
        const walls = wallsIn(floor, faces, rect)
        return {
          rect: rect.map(cm) as Rect,
          size: [cm(rect[2] - rect[0]), cm(rect[3] - rect[1])],
          walls,
          corners: cornersOf(walls),
        }
      }),
    doors: openings.filter(({ type }) => type !== 'window').map(({ id, type, width, at }) => ({ id, type, width, at })),
    windows: windows.map(({ id, type, width, at, sill, height }) => ({ id, type, width, at, sill, height })),
    things: house.objects
      .filter((one) => one.floor === floor.id && pointInPolygon(one.position, room.outline))
      .map((one) => ({
        id: one.id,
        type: one.type,
        ...(one.from !== undefined && { from: one.from }),
        at: one.position,
        size: objectSize(one),
        rotation: one.rotation,
      })),
  }
}

/** Strips `room` and `within`-only wrappers when deciding whether the caller gave a specific anchor place. */
function anchorOf(place: Place | undefined): Place | undefined {
  if (!place) return undefined
  const { room: _, within: __, ...rest } = place
  return Object.keys(rest).length ? { ...rest, ...(place.within && { within: place.within }) } : undefined
}

/** What a suite program hears when placed into a room (or a `within` rectangle inside it). */
function suiteWhereInRoom(floor: Floor, room: Room, place?: Place): SuiteWhere {
  const faces = roomFaces(floor, room)
  const rect = (place?.within ?? bounds(clearOutline(floor, room))).map(cm) as Rect
  const walls = wallsIn(floor, faces, rect)
  const anchor = anchorOf(place)
  return {
    rect,
    size: [cm(rect[2] - rect[0]), cm(rect[3] - rect[1])],
    ...(anchor && { place: anchor }),
    high: floor.height,
    walls,
    corners: cornersOf(walls),
  }
}

/** What a suite program hears when queried standalone (for `suiteInfo`) without a house. */
export function openSuiteWhere(size: P2 = [10, 10], place?: Place): SuiteWhere {
  const [w, d] = size
  const rect: Rect = [0, 0, w, d]
  const wall = (side: Side, length: number) => ({
    side,
    place: { against: side, within: rect } as Place,
    length,
    free: length,
    low: length,
    windows: [],
    doors: [],
  })
  const walls = [wall('north', w), wall('south', w), wall('west', d), wall('east', d)].sort((a, b) => b.free - a.free)
  const anchor = anchorOf(place)
  return {
    rect,
    size,
    ...(anchor && { place: anchor }),
    high: 2.5,
    walls,
    corners: cornersOf(walls),
  }
}

// ---------------------------------------------------------------- finding a place for each thing

/** What a thing is, before it stands anywhere; nothing when it couldn't be made. */
export type FindPiece = (thing: Listed) => Omit<HouseObject, 'position' | 'rotation'> | undefined

export interface Arranged {
  things: HouseObject[]
  /** Of what matters: the names of those there was no room for, in the order of the program. */
  left: string[]
  /** References to what isn't there, by the line. */
  faults: { message: string; line: number | undefined }[]
}

/** One candidate arrangement of a suite, keeping its own `within` bounds and caller anchor place. */
export interface SuiteCandidate {
  things: Listed[]
  within?: Rect
  callerPlace?: Place
}

/** One fallback place of a suite with its own candidate arrangements and strict drop order. */
export interface SuiteSpot {
  arrangements: SuiteCandidate[]
  drop: readonly string[]
}

/** An expanded suite inside a room arrangement or a standalone placement. */
export interface SuiteBlock {
  /** Fallback spots evaluated in order; the first spot where core items fit wins. */
  spots: SuiteSpot[]
  /** Maps a suite-local thing name to its house ID (handling room prefix, custom prefix/suffix, and deduplication). */
  idOf: (localName: string) => string
  /** Room-local name (without `room.id.`), so later `thing(...)` entries in the same room can refer to placed suite pieces. */
  localNameOf?: (localName: string) => string
  /** Optional group in a room: if core items don't fit, leave the whole suite out without warning. */
  optional?: boolean
  line?: number
}

export type Entry = Listed | SuiteBlock
const isSuiteBlock = (entry: Entry): entry is SuiteBlock => 'spots' in entry

/** Metres before a door where nothing stands, and before a window nothing high. */
const BEFORE_DOOR = 0.6
const BEFORE_WINDOW = 0.45
/** So much of a window may be behind something high. */
const COVERED = 0.12
// Only these can name a thing of the room/suite. "under" always names an opening, even for a thing called "window".
const NAMES = ['next_to', 'on', 'above', 'opposite', 'around', 'facing'] as const
type NameKey = (typeof NAMES)[number]

/** The arrangement in which most is there; of several like that the first one. `stop` is asked before each: only then are its pieces made. */
export async function arrange(
  house: House,
  floor: Floor,
  room: Room,
  arrangements: Entry[][],
  piecesOf: (things: Listed[]) => Promise<FindPiece>,
  stop: () => void,
): Promise<Arranged> {
  const near = nearby(house, floor, room)
  const judge = judgeOf(
    near,
    near.floors.find(({ id }) => id === floor.id)!,
    room,
    (openings) => leavesDoors(house, floor, openings),
  )
  let best: (Arranged & { cost: number }) | undefined
  for (const entries of arrangements) {
    stop()
    const allThings = entries.flatMap((entry) =>
      isSuiteBlock(entry) ? entry.spots.flatMap((s) => s.arrangements.flatMap(({ things }) => things)) : [entry],
    )
    const one = placeAll(near, floor, room, entries, await piecesOf(allThings), judge, best?.cost ?? Infinity)
    if (!one) continue
    if (!best || one.cost < best.cost) best = one
    if (one.cost < 1) break
  }
  const { cost: _, ...arranged } = best!
  return arranged
}

/** Of what a room is told only what can be in the way in it (strictly on this floor, plus stairs). */
function nearby(house: House, floor: Floor, room: Room): House {
  const [w, s, e, n] = bounds(room.outline)
  const walls = floor.walls.filter(({ from, to }) => {
    const [a, b, c, d] = bounds([from, to])
    return a < e + 0.5 && c > w - 0.5 && b < n + 0.5 && d > s - 0.5
  })
  // What stands on a thing of the room is in nobody's way: it comes there with that.
  const byId = new Map(house.objects.map((one) => [one.id, one]))
  const hasBase = ({ stands }: HouseObject, deepest = 20): boolean => {
    if (stands === undefined || !deepest) return true
    const base = byId.get(readStands(stands).id)
    return base !== undefined && hasBase(base, deepest - 1)
  }
  return {
    ...house,
    floors: house.floors.map((one) => (one === floor ? { ...floor, walls, rooms: [room] } : one)),
    objects: house.objects.filter((one) => isStairs(one.type) || (one.floor === floor.id && hasBase(one))),
  }
}

type RoomJudge = (others: readonly HouseObject[], access: ReadonlyMap<string, Access>) => Judge

/** What nobody would do who furnishes a room, though the house may have it so. */
function judgeOf(
  house: House,
  floor: Floor,
  room: Room,
  leaves: (openings: Opening[]) => (object: HouseObject) => boolean,
): RoomJudge {
  const ways = new Ways(floor, room)
  const faces = roomFaces(floor, room)
  const doors = doorsOf(floor, faces)
  const windows = faces.flatMap((face) =>
    holes(floor, face)
      .filter(([, , sill]) => sill > 0.05)
      .map(([from, to, sill, top]) => ({ face, from, to, sill, top })),
  )
  const outline = clearOutline(floor, room)
  const opens = leaves(doors.map(({ opening }) => opening))
  /** From where to where a shape is before a wall; nothing when it is further away from it. */
  const before = (shape: P2[], face: Face, reach: number): P2 | undefined => {
    const ts = shape.map((p) => faceT(face, p))
    const off = Math.min(...shape.map((p) => faceOff(face, p)))
    const middle = (Math.min(...ts) + Math.max(...ts)) / 2
    return off < depthAt(face, middle) + reach && off > 0 ? [Math.min(...ts), Math.max(...ts)] : undefined
  }
  return (others, access) => {
    // Defense-in-depth: only objects on this floor (and stairs) participate in room collision/way checks.
    const onFloor = others.filter((one) => one.floor === floor.id || isStairs(one.type))
    const furniture = leavesFurniture(house, onFloor)
    return (object, parts) =>
      isFine(onFloor, object, parts) && ways.leaves(onFloor, object, access) && furniture(object)
  }
  function isFine(others: readonly HouseObject[], object: HouseObject, parts?: Column[]): boolean {
    const there = { objects: others as HouseObject[] }
    const shape = footprint(object, -0.03)
    if (!shape.every((p) => pointInPolygon(p, outline))) return false
    const [low, high] = [liftOf(there, object), liftOf(there, object) + objectSize(object)[2]]
    if (isInTheWay(there, object))
      for (const { face, t, opening } of doors) {
        const range = before(shape, face, BEFORE_DOOR)
        if (range && range[0] < t + opening.width / 2 && range[1] > t - opening.width / 2) return false
      }
    if (isInTheWay(there, object) && !opens(object)) return false
    for (const { face, from, to, sill, top } of windows) {
      if (low >= top || high <= sill + 0.05) continue
      const range = before(shape, face, BEFORE_WINDOW)
      const covers = (range: P2 | undefined) =>
        range && Math.min(range[1], to) - Math.max(range[0], from) > COVERED * (to - from)
      if (!covers(range)) continue
      // Only count what reaches the glass. A worktop may run under a whole bank of windows.
      if (
        !parts ||
        parts.some(
          (part) => part.low < top && part.high > sill + 0.05 && covers(before(part.outline, face, BEFORE_WINDOW)),
        )
      )
        return false
    }
    return true
  }
}

/** Judge for outdoor zones (e.g. terrace) and outside placement: always enforces outline + furniture clearance so `findPlace` always runs `penalty`. */
function outdoorJudgeOf(house: House, outline?: P2[]): RoomJudge {
  return (others) => {
    const outside = others.filter((one) => one.floor === undefined)
    const furniture = leavesFurniture(house, outside)
    return (object) => {
      if (outline && !footprint(object, -0.03).every((p) => pointInPolygon(p, outline))) return false
      return furniture(object)
    }
  }
}

/** Enforces `within` bounds for EVERY piece in a suite. */
const inRect =
  (rect: Rect): Judge =>
  (object) =>
    footprint(object, -0.03).every(
      ([x, y]) => x >= rect[0] - 1e-6 && x <= rect[2] + 1e-6 && y >= rect[1] - 1e-6 && y <= rect[3] + 1e-6,
    )

interface PlacedGroup {
  things: HouseObject[]
  /** Placed objects retaining `parts` / `as` for accurate collision checking of subsequent room items. */
  placedFull: HouseObject[]
  /** Access requirements of the actually placed objects, carried forward to protect them from later room items. */
  placedAccess: [string, Access][]
  placedLocal: Map<string, string>
  missingCore: string[]
  dropped: string[]
  faults: Arranged['faults']
  cost: number
}

/**
 * Places a single `SuiteBlock` using the shared placement engine.
 * - Evaluates fallback spots in order with each spot's own `drop` order, stopping at the first spot where core fits.
 * - Enforces `within` and `expectedFloor` on every piece via `groupJudge`.
 * - Resolves internal references ONLY to already-placed suite pieces (never rewriting caller refs).
 * - Enforces strict `drop` order: places droppable items in reverse `drop` order and stops on first failure.
 * - Atomic rollback when core items cannot fit (for standalone placement or optional room suites).
 */
function placeGroup(
  house: House,
  block: SuiteBlock,
  pieceOf: FindPiece,
  baseJudge: RoomJudge,
  room: Room | undefined,
  targetId: string | undefined,
  expectedFloor: string | undefined,
  outerNames: ReadonlySet<string>,
  knownNames: ReadonlySet<string>,
  outerAccess: ReadonlyMap<string, Access>,
  requireAllCore: boolean,
): PlacedGroup {
  const emptyResult = (cost = 10): PlacedGroup => ({
    things: [],
    placedFull: [],
    placedAccess: [],
    placedLocal: new Map(),
    missingCore: [],
    dropped: [],
    faults: [],
    cost,
  })

  let overallBest: PlacedGroup | undefined
  for (const spot of block.spots) {
    const dropIndex = new Map(spot.drop.map((name, idx) => [name, idx]))
    let spotBest: PlacedGroup | undefined

    for (const { things, within, callerPlace } of spot.arrangements) {
      const withinCheck = within ? inRect(within) : undefined
      const groupJudge: RoomJudge = (others, acc) => {
        const base = baseJudge(others, acc)
        return (object) => object.floor === expectedFloor && (!withinCheck || withinCheck(object)) && base(object)
      }
      const core = things.filter((t) => !t.extra && !dropIndex.has(t.id))
      const droppable = things
        .filter((t) => dropIndex.has(t.id))
        .sort((a, b) => dropIndex.get(b.id)! - dropIndex.get(a.id)!)
      const otherExtras = things.filter((t) => t.extra && !dropIndex.has(t.id))
      const localNames = new Set(things.map(({ id }) => id))

      const placed: HouseObject[] = []
      const placedFull: HouseObject[] = []
      const placedAccess: [string, Access][] = []
      const placedLocal = new Map<string, string>()
      const missingCore: string[] = []
      const dropped: string[] = []
      const faults: Arranged['faults'] = []
      const access = new Map(outerAccess)
      for (const t of things) if (t.access) access.set(block.idOf(t.id), t.access)
      let now = house
      let cost = 0

      const tryOne = (thing: Listed): boolean => {
        const piece = pieceOf(thing)
        if (!piece) return false
        try {
          const places = [thing.place]
            .flat()
            .map((one: Place) => namedForSuite(one, room, targetId, outerNames, placedLocal, callerPlace, within))
          const found = places.length
            ? findPlace(now, piece, places, undefined, groupJudge(now.objects, access))
            : undefined
          if (found && found.wrong < 1 && found.spot.floor === expectedFloor) {
            const { spot: at } = found
            const { floor, position, rotation, lift, stands } = at
            const { parts: _, as: __, lift: usual, ...rest } = piece
            placed.push({
              ...rest,
              ...(floor !== undefined && { floor }),
              position,
              rotation,
              ...(stands === undefined && (lift ?? usual) !== undefined && { lift: lift ?? usual }),
              ...(stands !== undefined && { stands }),
            })
            const fullObject = { ...piece, ...at } as HouseObject
            placedFull.push(fullObject)
            if (thing.access) placedAccess.push([piece.id, thing.access])
            now = { ...now, objects: [...now.objects, fullObject] }
            placedLocal.set(thing.id, piece.id)
            return true
          }
        } catch (error) {
          if (!(error instanceof PlaceError)) throw error
          const isMistake = !namesIn(thing.place).some((name) => localNames.has(name) || knownNames.has(name))
          if (isMistake) faults.push({ message: `thing "${thing.id}": ${error.message}`, line: thing.line })
        }
        return false
      }

      let coreFailed = false
      for (const [i, thing] of core.entries()) {
        if (tryOne(thing)) continue
        missingCore.push(block.localNameOf ? block.localNameOf(thing.id) : thing.id)
        cost += 10 + 10 * (1 - i / Math.max(1, core.length))
        if (requireAllCore) {
          coreFailed = true
          break
        }
      }

      if (!coreFailed) {
        // Place droppable items in reverse `drop` order (most important first); once one fails, stop so less-important items are also dropped.
        let stopDropping = false
        for (const thing of droppable) {
          if (stopDropping || !tryOne(thing)) {
            stopDropping = true
            dropped.push(thing.id)
            cost += 0.9 / Math.max(1, things.length)
          }
        }
        for (const thing of otherExtras) {
          if (!tryOne(thing)) {
            dropped.push(thing.id)
            cost += 0.9 / Math.max(1, things.length)
          }
        }
      }

      // Order `dropped` in declared `drop` order (first dropped first).
      dropped.sort((a, b) => (dropIndex.get(a) ?? Infinity) - (dropIndex.get(b) ?? Infinity))
      const candidate: PlacedGroup = coreFailed
        ? {
            things: [],
            placedFull: [],
            placedAccess: [],
            placedLocal: new Map(),
            missingCore,
            dropped: [],
            faults,
            cost,
          }
        : { things: placed, placedFull, placedAccess, placedLocal, missingCore, dropped, faults, cost }
      if (!spotBest || candidate.cost < spotBest.cost) spotBest = candidate
      if (candidate.missingCore.length === 0 && candidate.dropped.length === 0) break
    }

    // Stop at the first fallback spot where all core items fit (matching standalone `furnishSuite`).
    if (spotBest && spotBest.missingCore.length === 0) return spotBest
    if (spotBest && (!overallBest || spotBest.cost < overallBest.cost)) overallBest = spotBest
  }

  return overallBest ?? emptyResult()
}

/** Every thing and suite in its order; nothing when it can't get better than another arrangement any more. */
function placeAll(
  house: House,
  floor: Floor,
  room: Room,
  entries: Entry[],
  pieceOf: FindPiece,
  judge: RoomJudge,
  most: number,
): (Arranged & { cost: number }) | undefined {
  const placed: HouseObject[] = []
  const left: string[] = []
  const faults: Arranged['faults'] = []
  // All declared room-local names across entries: used ONLY to suppress false error faults when referencing a dropped/unplaced item.
  const knownNames = new Set<string>(
    entries.flatMap((entry) =>
      isSuiteBlock(entry)
        ? entry.localNameOf
          ? entry.spots.flatMap((s) =>
              s.arrangements.flatMap(({ things }) => things.map((t) => entry.localNameOf!(t.id))),
            )
          : []
        : [entry.id],
    ),
  )
  // Names visible to the current entry: ONLY earlier entries (never a suite's own unplaced items, so hand-placed objects in the room stay addressable).
  const visibleNames = new Set<string>()
  const access = new Map<string, Access>(
    entries.flatMap((entry) =>
      !isSuiteBlock(entry) && entry.access ? [[idIn(room, entry.id), entry.access] as const] : [],
    ),
  )
  let cost = 0
  let now = house
  const total = entries.length
  for (const [i, entry] of entries.entries()) {
    if (isSuiteBlock(entry)) {
      const group = placeGroup(
        now,
        entry,
        pieceOf,
        judge,
        room,
        room.id,
        floor.id,
        visibleNames,
        knownNames,
        access,
        entry.optional === true,
      )
      faults.push(...group.faults)
      if (entry.localNameOf) {
        for (const spot of entry.spots) {
          for (const { things } of spot.arrangements) {
            for (const t of things) visibleNames.add(entry.localNameOf(t.id))
          }
        }
      }
      if (group.missingCore.length && entry.optional) {
        cost += 0.9 / Math.max(1, total)
        if (cost >= most) return undefined
        continue
      }
      placed.push(...group.things)
      now = { ...now, objects: [...now.objects, ...group.placedFull] }
      for (const [id, kind] of group.placedAccess) access.set(id, kind)
      if (!entry.optional) left.push(...group.missingCore)
      cost += group.cost
      if (cost >= most) return undefined
      continue
    }

    const thing = entry
    const piece = pieceOf(thing)
    if (piece) {
      try {
        const places = [thing.place].flat().map((one: Place) => named(one, room, visibleNames))
        const found = places.length ? findPlace(now, piece, places, undefined, judge(now.objects, access)) : undefined
        if (found && found.wrong < 1) {
          const { spot } = found
          const { floor: spotFloor, position, rotation, lift, stands } = spot
          const { parts: _, as: __, lift: usual, ...rest } = piece
          placed.push({
            ...rest,
            floor: spotFloor!,
            position,
            rotation,
            ...(stands === undefined && (lift ?? usual) !== undefined && { lift: lift ?? usual }),
            ...(stands !== undefined && { stands }),
          })
          now = { ...now, objects: [...now.objects, { ...piece, ...spot } as HouseObject] }
          visibleNames.add(thing.id)
          continue
        }
      } catch (error) {
        if (!(error instanceof PlaceError)) throw error
        // Going by what has been left out itself is no mistake.
        const isMistake = !namesIn(thing.place).some((name) => knownNames.has(name))
        if (isMistake) faults.push({ message: `thing "${thing.id}": ${error.message}`, line: thing.line })
      }
      // Why one without a piece couldn't be made is told elsewhere.
      if (!thing.extra) left.push(thing.id)
    }
    visibleNames.add(thing.id)
    // What is named first matters most.
    cost += thing.extra ? 0.9 / entries.length : 10 + 10 * (1 - i / entries.length)
    if (cost >= most) return undefined
  }
  return { things: placed, left, faults, cost }
}

const namesIn = (place: Listed['place']): string[] =>
  [place]
    .flat()
    .flatMap((one: Place) => [
      ...NAMES.flatMap((key) => (typeof one[key] === 'string' ? [readStands(one[key]).id] : [])),
      ...[one.beneath ?? []].flat(),
    ])

/** With the ids that things of this room have in the house. */
function named(place: Place, room: Room, names: ReadonlySet<string>): Place {
  const idOf = (name: string) => (names.has(name) ? idIn(room, name) : name)
  const next: Place = { room: room.id, ...place }
  for (const key of NAMES) if (typeof next[key] === 'string') next[key] = idOf(next[key])
  if (next.on !== undefined) {
    const { id, name } = readStands(next.on)
    next.on = name === undefined ? idOf(id) : `${idOf(id)}/${name}`
  }
  if (next.beneath !== undefined) next.beneath = [next.beneath].flat().map(idOf)
  return next
}

/** Whether `place[key]` was inherited verbatim from the caller's anchor place (never a suite-internal relative placement). */
function isCallerRef(place: Place, callerPlace: Place | undefined, key: NameKey | 'beneath'): boolean {
  if (!callerPlace || callerPlace[key] === undefined) return false
  const a = callerPlace[key]
  const b = place[key]
  if (Array.isArray(a) || Array.isArray(b)) {
    if (JSON.stringify(a) !== JSON.stringify(b)) return false
  } else if (a !== b) {
    return false
  }
  // A spread of `where.place` only adds/overrides layout fields (`clear`, `along`, `turn`, `within`, `room`);
  // if `side`, `distance`, `aside`, `facing`, or any spot field differs from `callerPlace`, it is a suite-internal placement.
  const IGNORE = new Set(['clear', 'along', 'turn', 'within', 'room'])
  for (const field of new Set([...Object.keys(callerPlace), ...Object.keys(place)])) {
    if (IGNORE.has(field)) continue
    if (
      JSON.stringify((callerPlace as Record<string, unknown>)[field]) !==
      JSON.stringify((place as Record<string, unknown>)[field])
    )
      return false
  }
  return true
}

/** Resolves references inside a suite piece's `Place` without ever rewriting caller-supplied external references. */
function namedForSuite(
  place: Place,
  room: Room | undefined,
  targetId: string | undefined,
  outerNames: ReadonlySet<string>,
  placedLocal: ReadonlyMap<string, string>,
  callerPlace: Place | undefined,
  within: Rect | undefined,
): Place {
  const outerOf = (name: string) => (room && outerNames.has(name) ? idIn(room, name) : name)
  const resolveRef = (name: string, key: NameKey | 'beneath'): string => {
    if (isCallerRef(place, callerPlace, key)) return outerOf(name)
    return placedLocal.get(name) ?? outerOf(name)
  }
  // Reject suite pieces that try to escape their target room/zone (e.g. targeting another room, zone, outside, or floor).
  if (targetId && place.outside !== undefined)
    throw new PlaceError(`place.outside: a suite in "${targetId}" cannot place things outside`)
  if (place.room !== undefined && place.room !== targetId)
    throw new PlaceError(
      targetId
        ? `place.room: cannot target "${place.room}" while placing in "${targetId}"`
        : `place.room: cannot target "${place.room}" while placing outside`,
    )
  const hasSpot =
    place.next_to !== undefined ||
    place.on !== undefined ||
    place.above !== undefined ||
    place.opposite !== undefined ||
    place.around !== undefined ||
    place.beneath !== undefined ||
    place.under !== undefined ||
    place.outside !== undefined
  const next: Place = {
    ...(targetId && !place.outside && (room || !hasSpot) && { room: targetId }),
    ...place,
    ...(within && !place.within && !hasSpot && { within }),
  }
  for (const key of NAMES) {
    if (typeof next[key] !== 'string') continue
    if (key === 'on') {
      const { id, name } = readStands(next.on!)
      const resolved = resolveRef(id, 'on')
      next.on = name === undefined ? resolved : `${resolved}/${name}`
    } else {
      next[key] = resolveRef(next[key], key) as never
    }
  }
  if (next.beneath !== undefined) next.beneath = [next.beneath].flat().map((id) => resolveRef(id, 'beneath'))
  return next
}

// ---------------------------------------------------------------- a room

interface Work {
  materials: string[]
  programs: Map<string, RoomProgram>
  suites?: Map<string, SuiteProgram>
  /** Reads a suite file by name (host files or standard suites). */
  suiteText?: (name: string) => Promise<Text>
  /** The file that stands for the kind, and what is in it. */
  from: string
  text: Text
  /** Of the house and the room. */
  look: Rolled
  rawLook?: Look
  limits: () => { timeout: number; signal: PropsOptions['signal'] }
  /** Makes these pieces. */
  run: (things: NamedProp[]) => Promise<FindProp>
}

/** Expands a `suite(name, fields)` call inside a room program into a `SuiteBlock`. */
async function expandRoomSuite(
  call: ListedSuite,
  floor: Floor,
  room: Room,
  roomSeed: number | string,
  suites: Map<string, SuiteProgram>,
  suiteText: (name: string) => Promise<Text>,
  look: Rolled,
  rawLook: Look,
  materials: string[],
  time: () => { timeout: number; signal: PropsOptions['signal'] },
): Promise<{ block?: SuiteBlock; faults: PropFault[] }> {
  const failed = (message: string, more: Partial<PropFault> = {}): PropFault => ({
    severity: 'error',
    message: `suite "${call.suite}": ${message}`,
    ...(call.line !== undefined && { line: call.line }),
    ...more,
  })
  const { text, problem } = await suiteText(call.suite)
  if (text === undefined) return { faults: [failed(problem ?? 'is missing')] }
  let program = suites.get(text)
  if (!program) {
    const read = await suiteProgramOf(text, time())
    if (Array.isArray(read))
      return { faults: read.map((f) => ({ ...f, message: `suite "${call.suite}": ${f.message}`, line: call.line })) }
    program = read
    if (suites.size < 24) suites.set(text, program)
  }
  const options = call.options ?? {}
  const { wrong, fine } = colorSettings(program.options, materials, look.values, options, {}, false, rawLook.values)
  if (wrong.length) return { faults: wrong.map(({ key, message }) => failed(message, { option: key })) }
  const suiteSeed = call.seed ?? `${roomSeed}/${call.prefix ?? call.suite}${call.suffix ? `-${call.suffix}` : ''}`
  const roll = (name: string) => chance(suiteSeed, name)
  const places = call.place === undefined ? [undefined] : [call.place].flat()
  const spots: SuiteSpot[] = []
  const faults: PropFault[] = []
  const localNameOf = (local: string) => {
    const prefixed = !call.prefix || local === call.prefix ? local : `${call.prefix}-${local}`
    return call.suffix ? `${prefixed}-${call.suffix}` : prefixed
  }
  const idOf = (local: string) => idIn(room, localNameOf(local))

  for (const place of places) {
    const where = suiteWhereInRoom(floor, room, place)
    const run = await program.run(where, roll, valuesOf(program.options, fine as OptionValues), time())
    for (const f of run.faults) faults.push({ ...f, message: `suite "${call.suite}": ${f.message}`, line: call.line })
    if (!run.arrangements.length) continue
    const callerPlace = anchorOf(place)
    spots.push({
      drop: run.drop,
      arrangements: run.arrangements.map((arr) => ({
        things: arr.map((t) => ({
          ...t,
          line: call.line ?? t.line,
          ...(t.from !== undefined && { seed: t.seed ?? `${suiteSeed}/${t.id}` }),
        })),
        ...(place?.within && { within: place.within }),
        ...(callerPlace && { callerPlace }),
      })),
    })
  }
  if (!spots.length) return { faults }
  return {
    block: {
      spots,
      idOf,
      localNameOf,
      ...(call.extra && { optional: true }),
      line: call.line,
    },
    faults,
  }
}

/**
 * What a room is with its file. What it is told has the parts of its pieces in it, and is all that decides about it (`roomKey`);
 * `late`: there was no time for it.
 */
export async function furnish(
  { house, floor, room }: Told,
  {
    materials,
    programs,
    suites = new Map(),
    suiteText,
    from,
    text: { text, problem },
    look,
    rawLook = look,
    limits,
    run,
  }: Work,
): Promise<Furnished & { late?: true }> {
  const { from: asked = from } = room
  const none = (faults: PropFault[], more: Partial<Furnished> = {}): Furnished => ({
    things: [],
    controls: [],
    left: [],
    ...more,
    faults,
  })
  const failed = (message: string, more: Partial<PropFault> = {}): PropFault => ({
    severity: 'error',
    message,
    ...more,
  })
  if (text === undefined) return none([failed(withKind(from, problem, 'room', asked))])
  const time = () => {
    const { timeout, signal } = limits()
    signal?.throwIfAborted()
    if (timeout <= 0) throw new NoTime()
    return { timeout: Math.min(ONE, timeout), signal }
  }
  try {
    const remaining = time()
    let program = programs.get(text)
    if (!program) {
      const read = await roomProgramOf(text, remaining)
      if (Array.isArray(read)) return none(read)
      program = read
      if (programs.size < 24) programs.set(text, program)
    }
    const { seed = room.id, options = {} } = room
    // What was asked of a kind may be more than this file has.
    const isOther = from !== asked
    const { fine, wrong } = colorSettings(program.options, materials, look.values, options, {}, false, rawLook.values)
    const controls = controlsOf(program.options, fine)
    if (wrong.length && !isOther)
      return none(
        wrong.map(({ key, message }) => failed(message, { option: key })),
        { controls },
      )
    const roll = (name: string) => chance(seed, name)
    const made = await program.run(
      whereOf(house, floor, room),
      roll,
      valuesOf(program.options, fine as OptionValues),
      time(),
    )
    if (!made.arrangements.length) return none(made.faults, { controls })

    const own = weaker(made.look, look)
    const position = innerPoint(room.outline)
    const suiteFaults: PropFault[] = []
    const expandedCache = new Map<string, SuiteBlock | undefined>()
    const idForThing = new WeakMap<Listed, string>()

    const expandedArrangements: Entry[][] = []
    for (const arrangement of made.arrangements) {
      const entries: Entry[] = []
      const seenNames = new Set<string>()
      let hasDuplicate = false
      for (const item of arrangement) {
        if (!isListedSuite(item)) {
          if (seenNames.has(item.id)) {
            suiteFaults.push(
              failed(`there is more than one "${item.id}" in an arrangement: give one suite a prefix or suffix`, {
                line: item.line,
              }),
            )
            hasDuplicate = true
          } else {
            seenNames.add(item.id)
            entries.push(item)
          }
          continue
        }
        const key = JSON.stringify([
          item.suite,
          item.place,
          item.options,
          item.seed,
          item.prefix,
          item.suffix,
          item.extra,
        ])
        let block = expandedCache.get(key)
        if (!expandedCache.has(key)) {
          if (!suiteText) {
            suiteFaults.push(failed(`suite "${item.suite}": suites are unavailable here`, { line: item.line }))
            expandedCache.set(key, undefined)
            continue
          }
          const expanded = await expandRoomSuite(
            item,
            floor,
            room,
            seed,
            suites,
            suiteText,
            look,
            rawLook,
            materials,
            time,
          )
          suiteFaults.push(...expanded.faults)
          block = expanded.block
          expandedCache.set(key, block)
        }
        if (block) {
          const blockNames = new Set<string>()
          for (const spot of block.spots) {
            for (const { things } of spot.arrangements) {
              for (const t of things) {
                idForThing.set(t, block.idOf(t.id))
                if (block.localNameOf) blockNames.add(block.localNameOf(t.id))
              }
            }
          }
          const clash = [...blockNames].find((name) => seenNames.has(name))
          if (clash) {
            suiteFaults.push(
              failed(`there is more than one "${clash}" in an arrangement: give one suite a prefix or suffix`, {
                line: item.line,
              }),
            )
            hasDuplicate = true
          } else {
            for (const name of blockNames) seenNames.add(name)
            entries.push(block)
          }
        }
      }
      if (!hasDuplicate && entries.length) expandedArrangements.push(entries)
    }
    if (!expandedArrangements.length) return none([...made.faults, ...suiteFaults], { controls })

    const written = (thing: Listed): HouseObject => {
      const { line: _, place: __, extra: ___, access: ____, ...rest } = thing
      const fullId = idForThing.get(thing) ?? idIn(room, thing.id)
      return {
        type: 'custom',
        ...rest,
        id: fullId,
        floor: floor.id,
        position,
        rotation: 0,
        ...(thing.from !== undefined && { seed: thing.seed ?? `${seed}/${thing.id}`, ...(own && { look: own }) }),
      }
    }
    const faults = new Map<string, PropFault>()
    for (const fault of suiteFaults) faults.set(fault.message, fault)
    const piecesOf = async (things: Listed[]): Promise<FindPiece> => {
      const objects = new Map(things.map((thing) => [thing, written(thing)]))
      const of = await run([...objects.values()])
      const pieces = new Map<Listed, ReturnType<FindPiece>>()
      for (const [thing, object] of objects) {
        const prop = thing.from === undefined ? undefined : of(object)
        const { position: _, rotation: __, ...rest } = object
        if (!prop || prop.parts)
          pieces.set(thing, {
            ...(prop?.as && { as: prop.as }),
            ...(prop?.lift !== undefined && { lift: prop.lift }),
            ...rest,
            parts: prop?.parts,
          })
        for (const fault of errorsIn(prop?.faults ?? [])) {
          const at = fault.line === undefined || fault.option ? '' : `, line ${fault.line},`
          const message = `thing "${thing.id}": the file "${prop?.file ?? thing.from}"${at} ${fault.message}`
          faults.set(message, failed(message, { line: thing.line }))
        }
      }
      return (thing) => pieces.get(thing)
    }
    const { things, left, faults: lost } = await arrange(house, floor, room, expandedArrangements, piecesOf, time)
    for (const { message, line } of lost) faults.set(message, failed(message, { line }))
    const { walls, floor: ground } = made
    // Pieces there was no time for are missing in it.
    const late = limits().timeout <= 0
    return {
      ...(late && { late }),
      things,
      left,
      controls,
      ...(walls && { walls: namedSurface(walls, materials) }),
      ...(ground && { floor: namedSurface(ground, materials) }),
      faults: [...made.faults, ...faults.values()],
    }
  } catch (error) {
    if (!(error instanceof NoTime)) throw error
    return { ...none([failed('had no time left', { endless: true })]), late: true }
  }
}

/** Of the look a room thinks up for itself, what no other one has: that is the weaker one. */
function weaker(own: unknown, { values, kinds }: Rolled): Look | undefined {
  if (own === undefined) return undefined
  const { look } = readLook(own)
  const rest = <T>(all: Record<string, T> = {}, others: object) =>
    Object.fromEntries(Object.entries(all).filter(([name]) => !Object.hasOwn(others, name)))
  const next: Look = { values: rest(look.values, values), kinds: rest(look.kinds, kinds) }
  for (const key of ['values', 'kinds'] as const) if (!Object.keys(next[key]!).length) delete next[key]
  return Object.keys(next).length ? next : undefined
}

// ---------------------------------------------------------------- standalone suite info & placement (same engine!)

/** Request for placing a suite standalone (host or agent). Accepts `place` or flat `Place` fields directly. */
export interface SuiteRequest extends Place {
  /** One place or a list of fallback places tried in order. */
  place?: Places
  options?: Record<string, OptionValue>
  seed?: number | string
  prefix?: string
  look?: Look
}

export interface SuiteInfo {
  name: string
  about?: string
  options: OptionsSchema<OptionSchema>
  minSize: P2
  idealSize?: P2
  drop: string[]
  items: string[]
}

export interface PlacedSuite {
  ok: boolean
  /** Updated house when `ok` is true; original house unchanged when `ok` is false. */
  house: House
  /** Ordinary `HouseObject`s emitted for the suite (empty when `ok` is false). */
  objects: HouseObject[]
  ids: string[]
  /** Optional local names that were dropped to make the suite fit, in `drop` order. */
  dropped: string[]
  minSize: P2
  idealSize?: P2
  /** Why placement failed when `ok` is false. */
  reason?: string
  faults: PropFault[]
}

const REQUEST_KEYS = new Set<string>([...PLACE_FIELDS, 'turn', 'place', 'options', 'seed', 'prefix', 'look'])

/** Extracts normalized `{ places, options, seed, prefix, look }` from a `SuiteRequest` or `Places`. */
export function parseSuiteRequest(raw: SuiteRequest | Places | undefined): {
  places: Place[]
  options: Record<string, OptionValue>
  seed?: number | string
  prefix?: string
  look?: Look
} {
  if (raw === undefined) throw new PlaceError('placeSuite: give a place, such as { room: "living", center: true }')
  if (Array.isArray(raw)) {
    if (!raw.length) throw new PlaceError('placeSuite: place list must have at least one place')
    return { places: raw as Place[], options: {} }
  }
  if (!isRecord(raw)) throw new PlaceError('placeSuite: expected a place object or list of places')
  const odd = Object.keys(raw).find((key) => !REQUEST_KEYS.has(key))
  if (odd) throw new PlaceError(`placeSuite: unknown field "${odd}"`)
  const { place, options = {}, seed, prefix, look, ...flat } = raw as SuiteRequest
  if (!isRecord(options)) throw new PlaceError('placeSuite: options must be an object')
  if (seed !== undefined && typeof seed !== 'string' && !(typeof seed === 'number' && Number.isFinite(seed)))
    throw new PlaceError('placeSuite: seed must be a number or text')
  if (prefix !== undefined && (typeof prefix !== 'string' || !/^[a-z0-9][\w-]*$/i.test(prefix)))
    throw new PlaceError('placeSuite: prefix must be letters, digits and "-"')
  const hasFlat = Object.values(flat).some((v) => v !== undefined)
  if (place !== undefined && hasFlat)
    throw new PlaceError('placeSuite: pass either `place` or flat place fields like `room`, not both')
  const places = place !== undefined ? ([place].flat() as Place[]) : [flat as Place]
  if (!places.length) throw new PlaceError('placeSuite: give at least one place')
  return { places, options, seed, prefix, look }
}

type ResolvedTarget =
  | {
      kind: 'room'
      floor: Floor
      room: Room
      label: string
      where: SuiteWhere
      near: House
      judge: RoomJudge
      position: P2
    }
  | { kind: 'zone'; zone: SceneZone; label: string; where: SuiteWhere; near: House; judge: RoomJudge; position: P2 }
  | { kind: 'outside'; label: string; where: SuiteWhere; near: House; judge: RoomJudge; position: P2 }

/** Resolves a single candidate `Place` into a room, zone, or outside target for `placeGroup`. Throws `PlaceError` if invalid. */
function resolveTarget(house: House, place: Place): ResolvedTarget {
  checkPlace(place)
  const roomTarget = (floor: Floor, room: Room): ResolvedTarget => {
    const near = nearby(house, floor, room)
    const nearFloor = near.floors.find(({ id }) => id === floor.id)!
    const judge = judgeOf(near, nearFloor, room, (openings) => leavesDoors(house, floor, openings))
    return {
      kind: 'room',
      floor,
      room,
      label: room.id,
      where: suiteWhereInRoom(floor, room, place),
      near,
      judge,
      position: innerPoint(room.outline),
    }
  }
  const zoneTarget = (zone: SceneZone): ResolvedTarget => {
    const rect = (place.within ?? bounds(zone.outline)).map(cm) as Rect
    const near: House = { ...house, objects: house.objects.filter((o) => o.floor === undefined) }
    const anchor = anchorOf(place)
    return {
      kind: 'zone',
      zone,
      label: zone.id,
      where: {
        rect,
        size: [cm(rect[2] - rect[0]), cm(rect[3] - rect[1])],
        ...(anchor && { place: { room: zone.id, ...anchor } }),
        high: 2.5,
        walls: [],
        corners: [],
      },
      near,
      judge: outdoorJudgeOf(near, zone.outline),
      position: innerPoint(zone.outline),
    }
  }
  const outsideTarget = (): ResolvedTarget => {
    const rect = place.within?.map(cm) as Rect | undefined
    const near: House = { ...house, objects: house.objects.filter((o) => o.floor === undefined) }
    return {
      kind: 'outside',
      label: `outside ${place.outside ?? ''}`.trim(),
      where: {
        ...(rect && { rect }),
        size: rect ? [cm(rect[2] - rect[0]), cm(rect[3] - rect[1])] : [10, 10],
        place,
        high: 2.5,
        walls: [],
        corners: [],
      },
      near,
      judge: outdoorJudgeOf(near),
      position: [0, 0],
    }
  }

  if (place.room !== undefined) {
    const found = find(house, place.room, 'room', 'zone')
    if (!found) throw new PlaceError(`place.room: ${unknownId(house, place.room, 'room', 'zone')}`)
    if (found.kind === 'room') return roomTarget(found.floor, found.item)
    return zoneTarget(found.item)
  }
  if (place.outside !== undefined) return outsideTarget()

  // Infer room/zone/outside from a referenced object or opening (`opposite`, `next_to`, `under`, `around`, `above`, `on`, `beneath`).
  const refId =
    place.opposite ??
    place.next_to ??
    place.around ??
    place.under ??
    place.above ??
    (place.on ? readStands(place.on).id : undefined) ??
    (place.beneath ? [place.beneath].flat()[0] : undefined)
  if (refId !== undefined) {
    const found = find(house, refId, 'object', 'opening')
    if (!found) throw new PlaceError(`place: ${unknownId(house, refId, 'object', 'opening')}`)
    if (found.kind === 'object') {
      const floor = house.floors.find(({ id }) => id === found.item.floor)
      const room = floor && roomAt(floor, found.item.position)
      if (floor && room) return roomTarget(floor, room)
      const zone = house.scene.zones.find((z) => pointInPolygon(found.item.position, z.outline))
      if (zone) return zoneTarget(zone)
      return outsideTarget()
    }
    const { floor, wall, item: opening } = found
    const room = openingRooms(floor, wall, opening).find((r) => r !== undefined)
    if (room) return roomTarget(floor, room)
    return outsideTarget()
  }
  throw new PlaceError('place: say in which `room`, or use `opposite`, `next_to`, `under` or `outside`')
}

/** Allocates a non-colliding house ID for a suite piece, honouring `prefix` if given (avoiding doubled `desk-desk`). */
function allocateId(used: Set<string>, localName: string, prefix?: string): string {
  const base = !prefix || localName === prefix ? localName : `${prefix}-${localName}`
  if (!used.has(base)) {
    used.add(base)
    return base
  }
  for (let i = 2; ; i++) {
    const candidate = `${base}-${i}`
    if (!used.has(candidate)) {
      used.add(candidate)
      return candidate
    }
  }
}

export interface SuiteWork {
  suites: Map<string, SuiteProgram>
  suiteText: (name: string) => Promise<Text>
  look: Rolled
  rawLook?: Look
  limits: () => { timeout: number; signal: PropsOptions['signal'] }
  run: (things: NamedProp[]) => Promise<FindProp>
}

/** Runs a suite's program once against an open box to report `minSize`, `idealSize`, `drop`, `options`, and item names. */
export async function inspectSuite(
  name: string,
  options: Record<string, OptionValue>,
  { suites, suiteText, limits }: Pick<SuiteWork, 'suites' | 'suiteText' | 'limits'>,
  place?: Place,
  materials: string[] = [],
): Promise<{ info?: SuiteInfo; faults: PropFault[] }> {
  const failed = (message: string, more: Partial<PropFault> = {}): PropFault => ({
    severity: 'error',
    message,
    ...more,
  })
  const time = () => {
    const { timeout, signal } = limits()
    signal?.throwIfAborted()
    if (timeout <= 0) throw new NoTime()
    return { timeout: Math.min(ONE, timeout), signal }
  }
  const { text, problem } = await suiteText(name)
  if (text === undefined) return { faults: [failed(`suite "${name}": ${problem ?? 'is missing'}`)] }
  let program = suites.get(text)
  if (!program) {
    const read = await suiteProgramOf(text, time())
    if (Array.isArray(read)) return { faults: read }
    program = read
    if (suites.size < 24) suites.set(text, program)
  }
  const { wrong, fine } = colorSettings(program.options, materials, {}, options)
  if (wrong.length) return { faults: wrong.map(({ key, message }) => failed(message, { option: key })) }
  const where = openSuiteWhere([10, 10], place)
  const made = await program.run(where, (n) => chance(name, n), valuesOf(program.options, fine as OptionValues), time())
  if (!made.arrangements.length) return { faults: made.faults }
  const items = [...new Set(made.arrangements[0]!.map((t) => t.id))]
  return {
    info: {
      name,
      ...(program.meta?.about && { about: program.meta.about }),
      options: optionSchema(program.options, materials),
      minSize: made.minSize,
      ...(made.idealSize && { idealSize: made.idealSize }),
      drop: made.drop,
      items,
    },
    faults: made.faults,
  }
}

/**
 * Places a furniture suite into `house` using the exact same `placeGroup` engine as room programs.
 * Tries candidate places in `request` one by one; returns `{ ok: true, house, objects, ids, dropped, ... }` on the first fit,
 * or `{ ok: false, house, reason, ... }` with nothing changed.
 */
export async function furnishSuite(
  house: House,
  filledHouse: House,
  name: string,
  request: SuiteRequest | Places,
  { suites, suiteText, look, rawLook = look, limits, run }: SuiteWork,
): Promise<PlacedSuite> {
  const { places, options, seed, prefix, look: extraLook } = parseSuiteRequest(request)
  const failed = (message: string, more: Partial<PropFault> = {}): PropFault => ({
    severity: 'error',
    message,
    ...more,
  })
  const time = () => {
    const { timeout, signal } = limits()
    signal?.throwIfAborted()
    if (timeout <= 0) throw new NoTime()
    return { timeout: Math.min(ONE, timeout), signal }
  }
  const empty = (reason: string, faults: PropFault[] = [], minSize: P2 = [0, 0], idealSize?: P2): PlacedSuite => ({
    ok: false,
    house,
    objects: [],
    ids: [],
    dropped: [],
    minSize,
    ...(idealSize && { idealSize }),
    reason,
    faults,
  })

  const { text, problem } = await suiteText(name)
  if (text === undefined) return empty(`suite "${name}": ${problem ?? 'is missing'}`, [failed(problem ?? 'is missing')])
  let program = suites.get(text)
  if (!program) {
    const read = await suiteProgramOf(text, time())
    if (Array.isArray(read)) return empty(read[0]!.message, read)
    program = read
    if (suites.size < 24) suites.set(text, program)
  }
  const overlaidRaw = extraLook ? overlaid([rawLook, extraLook]) : rawLook
  const values = extraLook ? rolled(overlaid([look, extraLook]), BY_ITSELF).values : look.values
  const { wrong, fine } = colorSettings(
    program.options,
    Object.keys(house.materials),
    values,
    options,
    {},
    false,
    overlaidRaw.values,
  )
  if (wrong.length) {
    const faults = wrong.map(({ key, message }) => failed(message, { option: key }))
    return empty(faults[0]!.message, faults)
  }

  const suiteSeed = seed ?? (prefix ? `${prefix}/${name}` : name)
  const set = valuesOf(program.options, fine as OptionValues)
  const existingIds = new Set([
    ...entries(filledHouse).map(({ id }) => id),
    ...(filledHouse.builds ?? []).map(({ id }) => id),
  ])

  let firstPlaceError: PlaceError | undefined
  let resolvedAny = false
  let lastRun: SuiteRun | undefined
  let lastTarget: ResolvedTarget | undefined
  const allFaults: PropFault[] = []

  // Try candidate places one by one: a bad fallback place NEVER throws and spoils an earlier valid place!
  for (const candidate of places) {
    let target: ResolvedTarget
    try {
      target = resolveTarget(filledHouse, candidate)
    } catch (error) {
      if (error instanceof PlaceError) {
        firstPlaceError ??= error
        continue
      }
      throw error
    }
    resolvedAny = true
    lastTarget = target
    const roll = (rollName: string) => chance(suiteSeed, rollName)
    const made = await program.run(target.where, roll, set, time())
    lastRun = made
    allFaults.push(...made.faults)
    if (!made.arrangements.length) continue

    // Assign stable non-colliding IDs per local name for this attempt.
    const used = new Set(existingIds)
    const localToHouseId = new Map<string, string>()
    const idOf = (local: string) => {
      let assigned = localToHouseId.get(local)
      if (!assigned) {
        assigned = allocateId(used, local, prefix)
        localToHouseId.set(local, assigned)
      }
      return assigned
    }

    const allThings = made.arrangements.flat()
    const written = (thing: Listed): HouseObject => {
      const { line: _, place: __, extra: ___, access: ____, ...rest } = thing
      const fullId = idOf(thing.id)
      return {
        type: 'custom',
        ...rest,
        id: fullId,
        ...(target.kind === 'room' && { floor: target.floor.id }),
        position: target.position,
        rotation: 0,
        ...(thing.from !== undefined && {
          seed: thing.seed ?? `${suiteSeed}/${thing.id}`,
          ...(extraLook && { look: extraLook }),
        }),
      }
    }
    const objects = new Map(allThings.map((t) => [t, written(t)]))
    const of = await run([...objects.values()])
    const pieces = new Map<Listed, ReturnType<FindPiece>>()
    for (const [thing, object] of objects) {
      const prop = thing.from === undefined ? undefined : of(object)
      const { position: _, rotation: __, ...rest } = object
      if (!prop || prop.parts) {
        pieces.set(thing, {
          ...(prop?.as && { as: prop.as }),
          ...(prop?.lift !== undefined && { lift: prop.lift }),
          ...rest,
          parts: prop?.parts,
        })
      }
      for (const fault of errorsIn(prop?.faults ?? [])) {
        allFaults.push(failed(`thing "${thing.id}": ${fault.message}`, { line: thing.line }))
      }
    }

    const block: SuiteBlock = {
      spots: [
        {
          drop: made.drop,
          arrangements: made.arrangements.map((things) => ({
            things,
            ...(candidate.within && { within: candidate.within }),
            ...(target.where.place && { callerPlace: target.where.place }),
          })),
        },
      ],
      idOf,
    }
    const targetId = target.kind === 'room' ? target.room.id : target.kind === 'zone' ? target.zone.id : undefined
    const expectedFloor = target.kind === 'room' ? target.floor.id : undefined
    const placed = placeGroup(
      target.near,
      block,
      (t) => pieces.get(t),
      target.judge,
      target.kind === 'room' ? target.room : undefined,
      targetId,
      expectedFloor,
      new Set(),
      new Set(),
      new Map(),
      true,
    )
    if (placed.missingCore.length === 0 && placed.things.length > 0) {
      return {
        ok: true,
        house: { ...house, objects: [...house.objects, ...placed.things] },
        objects: placed.things,
        ids: placed.things.map(({ id }) => id),
        dropped: placed.dropped,
        minSize: made.minSize,
        ...(made.idealSize && { idealSize: made.idealSize }),
        faults: allFaults,
      }
    }
  }

  if (!resolvedAny && firstPlaceError) throw firstPlaceError

  const minSize = lastRun?.minSize ?? [0, 0]
  const idealSize = lastRun?.idealSize
  const avail = lastTarget?.where.size
  const label = lastTarget?.label ?? 'target'
  let reason: string
  if (avail && minSize[0] > 0) {
    const tooSmall =
      Math.min(avail[0], avail[1]) < Math.min(minSize[0], minSize[1]) - 0.01 ||
      Math.max(avail[0], avail[1]) < Math.max(minSize[0], minSize[1]) - 0.01
    reason = tooSmall
      ? `suite "${name}" doesn't fit in "${label}": needs at least ${minSize[0]} × ${minSize[1]} m, available ${avail[0]} × ${avail[1]} m`
      : `suite "${name}" doesn't fit in "${label}" (${avail[0]} × ${avail[1]} m, minimum ${minSize[0]} × ${minSize[1]} m): blocked by doors, windows, walking clearance, or existing furniture`
  } else {
    reason = allFaults[0]?.message ?? `suite "${name}" couldn't be placed in "${label}"`
  }
  return empty(reason, allFaults, minSize, idealSize)
}
