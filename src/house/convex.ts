import type { P2 } from './schema.js'

export const cross2 = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

function pointInTri(p: P2, a: P2, b: P2, c: P2): boolean {
  return cross2(a, b, p) >= -1e-6 && cross2(b, c, p) >= -1e-6 && cross2(c, a, p) >= -1e-6
}

/** Ear-clip a simple CCW polygon into triangles, then merge convex pairs (Hertel-Mehlhorn). */
export function convexPieces(ring: P2[], strict = true): P2[][] {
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
