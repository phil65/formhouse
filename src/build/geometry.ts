/**
 * Flat polygons in plan coordinates (x east, y north, z up), collected per material and turned into
 * one mesh each. Two kinds of helpers: 2D polygon clipping, and faces / plates / tubes in 3D.
 */
import * as THREE from 'three'
import { area } from '../house/plan.js'
import type { P2, Rect } from '../house/schema.js'

export type V3 = [number, number, number]

/** A half-plane: a linear function, not negative inside. */
export type Half = (p: P2) => number

const EPS = 1e-6

/** Keeps the part of a polygon inside a half-plane. */
export function clip(polygon: P2[], inside: Half): P2[] {
  const out: P2[] = []
  const d = polygon.map((p) => {
    const v = inside(p)
    return Math.abs(v) < EPS ? 0 : v
  })
  polygon.forEach((a, i) => {
    const j = (i + 1) % polygon.length
    const b = polygon[j]!
    const da = d[i]!
    const db = d[j]!
    if (da >= 0) out.push(a)
    if (da * db < 0) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  })
  return Math.abs(area(out)) > EPS ? out : []
}

export function clipAll(polygon: P2[], region: Half[]): P2[] {
  let out = polygon
  for (const half of region) {
    if (out.length === 0) break
    out = clip(out, half)
  }
  return out
}

/** A convex polygon without a convex region, as convex pieces. */
export function subtract(polygon: P2[], region: Half[]): P2[][] {
  if (clipAll(polygon, region).length === 0) return [polygon]
  const pieces: P2[][] = []
  let rest = polygon
  for (const half of region) {
    const outside = clip(rest, (p) => -half(p))
    if (outside.length) pieces.push(outside)
    rest = clip(rest, half)
    if (rest.length === 0) break
  }
  return pieces
}

export function subtractEach(polygons: P2[][], region: Half[]): P2[][] {
  return polygons.flatMap((polygon) => subtract(polygon, region))
}

/** The edges of a convex polygon as half-planes; `inset` moves them inwards. */
export function edges(polygon: P2[], inset: (a: P2, b: P2) => number = () => 0): Half[] {
  const points = counterClockwise(polygon)
  return points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length]!
    const l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (l < EPS) return []
    const by = inset(a, b)
    return [(p: P2) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l - by]
  })
}

export function inset(polygon: P2[], by: number | ((a: P2, b: P2) => number)): P2[] {
  return clipAll(polygon, edges(polygon, typeof by === 'number' ? () => by : by))
}

export function rect(x0: number, y0: number, x1: number, y1: number): P2[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]
}

export function rectOutline(r: Rect): P2[] {
  return rect(...r)
}

export function counterClockwise(polygon: P2[]): P2[] {
  return area(polygon) < 0 ? polygon.toReversed() : polygon
}

/** The polygon itself if it is convex, its triangles if not. */
export function convexParts(polygon: P2[]): P2[][] {
  const points = counterClockwise(polygon)
  const convex = points.every((a, i) => {
    const b = points[(i + 1) % points.length]!
    const c = points[(i + 2) % points.length]!
    return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) >= -EPS
  })
  if (convex) return [points]
  const contour = points.map((p) => new THREE.Vector2(...p))
  return THREE.ShapeUtils.triangulateShape(contour, []).map((t) => t.map((i) => points[i]!))
}

interface Bucket {
  position: number[]
  normal: number[]
  uv: number[]
}

export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const add = (a: V3, b: V3, by = 1): V3 => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by]
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

/** Plan coordinates to three's (y up, north = -z). */
export const toThree = ([x, y, z]: V3): V3 => [x, z, -y]

/** Collects faces and makes one mesh per material. */
export class Builder {
  private buckets = new Map<THREE.Material, Bucket>()
  private shadowless = new Set<THREE.Material>()

  /** Materials that cast no shadow (glass, bulbs). */
  noShadow<M extends THREE.Material>(material: M): M {
    this.shadowless.add(material)
    return material
  }

  /** A flat convex polygon, visible from the side `toward` points to. */
  face(points: V3[], uvs: P2[], material: THREE.Material, toward: V3): void {
    // Written out, without a list for each step: a village has a hundred thousand of them.
    const first = points[0]!
    const count = points.length - 2
    let nx = 0
    let ny = 0
    let nz = 0
    const large: boolean[] = []
    for (let i = 1; i <= count; i++) {
      const p = points[i]!
      const q = points[i + 1]!
      const ax = p[0] - first[0]
      const ay = p[1] - first[1]
      const az = p[2] - first[2]
      const bx = q[0] - first[0]
      const by = q[1] - first[1]
      const bz = q[2] - first[2]
      const x = ay * bz - az * by
      const y = az * bx - ax * bz
      const z = ax * by - ay * bx
      large.push(Math.sqrt(x * x + y * y + z * z) >= 1e-7)
      nx += x
      ny += y
      nz += z
    }
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz)
    if (length < 1e-7) return
    const flip = nx * toward[0] + ny * toward[1] + nz * toward[2] < 0
    const by = flip ? -length : length
    let bucket = this.buckets.get(material)
    if (!bucket) this.buckets.set(material, (bucket = { position: [], normal: [], uv: [] }))
    const { position, normal, uv } = bucket
    const corner = (n: number) => {
      const p = points[n]!
      const t = uvs[n]!
      // Plan coordinates to three's, as `toThree` does.
      position.push(p[0], p[2], -p[1])
      normal.push(nx / by, nz / by, -ny / by)
      uv.push(t[0], t[1])
    }
    for (let i = 1; i <= count; i++) {
      if (!large[i - 1]) continue
      corner(0)
      corner(flip ? i + 1 : i)
      corner(flip ? i : i + 1)
    }
  }

  /** A horizontal (or, with a height function, sloped) polygon over a plan outline; UVs are x, y. */
  level(outline: P2[], z: number | ((p: P2) => number), material: THREE.Material, up = true): void {
    const height = typeof z === 'number' ? () => z : z
    for (const part of convexParts(outline)) {
      this.face(
        part.map((p) => [p[0], p[1], height(p)]),
        part.map((p) => [up ? p[0] : -p[0], p[1]]),
        material,
        [0, 0, up ? 1 : -1],
      )
    }
  }

  /** A vertical strip over a plan segment, from `low` to `high`; UVs are length, height. */
  strip(
    a: P2,
    b: P2,
    low: number | ((p: P2) => number),
    high: number | ((p: P2) => number),
    material: THREE.Material,
    toward: P2,
  ): void {
    const lo = typeof low === 'number' ? () => low : low
    const hi = typeof high === 'number' ? () => high : high
    const l = Math.hypot(b[0] - a[0], b[1] - a[1])
    const points: V3[] = [
      [...a, lo(a)],
      [...b, lo(b)],
      [...b, hi(b)],
      [...a, hi(a)],
    ]
    this.face(
      points,
      points.map((p, i) => [i === 1 || i === 2 ? l : 0, p[2]]),
      material,
      [...toward, 0],
    )
  }

  /** The collected faces as meshes, one per material. */
  meshes(): THREE.Mesh[] {
    return [...this.buckets].map(([material, { position, normal, uv }]) => {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = mesh.receiveShadow = !material.transparent && !this.shadowless.has(material)
      return mesh
    })
  }

  /** A group with the meshes, named and marked for picking. */
  group(id: string, kind: string): THREE.Group {
    const group = new THREE.Group()
    group.name = id
    group.userData = { id, kind }
    const meshes = this.meshes()
    if (meshes.length) group.add(...meshes)
    return group
  }
}

/** All of them, also when there are none: three.js takes `add()` for a mistake. */
export function addAll(group: THREE.Group, nodes: THREE.Object3D[]): void {
  for (const node of nodes) group.add(node)
}

/** A flat coordinate system in space: `a` to the side, `b` up, `c` out of the plane. */
export interface Frame {
  origin: V3
  a: V3
  b: V3
  c: V3
  /** Everything above this `b` is cut off (floor views). */
  top?: number
}

export function place(frame: Frame, a: number, b: number, c: number): V3 {
  return add(add(add(frame.origin, frame.a, a), frame.b, b), frame.c, c)
}

/** A convex polygon in the frame's a/b plane, solid from c0 to c1. `seen`: which faces there are: 0 at c1, 1 at c0, then one for each edge. */
export function plate(
  b: Builder,
  frame: Frame,
  outline: P2[],
  c0: number,
  c1: number,
  material: THREE.Material,
  seen: (face: number) => boolean = () => true,
): void {
  const { top } = frame
  const cut = counterClockwise(top === undefined ? outline : clip(outline, (p) => top - p[1]))
  if (cut.length < 3) return
  const [low, high] = [Math.min(c0, c1), Math.max(c0, c1)]
  const mirror = Math.sign(dot(cross(frame.b, frame.c), frame.a)) || 1
  for (const [i, [c, sign]] of (
    [
      [high, 1],
      [low, -1],
    ] as const
  ).entries()) {
    if (!seen(i)) continue
    b.face(
      cut.map((p) => place(frame, p[0], p[1], c)),
      cut.map((p) => [p[0] * mirror * sign, p[1]]),
      material,
      add([0, 0, 0], frame.c, sign),
    )
  }
  cut.forEach((p, i) => {
    if (!seen(i + 2)) return
    const q = cut[(i + 1) % cut.length]!
    const l = Math.hypot(q[0] - p[0], q[1] - p[1])
    const out = add(add([0, 0, 0], frame.a, q[1] - p[1]), frame.b, p[0] - q[0])
    // Upright edges keep the grain upright.
    const upright = Math.abs(q[1] - p[1]) > Math.abs(q[0] - p[0])
    b.face(
      [
        place(frame, p[0], p[1], low),
        place(frame, q[0], q[1], low),
        place(frame, q[0], q[1], high),
        place(frame, p[0], p[1], high),
      ],
      upright
        ? [
            [low, 0],
            [low, l],
            [high, l],
            [high, 0],
          ]
        : [
            [0, low],
            [l, low],
            [l, high],
            [0, high],
          ],
      material,
      out,
    )
  })
}

/** A frame around an opening: the outline without its inset. */
export function ring(
  b: Builder,
  frame: Frame,
  outer: P2[],
  inner: P2[],
  c0: number,
  c1: number,
  material: THREE.Material,
) {
  for (const piece of subtract(outer, edges(inner))) plate(b, frame, piece, c0, c1, material)
}

/** An axis-aligned box in plan coordinates. */
export function box(b: Builder, [x0, y0, x1, y1]: Rect, z0: number, z1: number, material: THREE.Material): void {
  const outline = rect(x0, y0, x1, y1)
  b.level(outline, z1, material)
  b.level(outline, z0, material, false)
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % 4]!
    b.strip(p, q, z0, z1, material, [q[1] - p[1], p[0] - q[0]])
  })
}

/** A round rod along a line; `arc` = the part of the circle (ridge tiles: the upper half). */
export function rod(
  b: Builder,
  from: V3,
  to: V3,
  radius: number,
  material: THREE.Material,
  { sides = 8, arc = [0, 2 * Math.PI] as P2, ends = true } = {},
): void {
  const along = unit(minus(to, from))
  const length = Math.hypot(...minus(to, from))
  const right = unit(Math.abs(along[2]) > 0.99 ? [1, 0, 0] : cross(along, [0, 0, 1]))
  const up = cross(right, along)
  const spoke = (i: number): V3 => {
    const angle = arc[0] + ((arc[1] - arc[0]) * i) / sides
    return add(add([0, 0, 0], right, Math.cos(angle)), up, Math.sin(angle))
  }
  for (let i = 0; i < sides; i++) {
    const [p, q] = [spoke(i), spoke(i + 1)]
    const [v0, v1] = [i, i + 1].map((k) => ((arc[1] - arc[0]) * radius * k) / sides) as P2
    b.face(
      [add(from, p, radius), add(from, q, radius), add(to, q, radius), add(to, p, radius)],
      [
        [0, v0],
        [0, v1],
        [length, v1],
        [length, v0],
      ],
      material,
      add(p, q),
    )
  }
  if (!ends) return
  const circle = Array.from({ length: sides + 1 }, (_, i) => spoke(i))
  for (const [end, sign] of [
    [from, -1],
    [to, 1],
  ] as const) {
    b.face(
      circle.map((p) => add(end, p, radius)),
      circle.map((p) => [dot(p, right) * radius, dot(p, up) * radius]),
      material,
      add([0, 0, 0], along, sign),
    )
  }
}
