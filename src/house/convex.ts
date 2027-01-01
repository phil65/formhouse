import { edges, subtractEach } from './clipping.js'
import { area } from './plan.js'
import type { P2 } from './schema.js'

export const cross2 = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

function pointInTri(p: P2, a: P2, b: P2, c: P2): boolean {
  return cross2(a, b, p) >= -1e-6 && cross2(b, c, p) >= -1e-6 && cross2(c, a, p) >= -1e-6
}

/** A repeated corner closes one loop. Keep the corner for the next wing of the outline. */
export function convexPieces(ring: P2[], strict = true): P2[][] {
  // Most pieces are the four corners of a wall.
  if (
    strict &&
    ring.length === 4 &&
    ring.every((b, i) => cross2(ring[(i + ring.length - 1) % ring.length]!, b, ring[(i + 1) % ring.length]!) > 0)
  )
    return [ring]
  const path: P2[] = []
  const seen = new Map<string, number>()
  const pieces: P2[][] = [],
    holes: P2[][] = []
  const add = (loop: P2[]) => {
    if (loop.length < 3) return
    if (area(loop) < 0) holes.push(...decompose(loop.reverse(), strict))
    else pieces.push(...decompose(loop, strict))
  }
  for (const p of ring) {
    const key = String(p)
    const at = seen.get(key)
    if (at === undefined) {
      seen.set(key, path.length)
      path.push(p)
    } else {
      const tail = path.splice(at + 1)
      for (const q of tail) seen.delete(String(q))
      add([p, ...tail])
    }
  }
  add(path)
  // A clockwise loop can be a court touching the outer wall.
  return holes.reduce((left, hole) => subtractEach(left, edges(hole)), pieces)
}

/** Ear-clip a simple CCW polygon into triangles, then merge convex pairs (Hertel-Mehlhorn). */
function decompose(ring: P2[], strict: boolean): P2[][] {
  if (
    ring.length <= 3 ||
    (strict &&
      ring.every(
        (b, i) => cross2(ring[(i + ring.length - 1) % ring.length]!, b, ring[(i + 1) % ring.length]!) >= -1e-9,
      ))
  )
    return [ring]
  const idx = ring.map((_, i) => i)
  const tris: number[][] = []
  let guard = idx.length * idx.length + 10
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false
    for (let i = 0; i < idx.length; i++) {
      const iPrev = idx[(i - 1 + idx.length) % idx.length]!
      const iCurr = idx[i]!
      const iNext = idx[(i + 1) % idx.length]!
      const [a, b, c] = [ring[iPrev]!, ring[iCurr]!, ring[iNext]!]
      if (cross2(a, b, c) <= 1e-6) continue
      if (idx.some((iv) => iv !== iPrev && iv !== iCurr && iv !== iNext && pointInTri(ring[iv]!, a, b, c))) continue
      tris.push([iPrev, iCurr, iNext])
      idx.splice(i, 1)
      clipped = true
      break
    }
    if (!clipped) break
  }
  if (idx.length === 3) tris.push([...idx])
  if (strict && idx.length !== 3) return []

  const polys: number[][] = tris
  let merged = true
  while (merged) {
    merged = false
    outer: for (let i = 0; i < polys.length; i++) {
      const pa = polys[i]!
      for (let j = i + 1; j < polys.length; j++) {
        const pb = polys[j]!
        for (let ea = 0; ea < pa.length; ea++) {
          const u = pa[ea]!
          const v = pa[(ea + 1) % pa.length]!
          for (let eb = 0; eb < pb.length; eb++) {
            if (pb[eb] !== v || pb[(eb + 1) % pb.length] !== u) continue
            const pbRest: number[] = []
            for (let s = 2; s < pb.length; s++) pbRest.push(pb[(eb + s) % pb.length]!)
            const cand = [...pa.slice(0, ea + 1), ...pbRest, ...pa.slice(ea + 1)]
            let ok = cand.length >= 3
            for (let k = 0; ok && k < cand.length; k++) {
              const p0 = ring[cand[(k - 1 + cand.length) % cand.length]!]!
              const p1 = ring[cand[k]!]!
              const p2 = ring[cand[(k + 1) % cand.length]!]!
              if (cross2(p0, p1, p2) < (strict ? -1e-9 : -1e-5)) ok = false
            }
            if (ok) {
              polys[i] = cand
              polys.splice(j, 1)
              merged = true
              break outer
            }
          }
        }
      }
    }
  }
  return polys.map((indices) => indices.map((i) => ring[i]!))
}
