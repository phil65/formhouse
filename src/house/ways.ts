/** Whether one can still walk through a room: from door to door, and to what one uses. */
import { CATALOG, objectSize } from './catalog.js'
import { type Column, column, columnsOf } from './filled.js'
import { Grid, isNearer, REACH, STEP } from './grid.js'
import { takesRoom } from './meant.js'
import { depthAt, type Face, faceOff, faceT, footprint, frontOf, liftOf, roomFaces } from './place.js'
import { bounds, pointInPolygon, wallPoint } from './plan.js'
import type { Floor, House, HouseObject, P2, Room } from './schema.js'
import { isStairs } from './stairs.js'

/** So far from a door, or from a thing, one has to stand to use it. */
export const AT_DOOR = 0.42
export const AT_THING = 0.32
/** Nobody has to get to the front of what is smaller. */
const LARGE = 0.6
/** One gets into what is that deep from its long sides: a bed. */
const LONG = 1.5

/** One steps onto what is lower, and walks under what is higher. */
const ONTO = 0.25
const UNDER = 1.9
/** What one sits on, or puts aside: as far across, as high, and so near to the thing it belongs to. */
const SEAT = 0.85
const SEAT_HIGH = 1.3
const BESIDE = 0.35

/** As deep as a shelf for books. */
const THIN = 0.18
const EYES = 1.55

export type Access = 'seat' | 'counter'

/** Those among which a thing is: what it stands on says how high it is. */
type Things = Pick<House, 'objects'>

const atEyeLevel = (house: Things, one: HouseObject): boolean => {
  const low = liftOf(house, one)
  return low < EYES && low + objectSize(one)[2] > EYES
}

/** What one walks around, not over or under. */
export const isInTheWay = (house: Things, object: HouseObject): boolean => {
  const [width, depth, height] = objectSize(object)
  return takesRoom(object) && liftOf(house, object) < 0.3 && height > 0.12 && Math.max(width, depth) > 0.24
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
  readonly #grid: Grid
  readonly #queue: Uint32Array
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
    this.#faces = faces
    const box = bounds(room.outline)
    this.#grid = new Grid(box)
    this.#queue = new Uint32Array(this.#grid.count)
    this.#empty = new Uint8Array(this.#grid.count)
    this.#grid.open(this.#empty, room.outline, box)
    for (const face of faces) {
      const [lo, hi, off] = [face.lo - REACH, face.hi + REACH, face.depth + REACH]
      if (lo >= hi) continue
      const [ox, oy] = face.origin
      const [dx, dy] = face.dir
      const [nx, ny] = face.out
      const strip = bounds([
        [ox + dx * lo + nx * off, oy + dy * lo + ny * off],
        [ox + dx * lo - nx * off, oy + dy * lo - ny * off],
        [ox + dx * hi + nx * off, oy + dy * hi + ny * off],
        [ox + dx * hi - nx * off, oy + dy * hi - ny * off],
      ])
      for (const i of this.#grid.within(strip)) {
        if (!this.#empty[i]) continue
        const p = this.#grid.at(i)
        const t = faceT(face, p)
        if (t > lo && t < hi && Math.abs(faceOff(face, p)) < depthAt(face, t) + REACH) this.#empty[i] = 0
      }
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

  #take(free: Uint8Array, object: HouseObject): void {
    const [front, [w, d]] = [frontOf(object.rotation), objectSize(object)]
    // A square around the expanded footprint covers it at any angle.
    const [cx, cy] = object.position
    const radius = Math.sqrt((w / 2 + REACH) ** 2 + (d / 2 + REACH) ** 2) + STEP
    for (const i of this.#grid.within([cx - radius, cy - radius, cx + radius, cy + radius])) {
      if (!free[i]) continue
      const p = this.#grid.at(i)
      const [x, y] = [p[0] - object.position[0], p[1] - object.position[1]]
      const isOff =
        Math.abs(x * -front[1] + y * front[0]) >= w / 2 + REACH ||
        Math.abs(x * front[0] + y * front[1]) >= d / 2 + REACH
      if (!isOff) free[i] = 0
    }
  }

  /** Where one gets from a square. */
  #from(free: Uint8Array, begin: number): Uint8Array {
    const reached = new Uint8Array(free.length)
    if (begin < 0) return reached
    reached[begin] = 1
    const queue = this.#queue
    queue[0] = begin
    let end = 1
    const visit = (to: number) => {
      if (!free[to] || reached[to]) return
      reached[to] = 1
      queue[end++] = to
    }
    const { across } = this.#grid
    for (let k = 0; k < end; k++) {
      const i = queue[k]!
      const x = i % across
      if (x) visit(i - 1)
      if (x < across - 1) visit(i + 1)
      if (i >= across) visit(i - across)
      if (i + across < free.length) visit(i + across)
    }
    return reached
  }

  /** Where one gets from the doors: something may stand before one of them, and there may be none. */
  #most(free: Uint8Array, doors: P2[]): { reached: Uint8Array; there: P2[] } {
    let most: { reached: Uint8Array; there: P2[]; size: number } | undefined
    const seen = new Uint8Array(free.length)
    const starts = doors.length ? doors.map((door) => this.#grid.near(free, door, AT_DOOR)) : free.keys()
    for (const start of starts) {
      if (start < 0 || !free[start] || seen[start]) continue
      const reached = this.#from(free, start)
      let size = 0
      for (let i = 0; i < reached.length; i++) if (reached[i]) size += seen[i] = 1
      const there = doors.filter((door) => this.#grid.near(reached, door, AT_DOOR) >= 0)
      if (!most || there.length > most.there.length || (there.length === most.there.length && size > most.size))
        most = { reached, there, size }
    }
    return most ?? { reached: seen, there: [] }
  }

  /** What one gets to, of these. */
  #reachable(free: Uint8Array, doors: P2[], objects: readonly HouseObject[], house: Things) {
    const { reached, there } = this.#most(free, doors)
    return {
      reached,
      doors: there,
      used: objects.filter(
        (one) =>
          isInTheWay(house, one) &&
          objectSize(one)[0] >= LARGE &&
          sidesOf(one, this.#faces)
            .flat()
            .some((at) => this.#grid.near(reached, at, AT_THING) >= 0),
      ),
    }
  }

  /** Whether all doors and all that is large can be reached as before once this is there, and it as well. */
  leaves(others: readonly HouseObject[], object: HouseObject, access?: ReadonlyMap<string, Access>): boolean {
    const house = { objects: others as HouseObject[] }
    if (this.#taken?.objects !== others) {
      const free = this.#empty.slice()
      for (const one of others) if (isInTheWay(house, one)) this.#take(free, one)
      this.#taken = { objects: others, free, ...this.#reachable(free, this.#doors, others, house) }
    }
    const blocks = isInTheWay(house, object)
    if (!blocks && (!access?.size || !atEyeLevel(house, object))) return true
    const { doors, used } = this.#taken
    const free = this.#taken.free.slice()
    if (blocks) this.#take(free, object)
    const now = this.#reachable(free, doors, [...used, object], house)
    const isUsed = !blocks || objectSize(object)[0] < LARGE || now.used.includes(object)
    if (!isUsed || now.doors.length !== doors.length || !used.every((one) => now.used.includes(one))) return false
    if (!access?.size) return true
    const all = [...others, object]
    const near = (p: P2) => this.#grid.near(now.reached, p, AT_THING) >= 0
    return all.every((one) => {
      const need = access.get(one.id)
      if (!need) return true
      if (need === 'seat') return sidesOf(one, this.#faces).flat().some(near)
      return this.#canServe(one, all, near)
    })
  }

  /** Keep a way along the back of a counter as well as a spot at the front for a customer. */
  #canServe(counter: HouseObject, all: HouseObject[], near: (p: P2) => boolean): boolean {
    const [x, y] = counter.position
    const [dx, dy] = frontOf(counter.rotation)
    const [width, depth] = objectSize(counter)
    const off = depth / 2 + REACH
    if (!near([x + dx * off, y + dy * off])) return false
    const end = Math.max(0, width / 2 - REACH)
    if (![-end, 0, end].every((t) => near([x - dx * off - dy * t, y - dy * off + dx * t]))) return false
    if (!this.#doors.length) return true
    // A doorway in front with no return wall or tall stock in the way.
    const high = all
      .filter((other) => other !== counter && atEyeLevel({ objects: all }, other))
      .map((other) => footprint(other))
    return this.#doors.some(([a, b]) => {
      if ((a - x) * dx + (b - y) * dy < off) return false
      const steps = Math.ceil(Math.max(Math.abs(a - x), Math.abs(b - y)) / STEP)
      for (let i = 1; i < steps; i++) {
        const p: P2 = [x + ((a - x) * i) / steps, y + ((b - y) * i) / steps]
        if (!this.#empty[this.#grid.cell(p)] || high.some((shape) => pointInPolygon(p, shape))) return false
      }
      return true
    })
  }

  /**
   * Where one gets with these things in it, from its doors, from `open`, points on sides without a wall, and from `ends`,
   * those of stairs by their ids: to which parts of the room the doors and stairs lead (none: something stands before
   * it), and what one gets to of the large things. Of a piece made of parts only these are in the way, and nothing that
   * one puts aside, such as a chair.
   */
  reach(objects: readonly HouseObject[], open: readonly P2[] = [], ends: ReadonlyMap<string, P2[]> = new Map()): Reach {
    const house = { objects: objects as HouseObject[] }
    const free = this.#empty.slice()
    for (const one of objects) for (const column of obstaclesOf(house, one)) this.#grid.block(free, column)
    const parts: Uint8Array[] = []
    const partsAt = (points: readonly P2[]): Set<number> => {
      const begins = points.map((at) => this.#grid.near(free, at, AT_DOOR)).filter((begin) => begin >= 0)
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
      sidesOf(one, this.#faces)
        .flat()
        .some((at) => parts.some((part) => this.#grid.near(part, at, AT_THING) >= 0))
    const seats = objects.filter((one) => isSeat(house, one) && isAt(one))
    const used = objects
      .filter((one) => isGoal(house, one))
      .filter((one) => isAt(one) || (isLow(one) && seats.some((seat) => isBeside(one, seat))))
    return { doors, isShut, used: new Set(used.map(({ id }) => id)) }
  }
}

/**
 * Where one has to stand to use it: first all that is before it, then its other sides, unless it has its back to a wall.
 * `faces`: those of its room.
 */
export function sidesOf(object: HouseObject, faces: readonly Face[]): [before: P2[], others: P2[]] {
  const [front, [w, d]] = [frontOf(object.rotation), objectSize(object)]
  const [x, y] = object.position
  const beside = (right: number, forward: number): P2 => [
    x - front[1] * right + front[0] * forward,
    y + front[0] * right + front[1] * forward,
  ]
  // A low table stands before the middle of a sofa: one gets to it from its ends.
  const before = [0, 1, -1].map((end) => beside(end * Math.max(0, w / 2 - 0.1), d / 2 + REACH))
  const atWall = faces.some((face) => {
    const t = faceT(face, object.position)
    const behind = faceOff(face, object.position) - d / 2 - depthAt(face, t)
    const isThere = t > face.lo && t < face.hi
    return isThere && face.out[0] * front[0] + face.out[1] * front[1] > 0.99 && Math.abs(behind) < 0.15
  })
  const ends = [beside(w / 2 + REACH, 0), beside(-w / 2 - REACH, 0)]
  if (atWall) return [before, d > LONG ? ends : []]
  return [before, [...ends, beside(0, -d / 2 - REACH)]]
}

/** From the ceiling: its `lift` is how far below that it ends, and nobody walks around it. */
export const hangs = ({ type }: HouseObject) => CATALOG[type]?.stands === 'ceiling'
/** Large things somebody goes to: no plant, no curtain, no mirror that stands at the wall. */
export function isGoal(house: Things, object: HouseObject): boolean {
  const [width, depth] = objectSize(object)
  if (!isInTheWay(house, object) || hangs(object) || width < LARGE || depth < THIN) return false
  return !['plant', 'christmastree'].includes(object.type) && obstaclesOf(house, object).length > 0
}
export const isLow = (object: HouseObject) => objectSize(object)[2] <= SEAT_HIGH
export const isSeat = (house: Things, object: HouseObject) => {
  const [width, depth, height] = objectSize(object)
  return isInTheWay(house, object) && Math.max(width, depth) <= SEAT && height <= SEAT_HIGH
}
export const isBeside = (object: HouseObject, seat: HouseObject) =>
  footprint(seat).some((corner) => isNearer(corner, footprint(object), BESIDE))

/** What of a thing one has to walk around. */
export function obstaclesOf(house: Things, object: HouseObject): Column[] {
  const [width, depth, height] = objectSize(object)
  const lift = liftOf(house, object)
  if (!takesRoom(object) || hangs(object) || Math.max(width, depth) < LARGE || isSeat(house, object)) return []
  if (lift > UNDER || lift + height < ONTO) return []
  const parts = isStairs(object.type) ? undefined : columnsOf(object)
  if (parts) return parts.filter(({ low, high }) => low + lift < UNDER && high + lift > ONTO)
  return [column(footprint(object), lift, lift + height)]
}
