/** Where grass grows around a house, and what of it is seen from close by: blades, and an edge that grows over what lies beside it. */
import * as THREE from 'three'
import { buildingRect, isUpstairs } from '../house/building.js'
import { stairOpenings } from '../house/place.js'
import { bounds, floorElevation } from '../house/plan.js'
import type { House, P2, Rect, Surface } from '../house/schema.js'
import { splitSurface } from '../house/surface.js'
import { bladeGeometry, FAR_FROM_EDGE } from './blades.js'
import type { Context } from './context.js'
import { rectOutline } from './geometry.js'
import { layersOf, sunken } from './ground.js'
import { hash } from './textures.js'
import type { Field, Materials } from './types.js'
import { footprintOf } from './walls.js'

/** Metres from one value of a field to the next, and how many there are along a side at most. */
const CELL = 0.1
const MOST = 768
/** An area that is higher than this has a side: grass neither grows on it as on the ground nor over its edge. */
const RAISED = 0.05
/** A floor so high above the ground has grass under it only where nobody looks. */
const COVERING = 0.4
/** Edges with a point every so many metres, at most so many of them. */
const STITCH = 0.12
const STITCHES = 6000
/** So far grass grows over an edge, metres. */
const [LEAST, FARTHEST] = [0.02, 0.13]
/** It begins so far beside the edge, and lies so high above what is below it. */
const [SLOPE, LIFT] = [0.05, 0.002]

/** For each point of the plan how far it is into the grass, in metres; negative outside of it. Beyond its rectangle all is as at its edge. */
export class GrassField implements Field {
  readonly columns: number
  readonly rows: number
  readonly values: Float32Array
  /** How high the grass lies there. */
  readonly heights: Float32Array

  constructor(
    readonly rect: Rect,
    grass: boolean,
    cell = CELL,
  ) {
    const [w, s, e, n] = rect
    this.columns = Math.max(2, Math.ceil((e - w) / cell))
    this.rows = Math.max(2, Math.ceil((n - s) / cell))
    this.values = new Float32Array(this.columns * this.rows).fill(grass ? FAR_FROM_EDGE : -FAR_FROM_EDGE)
    this.heights = new Float32Array(this.values.length)
  }

  /** Lays an area over what is there: with grass at this height, or without. */
  lay(outline: P2[], height?: number): void {
    const { columns, rows, values, heights } = this
    const [w, s, e, n] = this.rect
    const [dx, dy] = [(e - w) / columns, (n - s) / rows]
    const reach = FAR_FROM_EDGE
    const cells = (low: number, high: number, start: number, step: number, most: number) =>
      [
        Math.max(0, Math.floor((low - reach - start) / step)),
        Math.min(most, Math.ceil((high + reach - start) / step)),
      ] as const
    const [west, south, east, north] = bounds(outline)
    const [i0, i1] = cells(west, east, w, dx, columns)
    const [j0, j1] = cells(south, north, s, dy, rows)
    const wide = i1 - i0
    if (wide <= 0 || j1 <= j0) return
    // How near the outline is: each edge only for what is around it.
    const near = new Float32Array(wide * (j1 - j0)).fill(reach * reach)
    const crossings: number[][] = Array.from({ length: j1 - j0 }, () => [])
    outline.forEach(([px, py], k) => {
      const [qx, qy] = outline[(k + 1) % outline.length]!
      const [ex, ey] = [qx - px, qy - py]
      const long = ex * ex + ey * ey || 1
      const [a0, a1] = cells(Math.min(px, qx), Math.max(px, qx), w, dx, columns)
      const [b0, b1] = cells(Math.min(py, qy), Math.max(py, qy), s, dy, rows)
      for (let j = b0; j < b1; j++) {
        const y = s + (j + 0.5) * dy
        if (qy > y !== py > y) crossings[j - j0]!.push(px + ((y - py) * ex) / ey)
        for (let i = a0; i < a1; i++) {
          const x = w + (i + 0.5) * dx
          const along = Math.min(1, Math.max(0, ((x - px) * ex + (y - py) * ey) / long))
          const [ox, oy] = [px + along * ex - x, py + along * ey - y]
          const at = (j - j0) * wide + i - i0
          const far = ox * ox + oy * oy
          if (far < near[at]!) near[at] = far
        }
      }
    })
    for (let j = j0; j < j1; j++) {
      const row = crossings[j - j0]!.sort((a, b) => a - b)
      let passed = 0
      for (let i = i0; i < i1; i++) {
        const x = w + (i + 0.5) * dx
        while (passed < row.length && row[passed]! <= x) passed++
        const distance = Math.sqrt(near[(j - j0) * wide + i - i0]!)
        const inside = passed % 2 ? distance : -distance
        const k = j * columns + i
        if (height === undefined) values[k] = Math.min(values[k]!, -inside)
        else if (inside > values[k]! || inside > 0) {
          values[k] = Math.max(values[k]!, inside)
          heights[k] = height
        }
      }
    }
  }

  #cell([x, y]: P2): number {
    const [w, s, e, n] = this.rect
    const i = Math.min(this.columns - 1, Math.max(0, Math.floor(((x - w) / (e - w)) * this.columns)))
    const j = Math.min(this.rows - 1, Math.max(0, Math.floor(((y - s) / (n - s)) * this.rows)))
    return j * this.columns + i
  }

  at(point: P2): number {
    return this.values[this.#cell(point)]!
  }

  heightAt(point: P2): number {
    return this.heights[this.#cell(point)]!
  }
}

/** How far a point is inside an outline, as far as that counts; negative outside. */
function depthIn(outline: P2[], x: number, y: number): number {
  let inside = false
  let nearest = FAR_FROM_EDGE * FAR_FROM_EDGE
  let [px, py] = outline.at(-1)!
  for (const [qx, qy] of outline) {
    if (qy > y !== py > y && x < ((px - qx) * (y - qy)) / (py - qy) + qx) inside = !inside
    const [ex, ey] = [qx - px, qy - py]
    const along = Math.min(1, Math.max(0, ((x - px) * ex + (y - py) * ey) / (ex * ex + ey * ey || 1)))
    const [ox, oy] = [px + along * ex - x, py + along * ey - y]
    nearest = Math.min(nearest, ox * ox + oy * oy)
    ;[px, py] = [qx, qy]
  }
  return inside ? Math.sqrt(nearest) : -Math.sqrt(nearest)
}

const isGrass = (lib: Materials, surface: Surface) => splitSurface(surface).name === 'grass' && !lib.isPhoto?.(surface)

type Around = Pick<Context, 'house' | 'view' | 'lib' | 'winter'>

/** What of the house stands on the ground or goes into it. */
function standing(around: Around): P2[][] {
  const { house } = around
  const first = house.floors.findIndex((floor) => floorElevation(house, floor.id) >= 0)
  // The lowest storey goes down to the ground, however high its floor is.
  const low = house.floors.filter((floor, i) => {
    const elevation = floorElevation(house, floor.id)
    return elevation >= 0 && (elevation < COVERING || (i === first && !isUpstairs(house)))
  })
  const block = buildingRect(house)
  return [
    ...sunken({ ...around, roofs: [], lit: false }, 0),
    ...low.flatMap(({ rooms }) => rooms.map(({ outline }) => outline)),
    ...low.flatMap(({ walls }) => walls.filter(({ exterior }) => exterior).map((wall) => footprintOf(walls, wall))),
    ...stairOpenings(house, first),
    ...(block ? [rectOutline(block)] : []),
  ]
}

interface Area {
  outline: P2[]
  surface: Surface
  z: number
}

/** The areas on the ground, from the lowest to the highest; each has sides down to it. */
function areasOf({ scene: { zones } }: House): Area[] {
  const { heights } = layersOf(zones)
  return zones.map(({ outline, surface }, i) => ({ outline, surface, z: heights[i]! })).sort((a, b) => a.z - b.z)
}

/** Where this surface is what one sees of the ground. */
export function fieldOf(around: Around, surface: Surface): GrassField {
  const { house } = around
  const areas = areasOf(house)
  const stands = standing(around)
  const corners = [...areas.map(({ outline }) => outline), ...stands].flat()
  const [w, s, e, n] = corners.length ? bounds(corners) : house.scene.plot
  // So far around them that what is at its edge is as all that is beyond.
  const cell = Math.max(CELL, (Math.max(e - w, n - s) + 2 * FAR_FROM_EDGE) / (MOST - 4))
  const margin = FAR_FROM_EDGE + 2 * cell
  const rect: Rect = [w - margin, s - margin, e + margin, n + margin]
  const field = new GrassField(rect, house.scene.ground === surface, cell)
  for (const { outline, surface: own, z } of areas) field.lay(outline, own === surface && z < RAISED ? z : undefined)
  for (const outline of stands) field.lay(outline)
  return field
}

/** Grass over the edges of all that lies in it, thinner from there on: triangles whose points say how much of it is there. */
function fringe(house: House, field: GrassField, surface: Surface, material: THREE.Material): THREE.Mesh | undefined {
  const [position, normal, uv, color] = [[], [], [], []] as [number[], number[], number[], number[]]
  const areas = areasOf(house).filter(({ z }) => z < RAISED)
  const length = areas.reduce((sum, { outline }) => sum + lengthOf(outline), 0)
  const stitch = Math.max(STITCH, length / STITCHES)
  const corner = ([x, y]: P2, z: number, share: number) => {
    position.push(x, z, -y)
    normal.push(0, 1, 0)
    uv.push(x, y)
    color.push(1, 1, 1, share)
  }
  for (const [k, { outline, surface: own, z }] of areas.entries()) {
    if (own === surface) continue
    // Only what is near can lie on it.
    const [w, s, e, n] = bounds(outline)
    const above = areas.slice(k + 1).filter((one) => {
      const [west, south, east, north] = bounds(one.outline)
      return west < e && east > w && south < n && north > s
    })
    outline.forEach((p, i) => {
      const q = outline[(i + 1) % outline.length]!
      const l = Math.sqrt((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2)
      if (l < 0.01) return
      const along: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]
      let into: P2 = [-along[1], along[0]]
      const middle: P2 = [(p[0] + q[0]) / 2 + into[0] * 0.01, (p[1] + q[1]) / 2 + into[1] * 0.01]
      if (depthIn(outline, ...middle) < 0) into = [-into[0], -into[1]]
      const at = (t: number, deep: number): P2 => [
        p[0] + along[0] * t + into[0] * deep,
        p[1] + along[1] * t + into[1] * deep,
      ]
      const steps = Math.max(1, Math.ceil(l / stitch))
      const points = Array.from({ length: steps + 1 }, (_, n) => {
        const t = (l * n) / steps
        const [x, y] = at(t, 0)
        // Wide waves, and a tuft here and there. By the place, so that two edges meet at their corner.
        const wave =
          0.5 + 0.5 * Math.sin(x * 2.3 + 1.7 * Math.sin(y * 1.9)) * Math.sin(y * 2.7 + 1.3 * Math.sin(x * 1.3))
        const tuft = hash(Math.round(x * 50), Math.round(y * 50), 771)
        const deep = LEAST + (FARTHEST - LEAST) * (0.45 * wave + 0.55 * tuft * tuft)
        const over = above.some((one) => depthIn(one.outline, ...at(t, 0.04)) > 0)
        return {
          foot: at(t, -SLOPE),
          ground: field.heightAt(at(t, -0.16)) + LIFT,
          edge: at(t, 0),
          end: at(t, deep),
          grows: !over && field.at(at(t, -0.16)) > 0,
        }
      })
      for (let n = 0; n < steps; n++) {
        const [a, b] = [points[n]!, points[n + 1]!]
        if (!a.grows || !b.grows) continue
        const top = z + LIFT
        // Seen from above, whichever way the outline goes.
        const turn = along[0] * into[1] - along[1] * into[0] > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
        const quad = (...corners: [P2, number, number][]) => turn.forEach((m) => corner(...corners[m]!))
        // Up its side, which would be a line around it, and in over it.
        quad([a.foot, a.ground, 1], [b.foot, b.ground, 1], [b.edge, top, 1], [a.edge, top, 1])
        quad([a.edge, top, 1], [b.edge, top, 1], [b.end, top, 0], [a.end, top, 0])
      }
    })
  }
  if (!position.length) return undefined
  const geometry = new THREE.BufferGeometry()
  const set = (name: string, values: number[], size: number) =>
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
  set('position', position, 3)
  set('normal', normal, 3)
  set('uv', uv, 2)
  set('color', color, 4)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  // Who points at the edge of a way means the way.
  mesh.raycast = () => {}
  return mesh
}

const lengthOf = (outline: P2[]) =>
  outline.reduce((sum, p, i) => {
    const q = outline[(i + 1) % outline.length]!
    return sum + Math.sqrt((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2)
  }, 0)

/** The blades and the edges of all grass around a house. Nothing in winter, when there is snow on it. */
export function buildLawn(around: Around): THREE.Mesh[] {
  const { house, lib, winter } = around
  if (winter || !lib.blades) return []
  const surfaces = new Set([house.scene.ground, ...areasOf(house).map(({ surface }) => surface)])
  return [...surfaces]
    .filter((surface) => isGrass(lib, surface))
    .flatMap((surface) => {
      const field = fieldOf(around, surface)
      if (!field.values.some((value) => value > 0)) return []
      const { material, dispose } = lib.blades!(surface, field)
      const geometry = bladeGeometry(field.rect)
      // Who takes the house down disposes of its shapes only: surfaces belong to the library, but this one is for this house.
      geometry.addEventListener('dispose', dispose)
      const blades = new THREE.Mesh(geometry, material)
      blades.receiveShadow = true
      const edge = lib.creeping && fringe(house, field, surface, lib.creeping(surface))
      return edge ? [edge, blades] : [blades]
    })
}
