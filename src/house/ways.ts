/** Whether one can still walk through a room: from door to door, and to what one uses. */
import { objectSize } from './catalog.js'
import { depthAt, type Face, faceOff, faceT, frontOf, liftOf, roomFaces } from './place.js'
import { bounds, pointInPolygon, wallPoint } from './plan.js'
import type { Floor, HouseObject, P2, Room } from './schema.js'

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

export class Ways {
  readonly #corner: P2
  readonly #across: number
  /** 1 where one can stand in the empty room. */
  readonly #empty: Uint8Array
  readonly #faces: Face[]
  readonly #doors: P2[]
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
    this.#doors = doorsOf(floor, faces).map(({ face, t, at: [x, y] }) => {
      const off = depthAt(face, t) + 0.4
      return [x + face.out[0] * off, y + face.out[1] * off]
    })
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
}
