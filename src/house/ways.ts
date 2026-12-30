/** Whether one can still walk through a room: from door to door, and to what one uses. */
import { CATALOG, objectSize } from './catalog.js'
import { type Column, column, columnsOf } from './filled.js'
import { depthAt, type Face, faceOff, faceT, footprint, frontOf, liftOf, roomFaces } from './place.js'
import { bounds, pointInPolygon, wallPoint } from './plan.js'
import type { Floor, HouseObject, P2, Room } from './schema.js'
import { isStairs } from './stairs.js'

/** Of the squares it is walked on, in metres. */
const STEP = 0.1
/** Half of what one needs to get through. */
const REACH = 0.26
/** So far from a door, or from a thing, one has to stand to use it. */
const AT_DOOR = 0.42
const AT_THING = 0.32
/** Nobody has to get to the front of what is smaller. */
const LARGE = 0.6
/** One gets into what is that deep from its long sides: a bed. */
const LONG = 1.5

/** The same past a thing, less by half a square: whether there are squares in a narrow way is chance. */
const PAST = REACH - STEP / 2
/** One steps onto what is lower, and walks under what is higher. */
const ONTO = 0.25
const UNDER = 1.9
/** What one sits on, or puts aside: as far across, as high, and so near to the thing it belongs to. */
const SEAT = 0.85
const SEAT_HIGH = 1.3
const BESIDE = 0.35

/** As deep as a shelf for books. */
const THIN = 0.18

/** What one walks around, not over or under. */
export const isInTheWay = (object: HouseObject): boolean => {
  const [width, depth, height] = objectSize(object)
  return liftOf(object) < 0.3 && height > 0.12 && Math.max(width, depth) > 0.24
}

/** The middle of each door and passage of a room, on its wall, with the way into the room. */
export function doorsOf(floor: Floor, faces: Face[]) {
  return faces.flatMap((face) =>
    floor.walls.flatMap((wall) =>
      wall.openings.flatMap((opening) => {
        const at = wallPoint(wall, opening.at)
        const t = faceT(face, at)
        const isThere = Math.abs(faceOff(face, at)) < 0.06 && t > face.lo && t < face.hi
        return opening.type === 'window' || !isThere ? [] : [{ opening, face, t, at }]
      }),
    ),
  )
}

export interface Reach {
  doors: Map<string, Set<number>>
  /** There are ways in, and something stands before all of them. */
  isShut: boolean
  used: Set<string>
}

export class Ways {
  readonly #corner: P2
  readonly #across: number
  /** 1 where one can stand in the empty room. */
  readonly #empty: Uint8Array
  readonly #faces: Face[]
  readonly #doors: P2[]
  /** The same for each opening, but all along it: beside what stands before the middle of a wide one is room as well. */
  readonly #openings: Map<string, P2[]>
  /** The room with what stood in it when it was last asked for. */
  #taken: { objects: readonly HouseObject[]; free: Uint8Array; doors: P2[]; used: HouseObject[] } | undefined

  constructor(floor: Floor, room: Room) {
    const faces = roomFaces(floor, room)
    const [w, s, e, n] = bounds(room.outline)
    this.#faces = faces
    this.#corner = [w, s]
    this.#across = Math.ceil((e - w) / STEP)
    this.#empty = new Uint8Array(this.#across * Math.ceil((n - s) / STEP))
    for (let i = 0; i < this.#empty.length; i++) {
      const p = this.#at(i)
      const isNear = faces.some((face) => {
        const t = faceT(face, p)
        return t > face.lo - REACH && t < face.hi + REACH && Math.abs(faceOff(face, p)) < depthAt(face, t) + REACH
      })
      if (!isNear && pointInPolygon(p, room.outline)) this.#empty[i] = 1
    }
    const there = doorsOf(floor, faces)
    const before = ({ out, dir }: Face, [x, y]: P2, off: number, along = 0): P2 => [
      x + out[0] * off + dir[0] * along,
      y + out[1] * off + dir[1] * along,
    ]
    this.#doors = there.map(({ face, t, at }) => before(face, at, depthAt(face, t) + 0.4))
    this.#openings = new Map(
      there.map(({ opening, face, t, at }) => {
        const reach = Math.max(0, opening.width / 2 - AT_DOOR)
        const count = Math.ceil(reach / 0.3)
        const steps = Array.from({ length: 2 * count + 1 }, (_, i) => (count ? ((i - count) / count) * reach : 0))
        return [opening.id, steps.map((along) => before(face, at, depthAt(face, t) + 0.4, along))]
      }),
    )
  }

  #at(i: number): P2 {
    const [w, s] = this.#corner
    return [w + ((i % this.#across) + 0.5) * STEP, s + (Math.floor(i / this.#across) + 0.5) * STEP]
  }

  #take(free: Uint8Array, object: HouseObject): void {
    const [front, [w, d]] = [frontOf(object.rotation), objectSize(object)]
    for (let i = 0; i < free.length; i++) {
      if (!free[i]) continue
      const p = this.#at(i)
      const [x, y] = [p[0] - object.position[0], p[1] - object.position[1]]
      const isOff =
        Math.abs(x * -front[1] + y * front[0]) >= w / 2 + REACH ||
        Math.abs(x * front[0] + y * front[1]) >= d / 2 + REACH
      if (!isOff) free[i] = 0
    }
  }

  /** A square near a point, or -1. */
  #near(cells: Uint8Array, [x, y]: P2, most: number): number {
    let [best, off] = [-1, most]
    const [w, s] = this.#corner
    const [column, row] = [Math.floor((x - w) / STEP), Math.floor((y - s) / STEP)]
    const reach = Math.ceil(most / STEP)
    for (let j = Math.max(0, row - reach); j <= row + reach; j++)
      for (let k = Math.max(0, column - reach); k <= Math.min(this.#across - 1, column + reach); k++) {
        const i = j * this.#across + k
        if (!cells[i]) continue
        const far = Math.hypot(w + (k + 0.5) * STEP - x, s + (j + 0.5) * STEP - y)
        if (far < off) [best, off] = [i, far]
      }
    return best
  }

  /** Where one gets from a square. */
  #from(free: Uint8Array, begin: number): Uint8Array {
    const reached = new Uint8Array(free.length)
    if (begin < 0) return reached
    reached[begin] = 1
    const next = [begin]
    for (const i of next) {
      const x = i % this.#across
      for (const to of [x ? i - 1 : -1, x < this.#across - 1 ? i + 1 : -1, i - this.#across, i + this.#across]) {
        if (to < 0 || !free[to] || reached[to]) continue
        reached[to] = 1
        next.push(to)
      }
    }
    return reached
  }

  /** Where one has to stand to use it: before it when it has its back to a wall, else at any side of it. */
  #sides(object: HouseObject): P2[] {
    const [front, [w, d]] = [frontOf(object.rotation), objectSize(object)]
    const [x, y] = object.position
    const beside = (right: number, forward: number): P2 => [
      x - front[1] * right + front[0] * forward,
      y + front[0] * right + front[1] * forward,
    ]
    // A low table stands before the middle of a sofa: one gets to it from its ends.
    const before = [0, 1, -1].map((end) => beside(end * Math.max(0, w / 2 - 0.1), d / 2 + REACH))
    const atWall = this.#faces.some((face) => {
      const t = faceT(face, object.position)
      const behind = faceOff(face, object.position) - d / 2 - depthAt(face, t)
      const isThere = t > face.lo && t < face.hi
      return isThere && face.out[0] * front[0] + face.out[1] * front[1] > 0.99 && Math.abs(behind) < 0.15
    })
    const ends = [beside(w / 2 + REACH, 0), beside(-w / 2 - REACH, 0)]
    if (atWall) return d > LONG ? [...before, ...ends] : before
    return [...before, ...ends, beside(0, -d / 2 - REACH)]
  }

  /** Where one gets from the doors: something may stand before one of them, and there may be none. */
  #most(free: Uint8Array, doors: P2[]): { reached: Uint8Array; there: P2[] } {
    let most: { reached: Uint8Array; there: P2[]; size: number } | undefined
    const seen = new Uint8Array(free.length)
    const starts = doors.length ? doors.map((door) => this.#near(free, door, AT_DOOR)) : free.keys()
    for (const start of starts) {
      if (start < 0 || !free[start] || seen[start]) continue
      const reached = this.#from(free, start)
      let size = 0
      for (let i = 0; i < reached.length; i++) if (reached[i]) size += seen[i] = 1
      const there = doors.filter((door) => this.#near(reached, door, AT_DOOR) >= 0)
      if (!most || there.length > most.there.length || (there.length === most.there.length && size > most.size))
        most = { reached, there, size }
    }
    return most ?? { reached: seen, there: [] }
  }

  /** What one gets to, of these. */
  #reachable(free: Uint8Array, doors: P2[], objects: readonly HouseObject[]): { doors: P2[]; used: HouseObject[] } {
    const { reached, there } = this.#most(free, doors)
    return {
      doors: there,
      used: objects.filter(
        (one) =>
          isInTheWay(one) &&
          objectSize(one)[0] >= LARGE &&
          this.#sides(one).some((at) => this.#near(reached, at, AT_THING) >= 0),
      ),
    }
  }

  /** Whether all doors and all that is large can be reached as before once this is there, and it as well. */
  leaves(others: readonly HouseObject[], object: HouseObject): boolean {
    if (this.#taken?.objects !== others) {
      const free = this.#empty.slice()
      for (const one of others) if (isInTheWay(one)) this.#take(free, one)
      this.#taken = { objects: others, free, ...this.#reachable(free, this.#doors, others) }
    }
    if (!isInTheWay(object)) return true
    const { doors, used } = this.#taken
    const free = this.#taken.free.slice()
    this.#take(free, object)
    const now = this.#reachable(free, doors, [...used, object])
    const isUsed = objectSize(object)[0] < LARGE || now.used.includes(object)
    return isUsed && now.doors.length === doors.length && used.every((one) => now.used.includes(one))
  }

  /**
   * Where one gets with these things in it, from its doors, from `open`, points on sides without a wall, and from `ends`,
   * those of stairs by their ids: to which parts of the room the doors and stairs lead (none: something stands before
   * it), and what one gets to of the large things. Of a piece made of parts only these are in the way, and nothing that
   * one puts aside, such as a chair.
   */
  reach(objects: readonly HouseObject[], open: readonly P2[] = [], ends: ReadonlyMap<string, P2[]> = new Map()): Reach {
    const free = this.#empty.slice()
    for (const one of objects) for (const { outline, box } of obstaclesOf(one)) this.#block(free, outline, box)
    const parts: Uint8Array[] = []
    const partsAt = (points: readonly P2[]): Set<number> => {
      const begins = points.map((at) => this.#near(free, at, AT_DOOR)).filter((begin) => begin >= 0)
      return new Set(
        begins.map((begin) => {
          const known = parts.findIndex((part) => part[begin])
          return known < 0 ? parts.push(this.#from(free, begin)) - 1 : known
        }),
      )
    }
    const doors = new Map([...this.#openings, ...ends].map(([id, points]) => [id, partsAt(points)]))
    partsAt(open)
    const isShut = !parts.length && this.#openings.size + open.length > 0
    // Nobody knows how one gets into it, or steps off the stairs there: the largest part.
    if (!parts.length && !isShut) parts.push(this.#most(free, []).reached)
    const isAt = (one: HouseObject) =>
      this.#sides(one).some((at) => parts.some((part) => this.#near(part, at, AT_THING) >= 0))
    const seats = objects.filter((one) => isSeat(one) && isAt(one))
    const used = objects
      .filter(isGoal)
      .filter((one) => isAt(one) || (isLow(one) && seats.some((seat) => isBeside(one, seat))))
    return { doors, isShut, used: new Set(used.map(({ id }) => id)) }
  }

  /** Takes away where one can't stand for a convex shape. */
  #block(free: Uint8Array, outline: P2[], [west, south, east, north]: Column['box']): void {
    const [w, s] = this.#corner
    const rows = free.length / this.#across
    const first = (edge: number, from: number) => Math.max(0, Math.floor((edge - PAST - from) / STEP))
    for (let j = first(south, s); j < rows && s + j * STEP < north + PAST; j++)
      for (let k = first(west, w); k < this.#across && w + k * STEP < east + PAST; k++) {
        const i = j * this.#across + k
        if (free[i] && isNearer(this.#at(i), outline, PAST)) free[i] = 0
      }
  }
}

const hangs = ({ type }: HouseObject) => CATALOG[type]?.stands === 'ceiling'
/** Large things somebody goes to: no plant, no curtain, no mirror that stands at the wall. */
export function isGoal(object: HouseObject): boolean {
  const [width, depth] = objectSize(object)
  if (!isInTheWay(object) || hangs(object) || width < LARGE || depth < THIN) return false
  return !['plant', 'christmastree'].includes(object.type) && obstaclesOf(object).length > 0
}
const isLow = (object: HouseObject) => objectSize(object)[2] <= SEAT_HIGH
const isSeat = (object: HouseObject) => {
  const [width, depth, height] = objectSize(object)
  return isInTheWay(object) && Math.max(width, depth) <= SEAT && height <= SEAT_HIGH
}
const isBeside = (object: HouseObject, seat: HouseObject) =>
  footprint(seat).some((corner) => isNearer(corner, footprint(object), BESIDE))

/** What of a thing one has to walk around. */
export function obstaclesOf(object: HouseObject): Column[] {
  const [width, depth, height] = objectSize(object)
  const lift = liftOf(object)
  if (hangs(object) || Math.max(width, depth) < LARGE || isSeat(object) || lift > UNDER || lift + height < ONTO)
    return []
  const parts = isStairs(object.type) ? undefined : columnsOf(object)
  if (parts) return parts.filter(({ low, high }) => low + lift < UNDER && high + lift > ONTO)
  return [column(footprint(object), lift, lift + height)]
}

/** Whether a point is in a convex outline or nearer to it than this. */
function isNearer([x, y]: P2, outline: P2[], reach: number): boolean {
  let [left, right] = [true, true]
  for (const [i, [ax, ay]] of outline.entries()) {
    const [bx, by] = outline[(i + 1) % outline.length]!
    const [dx, dy, px, py] = [bx - ax, by - ay, x - ax, y - ay]
    const cross = dx * py - dy * px
    if (cross < 0) left = false
    if (cross > 0) right = false
    const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1)))
    if ((px - dx * t) ** 2 + (py - dy * t) ** 2 < reach * reach) return true
  }
  return left || right
}
