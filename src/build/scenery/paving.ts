/** The tops are already cut. Close the exposed edges down to the actual triangles of the land. */
import type * as THREE from 'three'
import { clipAll, edges } from '../../house/clipping.js'
import { bounds } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { cutsOf } from '../../scenery/ground.js'
import { levelOf, nearby, outside, type Paving } from '../../scenery/paved.js'
import type { Ground } from '../../scenery/schema.js'
import { SQUARE } from '../../scenery/stand.js'
import { between } from '../../scenery/water/canals.js'
import { Builder } from '../geometry.js'
import type { Materials } from '../types.js'

/** Split at a change of side, so both faces look towards the lower ground. */
function join(builder: Builder, material: THREE.Material, a: P2, b: P2, left: P2, right: P2) {
  const d = left[0] - right[0],
    e = left[1] - right[1]
  if (Math.max(Math.abs(d), Math.abs(e)) < 1e-6) return
  if (d * e < 0) {
    const t = d / (d - e)
    const p = between(a, b, t),
      z = left[0] + t * (left[1] - left[0])
    join(builder, material, a, p, [left[0], z], [right[0], z])
    join(builder, material, p, b, [z, left[1]], [z, right[1]])
    return
  }
  const side = d + e > 0 ? 1 : -1
  const height = (pair: P2) => (p: P2) => pair[p === a ? 0 : 1]
  builder.strip(a, b, height(right), height(left), material, [side * (b[1] - a[1]), side * (a[0] - b[0])])
}

/** Index of the first grid line strictly beyond a coordinate. */
export function after(grid: number[], value: number) {
  let low = 0,
    high = grid.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (grid[middle]! <= value) low = middle + 1
    else high = middle
  }
  return low
}

function masonry(builder: Builder, paving: Paving, ground: Ground, mesh: THREE.Mesh, stone: THREE.Material) {
  const grid = cutsOf(ground)
  const position = mesh.geometry.getAttribute('position')
  const last = grid.length - 1
  const cell = (value: number) => Math.max(0, Math.min(last - 1, after(grid, value) - 1))
  for (const { a, b, left, right, square } of paving.edges) {
    if (right) {
      join(builder, stone, a, b, left, right)
      continue
    }
    const cuts = [0, 1]
    for (const k of [0, 1] as const)
      for (let i = after(grid, Math.min(a[k], b[k])); i < grid.length && grid[i]! < Math.max(a[k], b[k]); i++) {
        const t = (grid[i]! - a[k]) / (b[k] - a[k])
        if (t > 0 && t < 1) cuts.push(t)
      }
    cuts.sort((x, y) => x - y)
    const levels: { t: number; z: number }[] = []
    for (let i = 1; i < cuts.length; i++) {
      const from = cuts[i - 1]!,
        to = cuts[i]!
      if (to - from < 1e-10) continue
      const middle = between(a, b, (from + to) / 2)
      const x = cell(middle[0]),
        y = cell(middle[1])
      const share = (t: number) => {
        const p = between(a, b, t)
        const fraction = (i: number, v: number) => Math.max(0, Math.min(1, (v - grid[i]!) / (grid[i + 1]! - grid[i]!)))
        return [fraction(x, p[0]), fraction(y, p[1])] as P2
      }
      const z = (u: number, v: number) => position.getY((y + v) * grid.length + x + u) + (square ? SQUARE : 0)
      const note = (t: number) => {
        const [u, v] = share(t)
        const height =
          u + v <= 1
            ? z(0, 0) * (1 - u - v) + z(1, 0) * u + z(0, 1) * v
            : z(1, 1) * (u + v - 1) + z(0, 1) * (1 - u) + z(1, 0) * (1 - v)
        const p = levels.at(-2),
          q = levels.at(-1)
        if (p && q && Math.abs(q.z - p.z - ((height - p.z) * (q.t - p.t)) / (t - p.t)) < 1e-5) levels.pop()
        levels.push({ t, z: height })
      }
      if (!levels.length) note(from)
      const diagonal = (t: number) => {
        const [u, v] = share(t)
        return u + v - 1
      }
      const d = diagonal(from),
        e = diagonal(to)
      if (d * e < -1e-10) note(from + ((to - from) * d) / (d - e))
      note(to)
    }
    const top = (t: number) => left[0] + (left[1] - left[0]) * t
    for (let i = 1; i < levels.length; i++) {
      const p = levels[i - 1]!,
        q = levels[i]!
      join(builder, stone, between(a, b, p.t), between(a, b, q.t), [top(p.t), top(q.t)], [p.z, q.z])
    }
  }
}

export function streetMeshes(paving: Paving, ground: Ground, mesh: THREE.Mesh, lib: Materials) {
  const builder = new Builder()
  for (const piece of paving.pieces) builder.level(piece.outline, (p) => levelOf(piece, p), lib.get(piece.surface))
  for (const { a, b, walk, road, surface } of paving.kerbs) {
    const stone = lib.get(surface)
    join(builder, stone, a, b, walk, road)
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      scale = 0.16 / Math.sqrt(dx * dx + dy * dy)
    const inside = ([x, y]: P2): P2 => [x - scale * dy, y + scale * dx]
    const cap = [a, b, inside(b), inside(a)]
    const cut = edges(cap)
    for (const piece of nearby(paving, bounds(cap))) {
      if (piece.is !== 'walk' || piece.flush || outside(piece.outline, cut)) continue
      const top = clipAll(piece.outline, cut)
      if (top.length) builder.level(top, (p) => levelOf(piece, p) + 0.003, stone)
    }
  }
  masonry(builder, paving, ground, mesh, lib.get('stone:#b49e7c'))
  const meshes = builder.meshes()
  for (const one of meshes) one.name = 'paving'
  return meshes
}
