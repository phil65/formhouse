/** Furnishes a room: tells its program what is there, and finds a place for each thing in the arrangement that fits best. */
import { objectSize } from '../house/catalog.js'
import { readLook, type Rolled, withKind } from '../house/look.js'
import {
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
  type Place,
  PlaceError,
  roomFaces,
} from '../house/place.js'
import { bounds, clearArea, clearOutline, innerPoint, pointInPolygon, wallPoint } from '../house/plan.js'
import { errorsIn, type FindProp, type NamedProp, type PropFault } from '../house/props.js'
import { readStands } from '../house/rests.js'
import { type Furnished, idIn, type Told } from '../house/rooms.js'
import type { Floor, House, HouseObject, Look, Opening, P2, Rect, Room, Side } from '../house/schema.js'
import { isStairs } from '../house/stairs.js'
import { leavesDoors, leavesFurniture } from '../house/swing.js'
import { type Access, doorsOf, isInTheWay, Ways } from '../house/ways.js'
import { chance } from '../sandbox/dice.js'
import { heard, optionFaults, taken, valuesOf } from '../sandbox/options.js'
import type { PropsOptions, Text } from './fill.js'
import { controlsOf } from './controls.js'
import { NoTime, ONE } from './program.js'
import { type Listed, type RoomProgram, roomProgramOf, type RoomWhere, type Zone } from './room.js'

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

// ---------------------------------------------------------------- finding a place for each thing

/** What a thing is, before it stands anywhere; nothing when it couldn't be made. */
export type FindPiece = (thing: Listed) => Omit<HouseObject, 'position' | 'rotation'> | undefined

export interface Arranged {
  things: HouseObject[]
  /** Of what matters: the names of those there was no room for, in the order of the program. */
  left: string[]
  /** References to what isn't there, by the line. */
  faults: { message: string; line: number | undefined }[]
  /** The arrangement it is. */
  of: Listed[]
}

/** Metres before a door where nothing stands, and before a window nothing high. */
const BEFORE_DOOR = 0.6
const BEFORE_WINDOW = 0.45
/** So much of a window may be behind something high. */
const COVERED = 0.12
// Only these can name a thing of the room. "under" always names an opening, even for a thing called "window".
const NAMES = ['next_to', 'on', 'above', 'opposite', 'around', 'facing'] as const

/** The arrangement in which most is there; of several like that the first one. `stop` is asked before each: only then are its pieces made. */
export async function arrange(
  house: House,
  floor: Floor,
  room: Room,
  arrangements: Listed[][],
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
  for (const things of arrangements) {
    stop()
    const one = placeAll(near, room, things, await piecesOf(things), judge, best?.cost ?? Infinity)
    if (!one) continue
    if (!best || one.cost < best.cost) best = one
    if (one.cost < 1) break
  }
  const { cost: _, ...arranged } = best!
  return arranged
}

/** Of what a room is told only what can be in the way in it. */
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
    objects: house.objects.filter((one) => isStairs(one.type) || hasBase(one)),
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
    const furniture = leavesFurniture(house, others)
    return (object) => isFine(others, object) && ways.leaves(others, object, access) && furniture(object)
  }
  function isFine(others: readonly HouseObject[], object: HouseObject): boolean {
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
      if (range && Math.min(range[1], to) - Math.max(range[0], from) > COVERED * (to - from)) return false
    }
    return true
  }
}

/** Every thing in its order; nothing when it can't get better than another arrangement any more. */
function placeAll(
  house: House,
  room: Room,
  things: Listed[],
  pieceOf: FindPiece,
  judge: RoomJudge,
  most: number,
): (Arranged & { cost: number }) | undefined {
  const placed: HouseObject[] = []
  const left: string[] = []
  const faults: Arranged['faults'] = []
  const names = new Set(things.map(({ id }) => id))
  const access = new Map(things.flatMap(({ id, access }) => (access ? [[idIn(room, id), access] as const] : [])))
  let cost = 0
  let now = house
  for (const [i, thing] of things.entries()) {
    const piece = pieceOf(thing)
    if (piece) {
      try {
        const places = [thing.place].flat().map((one: Place) => named(one, room, names))
        const found = places.length ? findPlace(now, piece, places, undefined, judge(now.objects, access)) : undefined
        if (found && found.wrong < 1) {
          const { spot } = found
          const { floor, position, rotation, lift, stands } = spot
          const { parts: _, as: __, lift: usual, ...rest } = piece
          placed.push({
            ...rest,
            floor: floor!,
            position,
            rotation,
            ...(stands === undefined && (lift ?? usual) !== undefined && { lift: lift ?? usual }),
            ...(stands !== undefined && { stands }),
          })
          now = { ...now, objects: [...now.objects, { ...piece, ...spot } as HouseObject] }
          continue
        }
      } catch (error) {
        if (!(error instanceof PlaceError)) throw error
        // Going by what has been left out itself is no mistake.
        const isMistake = !namesIn(thing.place).some((name) => names.has(name))
        if (isMistake) faults.push({ message: `thing "${thing.id}": ${error.message}`, line: thing.line })
      }
      // Why one without a piece couldn't be made is told elsewhere.
      if (!thing.extra) left.push(thing.id)
    }
    // What is named first matters most.
    cost += thing.extra ? 0.9 / things.length : 10 + 10 * (1 - i / things.length)
    if (cost >= most) return undefined
  }
  return { things: placed, left, faults, of: things, cost }
}

const namesIn = (place: Listed['place']): string[] =>
  [place]
    .flat()
    .flatMap((one: Place) => [
      ...NAMES.flatMap((key) => (typeof one[key] === 'string' ? [readStands(one[key]).id] : [])),
      ...[one.beneath ?? []].flat(),
    ])

/** With the ids that things of this room have in the house. */
function named(place: Place, room: Room, names: Set<string>): Place {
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

// ---------------------------------------------------------------- a room

interface Work {
  programs: Map<string, RoomProgram>
  /** The file that stands for the kind, and what is in it. */
  from: string
  text: Text
  /** Of the house and the room. */
  look: Rolled
  limits: () => { timeout: number; signal: PropsOptions['signal'] }
  /** Makes these pieces. */
  run: (things: NamedProp[]) => Promise<FindProp>
}

/**
 * What a room is with its file. What it is told has the parts of its pieces in it, and is all that decides about it (`roomKey`);
 * `late`: there was no time for it.
 */
export async function furnish(
  { house, floor, room }: Told,
  { programs, from, text: { text, problem }, look, limits, run }: Work,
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
    const fine = { ...heard(program.options, look.values), ...taken(program.options, options) }
    const controls = controlsOf(program.options, fine)
    const wrong = optionFaults(program.options, options)
    if (wrong.length && !isOther)
      return none(
        wrong.map(({ key, message }) => failed(message, { option: key })),
        { controls },
      )
    const roll = (name: string) => chance(seed, name)
    const made = await program.run(whereOf(house, floor, room), roll, valuesOf(program.options, fine), time())
    if (!made.arrangements.length) return none(made.faults, { controls })

    const own = weaker(made.look, look)
    const position = innerPoint(room.outline)
    const written = ({ line: _, place: __, extra: ___, access: ____, ...thing }: Listed): HouseObject => ({
      type: 'custom',
      ...thing,
      id: idIn(room, thing.id),
      floor: floor.id,
      position,
      rotation: 0,
      ...(thing.from !== undefined && { seed: thing.seed ?? `${seed}/${thing.id}`, ...(own && { look: own }) }),
    })
    const faults = new Map<string, { thing?: Listed; fault: PropFault }>()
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
          faults.set(message, { thing, fault: failed(message, { line: thing.line }) })
        }
      }
      return (thing) => pieces.get(thing)
    }
    const { things, left, faults: lost, of } = await arrange(house, floor, room, made.arrangements, piecesOf, time)
    for (const { message, line } of lost) faults.set(message, { fault: failed(message, { line }) })
    const { walls, floor: ground } = made
    // Pieces there was no time for are missing in it.
    const late = limits().timeout <= 0
    return {
      ...(late && { late }),
      things,
      left,
      controls,
      ...(walls && { walls }),
      ...(ground && { floor: ground }),
      faults: [
        ...made.faults,
        // What another arrangement lacks breaks nothing here.
        ...[...faults.values()].map(({ thing, fault }) =>
          !thing || of.includes(thing) ? fault : { ...fault, severity: 'warning' as const },
        ),
      ],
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
