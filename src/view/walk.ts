/**
 * Someone who walks through a house: where they stand, where they look, and every frame of their way. Walls stop them,
 * doors let them through, stairs lead up and down. Knows no page and no three.js: `cameras.ts` has the keys and the eye.
 */
import type { House, HouseObject, P2 } from '../house/schema.js'
import { upStairs, wayUp } from '../house/stairs.js'
import { standNear, step, type Walker } from '../house/walk.js'

/** Height of the eyes above the feet. */
export const EYES = 1.62
/** Metres and radians per second. */
const PACE = 2.4
const TURN = 1.7

/** What the keys say, each from -1 to 1. */
export interface Steps {
  ahead: number
  /** To the right. */
  aside: number
  /** Clockwise. */
  turn: number
}

/** A place to stand and what one looks at from there. */
export type Standing = Walker & { facing: P2 }

export class Walk implements Walker {
  position: P2
  floor: string | undefined
  height: number
  /** Where one looks: 0 = north, clockwise; and up. */
  yaw = 0
  pitch = 0
  /** Height of the eyes now; follows the steps of a stair softly. */
  eyes: number
  /** Where a tap on the floor leads, and further goals after it: the way up the stairs. */
  #goal: P2 | undefined
  #way: P2[] | undefined
  /** As it was in the last frame. */
  #house: House | undefined

  constructor({ facing, position, floor, height }: Standing) {
    this.position = position
    this.floor = floor
    this.height = height
    this.eyes = height + EYES
    // A little below the eyes.
    this.lookAt(facing, height + 1.3)
  }

  /** Somewhere else at once. */
  standAt({ position, floor, height }: Walker): void {
    Object.assign(this, { position, floor, height, eyes: height + EYES })
    this.stop()
  }

  /** At a point of the plan and its height above the ground. */
  lookAt([x, y]: P2, height: number): void {
    const [dx, dy] = [x - this.position[0], y - this.position[1]]
    this.yaw = Math.atan2(dx, dy)
    this.pitch = Math.max(-1, Math.min(0.6, Math.atan2(height - this.height - EYES, Math.hypot(dx, dy))))
  }

  /** Turns the head, in radians: to the right, and up. */
  turnHead(right: number, up: number): void {
    this.yaw += right
    this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + up))
  }

  /** Goes there, as far as the walls allow. */
  goTo(point: P2): void {
    this.#goal = point
    this.#way = undefined
  }

  /** Up the stairs, or down again; false when they lead nowhere from here. */
  climb(house: House, stairs: HouseObject): boolean {
    const from = house.floors.findIndex((f) => f.id === stairs.floor)
    const above = house.floors[from + 1]
    if (from < 0 || !above) return false
    const up = this.floor === stairs.floor
    if (!up && this.floor !== above.id) return false
    const way = up ? wayUp(stairs) : wayUp(stairs).reverse()
    // From the middle of them it goes on, not back to where they begin; nor at their end, where a wall may be behind one.
    const far = way.map(([x, y]) => Math.hypot(x - this.position[0], y - this.position[1]))
    const nearest = far.indexOf(Math.min(...far))
    const begins = nearest < 2 && far[nearest]! < 0.3
    if (begins || upStairs(stairs, this.position) !== undefined) way.splice(0, nearest + 1)
    this.#goal = way.shift()
    this.#way = way
    return true
  }

  stop(): void {
    this.#goal = this.#way = undefined
  }

  /** One frame of walking; true while something moves. */
  stride(house: House, seconds: number, { ahead, aside, turn }: Steps): boolean {
    if (this.#house && this.#house !== house) this.#keepFeet(house)
    this.#house = house
    this.yaw += turn * TURN * seconds
    const [dx, dy] = ahead || aside ? this.#byKeys(ahead, aside) : this.#towardsGoal(seconds)
    const moving = dx !== 0 || dy !== 0
    if (moving) {
      const next = step(house, this, [dx * PACE * seconds, dy * PACE * seconds])
      const got = Math.hypot(next.position[0] - this.position[0], next.position[1] - this.position[1])
      // Something is in the way.
      if (got < PACE * seconds * 0.15) this.stop()
      Object.assign(this, next)
    }
    const height = this.height + EYES
    this.eyes += (height - this.eyes) * Math.min(1, seconds * 9)
    if (Math.abs(height - this.eyes) < 0.002) this.eyes = height
    return moving || turn !== 0 || this.#goal !== undefined || this.eyes !== height
  }

  /** Somebody has built meanwhile: on the floor as it is now, beside a wall that is new. */
  #keepFeet(house: House): void {
    const here = step(house, this, [0, 0])
    if (here !== this) return void Object.assign(this, here)
    const spot = standNear(house, this.floor, this.position)
    if (spot) this.standAt(spot)
  }

  #byKeys(ahead: number, aside: number): P2 {
    this.stop()
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)]
    const length = Math.hypot(ahead, aside)
    return [(sin * ahead + cos * aside) / length, (cos * ahead - sin * aside) / length]
  }

  #towardsGoal(seconds: number): P2 {
    if (!this.#goal) return [0, 0]
    const [dx, dy] = [this.#goal[0] - this.position[0], this.#goal[1] - this.position[1]]
    const far = Math.hypot(dx, dy)
    const there = far < 0.05
    if (there) this.#goal = this.#way?.shift()
    // On the stairs one looks where one goes.
    if (this.#way && far > 0.02) {
      const off = Math.atan2(dx, dy) - this.yaw
      this.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, seconds * 4)
    }
    if (!this.#way?.length) this.#way = undefined
    const by = Math.max(far, PACE * seconds)
    return there ? [0, 0] : [dx / by, dy / by]
  }
}
