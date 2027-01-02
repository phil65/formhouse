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
  box: Rect
  planes: Half[]
}

// The land and paving round their vertices to floats separately, up to 530 m from the origin.
// Leave 0.05 mm so the higher side never pokes through the lower one.
const allowance = 0.00005

function indexOf(regions: Pick<Region, 'pieces'>[], paving?: Grown['paving']) {
  const tiles = regions.flatMap((r) => r.pieces.map((poly) => ({ box: bounds(poly), planes: edges(poly) })))
  for (const { outline } of paving?.pieces ?? []) {
    const [w, s, e, n] = bounds(outline)
    tiles.push({
      box: [w - allowance, s - allowance, e + allowance, n + allowance],
      planes: edges(outline, () => -allowance),
    })
  }
  const cells = new Map<number, Cut[]>()
  function visit([w, s, e, n]: Rect, add: (key: number) => void) {
    for (let i = Math.floor(w / 12); i <= Math.floor(e / 12); i++)
      for (let j = Math.floor(s / 12); j <= Math.floor(n / 12); j++) add(i * 4096 + j)
  }
  for (const tile of tiles)
    visit(tile.box, (key) => {
      const there = cells.get(key)
      if (there) there.push(tile)
      else cells.set(key, [tile])
    })
  return (box: Rect) => {
    const [w, s, e, n] = box
    const x = Math.floor(w / 12),
      y = Math.floor(s / 12)
    if (x === Math.floor(e / 12) && y === Math.floor(n / 12)) return cells.get(x * 4096 + y)
    // A long survey triangle can span far more empty cells than there are pieces to test.
    if ((Math.floor(e / 12) - x + 1) * (Math.floor(n / 12) - y + 1) > cells.size) return tiles
    const near = new Set<Cut>()
    visit(box, (key) => {
      for (const t of cells.get(key) ?? []) if (!apart(box, t.box)) near.add(t)
    })
    return near
  }
}
type Nearby = ReturnType<typeof indexOf>

/** Work in the triangle's own coordinates. A vertical bank projects to a line on the plan but still has two sides to cut. */
const reference = (scale: number): P2[] => [
  [0, 0],
  [scale, 0],
  [0, scale],
]
const usual = reference(100)
function left(cuts: Nearby, a: P2, b: P2, c: P2) {
  const box: Rect = [
    Math.min(a[0], b[0], c[0]),
    Math.min(a[1], b[1], c[1]),
    Math.max(a[0], b[0], c[0]),
    Math.max(a[1], b[1], c[1]),
  ]
  // Keep the clipper's area tolerance small in metres, even for an unusually large triangle.
  const scale = Math.max(100, box[2] - box[0], box[3] - box[1])
  const triangle = scale === 100 ? usual : reference(scale)
  let faces = [triangle]
  const near = cuts(box)
  if (!near) return undefined
  pieces: for (const piece of near) {
    if (apart(box, piece.box)) continue
    const planes: Half[] = []
    for (const inside of piece.planes) {
      const u = inside(a),
        v = inside(b),
        w = inside(c)
      // Keep even a very close triangle outside. A bank lying on the plane itself still needs cutting.
      if (Math.min(u, v, w) >= 0) continue
      if (Math.max(u, v, w) <= 0) continue pieces
      planes.push(([x, y]) => u + (x * (v - u) + y * (w - u)) / scale)
    }
    if (!planes.length) return { faces: [], scale }
    faces = subtractEach(faces, planes)
    if (!faces.length) break
  }
  return faces[0] === triangle ? undefined : { faces, scale }
}

/** Preserve the initial grid for the grass texture. Interpolate all attributes of new corners with the same weights. */
function* cutGeometry(geometry: THREE.BufferGeometry, cuts: Nearby): Steps {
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
    const cut = left(cuts, point(a), point(b), point(c))
    if (!cut) {
      indices.push(a, b, c)
      continue
    }
    const { faces, scale } = cut
    for (const face of faces) {
      const ids = face.map(([x, y]) => {
        if (!x && !y) return a
        if (x === scale) return b
        if (y === scale) return c
        for (const { attr, more } of lists)
          for (let k = 0; k < attr.itemSize; k++) {
            const u = attr.getComponent(a, k)
            more.push(u + ((attr.getComponent(b, k) - u) * x + (attr.getComponent(c, k) - u) * y) / scale)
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

export function* cutSurfaces(
  regions: Pick<Region, 'pieces'>[],
  surfaces: THREE.BufferGeometry[],
  paving?: Grown['paving'],
): Steps {
  const cuts = indexOf(regions, paving)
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
