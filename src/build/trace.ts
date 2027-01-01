import { simplifyPolyline } from '../geo/project.js'
import type { P2 } from '../house/schema.js'

/** Rings at half opacity, in pixels with y upwards. The outermost row and column on each side must be clear. */
export function trace(alpha: Uint8Array, width: number, tolerance: number): P2[][] {
  const rings: P2[][] = []
  const seen = new Set<number>()
  for (let start = width; start < alpha.length - width; start++) {
    // Every ring, even around a hole, crosses from paper to ink somewhere along a row.
    if (alpha[start]! < 128 || alpha[start - 1]! >= 128 || seen.has(start)) continue
    let ink = start
    let paper = start - 1
    const points: P2[] = []
    do {
      const across = paper - ink
      if (across === -1) seen.add(ink)
      const t = (alpha[ink]! - 127.5) / (alpha[ink]! - alpha[paper]!)
      const horizontal = Math.abs(across) === 1
      points.push([
        (ink % width) + (horizontal ? t * across : 0),
        -Math.floor(ink / width) - (horizontal ? 0 : (t * across) / width),
      ])

      // Keep ink on the right. Where two corners touch, turn around each one separately.
      const ahead = horizontal ? across * width : -across / width
      if (alpha[ink + ahead]! < 128) paper = ink + ahead
      else if (alpha[paper + ahead]! >= 128) ink = paper + ahead
      else {
        ink += ahead
        paper += ahead
      }
    } while (ink !== start || paper !== start - 1)
    points.push(points[0]!)
    const { line } = simplifyPolyline(points, tolerance)
    line.pop()
    if (line.length >= 3) rings.push(line)
  }
  return rings
}
