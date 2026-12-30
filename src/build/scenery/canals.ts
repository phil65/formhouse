/** A vertical cut through the triangles of the ground, with paving along the lip. */
import type * as THREE from 'three'
import { bounds, pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { landAt } from '../../scenery/ground.js'
import { groundSurfaces } from '../../scenery/kinds.js'
import type { Grown } from '../../scenery/schema.js'
import { between, cutsAt } from '../../scenery/water/canals.js'
import { Builder, edges, subtract, type V3 } from '../geometry.js'
import type { Materials } from '../types.js'
import { QUAY } from '../../scenery/water/body.js'

/** One convex reach between two successive pairs of matching points on the banks. */
function reachesOf(grown: Grown) {
  return (grown.water?.waters ?? []).flatMap((water) => {
    if (water.kind !== 'canal') return []
    const { outline } = water
    return outline.slice(1, outline.length / 2).map((b, i) => {
      const face = [outline[i]!, b, outline.at(-2 - i)!, outline.at(-1 - i)!]
      return { face, inside: edges(face), rect: bounds(face), water }
    })
  })
}

/** Keep the original grid in order for the grass. Only triangles cut by a bank need new vertices. */
export function cutGround(grown: Grown, points: V3[], uvs: P2[], index: number[]) {
  const reaches = reachesOf(grown)
  const out: number[] = []
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i]!,
      b = index[i + 1]!,
      c = index[i + 2]!
    const p = uvs[a]!,
      q = uvs[b]!,
      r = uvs[c]!
    const west = Math.min(p[0], q[0], r[0]),
      east = Math.max(p[0], q[0], r[0])
    const south = Math.min(p[1], q[1], r[1]),
      north = Math.max(p[1], q[1], r[1])
    let pieces: P2[][] | undefined
    for (const { rect, inside } of reaches) {
      if (west >= rect[2] || east <= rect[0] || south >= rect[3] || north <= rect[1]) continue
      pieces = (pieces ?? [[p, q, r]]).flatMap((face) => subtract(face, inside))
      if (!pieces.length) break
    }
    if (!pieces) out.push(a, b, c)
    else
      for (const face of pieces) {
        const ids = face.map((v) => {
          if (v === p) return a
          if (v === q) return b
          if (v === r) return c
          uvs.push(v)
          return points.push([...v, landAt(grown, v)]) - 1
        })
        for (let j = 2; j < ids.length; j++) out.push(ids[0]!, ids[j - 1]!, ids[j]!)
      }
  }
  return out
}

export function canalMeshes(grown: Grown, lib: Materials): THREE.Mesh[] {
  const reaches = reachesOf(grown)
  const made = new Builder()
  const stone = lib.get('stone:#77655a')
  const cap = lib.get('stone:#c1b6a4')
  const paving = lib.get(groundSurfaces(grown.ground).square)
  const meshes: THREE.Mesh[] = []
  for (const water of grown.water?.waters ?? []) {
    if (water.kind !== 'canal') continue
    const { id, outline, level, surface } = water
    const pool = new Builder()
    for (const reach of reaches.filter((one) => one.water === water)) {
      pool.level(reach.face, level, lib.get(surface))
      made.level(reach.face, level - QUAY.depth, lib.get(grown.water!.bed))
    }
    for (const mesh of pool.meshes()) {
      mesh.name = id
      mesh.userData = { id, kind: 'water' }
      meshes.push(mesh)
    }
    const others = grown.water!.waters.filter((one) => one !== water).map((one) => one.outline)
    for (const [i, a] of outline.entries()) {
      const b = outline[(i + 1) % outline.length]!
      const cuts = cutsAt(a, b, others)
      const dx = b[0] - a[0],
        dy = b[1] - a[1]
      const len = Math.sqrt(dx * dx + dy * dy)
      for (let j = 1; j < cuts.length; j++) {
        const lo = cuts[j - 1]!,
          hi = cuts[j]!
        if ((hi - lo) * len < 0.001 || others.some((face) => pointInPolygon(between(a, b, (hi + lo) / 2), face)))
          continue
        const start = between(a, b, lo),
          end = between(a, b, hi)
        const toward: P2 = [-dy, dx]
        made.strip(start, end, level - QUAY.depth, 0.01, stone, toward)
        made.strip(start, end, 0.01, QUAY.cap, cap, toward)
        for (const [wide, z, material] of [
          [QUAY.wide, QUAY.height, paving],
          [QUAY.lip, QUAY.cap, cap],
        ] as const) {
          const out = ([x, y]: P2): P2 => [x + (dy / len) * wide, y - (dx / len) * wide]
          let faces = [[start, out(start), out(end), end]]
          for (const { inside, water: other } of reaches)
            if (other !== water) faces = faces.flatMap((face) => subtract(face, inside))
          for (const face of faces) made.level(face, z, material)
        }
      }
    }
  }
  return [...meshes, ...made.meshes()]
}
