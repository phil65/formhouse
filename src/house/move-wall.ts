/**
 * Moves a wall with all that hangs on it. Walls and outlines are plain lists: what belongs together is found here, from
 * the numbers. The result is a list of ops as `edit` takes them, so everything else (checks, undo, what stands on what)
 * goes the usual way.
 */
import { CATALOG, extentOfParts, objectSize } from './catalog.js'
import { outerSide } from './doors.js'
import type { Op } from './edit.js'
import { find } from './find.js'
import { footprint, frontOf, liftOf } from './rests.js'
import {
  bounds,
  DIRECTION_VECTOR,
  floorElevation,
  roomAt,
  sideOf,
  wallDirection,
  wallLength,
  wallPoint,
} from './plan.js'
import { roofRidge } from './roof.js'
import type { Floor, House, HouseObject, P2, P3, Rect, Room, Wall } from './schema.js'
import { isStairs } from './stairs.js'
import { along, CORNER, cross, distance, dot, go, JOINT, lengthen, minus, shifted, type Shift, tidy } from './walls.js'

export interface MoveOptions {
  /** Where to: a side ("north") or the id of the room it goes into. Without it an outer wall goes outwards. */
  to?: string
  /** Only the part of the wall along this room. */
  only?: string
}

export interface MovedWall {
  ops: Op[]
  /** What stayed although one may expect that it comes along, and what to do about it. */
  notes: string[]
}

/** What a wall may still leave between itself and the next one, in metres. */
const LEFT = 0.3
/** Things this near to a wall stand against it. */
const AGAINST = 0.15

/** No house has a wall that goes further. */
const MOST = 100

class TooFar extends Error {}

const round = (n: number) => Math.round(n * 100) / 100 + 0

/** `own`: whether a thing is written in the house; what a room furnishes itself with finds its place again by itself. */
export function moveWall(
  house: House,
  given: string | string[],
  metres: number,
  options: MoveOptions = {},
  own: (id: string) => boolean = () => true,
): MovedWall {
  const ids = [given].flat()
  if (!ids.length || typeof metres !== 'number' || !Number.isFinite(metres) || Math.abs(metres) < 0.01)
    throw new Error('moveWall(id or [ids], metres, {to, only}): which wall, and how many metres')
  if (Math.abs(metres) > MOST) throw new Error(`moveWall: metres are ${MOST} at most, not ${metres}`)
  for (const key of Object.keys(options))
    if (key !== 'to' && key !== 'only') throw new Error(`moveWall takes {to, only}, not "${key}"`)
  const walls = ids.map((id) => {
    const found = find(house, String(id), 'wall')
    if (!found || found.kind !== 'wall') throw new Error(`moveWall: there is no wall "${String(id)}"`)
    return found
  })
  const way = wayOf(walls[0]!.floor, walls[0]!.item, options.to, house)
  // Into a room is into that room, also with a minus before the metres.
  const isInto = options.to !== undefined && !Object.hasOwn(DIRECTION_VECTOR, options.to)
  const by = go([0, 0], way, isInto ? 1 : Math.sign(metres))
  for (const { item } of walls)
    if (Math.abs(dot(wallDirection(item), by)) > 0.02)
      throw new Error(`moveWall: ${item.id} doesn't run the same way as ${ids[0]}: move them one after the other`)
  const wanted = Math.abs(metres)
  try {
    return new Move(house, ids, by, wanted, options.only, own).done()
  } catch (error) {
    if (!(error instanceof TooFar)) throw error
    // How far it can go is found by trying: many things may be in the way.
    for (let less = Math.ceil(wanted * 10 - 1) / 10; less > 0.05; less = round(less - 0.1)) {
      try {
        new Move(house, ids, by, less, options.only, own).done()
      } catch (again) {
        if (again instanceof TooFar) continue
        throw again
      }
      throw new Error(`moveWall: ${error.message}; at most ${less} m that way`, { cause: error })
    }
    throw new Error(`moveWall: ${error.message}`, { cause: error })
  }
}

/** The direction positive metres go. */
function wayOf(floor: Floor, wall: Wall, to: string | undefined, house: House): P2 {
  const [dx, dy] = wallDirection(wall)
  const left: P2 = [-dy, dx]
  if (to === undefined) {
    if (wall.exterior) return go([0, 0], left, outerSide(floor, wall))
    const [a, b] = [1, -1].map((side) => sideRooms(floor, wall, side)[0])
    const names = a && b && a !== b ? `{to: "${a.id}"} or {to: "${b.id}"}` : '{to: "north"} and so on'
    throw new Error(`moveWall: which way does ${wall.id} go? ${names}`)
  }
  if (Object.hasOwn(DIRECTION_VECTOR, to)) {
    const off = dot(DIRECTION_VECTOR[to as keyof typeof DIRECTION_VECTOR], left)
    if (Math.abs(off) < 0.3) throw new Error(`moveWall: ${wall.id} runs ${to} itself, it can't go there`)
    return go([0, 0], left, Math.sign(off))
  }
  const room = find(house, to, 'room')
  if (!room) throw new Error(`moveWall: to is a side such as "north", or the id of a room beside it, not "${to}"`)
  const sides = [1, -1].filter((side) => sideRooms(floor, wall, side).some(({ id }) => id === room.id))
  if (sides.length !== 1) throw new Error(`moveWall: ${wall.id} isn't a side of "${to}": say {to: "north"} and so on`)
  return go([0, 0], left, sides[0]!)
}

function sideRooms(floor: Floor, wall: Wall, side: number): Room[] {
  const length = wallLength(wall)
  const count = Math.max(1, Math.ceil(length / 0.25))
  const all = Array.from({ length: count }, (_, i) =>
    roomAt(floor, wallPoint(wall, (length * (i + 0.5)) / count, side * (wall.thickness / 2 + 0.15))),
  )
  return [...new Set(all.filter((room) => room !== undefined))]
}

/** An end of another wall that meets one that moves. */
interface Joined {
  wall: Wall
  end: 0 | 1
  /** From that end along its wall. */
  dir: P2
}

class Move {
  readonly #house: House
  /** The house as it was, but for a wall that was cut into parts; `#now` is the one that is changed. */
  readonly #was: House
  readonly #now: House
  readonly #ids: Set<string>
  readonly #by: P2
  readonly #metres: number
  readonly #own: (id: string) => boolean
  readonly #notes: string[] = []
  readonly #taken: Set<string>
  /** Where the two ends of a wall went; undefined where nothing leads them. */
  readonly #ends = new Map<string, [P2 | undefined, P2 | undefined]>()

  constructor(
    house: House,
    ids: string[],
    /** One metre long. */
    by: P2,
    metres: number,
    only: string | undefined,
    own: (id: string) => boolean,
  ) {
    this.#house = house
    this.#ids = new Set(ids)
    this.#by = by
    this.#metres = metres
    this.#own = own
    this.#taken = new Set(house.floors.flatMap((floor) => floor.walls.map(({ id }) => id)))
    const { floors, roofs, building, lines } = house
    const copy = () => structuredClone({ floors, roofs, building, lines })
    const was = { ...house, ...copy() }
    if (only !== undefined) for (const floor of was.floors) this.#cut(floor, only)
    this.#was = was
    this.#now = {
      ...was,
      ...structuredClone({ floors: was.floors, roofs, building, lines }),
      scene: { ...house.scene, zones: structuredClone(house.scene.zones) },
      objects: house.objects.map((one) => ({ ...one })),
    }
  }

  done(): MovedWall {
    for (const [i, floor] of this.#was.floors.entries()) {
      const moving = floor.walls.filter(({ id }) => this.#ids.has(id))
      if (!moving.length) continue
      const now = this.#now.floors[i]!
      this.#moveWalls(floor, now, moving)
      for (const room of now.rooms) this.#moveRoom(room, moving)
      this.#moveZones(floor, moving)
      this.#moveLines(floor, moving)
      this.#moveThings(floor, moving)
      this.#lookUp(floor, moving)
    }
    this.#moveRoofs()
    this.#moveBuilding()
    return { ops: this.#ops(), notes: this.#notes }
  }

  /** The vector everything moves by. */
  get #step(): P2 {
    return go([0, 0], this.#by, this.#metres)
  }

  // -------------------------------------------------------------- walls

  /** Leaves a wall only as long as the room beside it; the rest are walls of their own. */
  #cut(floor: Floor, only: string): void {
    const room = floor.rooms.find(({ id }) => id === only)
    for (const wall of floor.walls.filter(({ id }) => this.#ids.has(id))) {
      const length = wallLength(wall)
      const dir = wallDirection(wall)
      const parts = room ? alongRoom(wall, room) : []
      if (!parts.length) throw new Error(`moveWall: only: "${only}" isn't a room along ${wall.id}`)
      if (parts.length > 1) throw new Error(`moveWall: "${only}" lies along ${wall.id} in ${parts.length} places`)
      // Where another wall meets it is the corner of the room.
      const joints = floor.walls
        .filter((other) => other !== wall && Math.abs(cross(wallDirection(other), dir)) > 0.1)
        .flatMap(({ from, to }) => [from, to])
        .filter((p) => distance(p, wall) < wall.thickness / 2 + JOINT)
        .map((p) => dot(minus(p, wall.from), dir))
      const [start, end] = [parts[0]!.start, parts[0]!.end].map((t) => {
        if (t < 0.2) return 0
        if (t > length - 0.2) return length
        return (
          joints.filter((joint) => Math.abs(joint - t) < 0.2).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0] ?? t
        )
      }) as [number, number]
      if (start === 0 && end === length) continue
      const { openings, from, to } = wall
      for (const opening of openings)
        for (const at of [start, end])
          if (Math.abs(opening.at - at) < opening.width / 2 - 1e-6 && at > 0 && at < length)
            throw new Error(`moveWall: ${opening.id} reaches beyond the corner of "${only}": move or remove it first`)
      const rest = (a: number, b: number): Wall[] => {
        if (b - a < 1e-6) return []
        const inIt = openings.filter(({ at }) => at > a && at < b).map((one) => ({ ...one, at: round4(one.at - a) }))
        const [p, q] = [a ? tidy(go(from, dir, a)) : from, b < length ? tidy(go(from, dir, b)) : to]
        return [{ ...wall, id: this.#free(wall.id), from: p, to: q, openings: inIt }]
      }
      floor.walls.splice(floor.walls.indexOf(wall) + 1, 0, ...rest(0, start), ...rest(end, length))
      wall.openings = openings
        .filter(({ at }) => at > start && at < end)
        .map((o) => ({ ...o, at: round4(o.at - start) }))
      if (start) wall.from = tidy(go(from, dir, start))
      if (end < length) wall.to = tidy(go(from, dir, end))
    }
  }

  #free(id: string): string {
    for (let i = 2; ; i++) {
      const name = `${id}-${i}`
      if (this.#taken.has(name) || find(this.#house, name)?.id === name) continue
      this.#taken.add(name)
      return name
    }
  }

  #moveWalls(was: Floor, now: Floor, moving: Wall[]): void {
    const by = this.#by
    const step = this.#step
    const nowOf = ({ id }: Wall) => now.walls.find((one) => one.id === id)!
    const others = was.walls.filter((wall) => !moving.includes(wall))
    /** How far an end has to go along its wall until it has moved as far as the wall it meets. */
    const slide = (dir: P2): P2 => go([0, 0], dir, this.#metres / dot(dir, by))
    const moved = new Set<string>()
    const follow = ({ wall, end, dir }: Joined) => {
      if (moved.has(`${wall.id} ${end}`)) return
      moved.add(`${wall.id} ${end}`)
      this.#follow(was, nowOf(wall), wall, end, dir)
    }

    for (const wall of moving) {
      const joined = others.flatMap((other) => endsAt(wall, other))
      const length = wallLength(wall)
      /** Walls it slides along with one of its ends. */
      const along: Wall[] = []
      const ends = ([0, 1] as const).map((end): { off: P2; isLed: boolean } => {
        const point = end ? wall.to : wall.from
        const here = joined.filter(({ wall: other, end: k }) => isSame(k ? other.to : other.from, point, wall, other))
        const goesOn = others.some(
          (other) =>
            Math.abs(cross(wallDirection(other), wallDirection(wall))) < 0.02 &&
            [other.from, other.to].some((p) => Math.hypot(...minus(p, point)) < 0.06),
        )
        const through = others.find(
          (other) =>
            Math.abs(dot(wallDirection(other), by)) > 0.2 &&
            distance(point, other) < other.thickness / 2 + JOINT &&
            !here.some((one) => one.wall === other),
        )
        // Of several walls at a corner the outer one leads, else the one that is most at right angles.
        const rank = ({ wall: other, dir }: Joined) =>
          (goesOn && dot(dir, by) > 0 ? 4 : 0) + (other.exterior ? 2 : 0) + Math.abs(dot(dir, by))
        const first = here.toSorted((a, b) => rank(b) - rank(a))[0]
        const dir = through ? wallDirection(through) : first?.dir
        if (through) along.push(through)
        const off = dir ? slide(dir) : step
        const goal = go(point, off, 1)
        if (through && distance(goal, through) > through.thickness / 2 + JOINT)
          throw new TooFar(`${wall.id} would go past the end of ${through.id}`)
        /** Those that run on into the leading one; another one keeps its end at the old corner, if something is there. */
        const inLine = here.filter((one) => Math.abs(cross(one.dir, dir!)) < 0.05)
        const isKept = through !== undefined || goesOn || (first !== undefined && dot(first.dir, by) < 0)
        for (const one of here) {
          if (inLine.includes(one)) continue
          if (!isKept || dot(one.dir, by) > 0) throw new TooFar(`${one.wall.id} ends at the same corner, at a slant`)
          joined.splice(joined.indexOf(one), 1)
        }
        if (!goesOn) {
          inLine.forEach(follow)
          return { off, isLed: dir !== undefined }
        }
        // The next piece of the same line stays: between the two is a step.
        for (const one of inLine) joined.splice(joined.indexOf(one), 1)
        const before = inLine.find((one) => dot(one.dir, by) > 0)
        if (before) along.push(before.wall)
        if (before && (!wall.exterior || before.wall.exterior)) {
          if (wallLength(before.wall) * dot(before.dir, by) < this.#metres + LEFT)
            throw new TooFar(`${wall.id} would go past the end of ${before.wall.id}`)
        } else if (!through) {
          if (before) follow(before)
          const { thickness, exterior, surface } = wall
          const id = this.#free(wall.id)
          const [from, to] = [tidy(point), tidy(goal)]
          now.walls.push({ id, from, to, thickness, exterior, ...(surface && { surface }), openings: [] })
        }
        return { off, isLed: true }
      })
      this.#ends.set(
        wall.id,
        ends.map(({ off, isLed }) => (isLed ? off : undefined)) as [P2 | undefined, P2 | undefined],
      )
      joined.filter((one) => !moved.has(`${one.wall.id} ${one.end}`)).forEach(follow)
      this.#isFree(was, wall, length, [...joined.map((one) => one.wall), ...along])
      const own = nowOf(wall)
      own.from = tidy(go(wall.from, ends[0]!.off, 1))
      own.to = tidy(go(wall.to, ends[1]!.off, 1))
      const dirNow = wallDirection(own)
      if (dot(dirNow, wallDirection(wall)) < 0.9 || wallLength(own) < LEFT)
        throw new TooFar(`nothing would be left of ${wall.id}`)
      // Along slanted neighbours it gets longer at its beginning: its windows stay where they are.
      const more = dot(ends[0]!.off, wallDirection(wall))
      for (const opening of own.openings) opening.at = round4(opening.at - more)
      this.#holds(own)
    }
  }

  /** Another wall gets longer or shorter with the one it meets. */
  #follow(was: Floor, now: Wall, wall: Wall, end: 0 | 1, dir: P2): void {
    const point = end ? wall.to : wall.from
    const metres = this.#metres / dot(dir, this.#by)
    if (metres > 0) {
      if (metres > wallLength(wall) - LEFT) throw new TooFar(`the next wall is at the end of ${wall.id}`)
      // What ends on the piece that goes would hang in the air.
      const on = was.walls.find(
        (other) =>
          other !== wall &&
          !this.#ids.has(other.id) &&
          Math.abs(cross(wallDirection(other), dir)) > 0.1 &&
          [other.from, other.to].some((p) => {
            const t = dot(minus(p, point), dir)
            return t > 0.15 && t < metres + LEFT && distance(p, wall) < wall.thickness / 2 + JOINT
          }),
      )
      if (on) throw new TooFar(`${on.id} is in the way`)
    }
    lengthen(now, end, go([0, 0], dir, metres))
    this.#holds(now)
  }

  #holds(wall: Wall): void {
    const length = wallLength(wall)
    const out = wall.openings.find(({ at, width }) => at - width / 2 < -1e-3 || at + width / 2 > length + 1e-3)
    if (out) throw new TooFar(`${out.id} in ${wall.id} would have no room any more`)
  }

  /** Nothing may be where the wall goes past: that would be another floor plan. */
  #isFree(was: Floor, wall: Wall, length: number, known: Wall[]): void {
    const dir = wallDirection(wall)
    for (const other of was.walls) {
      if (this.#ids.has(other.id) || known.includes(other)) continue
      const [a, b] = [other.from, other.to].map((p): P2 => {
        const off = minus(p, wall.from)
        return [dot(off, dir), dot(off, this.#by)]
      }) as [P2, P2]
      const [near, far] = [wall.thickness / 2 + 0.05, this.#metres + LEFT]
      const [low, high] = a[1] < b[1] ? [a, b] : [b, a]
      if (high[1] < near || low[1] > far) continue
      /** Where along the wall that moves it is, so far before that. */
      const placeAt = (off: number) =>
        high[1] - low[1] < 1e-6 ? low[0] : low[0] + ((high[0] - low[0]) * (off - low[1])) / (high[1] - low[1])
      const isBeside = (t: number) => t > 0.1 && t < length - 0.1
      // One that goes all the way through stays as it is.
      if (low[1] < -near && high[1] > far && isBeside(placeAt(0)) && isBeside(placeAt(this.#metres))) continue
      const places = Math.abs(high[1] - low[1]) < 1e-6 ? [a[0], b[0]] : [placeAt(Math.max(near, low[1])), placeAt(Math.min(far, high[1]))] // prettier-ignore
      if (Math.max(...places) < 0.1 || Math.min(...places) > length - 0.1) continue
      throw new TooFar(`${other.id} is in the way`)
    }
  }

  // -------------------------------------------------------------- outlines

  /** What of an edge lies along the walls that move. */
  #shifts(walls: Wall[], reach: number) {
    return (from: P2, to: P2): Shift[] =>
      walls.flatMap((wall) => {
        const stretch = along(wall, from, to, wall.thickness / 2 + reach)
        if (!stretch) return []
        const length = Math.hypot(...minus(to, from))
        const dir: P2 = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
        // Where the wall ends the outline goes the way of that end.
        const ends = [stretch.start, stretch.end].map((t) => {
          const place = dot(minus(go(from, dir, t), wall.from), wallDirection(wall))
          const [first, last] = this.#ends.get(wall.id)!
          if (Math.abs(place) < CORNER + 0.05) return first
          return Math.abs(place - wallLength(wall)) < CORNER + 0.05 ? last : undefined
        }) as [P2 | undefined, P2 | undefined]
        return [{ ...stretch, by: this.#step, ends }]
      })
  }

  #moveRoom(room: Room, moving: Wall[]): void {
    const outline = shifted(room.outline, this.#shifts(moving, 0.08))
    if (!outline) throw new TooFar(`nothing would be left of "${room.id}"`)
    room.outline = outline
  }

  /** A terrace or a path that ends at the house still does. */
  #moveZones(floor: Floor, moving: Wall[]): void {
    const walls = moving.filter(({ exterior }) => exterior)
    if (Math.abs(floorElevation(this.#was, floor.id)) > 1) return
    for (const zone of this.#now.scene.zones) {
      const outline = shifted(zone.outline, (from, to) => {
        // Only one that lies before the wall, not one the house stands on.
        const shifts = walls.flatMap((wall) => {
          const out = go([0, 0], leftOf(wall), outerSide(floor, wall))
          const isBefore = dot([from[1] - to[1], to[0] - from[0]], out) > 0
          return isBefore ? this.#shifts([wall], 0.15)(from, to) : []
        })
        return shifts
      })
      if (outline) zone.outline = outline
      else this.#notes.push(`${zone.id} stayed: the wall goes over all of it`)
    }
  }

  // -------------------------------------------------------------- roofs

  #moveRoofs(): void {
    for (const roof of this.#now.roofs) {
      const { rect, eaves } = roof
      const ridge = roofRidge(roof)
      const next = this.#moveRect(rect, (wall) => {
        const over = this.#was.floors.filter(
          (floor) =>
            floorElevation(this.#was, floor.id) < eaves - 0.5 &&
            floor.walls.some((other) => other.exterior && isAbove(other, wall)),
        )
        const heights = over.map((floor) => floorElevation(this.#was, floor.id))
        const top = over[heights.indexOf(Math.max(...heights))]
        return top?.walls.some(({ id }) => id === wall.id) ?? false
      })
      if (next === 'part') this.#notes.push(`${roof.id} still covers only what it did: ${ROOF}`)
      else if (next) {
        if (next[2] - next[0] < 0.5 || next[3] - next[1] < 0.5) throw new TooFar(`nothing would be left of ${roof.id}`)
        roof.rect = next
        // Without a word of its own it goes along the longer side, which may be the other one now.
        if (roofRidge(roof) !== ridge) roof.ridge = ridge
      }
    }
  }

  #moveBuilding(): void {
    const { building } = this.#now
    if (!building?.rect) return
    const next = this.#moveRect(building.rect, () => true)
    if (next && next !== 'part') building.rect = next
  }

  /** A rectangle with the edges moved that lie along the walls; "part": they are only a part of one. */
  #moveRect(rect: Rect, counts: (wall: Wall) => boolean): Rect | 'part' | undefined {
    const axis = [0, 1].find((k) => Math.abs(this.#by[k]!) > 0.999)
    if (axis === undefined) return undefined
    const walls = this.#was.floors.flatMap((floor) =>
      floor.walls.filter((wall) => wall.exterior && this.#ids.has(wall.id) && counts(wall)),
    )
    let isPart = false
    const next: Rect = [...rect]
    for (const k of [axis, axis + 2]) {
      const [low, high] = [rect[1 - axis]!, rect[3 - axis]!]
      const covered = walls
        .filter((wall) => Math.abs(rect[k]! - wall.from[axis]!) < wall.thickness / 2 + 0.08)
        .map((wall): P2 => {
          const [a, b] = [wall.from[1 - axis]!, wall.to[1 - axis]!]
          return [Math.max(low, Math.min(a, b)), Math.min(high, Math.max(a, b))]
        })
        .sort((one, other) => one[0] - other[0])
        // Those of several storeys lie over each other.
        .reduce(({ sum, end }, [a, b]) => ({ sum: sum + Math.max(0, b - Math.max(a, end)), end: Math.max(end, b) }), {
          sum: 0,
          end: low,
        }).sum
      // It is longer than the wall by half a wall at both ends; a piece that stays keeps the roof where it is.
      if (covered > high - low - 0.45) next[k] = round4(rect[k]! + this.#step[axis]!)
      else if (covered > 0.3) isPart = true
    }
    if (next.some((v, k) => v !== rect[k])) return next
    return isPart ? 'part' : undefined
  }

  /** Outer walls of other storeys over or under one that moves: nobody would expect them to stay, or a hole over a room. */
  #lookUp(floor: Floor, moving: Wall[]): void {
    const others = this.#was.floors.flatMap((other) =>
      other === floor
        ? []
        : other.walls.filter(
            (wall) =>
              wall.exterior && !this.#ids.has(wall.id) && moving.some((one) => one.exterior && isAbove(wall, one)),
          ),
    )
    if (!others.length) return
    const more = others.map(({ id }) => id)
    const call = `moveWall(${more.length > 1 ? JSON.stringify(more) : JSON.stringify(more[0])}, ${this.#metres}, {to: "${sideOf(this.#by)}"})`
    const isOut = moving.some((one) => one.exterior && dot(this.#by, leftOf(one)) * outerSide(floor, one) > 0)
    this.#notes.push(
      `${more.join(' and ')} of another storey stayed: ${call} moves ${more.length > 1 ? 'them' : 'it'}, too${isOut ? `; else ${ROOF}` : ''}`,
    )
  }

  // -------------------------------------------------------------- lines and things

  #moveLines(floor: Floor, moving: Wall[]): void {
    for (const line of this.#now.lines ?? []) {
      if (line.floor !== floor.id) continue
      line.path = line.path.map((p): P3 => {
        const isIn = moving.some((wall) => distance([p[0], p[1]], wall) < wall.thickness / 2 + 0.06)
        return isIn ? [...tidy(go([p[0], p[1]], this.#step, 1)), p[2]] : p
      })
    }
  }

  #moveThings(floor: Floor, moving: Wall[]): void {
    const elevation = floorElevation(this.#was, floor.id)
    const top = elevation + floor.height
    const stayed: string[] = []
    for (const [i, object] of this.#was.objects.entries()) {
      if (!this.#own(object.id) || (object.floor !== undefined && object.floor !== floor.id)) continue
      const isOutside = object.floor === undefined
      const wall = moving.find((one) => {
        if (isOutside && !one.exterior) return false
        const side = this.#touches(one, object)
        return side !== 0 && (!isOutside || side === outerSide(floor, one))
      })
      if (!wall) continue
      if (isOutside) {
        const { corners, low, high } = filledBy(this.#was, object)
        const isAbove = this.#was.floors.some((other) => floorElevation(this.#was, other.id) > elevation + 1)
        // That of another storey; what stands before a gable goes with the uppermost one.
        if ((isAbove && low > top - 0.3) || high < elevation + 0.3) continue
        const places = corners.map((p) => dot(minus(p, wall.from), wallDirection(wall)))
        const [a, b] = [Math.min(...places), Math.max(...places)]
        const isOnlyHere = a > -LEFT - wall.thickness && b < wallLength(wall) + LEFT + wall.thickness
        if (!isOnlyHere || (isAbove && high > top + 0.6 && !this.#allStoreys(wall))) {
          stayed.push(object.id)
          continue
        }
      } else if (isStairs(object.type) || !this.#goesWith(floor, wall, object, moving)) {
        if (isStairs(object.type)) stayed.push(object.id)
        continue
      }
      this.#now.objects[i]!.position = object.position.map((v, k) => round4(v + this.#step[k]!)) as P2
    }
    if (stayed.length)
      this.#notes.push(`${stayed.join(', ')} stood at that wall and stayed: look whether it still fits`)
  }

  /** Whether the walls over and under this one move, too. */
  #allStoreys(wall: Wall): boolean {
    return this.#was.floors.every((floor) =>
      floor.walls.every((other) => !other.exterior || this.#ids.has(other.id) || !isAbove(other, wall)),
    )
  }

  /** The side of a wall a thing stands at (1 left, -1 right), or 0. */
  #touches(wall: Wall, object: HouseObject): number {
    const dir = wallDirection(wall)
    const left = leftOf(wall)
    const middle = minus(object.position, wall.from)
    const t = dot(middle, dir)
    if (t < 0 || t > wallLength(wall)) return 0
    const side = dot(middle, left) > 0 ? 1 : -1
    const gap =
      Math.min(...filledBy(this.#was, object).corners.map((p) => dot(minus(p, wall.from), left) * side)) -
      wall.thickness / 2
    return gap < AGAINST && gap > -wall.thickness - 0.02 ? side : 0
  }

  /** What has its back to another wall stays with that one, unless this one comes towards it. */
  #goesWith(floor: Floor, wall: Wall, object: HouseObject, moving: Wall[]): boolean {
    if (CATALOG[object.type]?.stands === 'ceiling') return false
    const front = frontOf(object.rotation)
    const backAt = (one: Wall) => {
      const side = this.#touches(one, object)
      return side !== 0 && dot(front, go([0, 0], leftOf(one), side)) > 0.9
    }
    if (backAt(wall) || !floor.walls.some((one) => !moving.includes(one) && backAt(one))) return true
    return dot(go([0, 0], leftOf(wall), this.#touches(wall, object)), this.#by) > 0
  }

  // -------------------------------------------------------------- the ops

  #ops(): Op[] {
    const [old, now] = [this.#house, this.#now]
    const first: Op[] = []
    const ops: Op[] = []
    const isOther = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b)
    const set = <T extends { id: string }>(was: T, is: T, keys: (keyof T & string)[]) => {
      const changed = keys.filter((key) => isOther(was[key], is[key]))
      if (changed.length)
        ops.push({ op: 'set', id: is.id, item: Object.fromEntries(changed.map((key) => [key, is[key]])) })
    }
    for (const [i, floor] of now.floors.entries()) {
      const { walls, rooms } = old.floors[i]!
      const openings = new Map(walls.flatMap((wall) => wall.openings.map((one) => [one.id, { one, wall: wall.id }])))
      for (const wall of floor.walls) {
        const was = walls.find(({ id }) => id === wall.id)
        if (was) set(was, wall, ['from', 'to'])
        else ops.push({ op: 'add', to: floor.id, item: { ...wall, kind: 'wall', openings: [] } })
        for (const opening of wall.openings) {
          const { one, wall: from } = openings.get(opening.id)!
          if (from === wall.id) set(one, opening, ['at'])
          else {
            first.push({ op: 'remove', id: opening.id })
            ops.push({ op: 'add', to: wall.id, item: { ...opening } })
          }
        }
      }
      for (const [k, room] of floor.rooms.entries()) set(rooms[k]!, room, ['outline'])
    }
    for (const [i, roof] of now.roofs.entries()) set(old.roofs[i]!, roof, ['rect', 'ridge'])
    for (const [i, zone] of now.scene.zones.entries()) set(old.scene.zones[i]!, zone, ['outline'])
    if (isOther(old.building, now.building)) ops.push({ op: 'set', id: 'house', item: { building: now.building } })
    for (const [i, object] of now.objects.entries()) set(old.objects[i]!, object, ['position'])
    // The cables last: things that move take the ends of theirs along by themselves.
    for (const [i, line] of (now.lines ?? []).entries()) set(old.lines![i]!, line, ['path'])
    return [...first, ...ops]
  }
}

const ROOF = 'add a flat roof over what is new and look whether everything has a roof'
const round4 = (n: number) => Math.round(n * 1e4) / 1e4 + 0

const leftOf = (wall: Wall): P2 => {
  const [dx, dy] = wallDirection(wall)
  return [-dy, dx]
}

/** The corners of what a thing fills on the plan, and from which height to which. Parts may lie to one side of its middle. */
function filledBy(house: House, object: HouseObject): { corners: P2[]; low: number; high: number } {
  const lift = liftOf(house, object)
  if (object.size || !object.parts?.length)
    return { corners: footprint(object), low: lift, high: lift + objectSize(object)[2] }
  const { boxes } = extentOfParts(object.parts)
  const front = frontOf(object.rotation)
  const right: P2 = [-front[1], front[0]]
  const [w, s, e, n] = bounds(boxes.flatMap(({ min, max }): P2[] => [[min[0], min[1]], [max[0], max[1]]])) // prettier-ignore
  const corners = [[w, s], [e, s], [e, n], [w, n]].map(([x, y]) => go(go(object.position, right, x!), front, -y!)) // prettier-ignore
  return {
    corners,
    low: lift + Math.min(...boxes.map(({ min }) => min[2])),
    high: lift + Math.max(...boxes.map(({ max }) => max[2])),
  }
}

/** Whether two ends are at the same corner; one may stop at the face of the other wall. */
const isSame = (a: P2, b: P2, one: Wall, other: Wall): boolean =>
  Math.hypot(...minus(a, b)) < Math.max(one.thickness, other.thickness) / 2 + 0.05

/** The ends of a wall that meet this one, not those of one that goes on in the same line. */
function endsAt(wall: Wall, other: Wall): Joined[] {
  const dir = wallDirection(other)
  if (Math.abs(cross(dir, wallDirection(wall))) < 0.2) return []
  return ([0, 1] as const).flatMap((end) => {
    const point = end ? other.to : other.from
    if (distance(point, wall) > wall.thickness / 2 + 0.05) return []
    return [{ wall: other, end, dir: end ? go([0, 0], dir, -1) : dir }]
  })
}

/** Whether one wall stands over or under a part of another. */
const isAbove = (one: Wall, other: Wall): boolean => along(other, one.from, one.to, other.thickness / 2) !== undefined

/** The stretches of a wall with a room beside it, in metres from its beginning. */
function alongRoom(wall: Wall, room: Room): { start: number; end: number }[] {
  const found = room.outline.flatMap((from, i) => {
    const to = room.outline[(i + 1) % room.outline.length]!
    if (Math.hypot(...minus(to, from)) < 1e-6) return []
    const stretch = along(wall, from, to, wall.thickness / 2 + 0.08)
    if (!stretch) return []
    const length = Math.hypot(...minus(to, from))
    const ends = [stretch.start, stretch.end].map((t) =>
      dot(minus(go(from, [(to[0] - from[0]) / length, (to[1] - from[1]) / length], t), wall.from), wallDirection(wall)),
    )
    return [{ start: Math.max(0, Math.min(...ends)), end: Math.min(wallLength(wall), Math.max(...ends)) }]
  })
  return found
    .sort((a, b) => a.start - b.start)
    .reduce<{ start: number; end: number }[]>((all, one) => {
      const last = all.at(-1)
      if (last && one.start - last.end < 0.1) last.end = Math.max(last.end, one.end)
      else all.push({ ...one })
      return all
    }, [])
}
