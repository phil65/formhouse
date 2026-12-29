/** The windows of a house from a distance, one face each: `WindowMaterial` draws what is in them. */
import * as THREE from 'three'
import type { Part, Rect, Surface } from '../../house/schema.js'
import { chance } from '../../scenery/dice.js'
import { cross, dot, type Frame, place, rect, toThree } from '../geometry.js'
import { PANE, surfaceColor } from '../materials.js'
import type { Materials } from '../types.js'
import { lampOf, WINDOW } from '../windows.js'

/** How likely there is light behind a shop window, and behind the others of a storey: at home, and where in some offices all are still there. */
const LIT = { shop: 0.9, home: [0.3, 0.75], high: [0.12, 0.68] } as const
/** A house with more storeys is no home of a few people. */
const HOME = 4
/** A window as wide as this, that begins as low, belongs to a shop. */
const SHOP = { wide: 1.9, sill: 0.6 }
/** Glass without anything before it has a window every so many metres. */
const USUAL = 1.4
/** How far bars before a pane may be from where they would be with equal steps. */
const UNEVEN = 0.12
/** Glass between them that is no wider or higher is there, but no window: it stays dark. */
export const SMALL = 0.12
/** From a pane to what lies on it. */
const BEFORE = 0.03

/** Which windows of a house have light: always the same ones in the same house. `joined` shifts them by its plot. */
export class Lights {
  constructor(
    private readonly who: string,
    private readonly storeys: number,
  ) {}

  /** `storey`: those with the same one have about as many. */
  lamp(storey: string | number, id: string, isShop = false): number {
    const [least, most] = this.storeys > HOME ? LIT.high : LIT.home
    const share = isShop ? LIT.shop : least + (most - least) * chance(this.who, 'storey', storey)
    return lampOf(share, chance(this.who, 'window', id))
  }

  ofOpening(floor: number, { id, width, sill }: { id: string; width: number; sill: number }): number {
    return this.lamp(floor, id, !floor && width >= SHOP.wide && sill <= SHOP.sill)
  }
}

export class Panes {
  readonly #position: number[] = []
  readonly #normal: number[] = []
  readonly #uv: number[] = []
  readonly #color: number[] = []
  readonly #window: number[] = []

  /** `c`: how far out of the frame it lies. `panes`: side by side; less than 0 for a row of windows without frames. */
  add(
    frame: Frame,
    [x0, z0, x1, z1]: Rect,
    c: number,
    { panes, lamp, surface }: { panes: number; lamp: number; surface?: Surface },
  ): void {
    // prettier-ignore
    const [wide, high] = [x1 - x0, z1 - z0]
    const points = rect(x0, z0, x1, z1)
    const { r, g, b } = surface === undefined ? { r: 1, g: 1, b: 1 } : surfaceColor(surface)
    const normal = toThree(frame.c)
    const isMirrored = dot(cross(frame.a, frame.b), frame.c) < 0
    for (const i of isMirrored ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
      const [x, z] = points[i]!
      this.#position.push(...toThree(place(frame, x, z, c)))
      this.#normal.push(...normal)
      this.#uv.push(x - x0, z - z0)
      this.#color.push(r, g, b)
      this.#window.push(wide, high, panes, lamp)
    }
  }

  meshes(lib: Materials): THREE.Mesh[] {
    if (!this.#position.length) return []
    const geometry = new THREE.BufferGeometry()
    const lists = { position: [this.#position, 3], normal: [this.#normal, 3], uv: [this.#uv, 2], color: [this.#color, 3], [WINDOW]: [this.#window, 4] } as const // prettier-ignore
    for (const [name, [list, size]] of Object.entries(lists))
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
    return [new THREE.Mesh(geometry, lib.windows!())]
  }
}

/** Panes in frames of their own get a light as well: those of a house whose shape is no plain block. */
export function lightUp(group: THREE.Object3D, lib: Materials, lights: Lights): void {
  if (!lib.windows) return
  const glass = lib.glass(false)
  const visit = (node: THREE.Object3D, id: string) => {
    const own = typeof node.userData.id === 'string' ? node.userData.id : id
    if (node instanceof THREE.Mesh && node.material === glass) {
      const { count } = (node.geometry as THREE.BufferGeometry).attributes.position!
      const lamp = lights.lamp('all', own)
      node.geometry.setAttribute(WINDOW, new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [1, 1, 1, lamp]).flat(), 4)) // prettier-ignore
      node.material = lib.windows!(true)
    }
    for (const child of node.children) visit(child, own)
  }
  visit(group, '')
}

export const isPane = ({ surface }: Part): boolean => surface === PANE

type Span = readonly [from: number, to: number]
/** What a thing has before its front: from its left to its right, from below to above. */
interface Flat {
  x: Span
  z: Span
  front: number
  back: number
}
const flatOf = ({ size, at: [x, y, z] = [0, 0, 0] }: Part): Flat => {
  const [w, d, h] = size!
  return { x: [x - w / 2, x + w / 2], z: [z, z + h], front: y - d / 2, back: y + d / 2 }
}
const covers = ([a, b]: Span, [c, d]: Span, by: number) => a <= c + by && b >= d - by

/** What is left of a stretch between those that lie on it. */
function between([from, to]: Span, taken: readonly Span[]): Span[] {
  const free: Span[] = []
  let at = from
  for (const [a, b] of [...taken, [to, to] as const].toSorted((one, other) => one[0] - other[0])) {
    if (a - at > 1e-3) free.push([at, Math.min(a, to)])
    at = Math.max(at, b)
  }
  return free
}

/**
 * A large pane behind piers and bands is many windows: a face for each row of them between two bands, cut where the piers are.
 * All parts are of one thing.
 */
export function rowsOf(pane: Part, parts: readonly Part[]): { x: Span; z: Span; count: number }[] {
  const own = flatOf(pane)
  const before = parts
    .filter((part) => part !== pane && !part.rotate)
    .map(flatOf)
    .filter(({ front, back }) => front < own.front - 1e-3 && back > own.front - BEFORE)
  const bars = before.filter(({ x, z }) => covers(z, own.z, 0.3) && x[1] > own.x[0] && x[0] < own.x[1])
  const bands = before.filter(({ x, z }) => covers(x, own.x, 0.06) && z[1] > own.z[0] && z[0] < own.z[1])
  const rows = between(own.z, bands.map(({ z }) => z)) // prettier-ignore
  const [from, to] = own.x
  const long = to - from
  const cuts = bars
    .map(({ x }) => (x[0] + x[1]) / 2)
    .filter((x) => x > from + SMALL && x < to - SMALL)
    .toSorted((a, b) => a - b)
  const count = cuts.length ? cuts.length + 1 : Math.max(1, Math.round(long / USUAL))
  const isEven = cuts.every((x, i) => Math.abs(x - from - ((i + 1) * long) / count) < UNEVEN)
  const columns = isEven ? [own.x] : between(own.x, bars.map(({ x }) => x)) // prettier-ignore
  return rows.flatMap((z) => columns.map((x) => ({ x, z, count: isEven ? count : 1 })))
}
