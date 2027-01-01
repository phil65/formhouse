/** Convert a normalized GeoBuilding into a validated formhouse House with OBB alignment, roofs and heuristic facades. */
import { floorElevation, hasFloorAbove, wallJunctions, wallPoint } from '../house/plan.js'
import { roofAt } from '../house/roof.js'
import type { Floor, House, Opening, P2, Rect, Roof, Room, Side, Surface, Wall } from '../house/schema.js'
import { PLINTH, SLAB } from '../house/schema.js'
import { clamp, cleanPolygon, dist, normalizeAngle, pointsBounds, polygonArea, roundCm, slugId } from './project.js'
import { buildGeoShell, shouldBeShell } from './shell.js'
import type { GeoBuilding, GeoBuildingPart, GeoRoofSpec, GeoWay, ImportedHouse, ImportOptions } from './types.js'

const DEG = Math.PI / 180
const RAD = 180 / Math.PI

function rotatePoint([x, y]: P2, angleDeg: number): P2 {
  const rad = angleDeg * DEG
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [x * c - y * s, x * s + y * c]
}

/** Find the orientation (degrees CCW) that yields the minimum-area bounding box of a polygon. */
export function dominantAngle(ring: readonly P2[], preferredAngle?: number): number {
  const candidates: number[] = []
  if (preferredAngle !== undefined && Number.isFinite(preferredAngle)) candidates.push(preferredAngle)
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    if (dist(a, b) < 0.2) continue
    candidates.push(Math.atan2(b[1] - a[1], b[0] - a[0]) * RAD)
  }
  if (!candidates.length) return 0

  let bestAngle = 0
  let bestArea = Infinity
  for (const angle of candidates) {
    const rotated = ring.map((p) => rotatePoint(p, -angle))
    const [w, s, e, n] = pointsBounds(rotated)
    const boxArea = (e - w) * (n - s)
    if (boxArea < bestArea - 1e-4) {
      bestArea = boxArea
      bestAngle = angle
    }
  }
  return normalizeAngle(bestAngle)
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

function closestOnSegment(p: P2, a: P2, b: P2): P2 {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-9) return a
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, 0, 1)
  return [a[0] + t * dx, a[1] + t * dy]
}

function closestOnSegmentWithT(p: P2, a: P2, b: P2): { point: P2; t: number } {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-9) return { point: a, t: 0 }
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, 0, 1)
  return { point: [a[0] + t * dx, a[1] + t * dy], t }
}

function segmentMidpoint(a: P2, b: P2): P2 {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
}

/** Check whether a world-space exterior wall segment abuts another building's footprint (party wall). */
function isSharedWall(a: P2, b: P2, selfIndex: number, allFootprints: readonly (readonly P2[])[]): boolean {
  const mid = segmentMidpoint(a, b)
  const len = dist(a, b)
  if (len < 0.2) return false
  const dir: P2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
  for (let i = 0; i < allFootprints.length; i++) {
    if (i === selfIndex) continue
    const ring = allFootprints[i]!
    for (let j = 0; j < ring.length; j++) {
      const p = ring[j]!
      const q = ring[(j + 1) % ring.length]!
      const nearest = closestOnSegment(mid, p, q)
      if (dist(mid, nearest) > 0.4) continue
      const qLen = dist(p, q)
      if (qLen < 0.2) continue
      const dot = Math.abs(dir[0] * ((q[0] - p[0]) / qLen) + dir[1] * ((q[1] - p[1]) / qLen))
      if (dot > 0.85) return true
    }
  }
  return false
}

/** Detect all exposed street-facing wall edges and choose the single best primary entrance edge. */
function detectStreetFacings(
  localRing: readonly P2[],
  edgeWorld: readonly [P2, P2][],
  shared: readonly boolean[],
  ways: readonly GeoWay[],
  explicitFrontDirLocal?: P2,
): { streetFacing: Set<number>; primaryEdge: number } {
  const streetFacing = new Set<number>()
  let primaryEdge = -1
  let primaryDist = Infinity
  let primaryLen = 0

  if (ways.length) {
    for (let i = 0; i < edgeWorld.length; i++) {
      if (shared[i]) continue
      const [wa, wb] = edgeWorld[i]!
      const len = dist(wa, wb)
      if (len < 2.0) continue
      const wallDir: P2 = [(wb[0] - wa[0]) / len, (wb[1] - wa[1]) / len]
      // For CCW polygon, outward normal of edge wa->wb is (dy, -dx).
      const outNormal: P2 = [wallDir[1], -wallDir[0]]
      const mid = segmentMidpoint(wa, wb)

      let bestWayDist = Infinity
      for (const way of ways) {
        let segDist = Infinity
        let segPoint: P2 | undefined
        let segDir: P2 = [0, 0]
        let segT = 0
        for (let k = 1; k < way.line.length; k++) {
          const p0 = way.line[k - 1]!
          const p1 = way.line[k]!
          const sLen = dist(p0, p1)
          if (sLen < 0.05) continue
          const { point, t } = closestOnSegmentWithT(mid, p0, p1)
          const d = dist(mid, point)
          if (d < segDist) {
            segDist = d
            segPoint = point
            segDir = [(p1[0] - p0[0]) / sLen, (p1[1] - p0[1]) / sLen]
            segT = t
          }
        }
        if (!segPoint || segDist > 22 || segDist < 1e-4) continue
        const vx = (segPoint[0] - mid[0]) / segDist
        const vy = (segPoint[1] - mid[1]) / segDist
        const dot = outNormal[0] * vx + outNormal[1] * vy
        if (dot <= 0.55) continue
        const parallel = Math.abs(wallDir[0] * segDir[0] + wallDir[1] * segDir[1])
        // Guard against hitting the far endpoint of a split road running perpendicular to this wall.
        if (parallel <= 0.45 && (segT <= 0.01 || segT >= 0.99) && dot <= 0.92) continue
        if (segDist < bestWayDist) bestWayDist = segDist
      }

      if (bestWayDist <= 22) {
        streetFacing.add(i)
        const closer = bestWayDist < primaryDist - 0.25
        const tied = Math.abs(bestWayDist - primaryDist) <= 0.25 && len > primaryLen
        if (primaryEdge === -1 || closer || tied) {
          primaryEdge = i
          primaryDist = bestWayDist
          primaryLen = len
        }
      }
    }
  }

  // Honor explicit frontAngle for the primary entrance while keeping nearby roads as secondary street fronts.
  if (explicitFrontDirLocal) {
    let bestDot = 0.45
    let bestLen = 0
    let explicitPrimary = -1
    for (let i = 0; i < localRing.length; i++) {
      if (shared[i]) continue
      const a = localRing[i]!
      const b = localRing[(i + 1) % localRing.length]!
      const len = dist(a, b)
      if (len < 1.8) continue
      const nx = (b[1] - a[1]) / len
      const ny = -(b[0] - a[0]) / len
      const dot = nx * explicitFrontDirLocal[0] + ny * explicitFrontDirLocal[1]
      if (dot > bestDot + 0.05 || (Math.abs(dot - bestDot) <= 0.05 && dot > 0.45 && len > bestLen)) {
        bestDot = dot
        bestLen = len
        explicitPrimary = i
      }
    }
    if (explicitPrimary !== -1) {
      primaryEdge = explicitPrimary
      streetFacing.add(primaryEdge)
    }
  }

  // Fallback when no road is nearby: pick the most south-facing exposed wall.
  if (streetFacing.size === 0) {
    let bestSouth = 0.45
    let bestLen = 0
    for (let i = 0; i < localRing.length; i++) {
      if (shared[i]) continue
      const a = localRing[i]!
      const b = localRing[(i + 1) % localRing.length]!
      const len = dist(a, b)
      if (len < 1.8) continue
      const ny = -(b[0] - a[0]) / len
      const south = -ny
      if (south > bestSouth + 0.05 || (Math.abs(south - bestSouth) <= 0.05 && south > 0.45 && len > bestLen)) {
        bestSouth = south
        bestLen = len
        primaryEdge = i
      }
    }
    if (primaryEdge !== -1) streetFacing.add(primaryEdge)
  }

  return { streetFacing, primaryEdge }
}

function cross2(a: P2, b: P2, c: P2): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

function segmentsProperlyIntersect(a: P2, b: P2, c: P2, d: P2): boolean {
  const d1 = cross2(c, d, a)
  const d2 = cross2(c, d, b)
  const d3 = cross2(a, b, c)
  const d4 = cross2(a, b, d)
  if (
    ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) &&
    ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6))
  ) {
    return true
  }
  return false
}

/** Check that a polygon has valid edge lengths (>= 0.12 m) and no self-intersecting edges. */
function isSimplePolygon(ring: readonly P2[]): boolean {
  const n = ring.length
  if (n < 3 || n > 128) return false
  for (let i = 0; i < n; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % n]!
    if (dist(a, b) < 0.12) return false
    if (Math.abs(a[0]) > 950 || Math.abs(a[1]) > 950) return false
  }
  for (let i = 0; i < n; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % n]!
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const c = ring[j]!
      const d = ring[(j + 1) % n]!
      if (segmentsProperlyIntersect(a, b, c, d)) return false
    }
  }
  return polygonArea(ring) > 0.5
}

/** Strict interior segment-segment crossing (excludes endpoint touches and collinear overlaps). */
function segmentsStrictlyCross(a0: P2, a1: P2, b0: P2, b1: P2): boolean {
  const r0 = a1[0] - a0[0]
  const r1 = a1[1] - a0[1]
  const s0 = b1[0] - b0[0]
  const s1 = b1[1] - b0[1]
  const denom = r0 * s1 - r1 * s0
  if (Math.abs(denom) < 1e-9) return false
  const qp0 = b0[0] - a0[0]
  const qp1 = b0[1] - a0[1]
  const t = (qp0 * s1 - qp1 * s0) / denom
  const u = (qp0 * r1 - qp1 * r0) / denom
  return t > 1e-4 && t < 1 - 1e-4 && u > 1e-4 && u < 1 - 1e-4
}

/** True only when `p` lies strictly inside `ring`, at least `margin` away from every boundary edge. */
function pointStrictlyInRing(p: P2, ring: readonly P2[], margin = 0.02): boolean {
  if (!pointInRing(p, ring)) return false
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    if (dist(p, closestOnSegment(p, a, b)) <= margin) return false
  }
  return true
}

/** Test whether any strictly interior sample of `src` lies strictly inside `dst`. */
function hasInteriorPointIn(src: readonly P2[], dst: readonly P2[]): boolean {
  let cx = 0
  let cy = 0
  for (const p of src) {
    cx += p[0]
    cy += p[1]
    if (pointStrictlyInRing(p, dst)) return true
  }
  const centroid: P2 = [cx / src.length, cy / src.length]
  if (pointStrictlyInRing(centroid, src) && pointStrictlyInRing(centroid, dst)) return true

  for (let i = 0; i < src.length; i++) {
    const a = src[i]!
    const b = src[(i + 1) % src.length]!
    const len = dist(a, b)
    if (len < 0.08) continue
    // CCW polygon: inward normal is (-dy, dx) / len.
    const nx = -(b[1] - a[1]) / len
    const ny = (b[0] - a[0]) / len
    const inset = Math.min(0.05, len * 0.25)
    for (const frac of [0.25, 0.5, 0.75]) {
      const sample: P2 = [a[0] + (b[0] - a[0]) * frac + nx * inset, a[1] + (b[1] - a[1]) * frac + ny * inset]
      if (pointInRing(sample, src) && pointStrictlyInRing(sample, dst)) return true
    }
  }
  return false
}

/** True iff two simple polygons overlap in interior (shared boundary edges between adjacent wings do NOT conflict). */
function polygonsInteriorOverlap(a: readonly P2[], b: readonly P2[], rectA: Rect, rectB: Rect): boolean {
  if (
    rectA[2] <= rectB[0] + 1e-4 ||
    rectB[2] <= rectA[0] + 1e-4 ||
    rectA[3] <= rectB[1] + 1e-4 ||
    rectB[3] <= rectA[1] + 1e-4
  ) {
    return false
  }
  for (let i = 0; i < a.length; i++) {
    const a0 = a[i]!
    const a1 = a[(i + 1) % a.length]!
    for (let j = 0; j < b.length; j++) {
      const b0 = b[j]!
      const b1 = b[(j + 1) % b.length]!
      if (segmentsStrictlyCross(a0, a1, b0, b1)) return true
    }
  }
  return hasInteriorPointIn(a, b) || hasInteriorPointIn(b, a)
}

/** Fraction of `baseRing` covered by the union of `parts` (in [0, 1], never double-counting overlapping parts). */
function polygonUnionCoverage(baseRing: readonly P2[], baseRect: Rect, parts: readonly ResolvedPart[]): number {
  if (!parts.length) return 0
  const [w, s, e, n] = baseRect
  const steps = 24
  const dx = (e - w) / steps
  const dy = (n - s) / steps
  if (dx < 1e-4 || dy < 1e-4) return 0
  let inBase = 0
  let inParts = 0
  for (let ix = 0; ix < steps; ix++) {
    const x = w + (ix + 0.5) * dx
    for (let iy = 0; iy < steps; iy++) {
      const y = s + (iy + 0.5) * dy
      const p: P2 = [x, y]
      if (!pointInRing(p, baseRing)) continue
      inBase++
      for (const part of parts) {
        const [pw, ps, pe, pn] = part.rect
        if (x < pw - 1e-4 || x > pe + 1e-4 || y < ps - 1e-4 || y > pn + 1e-4) continue
        if (pointInRing(p, part.localRing)) {
          inParts++
          break
        }
      }
    }
  }
  return inBase > 0 ? inParts / inBase : 0
}

function mergeIntervals(intervals: readonly [number, number][], eps = 0.12): [number, number][] {
  if (!intervals.length) return []
  const sorted = [...intervals].sort((a, b) => a[0] - b[0])
  const out: [number, number][] = [[sorted[0]![0], sorted[0]![1]]]
  for (let i = 1; i < sorted.length; i++) {
    const [lo, hi] = sorted[i]!
    const last = out.at(-1)!
    if (lo <= last[1] + eps) last[1] = Math.max(last[1], hi)
    else out.push([lo, hi])
  }
  return out
}

function subtractIntervals(base: readonly [number, number][], cut: readonly [number, number][]): [number, number][] {
  let out = base.map(([a, b]): [number, number] => [a, b])
  for (const [c0, c1] of cut) {
    const next: [number, number][] = []
    for (const [b0, b1] of out) {
      if (c1 <= b0 + 1e-4 || c0 >= b1 - 1e-4) {
        next.push([b0, b1])
      } else {
        if (c0 > b0 + 0.12) next.push([b0, c0])
        if (c1 < b1 - 0.12) next.push([c1, b1])
      }
    }
    out = next
  }
  return out
}

/** Find intervals along `from -> to` of `active[pIdx]` that coincide with edges of other active parts on this floor. */
function findSharedPartIntervals(
  from: P2,
  to: P2,
  len: number,
  pIdx: number,
  active: readonly ResolvedPart[],
): { sharedAny: [number, number][]; sharedEarlier: [number, number][] } {
  const dir: P2 = [(to[0] - from[0]) / len, (to[1] - from[1]) / len]
  const anyRaw: [number, number][] = []
  const earlierRaw: [number, number][] = []
  for (let qIdx = 0; qIdx < active.length; qIdx++) {
    if (qIdx === pIdx) continue
    const ring = active[qIdx]!.localRing
    for (let j = 0; j < ring.length; j++) {
      const q0 = ring[j]!
      const q1 = ring[(j + 1) % ring.length]!
      const qLen = dist(q0, q1)
      if (qLen < 0.12) continue
      const qDir: P2 = [(q1[0] - q0[0]) / qLen, (q1[1] - q0[1]) / qLen]
      if (Math.abs(dir[0] * qDir[0] + dir[1] * qDir[1]) < 0.98) continue
      const perp0 = Math.abs((q0[0] - from[0]) * -dir[1] + (q0[1] - from[1]) * dir[0])
      const perp1 = Math.abs((q1[0] - from[0]) * -dir[1] + (q1[1] - from[1]) * dir[0])
      if (perp0 > 0.15 || perp1 > 0.15) continue
      const tA = (q0[0] - from[0]) * dir[0] + (q0[1] - from[1]) * dir[1]
      const tB = (q1[0] - from[0]) * dir[0] + (q1[1] - from[1]) * dir[1]
      let lo = Math.max(0, Math.min(tA, tB))
      let hi = Math.min(len, Math.max(tA, tB))
      if (hi - lo < 0.15) continue
      if (lo < 0.12) lo = 0
      if (len - hi < 0.12) hi = len
      anyRaw.push([lo, hi])
      if (qIdx < pIdx) earlierRaw.push([lo, hi])
    }
  }
  return { sharedAny: mergeIntervals(anyRaw), sharedEarlier: mergeIntervals(earlierRaw) }
}

function pointOnEdge(from: P2, to: P2, len: number, t: number): P2 {
  if (t <= 0) return from
  if (t >= len) return to
  const frac = t / len
  return [roundCm(from[0] + (to[0] - from[0]) * frac), roundCm(from[1] + (to[1] - from[1]) * frac)]
}

function distToRect([x, y]: P2, [w, s, e, n]: Rect): number {
  const dx = x < w ? w - x : x > e ? x - e : 0
  const dy = y < s ? s - y : y > n ? y - n : 0
  return Math.sqrt(dx * dx + dy * dy)
}

/** Pure Sutherland-Hodgman clip against axis-aligned rectangle [w, s, e, n] (preserves exact area for concave rings). */
function clipRingToRect(ring: readonly P2[], [w, s, e, n]: Rect): P2[] {
  const planes: { inside: (p: P2) => boolean; intersect: (a: P2, b: P2) => P2 }[] = [
    {
      inside: (p) => p[0] >= w,
      intersect: (a, b) => [w, a[1] + ((b[1] - a[1]) * (w - a[0])) / (b[0] - a[0] || 1e-12)],
    },
    {
      inside: (p) => p[0] <= e,
      intersect: (a, b) => [e, a[1] + ((b[1] - a[1]) * (e - a[0])) / (b[0] - a[0] || 1e-12)],
    },
    {
      inside: (p) => p[1] >= s,
      intersect: (a, b) => [a[0] + ((b[0] - a[0]) * (s - a[1])) / (b[1] - a[1] || 1e-12), s],
    },
    {
      inside: (p) => p[1] <= n,
      intersect: (a, b) => [a[0] + ((b[0] - a[0]) * (n - a[1])) / (b[1] - a[1] || 1e-12), n],
    },
  ]
  let out: P2[] = [...ring]
  for (const plane of planes) {
    if (!out.length) return []
    const input = out
    out = []
    for (let i = 0; i < input.length; i++) {
      const prev = input[(i - 1 + input.length) % input.length]!
      const curr = input[i]!
      const prevIn = plane.inside(prev)
      const currIn = plane.inside(curr)
      if (currIn) {
        if (!prevIn) out.push(plane.intersect(prev, curr))
        out.push(curr)
      } else if (prevIn) {
        out.push(plane.intersect(prev, curr))
      }
    }
  }
  return out
}

/** Decompose an axis-aligned-ish L/T/U/courtyard footprint into 1-4 covering axis-aligned rectangles for Roofs. */
function roofRectsFor(localRing: readonly P2[], outerRect: Rect): Rect[] {
  const [w, s, e, n] = outerRect
  const width = e - w
  const depth = n - s
  const boxArea = width * depth
  const polyArea = Math.abs(polygonArea(localRing))
  // If the polygon fills >= 82% of its OBB, a single roof rect fits cleanly.
  if (polyArea >= boxArea * 0.82 || localRing.length <= 4) return [outerRect]

  const allXs = uniqueCoords(
    localRing.map((p) => p[0]),
    0.05,
  )
  const allYs = uniqueCoords(
    localRing.map((p) => p[1]),
    0.05,
  )
  const xs1 = prominentSplits(
    allXs.filter((x) => x > w + 0.6 && x < e - 0.6),
    localRing,
    'x',
    16,
  )
  const ys1 = prominentSplits(
    allYs.filter((y) => y > s + 0.6 && y < n - 0.6),
    localRing,
    'y',
    16,
  )
  const xs = xs1.slice(0, 10).sort((a, b) => a - b)
  const ys = ys1.slice(0, 10).sort((a, b) => a - b)

  const initialWaste = Math.max(0, boxArea - polyArea)
  let best: Rect[] = [outerRect]
  let bestWaste = initialWaste
  let bestScore = initialWaste

  const evaluateSplit = (strips: Rect[]) => {
    const fitted: Rect[] = []
    let coveredPoly = 0
    let overCover = 0
    for (const strip of strips) {
      if (strip[2] - strip[0] < 0.8 || strip[3] - strip[1] < 0.8) continue
      const sub = clipRectByPolygon(strip, localRing, allXs, allYs)
      if (!sub) continue
      const [sw, ss, se, sn] = sub.rect
      if (se - sw < 0.8 || sn - ss < 0.8) continue
      fitted.push(sub.rect)
      coveredPoly += sub.insideArea
      overCover += sub.overArea
    }
    if (!fitted.length || fitted.length > 4) return
    // Ensure the covering rectangles don't drop a substantial portion or any narrow wing of the footprint.
    if (coveredPoly < polyArea * 0.94) return
    for (let i = 0; i < localRing.length; i++) {
      const a = localRing[i]!
      const b = localRing[(i + 1) % localRing.length]!
      const mid = segmentMidpoint(a, b)
      let minV = Infinity
      let minM = Infinity
      for (const r of fitted) {
        const dv = distToRect(a, r)
        if (dv < minV) minV = dv
        const dm = distToRect(mid, r)
        if (dm < minM) minM = dm
      }
      if (minV > 0.6 || minM > 0.6) return
    }
    const underCover = Math.max(0, polyArea - coveredPoly)
    const waste = overCover + underCover * 4
    // Tiny tie-break penalty per extra roof rect scaled to footprint area so narrow wings are never dropped.
    const score = waste + (fitted.length - 1) * Math.min(boxArea, polyArea) * 0.005
    if (score < bestScore && score < initialWaste * 0.75) {
      bestScore = score
      bestWaste = waste
      best = fitted
    }
  }

  // 1-cut splits (handles L, T, stepped shapes, and narrow perpendicular extensions).
  for (const x of xs1) {
    evaluateSplit([
      [w, s, x, n],
      [x, s, e, n],
    ])
  }
  for (const y of ys1) {
    evaluateSplit([
      [w, s, e, y],
      [w, y, e, n],
    ])
  }

  // 2-cut & cross splits when 1-cut still leaves excess waste (handles U, H, cross, and courtyard shapes).
  if (bestWaste > boxArea * 0.04) {
    for (let i = 0; i < xs.length; i++) {
      for (let j = i + 1; j < xs.length; j++) {
        const x1 = xs[i]!
        const x2 = xs[j]!
        evaluateSplit([
          [w, s, x1, n],
          [x1, s, x2, n],
          [x2, s, e, n],
        ])
        // Courtyard split: west & east full wings + north/south split of middle band.
        for (const y of ys) {
          evaluateSplit([
            [w, s, x1, n],
            [x1, s, x2, y],
            [x1, y, x2, n],
            [x2, s, e, n],
          ])
        }
      }
    }
    for (let i = 0; i < ys.length; i++) {
      for (let j = i + 1; j < ys.length; j++) {
        const y1 = ys[i]!
        const y2 = ys[j]!
        evaluateSplit([
          [w, s, e, y1],
          [w, y1, e, y2],
          [w, y2, e, n],
        ])
        // Courtyard split: south & north full wings + west/east split of middle band.
        for (const x of xs) {
          evaluateSplit([
            [w, s, e, y1],
            [w, y1, x, y2],
            [x, y1, e, y2],
            [w, y2, e, n],
          ])
        }
      }
    }
    // Cross 2x2 splits for irregular T / asymmetric footprints.
    for (const x of xs) {
      for (const y of ys) {
        evaluateSplit([
          [w, s, x, y],
          [x, s, e, y],
          [w, y, x, n],
          [x, y, e, n],
        ])
      }
    }
    // 3-cut parallel strips (4 rects) for stepped/cruciform footprints with tapered apses or wings.
    if (bestWaste > boxArea * 0.08) {
      for (let i = 0; i < xs.length; i++) {
        for (let j = i + 1; j < xs.length; j++) {
          for (let k = j + 1; k < xs.length; k++) {
            evaluateSplit([
              [w, s, xs[i]!, n],
              [xs[i]!, s, xs[j]!, n],
              [xs[j]!, s, xs[k]!, n],
              [xs[k]!, s, e, n],
            ])
          }
        }
      }
      for (let i = 0; i < ys.length; i++) {
        for (let j = i + 1; j < ys.length; j++) {
          for (let k = j + 1; k < ys.length; k++) {
            evaluateSplit([
              [w, s, e, ys[i]!],
              [w, ys[i]!, e, ys[j]!],
              [w, ys[j]!, e, ys[k]!],
              [w, ys[k]!, e, n],
            ])
          }
        }
      }
    }
  }

  // Refine any remaining single rect with large over-coverage (e.g. semicircular cathedral apses or stepped wings).
  const refineRects = (rects: Rect[]): Rect[] => {
    let cur = [...rects]
    for (let step = 0; step < 8 && cur.length < 13; step++) {
      const candidates: { idx: number; over: number; inside: number }[] = []
      for (let i = 0; i < cur.length; i++) {
        const r = cur[i]!
        const clipped = clipRingToRect(localRing, r)
        const inside = clipped.length >= 3 ? Math.abs(polygonArea(clipped)) : 0
        const rectArea = (r[2] - r[0]) * (r[3] - r[1])
        const over = Math.max(0, rectArea - inside)
        if (over > 15 && over > rectArea * 0.05) candidates.push({ idx: i, over, inside })
      }
      candidates.sort((a, b) => b.over - a.over)
      let split = false
      for (const { idx, over, inside } of candidates) {
        const [rw, rs, re, rn] = cur[idx]!
        let bestPair: Rect[] | undefined
        let bestPairOver = over * 0.8
        const tryPair = (a: Rect, b: Rect) => {
          const ca = clipRectByPolygon(a, localRing, allXs, allYs)
          const cb = clipRectByPolygon(b, localRing, allXs, allYs)
          if (!ca || !cb) return
          if (ca.insideArea + cb.insideArea < inside * 0.96) return
          const pairOver = ca.overArea + cb.overArea
          if (pairOver < bestPairOver) {
            bestPairOver = pairOver
            bestPair = [ca.rect, cb.rect]
          }
        }
        const subXs = prominentSplits(
          allXs.filter((x) => x > rw + 1.2 && x < re - 1.2),
          localRing,
          'x',
          12,
        )
        const subYs = prominentSplits(
          allYs.filter((y) => y > rs + 1.2 && y < rn - 1.2),
          localRing,
          'y',
          12,
        )
        for (const x of subXs) tryPair([rw, rs, x, rn], [x, rs, re, rn])
        for (const y of subYs) tryPair([rw, rs, re, y], [rw, y, re, rn])
        if (bestPair) {
          cur = [...cur.slice(0, idx), ...bestPair, ...cur.slice(idx + 1)]
          split = true
          break
        }
      }
      if (!split) break
    }
    return cur
  }

  return refineRects(best)
}

/** Measure total length of `ring` interior along the scanline `axis = coord`. */
function scanlineSpan(ring: readonly P2[], axis: 'x' | 'y', coord: number): number {
  const hits: number[] = []
  const cIdx = axis === 'x' ? 0 : 1
  const vIdx = axis === 'x' ? 1 : 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    const ac = a[cIdx]!
    const bc = b[cIdx]!
    if (ac > coord !== bc > coord) {
      hits.push(a[vIdx]! + ((b[vIdx]! - a[vIdx]!) * (coord - ac)) / (bc - ac))
    }
  }
  hits.sort((a, b) => a - b)
  let total = 0
  for (let i = 0; i + 1 < hits.length; i += 2) total += hits[i + 1]! - hits[i]!
  return total
}

/** Select up to `maxCount` split coordinates ranked by step change in orthogonal cross-section span. */
function prominentSplits(coords: number[], ring: readonly P2[], axis: 'x' | 'y', maxCount: number): number[] {
  if (coords.length <= maxCount) return coords
  const scored = coords.map((coord) => {
    const lo = scanlineSpan(ring, axis, coord - 0.5)
    const hi = scanlineSpan(ring, axis, coord + 0.5)
    const tightLo = scanlineSpan(ring, axis, coord - 0.06)
    const tightHi = scanlineSpan(ring, axis, coord + 0.06)
    return {
      coord,
      jump: Math.abs(hi - lo),
      // Prefer the outer side of a step (smaller narrow-side span) so slivers don't bleed into the narrower strip.
      minSpan: Math.min(tightLo, tightHi),
    }
  })
  scored.sort((a, b) => b.jump - a.jump || a.minSpan - b.minSpan || a.coord - b.coord)
  const picked: number[] = []
  for (const { coord } of scored) {
    if (picked.length >= maxCount) break
    if (picked.some((prev) => Math.abs(prev - coord) < 0.8)) continue
    picked.push(coord)
  }
  return picked
}

function uniqueCoords(values: number[], tol = 0.4): number[] {
  const sorted = [...values].sort((a, b) => a - b)
  const out: number[] = []
  for (const v of sorted) {
    if (!out.length || Math.abs(v - out.at(-1)!) > tol) out.push(roundCm(v))
  }
  return out
}

function pointInRing(p: P2, ring: readonly P2[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0]
    const yi = ring[i]![1]
    const xj = ring[j]![0]
    const yj = ring[j]![1]
    const intersect = yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function snapCoord(value: number, candidates: readonly number[], tol: number, lo: number, hi: number): number {
  let best = value
  let bestDiff = tol
  for (const c of candidates) {
    if (c < lo - 1e-4 || c > hi + 1e-4) continue
    const diff = Math.abs(c - value)
    if (diff < bestDiff) {
      bestDiff = diff
      best = c
    }
  }
  return roundCm(clamp(best, lo, hi))
}

/** Clip `ring` exactly against `strip`, snap to polygon vertex coordinates, and compute exact post-snap coverage. */
function clipRectByPolygon(
  [w, s, e, n]: Rect,
  ring: readonly P2[],
  snapXs: readonly number[],
  snapYs: readonly number[],
): { rect: Rect; insideArea: number; overArea: number } | undefined {
  // Inset slightly so boundary-only edges from adjacent strips do not bleed into this strip's bounds.
  const eps = Math.min(1e-3, (e - w) * 1e-3, (n - s) * 1e-3)
  const clipped = clipRingToRect(ring, [w + eps, s + eps, e - eps, n - eps])
  if (clipped.length < 3) return undefined
  if (Math.abs(polygonArea(clipped)) < 0.4) return undefined
  const [rawW, rawS, rawE, rawN] = pointsBounds(clipped)
  const sw = snapCoord(rawW, snapXs, 0.15, w, e)
  const se = snapCoord(rawE, snapXs, 0.15, w, e)
  const ss = snapCoord(rawS, snapYs, 0.15, s, n)
  const sn = snapCoord(rawN, snapYs, 0.15, s, n)
  if (se - sw < 0.8 || sn - ss < 0.8) return undefined
  const snappedClip = clipRingToRect(ring, [sw, ss, se, sn])
  const insideArea = snappedClip.length >= 3 ? Math.abs(polygonArea(snappedClip)) : 0
  if (insideArea < 0.4) return undefined
  const rectArea = (se - sw) * (sn - ss)
  const overArea = Math.max(0, rectArea - insideArea)
  return { rect: [sw, ss, se, sn], insideArea, overArea }
}

function defaultPitchFor(type: Roof['type']): number {
  switch (type) {
    case 'flat':
      return 0
    case 'shed':
      return 15
    case 'mansard':
    case 'gambrel':
      return 24
    case 'barrel':
      return 55
    case 'hip':
      return 32
    case 'gable':
    default:
      return 36
  }
}

function resolveFall(fallAngle: number | undefined, houseRotation: number): Side {
  if (fallAngle === undefined) return 'south'
  const rel = (((fallAngle - houseRotation) % 360) + 360) % 360
  if (rel >= 45 && rel < 135) return 'east'
  if (rel >= 135 && rel < 225) return 'north'
  if (rel >= 225 && rel < 315) return 'west'
  return 'south'
}

function resolveRidge(ridgeAngle: number | undefined, houseRotation: number, rect: Rect): 'x' | 'y' {
  if (ridgeAngle !== undefined && Number.isFinite(ridgeAngle)) {
    const rel = Math.abs(normalizeAngle(ridgeAngle - houseRotation))
    const mod90 = rel % 180
    return mod90 <= 45 || mod90 >= 135 ? 'x' : 'y'
  }
  const [w, s, e, n] = rect
  return e - w >= n - s ? 'x' : 'y'
}

function makeRoof(
  id: string,
  rect: Rect,
  eaves: number,
  spec: GeoRoofSpec | undefined,
  houseRotation: number,
  defaultSurface: Surface,
): Roof {
  const [w, s, e, n] = rect
  const span = Math.min(e - w, n - s)
  let type: Roof['type'] = spec?.type ?? (span > 18 ? 'flat' : 'gable')
  const surface = spec?.surface ?? defaultSurface
  const safeEaves = roundCm(clamp(eaves, 1.8, 58))
  const ridge =
    type === 'gable' || type === 'gambrel' || type === 'barrel'
      ? resolveRidge(spec?.ridgeAngle, houseRotation, rect)
      : undefined
  const fall = type === 'shed' ? resolveFall(spec?.fallAngle, houseRotation) : undefined
  let pitch = spec?.pitch !== undefined ? clamp(spec.pitch, 0, 72) : defaultPitchFor(type)

  if (spec?.pitch === undefined && spec?.top !== undefined && spec.top > safeEaves + 0.2 && type !== 'flat') {
    const horizontalRun =
      type === 'shed'
        ? fall === 'south' || fall === 'north'
          ? n - s
          : e - w
        : ridge === 'x'
          ? (n - s) / 2
          : ridge === 'y'
            ? (e - w) / 2
            : span / 2
    pitch = clamp(Math.atan2(spec.top - safeEaves, Math.max(0.5, horizontalRun)) * RAD, 8, 65)
  }

  if (type === 'flat') pitch = 0
  if (type === 'barrel' && pitch < 10) pitch = 55
  if ((type === 'mansard' || type === 'gambrel') && span < 3) type = 'gable'

  const roof: Roof = {
    id,
    type,
    rect: [roundCm(w), roundCm(s), roundCm(e), roundCm(n)],
    eaves: safeEaves,
    pitch: roundCm(pitch),
    overhang: roundCm(clamp(spec?.overhang ?? (type === 'flat' ? 0.1 : 0.35), 0, 1.5)),
    surface,
    items: [],
  }

  if (type === 'gable' || type === 'gambrel' || type === 'barrel') {
    roof.ridge = ridge ?? resolveRidge(spec?.ridgeAngle, houseRotation, rect)
  }
  if (type === 'shed') {
    roof.fall = fall ?? resolveFall(spec?.fallAngle, houseRotation)
  }
  if (type === 'mansard' || type === 'gambrel') {
    const steep = clamp(spec?.steep ?? 70, 50, 82)
    if (roof.pitch >= steep - 5) roof.pitch = roundCm(steep - 15)
    roof.steep = roundCm(steep)
    const half = (type === 'mansard' ? Math.min(e - w, n - s) : roof.ridge === 'x' ? n - s : e - w) / 2
    const maxKink = Math.floor((half - 0.25) * Math.tan(steep * DEG) * 100) / 100
    const kink = clamp(spec?.kink ?? Math.min(2.0, maxKink), 0.3, Math.max(0.3, maxKink))
    if (maxKink < 0.35) {
      roof.type = 'gable'
      delete roof.steep
    } else {
      roof.kink = roundCm(kink)
    }
  }

  return roof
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

/** Push an opening only if it satisfies all schema & non-overlap bounds on its wall. */
function tryPushOpening(list: Opening[], wallLength: number, floorHeight: number, opening: Opening): boolean {
  const { at, width, height, sill } = opening
  if (width < 0.35 || width > 12 || height < 0.35 || height > 8 || sill < 0 || sill > 8) return false
  if (at <= 0 || at >= 200) return false
  if (at - width / 2 < 0.2 || at + width / 2 > wallLength - 0.2) return false
  if (sill + height > floorHeight - 0.05) return false
  if (opening.arch !== undefined) {
    if (opening.type === 'garage' || opening.arch < 0.05 || opening.arch > height) return false
  }
  if (list.some((o) => Math.abs(o.at - at) < (o.width + width) / 2 + 0.15)) return false
  list.push(opening)
  return true
}

function fitWidth(preferred: number, minW: number, maxW: number): number | undefined {
  if (maxW < minW) return undefined
  return roundCm(clamp(preferred, minW, maxW))
}

/** Generate clean heuristic door/window openings on an exposed exterior wall according to building use. */
function makeWallOpenings(
  wallId: string,
  length: number,
  floorIndex: number,
  floorHeight: number,
  isPrimaryFront: boolean,
  isStreetFacing: boolean,
  archetype: FacadeArchetype,
): Opening[] {
  if (length < 1.8 || floorHeight < 1.5) return []
  const openings: Opening[] = []
  const isGround = floorIndex === 0

  // Garage / outbuilding: real garage door on front, skip windows on short side walls.
  if (archetype === 'garage') {
    if (isGround && isPrimaryFront) {
      if (length >= 3.2 && floorHeight >= 2.3) {
        const doorH = roundCm(clamp(Math.min(2.1, floorHeight - 0.2), 1.9, 2.15))
        if (length >= 7.4) {
          const w = 2.6
          tryPushOpening(openings, length, floorHeight, {
            id: `${wallId}-garage-1`,
            type: 'garage',
            at: roundCm(length * 0.3),
            width: w,
            height: doorH,
            sill: 0,
          })
          tryPushOpening(openings, length, floorHeight, {
            id: `${wallId}-garage-2`,
            type: 'garage',
            at: roundCm(length * 0.7),
            width: w,
            height: doorH,
            sill: 0,
          })
        } else {
          const w = roundCm(clamp(length - 0.7, 2.5, 2.8))
          tryPushOpening(openings, length, floorHeight, {
            id: `${wallId}-garage`,
            type: 'garage',
            at: roundCm(length / 2),
            width: w,
            height: doorH,
            sill: 0,
          })
        }
        return openings
      }
      if (length >= 1.8 && floorHeight >= 2.05) {
        const doorH = roundCm(clamp(Math.min(2.05, floorHeight - 0.2), 1.8, 2.1))
        tryPushOpening(openings, length, floorHeight, {
          id: `${wallId}-door`,
          type: 'door',
          at: roundCm(length / 2),
          width: 0.95,
          height: doorH,
          sill: 0,
        })
      }
      return openings
    }
    if (length < 5.5 || floorHeight < 2.2) return []
    const margin = 0.9
    const usable = length - 2 * margin
    const bays = Math.max(1, Math.min(4, Math.floor(usable / 3.8)))
    const step = usable / bays
    const h = 0.65
    const sill = roundCm(clamp(floorHeight - 0.9, 1.2, floorHeight - h - 0.15))
    for (let i = 0; i < bays; i++) {
      tryPushOpening(openings, length, floorHeight, {
        id: `${wallId}-w${i + 1}`,
        type: 'window',
        at: roundCm(margin + (i + 0.5) * step),
        width: 0.9,
        height: h,
        sill,
        panes: 1,
      })
    }
    return openings
  }

  // Industrial / warehouse: loading garage door on ground front + high clerestory ribbon windows.
  if (archetype === 'industrial') {
    if (length < 2.4) return []
    const highClerestory = floorHeight >= 3.2
    const sill = highClerestory
      ? roundCm(clamp(floorHeight - 1.35, 1.85, floorHeight - 0.95))
      : roundCm(clamp(floorHeight - 1.15, 1.3, floorHeight - 0.8))
    const winH = roundCm(clamp(floorHeight - sill - 0.25, 0.6, 1.05))
    const margin = 0.7
    const usable = length - 2 * margin
    const baySpacing = 3.2
    const bays = Math.max(1, Math.min(12, Math.round(usable / baySpacing)))
    const step = usable / bays
    const doorBay = isGround && isPrimaryFront && length >= 3.8 && floorHeight >= 2.5 ? Math.floor(bays / 2) : -1

    if (doorBay !== -1) {
      const doorAt = roundCm(margin + (doorBay + 0.5) * step)
      const doorW = roundCm(clamp(3.0, 2.5, Math.min(3.2, length - 1.0)))
      const doorH = roundCm(clamp(floorHeight - 0.35, 2.2, 2.8))
      tryPushOpening(openings, length, floorHeight, {
        id: `${wallId}-loading`,
        type: 'garage',
        at: doorAt,
        width: doorW,
        height: doorH,
        sill: 0,
      })
    }

    const maxW = bays === 1 ? length - 0.7 : step - 0.55
    for (let i = 0; i < bays; i++) {
      if (i === doorBay) continue
      const at = roundCm(margin + (i + 0.5) * step)
      const w = fitWidth(2.05, 0.9, Math.min(2.3, maxW))
      if (!w) continue
      tryPushOpening(openings, length, floorHeight, {
        id: `${wallId}-w${i + 1}`,
        type: 'window',
        at,
        width: w,
        height: winH,
        sill,
        panes: w >= 1.9 ? 3 : w >= 1.2 ? 2 : 1,
      })
    }
    return openings
  }

  // Church / religious: tall narrow lancet windows + grand centered portal door.
  if (archetype === 'church') {
    if (length < 2.2) return []
    const margin = 0.75
    const usable = length - 2 * margin
    if (usable < 0.7) return []
    const baySpacing = 3.4
    const bays = Math.max(1, Math.min(10, Math.round(usable / baySpacing)))
    const step = usable / bays
    const maxW = bays === 1 ? length - 0.6 : step - 0.45
    const doorBay = isGround && isPrimaryFront && floorHeight >= 2.2 ? Math.floor(bays / 2) : -1

    const sill = roundCm(clamp(floorHeight * 0.22, 0.7, Math.max(0.7, floorHeight - 1.35)))
    const winH = roundCm(clamp(floorHeight - sill - 0.25, 0.95, Math.min(3.4, floorHeight - sill - 0.2)))

    for (let i = 0; i < bays; i++) {
      const at = roundCm(margin + (i + 0.5) * step)
      if (i === doorBay) {
        const doorW = fitWidth(1.6, 1.0, Math.min(1.7, maxW))
        const doorH = roundCm(clamp(Math.min(2.6, floorHeight - 0.25), 1.95, 2.7))
        if (doorW) {
          tryPushOpening(openings, length, floorHeight, {
            id: `${wallId}-door`,
            type: 'door',
            at,
            width: doorW,
            height: doorH,
            sill: 0,
            arch: roundCm(clamp(doorW * 0.4, 0.2, doorH * 0.35)),
          })
        }
        continue
      }
      const w = fitWidth(0.92, 0.6, Math.min(1.0, maxW))
      if (!w) continue
      tryPushOpening(openings, length, floorHeight, {
        id: `${wallId}-w${i + 1}`,
        type: 'window',
        at,
        width: w,
        height: winH,
        sill,
        panes: 1,
        arch: roundCm(clamp(w * 0.55, 0.15, winH * 0.38)),
      })
    }
    return openings
  }

  // Commercial ground-floor street-facing shopfront across ALL street-facing walls.
  if (archetype === 'commercial' && isGround && isStreetFacing) {
    if (length < 2.2) return []
    const margin = 0.55
    const usable = length - 2 * margin
    if (usable < 0.9) return []
    const baySpacing = 2.75
    const bays = Math.max(1, Math.min(12, Math.round(usable / baySpacing)))
    const step = usable / bays
    const maxW = bays === 1 ? length - 0.55 : step - 0.38
    const doorBay = isPrimaryFront && floorHeight >= 2.15 ? Math.floor(bays / 2) : -1
    const doorH = roundCm(clamp(Math.min(2.3, floorHeight - 0.25), 1.9, 2.4))
    const sill = 0.35
    const winH = roundCm(clamp(floorHeight - sill - 0.3, 1.1, 2.35))

    for (let i = 0; i < bays; i++) {
      const at = roundCm(margin + (i + 0.5) * step)
      if (i === doorBay) {
        const doorW = fitWidth(1.5, 0.9, Math.min(1.6, maxW))
        if (doorW) {
          tryPushOpening(openings, length, floorHeight, {
            id: `${wallId}-door`,
            type: 'glassdoor',
            at,
            width: doorW,
            height: doorH,
            sill: 0,
            panes: doorW >= 1.3 ? 2 : 1,
          })
        }
        continue
      }
      const w = fitWidth(2.1, 0.75, Math.min(2.2, maxW))
      if (!w) continue
      tryPushOpening(openings, length, floorHeight, {
        id: `${wallId}-w${i + 1}`,
        type: 'window',
        at,
        width: w,
        height: winH,
        sill,
        panes: w >= 1.85 ? 3 : w >= 1.1 ? 2 : 1,
      })
    }
    return openings
  }

  // Civic / school / office: crisp rhythmic wide windows + wide glassdoor entrance.
  if (archetype === 'civic') {
    if (length < 2.2) return []
    const margin = 0.6
    const usable = length - 2 * margin
    if (usable < 0.9) return []
    const baySpacing = 2.7
    const bays = Math.max(1, Math.min(12, Math.round(usable / baySpacing)))
    const step = usable / bays
    const maxW = bays === 1 ? length - 0.55 : step - 0.42
    const doorBay = isGround && isPrimaryFront && floorHeight >= 2.15 ? Math.floor(bays / 2) : -1
    const doorH = roundCm(clamp(Math.min(2.3, floorHeight - 0.25), 1.95, 2.4))
    const winH = roundCm(clamp(floorHeight - 1.15, 0.95, 1.85))
    const winSill = roundCm(clamp(0.85, 0.5, Math.max(0.5, floorHeight - winH - 0.2)))

    for (let i = 0; i < bays; i++) {
      const at = roundCm(margin + (i + 0.5) * step)
      if (i === doorBay) {
        const doorW = fitWidth(1.7, 1.0, Math.min(1.85, maxW))
        if (doorW) {
          tryPushOpening(openings, length, floorHeight, {
            id: `${wallId}-door`,
            type: 'glassdoor',
            at,
            width: doorW,
            height: doorH,
            sill: 0,
            panes: doorW >= 1.35 ? 2 : 1,
          })
        }
        continue
      }
      const w = fitWidth(1.65, 0.75, Math.min(1.8, maxW))
      if (!w) continue
      tryPushOpening(openings, length, floorHeight, {
        id: `${wallId}-w${i + 1}`,
        type: 'window',
        at,
        width: w,
        height: winH,
        sill: winSill,
        panes: w >= 1.65 ? 3 : w >= 1.1 ? 2 : 1,
      })
    }
    return openings
  }

  // Residential / default (and upper floors or non-street walls of commercial buildings).
  if (length < 2.2) return []
  const margin = 0.65
  const usable = length - 2 * margin
  if (usable < 0.9) return []
  const baySpacing = 2.6
  const bays = Math.max(1, Math.min(12, Math.round(usable / baySpacing)))
  const step = usable / bays
  const maxW = bays === 1 ? length - 0.55 : step - 0.45
  const doorBay = isGround && isPrimaryFront && floorHeight >= 2.05 ? Math.floor(bays / 2) : -1
  const doorH = roundCm(clamp(Math.min(2.15, floorHeight - 0.25), 1.85, 2.25))
  const winH = roundCm(clamp(floorHeight - 1.35, 0.85, 1.55))
  const winSill = roundCm(clamp(0.88, 0.45, Math.max(0.45, floorHeight - winH - 0.2)))

  for (let i = 0; i < bays; i++) {
    const at = roundCm(margin + (i + 0.5) * step)
    if (i === doorBay) {
      const doorW = fitWidth(1.05, 0.8, Math.min(1.15, maxW))
      if (doorW) {
        tryPushOpening(openings, length, floorHeight, {
          id: `${wallId}-door`,
          type: 'door',
          at,
          width: doorW,
          height: doorH,
          sill: 0,
        })
      }
      continue
    }
    const w = fitWidth(1.3, 0.65, Math.min(1.35, maxW))
    if (!w) continue
    tryPushOpening(openings, length, floorHeight, {
      id: `${wallId}-w${i + 1}`,
      type: 'window',
      at,
      width: w,
      height: winH,
      sill: winSill,
      panes: w >= 1.15 ? 2 : 1,
    })
  }
  return openings
}

/** Infer storey count and per-storey wall height from total height, eaves, and floor count. */
function resolveStoreys(
  building: Pick<GeoBuilding, 'height' | 'eaves' | 'floors' | 'roof'>,
  defaultStoreyHeight: number,
): { count: number; storeyHeight: number; eaves: number } {
  const roofType = building.roof?.type
  const isFlat = roofType === 'flat'

  let eaves = building.eaves ?? building.roof?.eaves
  if (eaves === undefined && building.height !== undefined) {
    if (isFlat) {
      eaves = building.height
    } else if (building.floors && building.floors >= 1) {
      eaves = Math.min(building.height - 0.4, building.floors * defaultStoreyHeight)
    } else {
      // Reserve ~28% of height (capped at 4.5 m) for a pitched roof when only ridge height is given.
      const roofAllowance = clamp(building.height * 0.28, 1.2, 4.5)
      eaves = building.height > 4.2 ? building.height - roofAllowance : building.height * 0.8
    }
  }

  let count = building.floors && building.floors >= 1 ? Math.round(building.floors) : undefined
  if (count === undefined && eaves !== undefined) {
    count = Math.max(1, Math.round(eaves / defaultStoreyHeight))
  }
  count = clamp(count ?? 2, 1, 18)

  let storeyHeight: number
  if (eaves !== undefined) {
    const net = Math.max(count * 2.2, eaves - PLINTH - (count - 1) * SLAB)
    storeyHeight = clamp(net / count, 2.2, 5.5)
  } else {
    storeyHeight = clamp(defaultStoreyHeight, 2.4, 4.5)
  }

  const computedEaves = PLINTH + count * storeyHeight + (count - 1) * SLAB
  return {
    count,
    storeyHeight: roundCm(storeyHeight),
    eaves: roundCm(clamp(eaves ?? computedEaves, computedEaves - 0.05, 58)),
  }
}

/** Fit base storeys cleanly into a target podium/base eaves height without overshooting it. */
function resolveStoreysForEaves(
  targetEaves: number,
  defaultStoreyHeight: number,
): { count: number; storeyHeight: number; eaves: number } {
  let count = clamp(Math.max(1, Math.round(targetEaves / defaultStoreyHeight)), 1, 18)
  while (count > 1 && PLINTH + count * 2.2 + (count - 1) * SLAB > targetEaves + 0.05) {
    count--
  }
  const net = Math.max(count * 1.6, targetEaves - PLINTH - (count - 1) * SLAB)
  const storeyHeight = roundCm(clamp(net / count, 1.6, 5.5))
  const computedEaves = roundCm(PLINTH + count * storeyHeight + (count - 1) * SLAB)
  return {
    count,
    storeyHeight,
    eaves: roundCm(clamp(targetEaves, Math.min(targetEaves, computedEaves), 58)),
  }
}

interface ResolvedPart {
  part: GeoBuildingPart
  localRing: P2[]
  rect: Rect
  area: number
  minZ: number
  eavesZ: number
  wallSurface: Surface
  roofSurface: Surface
  roofSpec: GeoRoofSpec | undefined
  validForWalls: boolean
}

function resolveParts(
  building: GeoBuilding,
  rotation: number,
  localMid: P2,
  mainEaves: number,
  defaultWallSurface: Surface,
  defaultRoofSurface: Surface,
  storeyDefault: number,
): ResolvedPart[] {
  const parts = building.parts ?? []
  if (!parts.length) return []
  const out: ResolvedPart[] = []
  for (const part of parts) {
    const partClean = cleanPolygon(part.footprint, 0.2, 0.04)
    if (partClean.length < 3) continue
    const partLocalRaw = partClean.map((p): P2 => {
      const r = rotatePoint(p, -rotation)
      return [roundCm(r[0] - localMid[0]), roundCm(r[1] - localMid[1])]
    })
    const localRing = cleanPolygon(partLocalRaw, 0.2, 0.03)
    if (localRing.length < 3) continue
    const rect = pointsBounds(localRing)
    if (rect[2] - rect[0] < 1.0 || rect[3] - rect[1] < 1.0) continue
    const partArea = Math.abs(polygonArea(localRing))
    if (partArea < 1.5) continue

    const minZ = roundCm(clamp(part.minHeight ?? 0, 0, 55))
    const roofSpec: GeoRoofSpec | undefined = part.roof ?? building.roof
    const isFlat = roofSpec?.type === 'flat'
    const partWithEaves = part as GeoBuildingPart & { eaves?: number }
    const explicitEaves = part.roof?.eaves ?? partWithEaves.eaves
    let eavesZ: number
    if (explicitEaves !== undefined && Number.isFinite(explicitEaves)) {
      eavesZ = explicitEaves
    } else if (part.height !== undefined && Number.isFinite(part.height)) {
      if (isFlat) {
        eavesZ = part.height
      } else if (part.floors && part.floors >= 1) {
        eavesZ = Math.min(part.height - 0.4, minZ + part.floors * storeyDefault)
      } else {
        const spanZ = Math.max(0, part.height - minZ)
        const roofAllowance = clamp(spanZ * 0.28, 1.0, 4.5)
        eavesZ = spanZ > 4.2 ? part.height - roofAllowance : minZ + spanZ * 0.8
      }
    } else if (part.floors && part.floors >= 1) {
      eavesZ = (minZ > 0 ? minZ : PLINTH) + part.floors * storeyDefault + Math.max(0, part.floors - 1) * SLAB
    } else {
      eavesZ = mainEaves
    }
    eavesZ = roundCm(clamp(eavesZ, Math.max(minZ + 1.5, 1.8), 58))

    out.push({
      part,
      localRing,
      rect,
      area: partArea,
      minZ,
      eavesZ,
      wallSurface: part.wallSurface ?? defaultWallSurface,
      roofSurface: part.roofSurface ?? roofSpec?.surface ?? defaultRoofSurface,
      roofSpec,
      validForWalls: isSimplePolygon(localRing),
    })
  }
  return out
}

export interface BuildHouseContext {
  index: number
  allFootprints: readonly (readonly P2[])[]
  ways: readonly GeoWay[]
  options: ImportOptions
}

/** Collect rotated points of valid parts that keep the combined footprint within the 95 m half-extent limit. */
function collectEnvelopePoints(
  rotatedMain: readonly P2[],
  parts: readonly GeoBuildingPart[] | undefined,
  rotation: number,
): P2[] {
  const out: P2[] = [...rotatedMain]
  if (!parts?.length) return out
  const [mw, ms, me, mn] = pointsBounds(rotatedMain)
  const prelimMid: P2 = [(mw + me) / 2, (ms + mn) / 2]
  let [ew, es, ee, en] = [mw, ms, me, mn]

  for (const part of parts) {
    const partClean = cleanPolygon(part.footprint, 0.2, 0.04)
    if (partClean.length < 3) continue
    const partRot = partClean.map((p) => rotatePoint(p, -rotation))
    const partPrelim = cleanPolygon(
      partRot.map(([x, y]): P2 => [roundCm(x - prelimMid[0]), roundCm(y - prelimMid[1])]),
      0.2,
      0.03,
    )
    if (partPrelim.length < 3) continue
    const rect = pointsBounds(partPrelim)
    if (rect[2] - rect[0] < 1.0 || rect[3] - rect[1] < 1.0) continue
    if (Math.abs(polygonArea(partPrelim)) < 1.5) continue
    if (!isSimplePolygon(partPrelim)) continue

    const [pw, ps, pe, pn] = pointsBounds(partRot)
    const nextW = Math.min(ew, pw)
    const nextS = Math.min(es, ps)
    const nextE = Math.max(ee, pe)
    const nextN = Math.max(en, pn)
    if ((nextE - nextW) / 2 > 95 || (nextN - nextS) / 2 > 95) continue
    ew = nextW
    es = nextS
    ee = nextE
    en = nextN
    out.push(...partRot)
  }
  return out
}

interface UpperBand {
  lo: number
  hi: number
  floors: number
  height: number
}

/** Partition [baseTop, maxUpperEaves] into elevation bands aligned with part eaves/minHeight transitions. */
function planUpperBands(
  baseTop: number,
  maxUpperEaves: number,
  tallerParts: readonly ResolvedPart[],
  storeyDefault: number,
  floorBudget: number,
): UpperBand[] {
  if (floorBudget <= 0 || maxUpperEaves - baseTop < 1.5) return []
  const rawStops = new Set<number>([baseTop, maxUpperEaves])
  for (const p of tallerParts) {
    const ez = Math.min(58, p.eavesZ)
    if (ez > baseTop + 1.5 && ez < maxUpperEaves - 1.5) rawStops.add(ez)
    if (p.minZ > baseTop + 1.5 && p.minZ < maxUpperEaves - 1.5) rawStops.add(p.minZ)
  }
  const sortedStops = [...rawStops].sort((a, b) => a - b)
  const stops: number[] = [sortedStops[0]!]
  for (let i = 1; i < sortedStops.length; i++) {
    const s = sortedStops[i]!
    const isLast = i === sortedStops.length - 1
    if (isLast) {
      if (stops.length > 1 && s - stops.at(-1)! < 1.75) stops[stops.length - 1] = s
      else stops.push(s)
    } else if (s - stops.at(-1)! >= 1.75 && maxUpperEaves - s >= 1.75) {
      stops.push(s)
    }
  }

  let ranges = stops.slice(1).map((hi, i) => ({ lo: stops[i]!, hi }))
  if (ranges.length > floorBudget) ranges = [{ lo: baseTop, hi: maxUpperEaves }]

  const counts = ranges.map(({ lo, hi }) => {
    const span = hi - lo
    let n = Math.max(1, Math.round(span / (storeyDefault + SLAB)))
    while (n > 1 && span / n - SLAB < 1.5) n--
    while (span / n - SLAB > 6.0 && n < floorBudget) n++
    return n
  })

  // Trim excess floor allocations from the tallest-count bands so total fits within floorBudget.
  let total = counts.reduce((sum, n) => sum + n, 0)
  while (total > floorBudget) {
    let pick = -1
    let maxN = 1
    for (let i = 0; i < counts.length; i++) {
      if (counts[i]! > maxN) {
        maxN = counts[i]!
        pick = i
      }
    }
    if (pick === -1) break
    counts[pick] = counts[pick]! - 1
    total--
  }

  return ranges.map(({ lo, hi }, i) => {
    const n = counts[i]!
    const h = roundCm(clamp((hi - lo) / n - SLAB, 1.5, 6.0))
    return { lo, hi, floors: n, height: h }
  })
}

/** Clamp or drop openings so none intersect roof slopes or perpendicular wall junctions under `checkHouse`. */
function clampOpeningsToRoofs(house: House): void {
  for (const floor of house.floors) {
    const elevation = floorElevation(house, floor.id)
    for (const wall of floor.walls) {
      if (!wall.openings.length) continue
      const junctions = wallJunctions(floor, wall)
      const kept: Opening[] = []
      for (const opening of wall.openings) {
        const halfW = opening.width / 2
        if (junctions.some((hit) => opening.at - halfW < hit.to - 0.01 && opening.at + halfW > hit.from + 0.01)) {
          continue
        }
        let minClearance = floor.height
        for (const frac of [-1, -0.5, 0, 0.5, 1]) {
          const p = wallPoint(wall, opening.at + frac * halfW)
          if (hasFloorAbove(house, floor.id, p)) continue
          const roofZ = roofAt(house, p[0], p[1])
          if (roofZ !== undefined) {
            minClearance = Math.min(minClearance, roofZ - elevation)
          }
        }
        if (minClearance < 1.1) continue
        const maxTop = roundCm(Math.min(floor.height - 0.05, minClearance - 0.15))
        if (opening.sill + opening.height <= maxTop + 1e-6) {
          kept.push(opening)
          continue
        }
        if (opening.type === 'window') {
          let newSill = opening.sill
          let newH = roundCm(maxTop - newSill)
          if (newH < 0.75 && newSill > 0.45) {
            newSill = roundCm(Math.max(0.45, maxTop - Math.min(opening.height, 0.85)))
            newH = roundCm(Math.min(opening.height, maxTop - newSill))
          }
          if (newH < 0.45 || newSill < 0 || newSill + newH > maxTop + 1e-6) continue
          const clamped: Opening = { ...opening, sill: newSill, height: newH }
          if (clamped.arch !== undefined) {
            const maxArch = roundCm(Math.min(clamped.arch, newH * 0.38))
            if (maxArch >= 0.05) clamped.arch = maxArch
            else delete clamped.arch
          }
          kept.push(clamped)
        } else {
          const newH = roundCm(Math.min(opening.height, maxTop))
          if (newH < 1.8) continue
          const clamped: Opening = { ...opening, height: newH }
          if (clamped.arch !== undefined) {
            const maxArch = roundCm(Math.min(clamped.arch, newH * 0.35))
            if (maxArch >= 0.05) clamped.arch = maxArch
            else delete clamped.arch
          }
          kept.push(clamped)
        }
      }
      wall.openings = kept
    }
  }
}

/** Choose the dominant explicit roof surface among accepted parts, weighted by footprint area with deterministic tie-breaking. */
function dominantPartRoofSurface(accepted: readonly ResolvedPart[]): Surface | undefined {
  if (!accepted.length) return undefined
  const weights = new Map<Surface, number>()
  for (const item of accepted) {
    const surface = item.part.roof?.surface ?? item.part.roofSurface
    if (!surface) continue
    weights.set(surface, (weights.get(surface) ?? 0) + item.area)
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

/** Convert a single normalized GeoBuilding into an ImportedHouse. Returns undefined if the footprint is degenerate. */
export function buildGeoHouse(building: GeoBuilding, ctx: BuildHouseContext): ImportedHouse | undefined {
  if (shouldBeShell(building)) {
    return buildGeoShell(building, { index: ctx.index, ways: ctx.ways, options: ctx.options })
  }
  const worldRing = cleanPolygon(building.footprint, 0.25, 0.04)
  if (worldRing.length < 3) return undefined
  if (Math.abs(polygonArea(worldRing)) < 3) return undefined

  const { options, allFootprints, ways, index } = ctx
  const wallThickness = clamp(options.wallThickness ?? 0.3, 0.12, 0.6)
  const storeyDefault = clamp(options.storeyHeight ?? 3.0, 2.4, 4.5)
  const wallSurface = building.wallSurface ?? options.wallSurface ?? 'plaster:#ece6da'
  const explicitRoofSurface = building.roof?.surface ?? building.roofSurface
  const fallbackRoofSurface = explicitRoofSurface ?? options.roofSurface ?? 'rooftiles'

  const baseAngle = dominantAngle(worldRing, building.roof?.ridgeAngle)
  const preliminRotated = worldRing.map((p) => rotatePoint(p, -baseAngle))
  const [pw, ps, pe, pn] = pointsBounds(preliminRotated)
  const approxCenter = rotatePoint([(pw + pe) / 2, (ps + pn) / 2], baseAngle)
  const approxHalf: P2 = [(pe - pw) / 2, (pn - ps) / 2]

  const rotation = pickFrontRotation(approxCenter, approxHalf, baseAngle, building.frontAngle, ways)

  // Rotate world ring and all valid parts into local frame so the envelope encloses 100% of building geometry.
  const rotated = worldRing.map((p) => rotatePoint(p, -rotation))
  const envelopePoints = collectEnvelopePoints(rotated, building.parts, rotation)
  const [rw, rs, re, rn] = pointsBounds(envelopePoints)
  const localMid: P2 = [(rw + re) / 2, (rs + rn) / 2]
  const at = rotatePoint(localMid, rotation).map(roundCm) as P2

  const localRing = rotated.map(([x, y]): P2 => [roundCm(x - localMid[0]), roundCm(y - localMid[1])])
  // Re-check local ring after rounding.
  const cleanedLocal = cleanPolygon(localRing, 0.25, 0.03)
  if (cleanedLocal.length < 3) return undefined
  const mainRect = pointsBounds(cleanedLocal)

  const initialStoreys = resolveStoreys(building, storeyDefault)
  const resolvedParts = resolveParts(
    building,
    rotation,
    localMid,
    initialStoreys.eaves,
    wallSurface,
    fallbackRoofSurface,
    storeyDefault,
  )
  const validParts = resolvedParts.filter((p) => p.validForWalls)

  // Ensure `half` strictly encloses both the main footprint and all valid parts after cm rounding.
  const allLocalPts: P2[] = [...cleanedLocal, ...validParts.flatMap((p) => p.localRing)]
  const [lw, ls, le, ln] = pointsBounds(allLocalPts)
  const half: P2 = [
    roundCm(Math.max((re - rw) / 2, Math.abs(lw), Math.abs(le))),
    roundCm(Math.max((rn - rs) / 2, Math.abs(ls), Math.abs(ln))),
  ]
  if (half[0] < 1.0 || half[1] < 1.0 || half[0] > 95 || half[1] > 95) return undefined

  const toWorld = (pt: P2): P2 => {
    const r = rotatePoint([pt[0] + localMid[0], pt[1] + localMid[1]], rotation)
    return [r[0], r[1]]
  }

  // Map each local edge back to world space to detect party walls and street-facing facades.
  const edgeWorld = cleanedLocal.map((p, i): [P2, P2] => {
    const q = cleanedLocal[(i + 1) % cleanedLocal.length]!
    return [toWorld(p), toWorld(q)]
  })
  const shared = edgeWorld.map(([a, b]) => isSharedWall(a, b, index, allFootprints))
  const explicitFrontDirLocal: P2 | undefined =
    building.frontAngle !== undefined && Number.isFinite(building.frontAngle)
      ? rotatePoint([Math.sin(building.frontAngle * DEG), -Math.cos(building.frontAngle * DEG)], -rotation)
      : undefined
  const { streetFacing, primaryEdge } = detectStreetFacings(
    cleanedLocal,
    edgeWorld,
    shared,
    ways,
    explicitFrontDirLocal,
  )

  // Reduce base eaves when elevated parts or ground-level podium parts step back below the parent's full height.
  let baseStoreys = initialStoreys
  const groundParts = validParts.filter((p) => p.minZ < 1.0 && p.area >= 4 && p.eavesZ >= 2.2)
  const elevatedParts = validParts.filter((p) => p.minZ >= 1.8 && p.eavesZ >= p.minZ + 1.5)
  const baseCandidates: number[] = []

  for (const ep of elevatedParts) {
    if (ep.minZ < initialStoreys.eaves - 0.4) baseCandidates.push(ep.minZ)
  }
  if (groundParts.length >= 1) {
    const coverage = polygonUnionCoverage(cleanedLocal, mainRect, groundParts)
    if (coverage >= 0.6) {
      const minGroundEaves = Math.min(...groundParts.map((p) => p.eavesZ))
      const hasTallerPart = validParts.some((p) => p.eavesZ > minGroundEaves + 1.0)
      if (minGroundEaves < initialStoreys.eaves - 0.4 && (hasTallerPart || coverage >= 0.85)) {
        baseCandidates.push(minGroundEaves)
      }
    }
  }
  if (baseCandidates.length) {
    const targetBaseEaves = roundCm(clamp(Math.min(...baseCandidates), 2.2, initialStoreys.eaves))
    baseStoreys = resolveStoreysForEaves(targetBaseEaves, storeyDefault)
  }

  const { count: baseFloorCount, storeyHeight, eaves: baseEaves } = baseStoreys
  const archetype = classifyBuildingUse(building.use)
  const addOpenings = options.openings !== false

  const floors: Floor[] = []
  for (let f = 0; f < baseFloorCount; f++) {
    const floorId = f === 0 ? 'ground' : `floor-${f}`
    const walls: Wall[] = cleanedLocal.map((from, i) => {
      const to = cleanedLocal[(i + 1) % cleanedLocal.length]!
      const wallId = `${floorId}-w${i + 1}`
      const len = dist(from, to)
      const openings =
        addOpenings && !shared[i]
          ? makeWallOpenings(wallId, len, f, storeyHeight, i === primaryEdge, streetFacing.has(i), archetype)
          : []
      return {
        id: wallId,
        from,
        to,
        thickness: wallThickness,
        exterior: true,
        surface: wallSurface,
        openings,
      }
    })
    floors.push({
      id: floorId,
      name: f === 0 ? 'Ground floor' : `Floor ${f}`,
      height: storeyHeight,
      walls,
      rooms: [
        {
          id: `${floorId}-room`,
          name: f === 0 ? 'Main space' : `Upper space ${f}`,
          outline: cleanedLocal,
          floor: 'wood',
          walls: 'plaster:#f6f3ec',
        },
      ],
    })
  }

  // Generate upper setback / tower floors aligned to part eaves transitions.
  const baseTop = roundCm(PLINTH + baseFloorCount * storeyHeight + (baseFloorCount - 1) * SLAB)
  const tallerParts = validParts.filter((p) => p.eavesZ > baseTop + 1.5)
  // Sort tallest and largest first so true interior-overlapping parts deterministically keep the dominant volume.
  const orderedParts = [...tallerParts].sort((a, b) => b.eavesZ - a.eavesZ || b.area - a.area)
  const placedParts = new Set<ResolvedPart>()

  if (orderedParts.length && baseTop < 54 && baseFloorCount < 18) {
    const maxUpperEaves = Math.min(58, Math.max(...orderedParts.map((p) => p.eavesZ)))
    const bands = planUpperBands(baseTop, maxUpperEaves, orderedParts, storeyDefault, 18 - baseFloorCount)
    let nextFloorIndex = baseFloorCount
    let skippedGap = false
    let prevTop = baseTop

    for (const band of bands) {
      for (let u = 0; u < band.floors; u++) {
        const targetBottom = roundCm(band.lo + u * (band.height + SLAB) + SLAB)
        const stackedBottom = roundCm(prevTop + SLAB)
        const floorBottom = skippedGap ? targetBottom : stackedBottom
        if (floorBottom > 58) break
        const floorMidZ = floorBottom + band.height * 0.5

        const active: ResolvedPart[] = []
        for (const candidate of orderedParts) {
          if (candidate.eavesZ < floorMidZ) continue
          if (candidate.minZ > floorMidZ + 1.0) continue
          if (
            active.some((other) =>
              polygonsInteriorOverlap(candidate.localRing, other.localRing, candidate.rect, other.rect),
            )
          ) {
            continue
          }
          active.push(candidate)
        }
        if (!active.length) {
          skippedGap = true
          continue
        }

        const floorIndex = nextFloorIndex++
        const floorId = `floor-${floorIndex}`
        const walls: Wall[] = []
        const rooms: Room[] = []

        for (const [pIdx, partInfo] of active.entries()) {
          placedParts.add(partInfo)
          const ring = partInfo.localRing
          const partPrefix = active.length > 1 ? `${floorId}-p${pIdx + 1}` : floorId
          const partEdgeWorld = ring.map((p, i): [P2, P2] => [toWorld(p), toWorld(ring[(i + 1) % ring.length]!)])
          const partShared = partEdgeWorld.map(([a, b]) => isSharedWall(a, b, index, allFootprints))
          const partFacings = detectStreetFacings(ring, partEdgeWorld, partShared, ways)
          const partClearance = Math.min(band.height, partInfo.eavesZ - floorBottom)

          for (let i = 0; i < ring.length; i++) {
            const from = ring[i]!
            const to = ring[(i + 1) % ring.length]!
            const len = dist(from, to)
            if (len < 0.12) continue

            const { sharedAny, sharedEarlier } =
              active.length > 1
                ? findSharedPartIntervals(from, to, len, pIdx, active)
                : { sharedAny: [], sharedEarlier: [] }
            const exposedSpans = subtractIntervals([[0, len]], sharedAny).filter(([a, b]) => b - a >= 0.12)
            const emitSharedSpans = subtractIntervals(sharedAny, sharedEarlier).filter(([a, b]) => b - a >= 0.12)

            const segments: { t0: number; t1: number; exterior: boolean }[] = [
              ...exposedSpans.map(([t0, t1]) => ({ t0, t1, exterior: true })),
              ...emitSharedSpans.map(([t0, t1]) => ({ t0, t1, exterior: false })),
            ].sort((a, b) => a.t0 - b.t0)

            for (const [segIdx, seg] of segments.entries()) {
              const segFrom = pointOnEdge(from, to, len, seg.t0)
              const segTo = pointOnEdge(from, to, len, seg.t1)
              const segLen = dist(segFrom, segTo)
              if (segLen < 0.12) continue
              const wallId = segments.length === 1 ? `${partPrefix}-w${i + 1}` : `${partPrefix}-w${i + 1}-${segIdx + 1}`
              const openings =
                addOpenings && seg.exterior && !partShared[i] && partClearance >= 1.1
                  ? makeWallOpenings(
                      wallId,
                      segLen,
                      floorIndex,
                      partClearance,
                      false,
                      partFacings.streetFacing.has(i),
                      archetype,
                    )
                  : []
              walls.push({
                id: wallId,
                from: segFrom,
                to: segTo,
                thickness: wallThickness,
                exterior: seg.exterior,
                surface: partInfo.wallSurface,
                openings,
              })
            }
          }

          rooms.push({
            id: `${partPrefix}-room`,
            name: active.length > 1 ? `Upper space ${floorIndex} (${pIdx + 1})` : `Upper space ${floorIndex}`,
            outline: ring,
            floor: 'wood',
            walls: 'plaster:#f6f3ec',
          })
        }

        if (walls.length && rooms.length) {
          const needsElevation = skippedGap && floorBottom > stackedBottom + 0.05
          floors.push({
            id: floorId,
            name: `Floor ${floorIndex}`,
            height: band.height,
            ...(needsElevation ? { elevation: roundCm(clamp(floorBottom, 0.15, 58)) } : {}),
            walls,
            rooms,
          })
          prevTop = roundCm((needsElevation ? floorBottom : stackedBottom) + band.height)
          skippedGap = false
        }
      }
    }
  }

  // Collect accepted part volumes: only valid non-overlapping lower parts and upper parts placed on at least one floor.
  const acceptedLowerParts: ResolvedPart[] = []
  for (const p of validParts
    .filter((part) => part.minZ < 1.0 && part.eavesZ <= baseTop + 1.5)
    .sort((a, b) => b.area - a.area)) {
    if (acceptedLowerParts.some((other) => polygonsInteriorOverlap(p.localRing, other.localRing, p.rect, other.rect))) {
      continue
    }
    acceptedLowerParts.push(p)
  }
  const acceptedUpperParts = orderedParts.filter((p) => placedParts.has(p))
  const roofSurface =
    explicitRoofSurface ??
    dominantPartRoofSurface([...acceptedLowerParts, ...acceptedUpperParts]) ??
    fallbackRoofSurface

  // Build roofs ONLY from accepted part volumes and ensure any exposed base area gets properly roofed.
  const roofs = buildRoofs(
    building,
    cleanedLocal,
    mainRect,
    baseEaves,
    rotation,
    roofSurface,
    acceptedLowerParts,
    acceptedUpperParts,
  )

  const pad = Math.max(1.5, Math.min(4, Math.max(half[0], half[1]) * 0.2))
  const plotRect: Rect = [
    roundCm(-half[0] - pad),
    roundCm(-half[1] - pad),
    roundCm(half[0] + pad),
    roundCm(half[1] + pad),
  ]

  const id = slugId(building.id, `house-${index + 1}`)
  const name = building.name?.trim() || `Building ${index + 1}`

  const house: House = {
    version: 1,
    name,
    scene: {
      time: 'day',
      season: 'summer',
      snowfall: false,
      ground: 'grass',
      plot: plotRect,
      zones: [],
    },
    materials: {},
    floors,
    roofs,
    objects: [],
  }

  clampOpeningsToRoofs(house)

  return {
    id,
    sourceId: building.id,
    name,
    at,
    rotation: normalizeAngle(rotation),
    half,
    height: roundCm(clamp(building.ground ?? 0, -2, 60)),
    house,
  }
}

function buildRoofs(
  building: GeoBuilding,
  localRing: readonly P2[],
  mainRect: Rect,
  mainEaves: number,
  rotation: number,
  defaultRoofSurface: Surface,
  acceptedLowerParts: readonly ResolvedPart[],
  acceptedUpperParts: readonly ResolvedPart[],
): Roof[] {
  const acceptedParts = [...acceptedLowerParts, ...acceptedUpperParts]
  const out: Roof[] = []
  const pushPartRoofs = (partInfo: ResolvedPart) => {
    const rects = roofRectsFor(partInfo.localRing, partInfo.rect)
    const surface = partInfo.part.roofSurface ?? partInfo.part.roof?.surface ?? defaultRoofSurface
    for (const rect of rects) {
      out.push(makeRoof(`roof-${out.length + 1}`, rect, partInfo.eavesZ, partInfo.roofSpec, rotation, surface))
    }
  }

  // If accepted parts cover >= 85% of the base footprint (e.g., adjoining wings or podium + penthouse),
  // emit roofs directly from those accepted part volumes.
  if (acceptedParts.length >= 2 && polygonUnionCoverage(localRing, mainRect, acceptedParts) >= 0.85) {
    for (const partInfo of acceptedParts) pushPartRoofs(partInfo)
    if (out.length) return out
  }

  // Otherwise cover the exposed base footprint first, then add roofs for accepted upper parts.
  const rects = roofRectsFor(localRing, mainRect)
  const mainSpan = Math.min(mainRect[2] - mainRect[0], mainRect[3] - mainRect[1])
  const baseRoofSpec: GeoRoofSpec | undefined =
    building.roof ?? (rects.length > 1 && mainSpan > 18 ? { type: 'flat' } : undefined)
  for (const rect of rects) {
    out.push(makeRoof(`roof-${out.length + 1}`, rect, mainEaves, baseRoofSpec, rotation, defaultRoofSurface))
  }
  for (const upper of acceptedUpperParts) pushPartRoofs(upper)
  for (const lower of acceptedLowerParts) {
    // Also cover any accepted lower part extending outside the main footprint rect.
    const [lw, ls, le, ln] = lower.rect
    if (lw < mainRect[0] - 0.5 || ls < mainRect[1] - 0.5 || le > mainRect[2] + 0.5 || ln > mainRect[3] + 0.5) {
      pushPartRoofs(lower)
    }
  }

  return out
}
