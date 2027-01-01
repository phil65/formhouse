/** Cut the finished triangles, so neither the grade nor the texture on the part left standing changes. */
import * as THREE from 'three'
import { edges, type Half, subtractEach } from '../../house/clipping.js'
import { bounds } from '../../house/plan.js'
import type { P2, Rect } from '../../house/schema.js'
import { apart } from '../../scenery/regions.js'
import type { Grown, Region } from '../../scenery/schema.js'
import { QUAY } from '../../scenery/water/body.js'
import type { Steps } from '../../steps.js'
import { Builder } from '../geometry.js'
import type { Materials } from '../types.js'

interface Cut {
  bounds: Rect
  pieces: { box: Rect; planes: Half[] }[]
}

/** Work in the triangle's own coordinates. A vertical bank projects to a line on the plan but still has two sides to cut. */
const SCALE = 100
const triangle: P2[] = [
  [0, 0],
  [SCALE, 0],
  [0, SCALE],
]
function left(cuts: Cut[], a: P2, b: P2, c: P2) {
  const box: Rect = [
    Math.min(a[0], b[0], c[0]),
    Math.min(a[1], b[1], c[1]),
    Math.max(a[0], b[0], c[0]),
    Math.max(a[1], b[1], c[1]),
  ]
  let faces = [triangle]
  for (const cut of cuts) {
    if (apart(box, cut.bounds)) continue
    for (const piece of cut.pieces) {
      if (apart(box, piece.box)) continue
      const planes = piece.planes.flatMap((inside): Half[] => {
        const u = inside(a),
          v = inside(b),
          w = inside(c)
        // An upright triangle can lie exactly along an internal seam. It belongs to the cut only once.
        if (Math.max(Math.abs(u), Math.abs(v), Math.abs(w)) < 1e-6) return []
        return [([x, y]: P2) => u + (x * (v - u) + y * (w - u)) / SCALE]
      })
      faces = subtractEach(faces, planes)
      if (!faces.length) return faces
    }
  }
  return faces
}

/** Preserve the initial grid for the grass texture. Interpolate all attributes of new corners with the same weights. */
function* cutGeometry(geometry: THREE.BufferGeometry, cuts: Cut[]): Steps {
  const pos = geometry.getAttribute('position')
  const point = (i: number): P2 => [pos.getX(i), -pos.getZ(i)]
  const lists = Object.entries(geometry.attributes).map(([name, attr]) => ({ name, attr, more: [] as number[] }))
  let next = pos.count
  const indices: number[] = []
  const index = geometry.index
  const at = (i: number) => (index ? index.getX(i) : i)
  const count = index?.count ?? pos.count
  for (let i = 0; i < count; i += 3) {
    if (i % 6000 === 0) yield
    const a = at(i),
      b = at(i + 1),
      c = at(i + 2)
    const faces = left(cuts, point(a), point(b), point(c))
    for (const face of faces) {
      if (face === triangle) {
        indices.push(a, b, c)
        continue
      }
      const ids = face.map(([x, y]) => {
        if (!x && !y) return a
        if (x === SCALE) return b
        if (y === SCALE) return c
        for (const { attr, more } of lists)
          for (let k = 0; k < attr.itemSize; k++) {
            const u = attr.getComponent(a, k)
            more.push(u + ((attr.getComponent(b, k) - u) * x + (attr.getComponent(c, k) - u) * y) / SCALE)
          }
        return next++
      })
      for (let j = 2; j < ids.length; j++) indices.push(ids[0]!, ids[j - 1]!, ids[j]!)
    }
  }
  if (next === pos.count && count === indices.length) return
  for (const { name, attr, more } of lists) {
    if (!more.length) continue
    const all = new Float32Array(attr.array.length + more.length)
    all.set(attr.array)
    all.set(more, attr.array.length)
    geometry.setAttribute(name, new THREE.BufferAttribute(all, attr.itemSize))
  }
  geometry.setIndex(indices)
}

export function* cutSurfaces(regions: Region[], surfaces: THREE.BufferGeometry[]): Steps {
  const cuts = regions.map((region) => ({
    bounds: region.bounds,
    pieces: region.pieces.map((poly) => ({ box: bounds(poly), planes: edges(poly) })),
  }))
  for (const geometry of surfaces) yield* cutGeometry(geometry, cuts)
}

export function foundations(regions: Region[], grown: Grown, lib: Materials, sunk: number): THREE.Mesh[] {
  // Every point of a land triangle is at least as high as its lowest corner, even under a sunken road.
  let bottom = 0
  for (const z of grown.ground.heights) bottom = Math.min(bottom, z - sunk)
  for (const water of grown.water?.waters ?? [])
    if (water.kind === 'canal') bottom = Math.min(bottom, water.level - QUAY.depth)
  const builder = new Builder()
  const stone = lib.get('stone:#b49e7c')
  for (const { height, edges, pieces } of regions) {
    const base = Math.min(height, bottom) - 0.1
    for (const [a, b] of edges) builder.strip(a, b, base, height, stone, [b[1] - a[1], a[0] - b[0]])
    for (const piece of pieces) builder.level(piece, height - 0.01, stone)
  }
  const meshes = builder.meshes()
  for (const mesh of meshes) mesh.name = 'foundations'
  return meshes
}
