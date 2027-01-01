/** Shared 2D geometry, orientation, facade classification and surface weighting helpers for geo building builders. */
import { convexHull2D, innerPoint, pointInPolygon } from '../house/plan.js'
import type { P2, Rect, Surface } from '../house/schema.js'
import {
  clamp,
  dist,
  isSimplePolygon,
  normalizeAngle,
  pointsBounds,
  polygonArea,
  simplifyPolyline,
  stripClosingPoint,
} from './project.js'
import type { GeoWay } from './types.js'

const DEG = Math.PI / 180
const RAD = 180 / Math.PI

export function rotatePoint([x, y]: P2, angleDeg: number): P2 {
  const rad = angleDeg * DEG
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [x * c - y * s, x * s + y * c]
}

export interface Obb {
  center: P2
  width: number
  depth: number
  angleDeg: number
}

/** Minimum-area oriented bounding box of a 2D ring. */
export function obbOfRing(ring: readonly P2[], preferredAngle?: number, minEdge = 0.05): Obb {
  const candidates: number[] = []
  if (preferredAngle !== undefined && Number.isFinite(preferredAngle)) candidates.push(preferredAngle)
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    if (dist(a, b) < minEdge) continue
    candidates.push(Math.atan2(b[1] - a[1], b[0] - a[0]) * RAD)
  }
  if (!candidates.length) {
    const [w, s, e, n] = pointsBounds(ring)
    return {
      center: [(w + e) / 2, (s + n) / 2],
      width: Math.max(0.05, e - w),
      depth: Math.max(0.05, n - s),
      angleDeg: 0,
    }
  }
  let bestAngle = 0
  let bestArea = Infinity
  let bestBounds: Rect = [0, 0, 1, 1]
  for (const angle of candidates) {
    const rotated = ring.map((p) => rotatePoint(p, -angle))
    const b = pointsBounds(rotated)
    const boxArea = (b[2] - b[0]) * (b[3] - b[1])
    if (boxArea < bestArea - 1e-4) {
      bestArea = boxArea
      bestAngle = angle
      bestBounds = b
    }
  }
  const [w, s, e, n] = bestBounds
  const center = rotatePoint([(w + e) / 2, (s + n) / 2], bestAngle)
  return {
    center,
    width: Math.max(0.05, e - w),
    depth: Math.max(0.05, n - s),
    angleDeg: normalizeAngle(bestAngle),
  }
}

/** Find the orientation (degrees CCW) that yields the minimum-area bounding box of a polygon. */
export function dominantAngle(ring: readonly P2[], preferredAngle?: number): number {
  return obbOfRing(ring, preferredAngle, 0.2).angleDeg
}

export function closestOnSegment(p: P2, a: P2, b: P2): P2 {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-9) return a
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, 0, 1)
  return [a[0] + t * dx, a[1] + t * dy]
}

/** Choose a rotation in 90° steps from `baseAngle` so the house front (-y) faces the nearest street curb or plaza. */
export function pickFrontRotation(
  center: P2,
  half: P2,
  baseAngle: number,
  frontAngle: number | undefined,
  ways: readonly GeoWay[],
): number {
  // At rotation R, local front (0, -1) points in world direction (sin R, -cos R).
  if (frontAngle !== undefined && Number.isFinite(frontAngle)) {
    const r = frontAngle * DEG
    const targetVec: P2 = [Math.sin(r), -Math.cos(r)]
    let bestRot = baseAngle
    let bestDot = -Infinity
    for (let k = 0; k < 4; k++) {
      const rot = normalizeAngle(baseAngle + k * 90)
      const rad = rot * DEG
      const dot = Math.sin(rad) * targetVec[0] - Math.cos(rad) * targetVec[1]
      if (dot > bestDot) {
        bestDot = dot
        bestRot = rot
      }
    }
    return bestRot
  }

  if (!ways.length) return normalizeAngle(baseAngle)

  const nearestTo = (pt: P2, way: GeoWay): { point: P2; dist: number } | undefined => {
    let bestDist = Infinity
    let bestPt: P2 | undefined
    for (let i = 1; i < way.line.length; i++) {
      const p = closestOnSegment(pt, way.line[i - 1]!, way.line[i]!)
      const d = dist(pt, p)
      if (d < bestDist) {
        bestDist = d
        bestPt = p
      }
    }
    return bestPt ? { point: bestPt, dist: bestDist } : undefined
  }

  // Evaluate each of the 4 candidate front faces against curb clearance (`dist - wide / 2`) so a wide road
  // straight ahead beats a diagonal square corner, matching `attachPlotToStreet`'s forward reachability.
  let bestFaceRot: number | undefined
  let bestCurb = Infinity
  let bestLat = Infinity
  for (let k = 0; k < 4; k++) {
    const rot = normalizeAngle(baseAngle + k * 90)
    const rad = rot * DEG
    const fx = Math.sin(rad)
    const fy = -Math.cos(rad)
    const frontHalf = k % 2 === 0 ? half[1] : half[0]
    const frontMid: P2 = [center[0] + fx * frontHalf, center[1] + fy * frontHalf]

    for (const way of ways) {
      const nearFront = nearestTo(frontMid, way)
      if (!nearFront || nearFront.dist >= 80) continue
      const nearCenter = nearestTo(center, way)
      if (!nearCenter || nearCenter.dist <= nearFront.dist + 0.05) continue
      const dx = nearFront.point[0] - frontMid[0]
      const dy = nearFront.point[1] - frontMid[1]
      const fwd = dx * fx + dy * fy
      const lat = Math.abs(dx * -fy + dy * fx)
      const halfWide = (way.wide ?? 0) / 2
      if (fwd < -0.1 || lat > halfWide + 3.8) continue
      const curb = Math.max(0, nearFront.dist - halfWide)
      if (curb < bestCurb - 0.05 || (Math.abs(curb - bestCurb) <= 0.05 && lat < bestLat - 0.05)) {
        bestCurb = curb
        bestLat = lat
        bestFaceRot = rot
      }
    }
  }
  if (bestFaceRot !== undefined) return bestFaceRot

  // Fallback when no road/plaza lies directly ahead of a face: orient toward the nearest curb from the center.
  let bestCurbCenter = Infinity
  let targetVec: P2 | undefined
  for (const way of ways) {
    const near = nearestTo(center, way)
    if (!near || near.dist <= 0.1 || near.dist >= 80) continue
    const curb = Math.max(0, near.dist - (way.wide ?? 0) / 2)
    if (curb < bestCurbCenter) {
      bestCurbCenter = curb
      targetVec = [(near.point[0] - center[0]) / near.dist, (near.point[1] - center[1]) / near.dist]
    }
  }
  if (!targetVec) return normalizeAngle(baseAngle)

  let bestRot = baseAngle
  let bestDot = -Infinity
  for (let k = 0; k < 4; k++) {
    const rot = normalizeAngle(baseAngle + k * 90)
    const rad = rot * DEG
    const dot = Math.sin(rad) * targetVec[0] - Math.cos(rad) * targetVec[1]
    if (dot > bestDot) {
      bestDot = dot
      bestRot = rot
    }
  }
  return bestRot
}

export type FacadeArchetype = 'commercial' | 'garage' | 'church' | 'civic' | 'industrial' | 'residential'

const CHURCH_PHRASES = new Set(['place_of_worship', 'religious'])
const CHURCH_TOKENS = new Set([
  'church',
  'chapel',
  'cathedral',
  'mosque',
  'synagogue',
  'temple',
  'basilica',
  'abbey',
  'monastery',
  'shrine',
  'worship',
])
const GARAGE_PHRASES = new Set(['farm_auxiliary', 'car_port', 'bicycle_parking'])
const GARAGE_TOKENS = new Set([
  'garage',
  'garages',
  'carport',
  'shed',
  'hut',
  'barn',
  'stable',
  'cowshed',
  'sty',
  'outbuilding',
  'boathouse',
  'cabin',
])
const INDUSTRIAL_TOKENS = new Set([
  'industrial',
  'warehouse',
  'factory',
  'hangar',
  'manufacture',
  'manufacturing',
  'workshop',
  'depot',
  'silo',
])
const COMMERCIAL_PHRASES = new Set(['department_store', 'shopping_mall', 'fast_food', 'convenience_store'])
const COMMERCIAL_TOKENS = new Set([
  'commercial',
  'retail',
  'shop',
  'shops',
  'store',
  'cafe',
  'coffee',
  'restaurant',
  'bakery',
  'supermarket',
  'kiosk',
  'bar',
  'pub',
  'hotel',
  'motel',
  'hostel',
  'bank',
  'pharmacy',
  'mall',
  'market',
  'cinema',
  'bistro',
  'boutique',
])
const CIVIC_PHRASES = new Set([
  'public_building',
  'train_station',
  'town_hall',
  'city_hall',
  'fire_station',
  'police_station',
  'post_office',
  'community_centre',
  'community_center',
  'civic_centre',
  'civic_center',
  'sports_hall',
])
const CIVIC_TOKENS = new Set([
  'school',
  'university',
  'college',
  'office',
  'offices',
  'civic',
  'public',
  'hospital',
  'clinic',
  'kindergarten',
  'townhall',
  'library',
  'museum',
  'courthouse',
  'government',
  'ministry',
  'embassy',
  'station',
  'terminal',
  'theatre',
  'theater',
  'opera',
  'stadium',
])

export function classifyBuildingUse(use?: string): FacadeArchetype {
  if (!use) return 'residential'
  const lower = use.trim().toLowerCase()
  if (!lower) return 'residential'
  const segments = lower
    .split(/[,;/|]+/)
    .map((s) => s.trim().replace(/[\s-]+/g, '_'))
    .filter(Boolean)
  const tokens = lower.split(/[\s,;/_|-]+/).filter(Boolean)
  const hasAny = (phrases: ReadonlySet<string>, words: ReadonlySet<string>) =>
    segments.some((s) => phrases.has(s)) || tokens.some((t) => words.has(t))

  if (hasAny(CHURCH_PHRASES, CHURCH_TOKENS)) return 'church'
  if (hasAny(GARAGE_PHRASES, GARAGE_TOKENS)) return 'garage'
  if (tokens.some((t) => INDUSTRIAL_TOKENS.has(t))) return 'industrial'
  if (hasAny(COMMERCIAL_PHRASES, COMMERCIAL_TOKENS)) return 'commercial'
  if (hasAny(CIVIC_PHRASES, CIVIC_TOKENS)) return 'civic'
  return 'residential'
}

/** Choose the dominant surface among weighted entries with deterministic tie-breaking. */
export function weightedRoofSurface(items: readonly { area: number; surface?: Surface }[]): Surface | undefined {
  if (!items.length) return undefined
  const weights = new Map<Surface, number>()
  for (const item of items) {
    if (!item.surface || item.area <= 0) continue
    weights.set(item.surface, (weights.get(item.surface) ?? 0) + item.area)
  }
  let best: Surface | undefined
  let bestWeight = 0
  for (const [surface, weight] of weights) {
    if (best === undefined || weight > bestWeight + 1e-6 || (Math.abs(weight - bestWeight) <= 1e-6 && surface < best)) {
      bestWeight = weight
      best = surface
    }
  }
  return best
}

export const cross2 = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

export function ringCentroid(ring: readonly P2[]): P2 {
  let sx = 0
  let sy = 0
  for (const p of ring) {
    sx += p[0]
    sy += p[1]
  }
  const n = ring.length || 1
  return [sx / n, sy / n]
}

export function interiorSample(ring: P2[]): P2 {
  const c = ringCentroid(ring)
  return pointInPolygon(c, ring) ? c : innerPoint(ring)
}

/** Simplify a closed ring by applying Douglas-Peucker (`simplifyPolyline`) to its two farthest halves. */
export function simplifyRing(ring: P2[], tolerance: number): P2[] {
  if (ring.length <= 4) return [...ring]
  let half = 1
  let best = -1
  for (let i = 1; i < ring.length; i++) {
    const d = dist(ring[0]!, ring[i]!)
    if (d > best) {
      best = d
      half = i
    }
  }
  const a = simplifyPolyline(ring.slice(0, half + 1), tolerance).line
  const b = simplifyPolyline([...ring.slice(half), ring[0]!], tolerance).line
  return [...a.slice(0, -1), ...b.slice(0, -1)]
}

export function dedupRing(raw: readonly P2[]): P2[] {
  const out: P2[] = []
  for (const p of stripClosingPoint(raw, 0.01)) {
    if (!out.length || dist(p, out.at(-1)!) >= 0.02) out.push(p)
  }
  while (out.length > 2 && dist(out[0]!, out.at(-1)!) < 0.02) out.pop()
  return out
}

/** Clean a world-space ring without clamping coordinates, rejecting degenerate or self-crossing rings. */
export function cleanWorldRing(raw: readonly P2[]): P2[] {
  const ring = dedupRing(raw)
  if (ring.length < 3 || Math.abs(polygonArea(ring)) <= 0.2 || !isSimplePolygon(ring)) return []
  if (polygonArea(ring) < 0) ring.reverse()
  return ring
}

/** True when a CCW ring has no visible concavity relative to its convex hull. */
export function isConvexEnough(ring: readonly P2[]): boolean {
  if (ring.length <= 3) return true
  const hull = convexHull2D(ring)
  const ringArea = Math.abs(polygonArea(ring))
  const hullArea = Math.abs(polygonArea(hull))
  if (hullArea > 1e-4 && ringArea < hullArea * 0.96) return false
  for (let i = 0; i < ring.length; i++) {
    const prev = ring[(i - 1 + ring.length) % ring.length]!
    const curr = ring[i]!
    const next = ring[(i + 1) % ring.length]!
    if (cross2(prev, curr, next) < -0.05) {
      let minD = Infinity
      for (let j = 0; j < hull.length; j++) {
        const a = hull[j]!
        const b = hull[(j + 1) % hull.length]!
        const l = dist(a, b)
        const d = l < 1e-6 ? dist(curr, a) : Math.abs(cross2(a, b, curr)) / l
        if (d < minD) minD = d
      }
      if (minD > 0.35) return false
    }
  }
  return true
}

function pointInTri(p: P2, a: P2, b: P2, c: P2): boolean {
  return cross2(a, b, p) >= -1e-6 && cross2(b, c, p) >= -1e-6 && cross2(c, a, p) >= -1e-6
}

/** Ear-clip a simple CCW polygon into triangles, then merge convex pairs (Hertel-Mehlhorn). */
export function decomposeConvex(ring: P2[]): P2[][] {
  if (ring.length <= 3 || isConvexEnough(ring)) return [ring]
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
  if (!tris.length) return [ring]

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
              if (cross2(p0, p1, p2) < -1e-5) ok = false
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
  return polys
    .map((indices) => indices.map((i) => ring[i]!))
    .filter((poly) => poly.length >= 3 && Math.abs(polygonArea(poly)) > 0.15)
}

/** Clip a convex 2D polygon against half-plane `(p - origin) · normal >= 0`. */
export function clipConvexHalfPlane(poly: readonly P2[], origin: P2, normal: P2): P2[] {
  const signed = (p: P2) => (p[0] - origin[0]) * normal[0] + (p[1] - origin[1]) * normal[1]
  const out: P2[] = []
  for (let i = 0; i < poly.length; i++) {
    const prev = poly[(i - 1 + poly.length) % poly.length]!
    const curr = poly[i]!
    const dp = signed(prev)
    const dc = signed(curr)
    if (dc >= -1e-6) {
      if (dp < -1e-6) {
        const t = dp / (dp - dc)
        out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t])
      }
      out.push(curr)
    } else if (dp >= -1e-6) {
      const t = dp / (dp - dc)
      out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t])
    }
  }
  const dedup: P2[] = []
  for (const p of out) {
    if (!dedup.length || dist(dedup.at(-1)!, p) > 1e-4) dedup.push(p)
  }
  if (dedup.length > 1 && dist(dedup[0]!, dedup.at(-1)!) <= 1e-4) dedup.pop()
  return dedup.length >= 3 ? dedup : []
}

function rectsDisjoint(a: Rect, b: Rect): boolean {
  return a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3]
}

function convexIntersectionArea(a: readonly P2[], b: readonly P2[]): number {
  let poly: P2[] = [...a]
  for (let i = 0; i < b.length && poly.length >= 3; i++) {
    const u = b[i]!
    const v = b[(i + 1) % b.length]!
    if (dist(u, v) < 1e-6) continue
    poly = clipConvexHalfPlane(poly, u, [-(v[1] - u[1]), v[0] - u[0]])
  }
  return poly.length >= 3 ? Math.abs(polygonArea(poly)) : 0
}

/** Exact intersection area of two simple CCW polygons via convex decomposition. */
export function polygonIntersectionArea(a: P2[], b: P2[]): number {
  if (a.length < 3 || b.length < 3 || rectsDisjoint(pointsBounds(a), pointsBounds(b))) return 0
  const pa = decomposeConvex(a.length > 64 ? simplifyRing(a, 0.2) : a)
  const pb = decomposeConvex(b.length > 64 ? simplifyRing(b, 0.2) : b)
  const bRects = pb.map(pointsBounds)
  let total = 0
  for (const ca of pa) {
    const ra = pointsBounds(ca)
    for (let j = 0; j < pb.length; j++) {
      if (!rectsDisjoint(ra, bRects[j]!)) total += convexIntersectionArea(ca, pb[j]!)
    }
  }
  return total
}

/** Exact fraction of `innerRing`'s area lying inside `outerRing` excluding any courtyard `outerHoles`. */
export function overlapFraction(innerRing: P2[], outerRing: P2[], outerHoles?: readonly P2[][]): number {
  const innerArea = Math.abs(polygonArea(innerRing))
  if (innerArea <= 0.2) return 0
  let hit = polygonIntersectionArea(innerRing, outerRing)
  if (hit <= 0) return 0
  if (outerHoles?.length) {
    for (const rawHole of outerHoles) {
      const hole = cleanWorldRing(rawHole)
      if (hole.length >= 3) hit -= polygonIntersectionArea(innerRing, hole)
    }
  }
  return Math.max(0, hit) / innerArea
}
