/** Somebody who walks through a place: houses and deep water stop them. */
import { farFromPolys } from '../src/scenery/grades.js'
import { depthAt, type Grown, heightAt, standAt } from '../src/scenery/index.js'
import type { Point } from './overview.js'

const EYES = 1.65
/** Metres and radians a second. */
const PACE = 5
const TURN = 1.6
/** How near one gets to a wall, and into the water. */
const WALL = 0.4
const DEEP = 0.4

export interface Keys {
  ahead: number
  aside: number
  turn: number
}

export class Walk {
  /** 0 is north, clockwise; and up. */
  yaw = 0
  pitch = 0
  #at: [number, number] = [0, 0]
  #up = 0
  #goal: readonly [number, number] | undefined
  #grown: Grown

  constructor(grown: Grown) {
    this.#grown = grown
    this.#enter()
  }

  get grown(): Grown {
    return this.#grown
  }

  /** The same place, now with its houses. Whoever stands where one is now begins anew. */
  set grown(grown: Grown) {
    this.#grown = grown
    if (!this.#isFree(this.#at)) this.#enter()
  }

  /** In the first way, a little out of the square, looking back into it. */
  #enter(): void {
    const grown = this.#grown
    this.#goal = undefined
    const [from, to = from] = grown.ways[0]?.line ?? [[0, -12] as [number, number]]
    const long = Math.hypot(to![0] - from![0], to![1] - from![1]) || 1
    const share = Math.min(1, 9 / long)
    const start: [number, number] = [from![0] + (to![0] - from![0]) * share, from![1] + (to![1] - from![1]) * share]
    // Down the way where it begins in the middle of nowhere, else over the square.
    this.#at = this.#isFree(start) ? start : [from![0], from![1]]
    const middle = grown.square.reduce(
      ([x, y], p) => [x + p[0] / grown.square.length, y + p[1] / grown.square.length],
      [0, 0],
    )
    const [east, north] = grown.city
      ? [to![0] - this.#at[0], to![1] - this.#at[1]]
      : [middle[0]! - this.#at[0], middle[1]! - this.#at[1]]
    this.yaw = Math.atan2(east, north)
    this.#up = standAt(grown, this.#at)
  }

  get eyes(): Point {
    return [this.#at[0], this.#at[1], this.#up + EYES]
  }

  look(right: number, up: number): void {
    this.yaw += right
    this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + up))
  }

  /** Straight there, as far as the houses let one. */
  goTo(point: readonly [number, number]): void {
    this.#goal = point
  }

  /** True while something moves. */
  step(seconds: number, { ahead, aside, turn }: Keys): boolean {
    this.yaw += turn * TURN * seconds
    if (ahead || aside) this.#goal = undefined
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)]
    let [east, north] = [sin * ahead + cos * aside, cos * ahead - sin * aside]
    if (this.#goal) {
      ;[east, north] = [this.#goal[0] - this.#at[0], this.#goal[1] - this.#at[1]]
      if (Math.hypot(east, north) < 0.3) this.#goal = undefined
    }
    const long = Math.hypot(east, north)
    if (long && (ahead || aside || this.#goal)) {
      const far = Math.min(PACE * seconds, this.#goal ? long : Infinity)
      this.#go((east / long) * far, (north / long) * far)
    }
    const height = standAt(this.grown, this.#at)
    const left = height - this.#up
    this.#up = Math.abs(left) < 0.005 ? height : this.#up + left * Math.min(1, 9 * seconds)
    return Boolean(ahead || aside || turn || this.#goal || this.#up !== height)
  }

  /** Along a wall rather than not at all. */
  #go(east: number, north: number): void {
    const [x, y] = this.#at
    const ways: [number, number][] = [[x + east, y + north], [x + east, y], [x, y + north]] // prettier-ignore
    // To stay where one is gets one nowhere.
    const to = ways.find((p) => (p[0] !== x || p[1] !== y) && this.#isFree(p))
    if (to) this.#at = to
    else this.#goal = undefined
  }

  #isFree(p: [number, number]): boolean {
    const grown = this.#grown
    const reach = grown.ground.size / 2 + 40
    if (Math.max(Math.abs(p[0]), Math.abs(p[1])) > reach) return false
    // Not on a bridge, a quay or ice.
    const depth = depthAt(grown, p)
    if (depth > DEEP && standAt(grown, p) - heightAt(grown, p) < depth) return false
    return !grown.houses.some(({ id, at, half, rotation }) => {
      const turn = (rotation * Math.PI) / 180
      const [dx, dy] = [p[0] - at[0], p[1] - at[1]]
      const across = Math.abs(dx * Math.cos(turn) + dy * Math.sin(turn))
      const deep = Math.abs(dy * Math.cos(turn) - dx * Math.sin(turn))
      if (across >= half[0] + WALL || deep >= half[1] + WALL) return false
      const polys = grown.footprints?.[id]
      return polys?.length ? farFromPolys(polys, p, WALL) < WALL : true
    })
  }
}
