/**
 * Build complex real-world buildings that the storey-and-roof house format cannot represent as shells:
 * a valid roomless House whose custom object carries extruded outlines, roof shapes and repeated facade openings.
 */
import { hullOf } from '../house/hull.js'
import { innerPoint, pointInPolygon } from '../house/plan.js'
import type { House, P2, P3, Part, Rect, Repeat, Surface } from '../house/schema.js'
import { classifyBuildingUse, dominantAngle, type FacadeArchetype, pickFrontRotation } from './house.js'
import {
  clamp,
  dist,
  normalizeAngle,
  pointsBounds,
  polygonArea,
  roundCm,
  slugId,
  stripClosingPoint,
} from './project.js'
import type { GeoBuilding, GeoBuildingPart, GeoRoofSpec, GeoWay, ImportedHouse, ImportOptions } from './types.js'

const DEG = Math.PI / 180
const RAD = 180 / Math.PI
/** Maximum eaves/floor elevation in the House schema (60 m; house.ts clamps eaves to 58 m). */
const MAX_HOUSE_EAVES = 58
const MAX_HOUSE_TOP = 60
/** Maximum roof pitch in the House schema (75°). */
const MAX_HOUSE_PITCH_TAN = Math.tan(75 * DEG)
/** Safe limits inside SHAPES.part (200 outline/hull points, 400 m coordinates/extents). */
const MAX_RING_CORNERS = 190
const MAX_HULL_RING = 95
const MAX_PART_COORD = 395
/** Stay comfortably below fit.ts's MOST = 1500 expanded parts cap. */
const MAX_SHELL_EXPANDED = 1200

const ONION_PROFILE: P2[] = [
  [0.86, 0],
  [0.98, 0.14],
  [1, 0.3],
  [0.82, 0.48],
  [0.44, 0.65],
  [0.18, 0.8],
  [0.06, 0.92],
  [0, 1],
]

const clampCoord = (n: number): number => roundCm(clamp(n, -MAX_PART_COORD, MAX_PART_COORD))
const clampExtent = (n: number): number => roundCm(clamp(n, 0.01, MAX_PART_COORD))

function rotatePoint([x, y]: P2, angleDeg: number): P2 {
  const rad = angleDeg * DEG
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [x * c - y * s, x * s + y * c]
}

function ringCentroid(ring: readonly P2[]): P2 {
  let sx = 0
  let sy = 0
  for (const p of ring) {
    sx += p[0]
    sy += p[1]
  }
  const n = ring.length || 1
  return [sx / n, sy / n]
}

function interiorSample(ring: P2[]): P2 {
  const c = ringCentroid(ring)
  return pointInPolygon(c, ring) ? c : innerPoint(ring)
}

interface Obb {
  center: P2
  width: number
  depth: number
  angleDeg: number
}

/** Minimum-area oriented bounding box of a 2D ring. */
function obbOfRing(ring: readonly P2[], preferredAngle?: number): Obb {
  const candidates: number[] = []
  if (preferredAngle !== undefined && Number.isFinite(preferredAngle)) candidates.push(preferredAngle)
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    if (dist(a, b) < 0.05) continue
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
  let bestAngle = candidates[0]!
  let bestArea = Infinity
  let bestBounds: Rect = [0, 0, 1, 1]
  for (const angle of candidates) {
    const rot = ring.map((p) => rotatePoint(p, -angle))
    const b = pointsBounds(rot)
    const a = (b[2] - b[0]) * (b[3] - b[1])
    if (a < bestArea - 1e-4) {
      bestArea = a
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

/**
 * Decide from building geometry and part metadata alone whether a building cannot be represented
 * by the storey-and-roof House format and should be built as a shell instead.
 *
 * A building without `parts` always stays a regular house. With `parts`, it becomes a shell when:
 * 1. Any part exceeds the House format's 60 m height / 58 m eaves / elevation limit.
 * 2. Any significant part (area >= 4 m², roof rise >= 3 m) has a roof steeper than the format's 75° pitch limit.
 * 3. The building has no storey count of its own and its non-storey parts stack three or more tiers high
 *    (e.g. drum -> dome -> lantern, tower -> belfry -> spire).
 */
export function shellReason(building: GeoBuilding): string | undefined {
  const parts = building.parts
  if (!parts?.length) return undefined

  // 1. Height / eaves beyond the storey format's 60 m ceiling.
  if (
    (building.height ?? 0) > MAX_HOUSE_TOP ||
    (building.eaves ?? 0) > MAX_HOUSE_EAVES ||
    (building.roof?.eaves ?? 0) > MAX_HOUSE_EAVES
  ) {
    return 'exceeds storey height limit'
  }
  for (const p of parts) {
    const top = p.height ?? p.roof?.top ?? 0
    const eaves = p.roof?.eaves ?? (p.roof?.type === 'flat' ? p.height : undefined) ?? 0
    const minH = p.minHeight ?? 0
    if (top > MAX_HOUSE_TOP || eaves > MAX_HOUSE_EAVES || minH > MAX_HOUSE_EAVES) {
      return 'exceeds storey height limit'
    }
  }

  // 2. Roof steeper than the House format's 75° pitch limit by more than 2 m of height.
  for (const p of parts) {
    if (!p.roof || p.roof.type === 'flat' || p.footprint.length < 3) continue
    const top = p.height ?? p.roof.top
    const eaves = p.roof.eaves
    if (top === undefined || eaves === undefined) continue
    const rise = top - eaves
    if (rise < 3) continue
    if (Math.abs(polygonArea(p.footprint)) < 4) continue
    const obb = obbOfRing(p.footprint)
    const span = Math.min(obb.width, obb.depth)
    const run = p.roof.type === 'shed' ? span : span / 2
    if (rise - run * MAX_HOUSE_PITCH_TAN > 2) {
      return 'roof steeper than 75°'
    }
  }

  // 3. Three or more vertically stacked tiers of parts without storey counts.
  if (building.floors === undefined) {
    const valid = parts.filter((p) => p.footprint.length >= 3)
    const order = valid.map((_, i) => i).sort((a, b) => (valid[a]!.minHeight ?? 0) - (valid[b]!.minHeight ?? 0))
    const tiers = valid.map(() => 1)
    const samples = valid.map((p) => interiorSample(p.footprint))
    for (const i of order) {
      const a = valid[i]!
      if (a.floors !== undefined) continue
      const minA = a.minHeight ?? 0
      if (minA < 1.5) continue
      const sampleA = samples[i]!
      for (const j of order) {
        if (i === j) continue
        const b = valid[j]!
        const minB = b.minHeight ?? 0
        const topB = b.height ?? b.roof?.top ?? 0
        if (topB <= minB + 0.5) continue
        if (minA >= minB + 1.5 && minA <= topB + 1.5 && pointInPolygon(sampleA, b.footprint)) {
          if (tiers[j]! === 1 || b.floors === undefined) {
            tiers[i] = Math.max(tiers[i]!, tiers[j]! + 1)
            if (tiers[i]! >= 3) return 'stacked non-storey parts'
          }
        }
      }
    }
  }

  return undefined
}

/** True when `building` cannot be represented as a storeyed house and should become a shell. */
export function shouldBeShell(building: GeoBuilding): boolean {
  return shellReason(building) !== undefined
}

/** Fraction of `inner`'s interior area lying inside `outer` (0 when two footprints only touch). */
function interiorOverlapFraction(inner: P2[], outer: P2[]): number {
  if (inner.length < 3 || outer.length < 3) return 0
  const [w, s, e, n] = pointsBounds(inner)
  const [ow, os, oe, on] = pointsBounds(outer)
  if (e <= ow || w >= oe || n <= os || s >= on) return 0
  const steps = 16
  const dx = (e - w) / steps
  const dy = (n - s) / steps
  if (dx < 1e-4 || dy < 1e-4) return 0
  let inInner = 0
  let inBoth = 0
  for (let ix = 0; ix < steps; ix++) {
    const x = w + (ix + 0.5) * dx
    for (let iy = 0; iy < steps; iy++) {
      const y = s + (iy + 0.5) * dy
      const pt: P2 = [x, y]
      if (!pointInPolygon(pt, inner)) continue
      inInner++
      if (pointInPolygon(pt, outer)) inBoth++
    }
  }
  return inInner > 0 ? inBoth / inInner : 0
}

/** Convert a contained building into parts so it can be merged into its enclosing shell. */
function buildingAsParts(b: GeoBuilding): GeoBuildingPart[] {
  if (b.parts?.length) {
    return b.parts.map((part) => ({
      ...part,
      wallSurface: part.wallSurface ?? b.wallSurface,
      roofSurface: part.roofSurface ?? b.roofSurface,
    }))
  }
  const roof: GeoRoofSpec | undefined = b.roof ?? (b.eaves !== undefined ? { type: 'flat', eaves: b.eaves } : undefined)
  return [
    {
      footprint: b.footprint,
      ...(b.height !== undefined ? { height: b.height } : {}),
      ...(b.floors !== undefined ? { floors: b.floors } : {}),
      ...(roof ? { roof } : {}),
      ...(b.wallSurface ? { wallSurface: b.wallSurface } : {}),
      ...(b.roofSurface ? { roofSurface: b.roofSurface } : {}),
    },
  ]
}

/**
 * Fold any building lying mostly (>= 50% interior area) inside a larger shell's outline into that shell's parts.
 * Two buildings that merely touch along a boundary have 0% interior overlap and stay separate.
 */
export function absorbContainedBuildings(buildings: readonly GeoBuilding[]): {
  buildings: GeoBuilding[]
  absorbed: Set<number>
} {
  const areas = buildings.map((b) => (b.footprint.length >= 3 ? Math.abs(polygonArea(b.footprint)) : 0))
  const shellIndices = buildings
    .map((b, i) => ({ i, area: areas[i]!, shell: shouldBeShell(b) }))
    .filter((entry) => entry.shell && entry.area > 0)
    .sort((a, b) => b.area - a.area)

  const absorbed = new Set<number>()
  if (!shellIndices.length) return { buildings: [...buildings], absorbed }

  const out: GeoBuilding[] = buildings.map((b) => (b.parts ? { ...b, parts: [...b.parts] } : b))
  for (const { i: hostIdx, area: hostArea } of shellIndices) {
    if (absorbed.has(hostIdx)) continue
    const host = out[hostIdx]!
    for (let j = 0; j < buildings.length; j++) {
      if (j === hostIdx || absorbed.has(j)) continue
      const candArea = areas[j]!
      if (candArea <= 0 || candArea >= hostArea) continue
      const cand = buildings[j]!
      if (interiorOverlapFraction(cand.footprint, host.footprint) >= 0.5) {
        host.parts = [...(host.parts ?? []), ...buildingAsParts(cand)]
        absorbed.add(j)
      }
    }
  }

  return { buildings: out, absorbed }
}

/** Fold any smaller building lying mostly inside `target` (when `target` is a shell) for single-house imports. */
export function absorbIntoShell(target: GeoBuilding, allBuildings: readonly GeoBuilding[]): GeoBuilding {
  if (!shouldBeShell(target) || target.footprint.length < 3) return target
  const hostArea = Math.abs(polygonArea(target.footprint))
  const extra: GeoBuildingPart[] = []
  for (const other of allBuildings) {
    if (other === target || other.id === target.id || other.footprint.length < 3) continue
    const candArea = Math.abs(polygonArea(other.footprint))
    if (candArea <= 0 || candArea >= hostArea) continue
    if (interiorOverlapFraction(other.footprint, target.footprint) >= 0.5) {
      extra.push(...buildingAsParts(other))
    }
  }
  return extra.length ? { ...target, parts: [...(target.parts ?? []), ...extra] } : target
}

/** Douglas-Peucker simplification on a closed ring, deterministic without Math.hypot. */
function simplifyClosedRing(ring: P2[], tolerance: number): P2[] {
  const n = ring.length
  if (n <= 4) return [...ring]
  const run = (a: number, b: number): P2[] => {
    const p = ring[a]!
    const q = ring[b % n]!
    const l = dist(p, q)
    let far = 0
    let at = -1
    for (let i = a + 1; i < b; i++) {
      const r = ring[i]!
      const d = l < 0.01 ? dist(p, r) : Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / l
      if (d > far) {
        far = d
        at = i
      }
    }
    return far > tolerance && at !== -1 ? [...run(a, at), ...run(at, b)] : [p]
  }
  let half = 1
  let bestD = -1
  for (let i = 1; i < n; i++) {
    const d = dist(ring[0]!, ring[i]!)
    if (d > bestD) {
      bestD = d
      half = i
    }
  }
  return [...run(0, half), ...run(half, n)]
}

/** Clean and simplify a local polygon ring to stay within `maxCorners` and `[-MAX_PART_COORD, MAX_PART_COORD]`. */
function prepareRing(raw: readonly P2[], maxCorners = MAX_RING_CORNERS): P2[] {
  const open = stripClosingPoint(raw, 0.01).map(([x, y]): P2 => [clampCoord(x), clampCoord(y)])
  const dedup: P2[] = []
  for (const p of open) {
    if (!dedup.length || dist(p, dedup.at(-1)!) >= 0.02) dedup.push(p)
  }
  while (dedup.length > 2 && dist(dedup[0]!, dedup.at(-1)!) < 0.02) dedup.pop()
  if (dedup.length < 3) return []
  let tol = 0.08
  let ring = simplifyClosedRing(dedup, tol)
  while (ring.length > maxCorners && tol < 50) {
    tol *= 1.5
    ring = simplifyClosedRing(dedup, tol)
  }
  if (ring.length > maxCorners) ring = ring.slice(0, maxCorners)
  if (polygonArea(ring) < 0) ring.reverse()
  return ring.length >= 3 && Math.abs(polygonArea(ring)) > 0.2 ? ring : []
}

function cross2(a: P2, b: P2, c: P2): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

/** 2D counter-clockwise convex hull (Monotone Chain). */
function convexHull2D(points: readonly P2[]): P2[] {
  if (points.length < 3) return [...points]
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const lower: P2[] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross2(lower.at(-2)!, lower.at(-1)!, p) <= 1e-6) lower.pop()
    lower.push(p)
  }
  const upper: P2[] = []
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]!
    while (upper.length >= 2 && cross2(upper.at(-2)!, upper.at(-1)!, p) <= 1e-6) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return [...lower, ...upper]
}

/** True when a CCW ring has no visible concavity relative to its convex hull. */
function isConvexEnough(ring: readonly P2[]): boolean {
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
      // Check how far this reflex vertex sits inside the convex hull boundary.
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
  const c1 = cross2(a, b, p)
  const c2 = cross2(b, c, p)
  const c3 = cross2(c, a, p)
  return c1 >= -1e-6 && c2 >= -1e-6 && c3 >= -1e-6
}

/** Ear-clip a simple CCW polygon into CCW triangles, then merge adjacent convex pairs (Hertel-Mehlhorn). */
function decomposeConvex(ring: P2[]): P2[][] {
  if (ring.length <= 3 || isConvexEnough(ring)) return [ring]

  // 1. Ear clipping into index triangles.
  const idx = ring.map((_, i) => i)
  const tris: number[][] = []
  let guard = idx.length * idx.length + 10
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false
    for (let i = 0; i < idx.length; i++) {
      const iPrev = idx[(i - 1 + idx.length) % idx.length]!
      const iCurr = idx[i]!
      const iNext = idx[(i + 1) % idx.length]!
      const a = ring[iPrev]!
      const b = ring[iCurr]!
      const c = ring[iNext]!
      if (cross2(a, b, c) <= 1e-6) continue
      let hasInside = false
      for (let k = 0; k < idx.length; k++) {
        const iv = idx[k]!
        if (iv === iPrev || iv === iCurr || iv === iNext) continue
        if (pointInTri(ring[iv]!, a, b, c)) {
          hasInside = true
          break
        }
      }
      if (hasInside) continue
      tris.push([iPrev, iCurr, iNext])
      idx.splice(i, 1)
      clipped = true
      break
    }
    if (!clipped) break
  }
  if (idx.length === 3) tris.push([...idx])
  if (!tris.length) return [ring]

  // 2. Greedily merge polygons sharing a directed opposite edge whenever the union stays convex.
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
            if (pb[eb] === v && pb[(eb + 1) % pb.length] === u) {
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
  }

  return polys
    .map((indices) => indices.map((i) => ring[i]!))
    .filter((poly) => poly.length >= 3 && Math.abs(polygonArea(poly)) > 0.15)
}

/** Clip a convex 2D polygon against half-plane `(p - origin) · normal >= 0`. */
function clipConvexHalfPlane(poly: readonly P2[], origin: P2, normal: P2): P2[] {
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
        out.push([clampCoord(prev[0] + (curr[0] - prev[0]) * t), clampCoord(prev[1] + (curr[1] - prev[1]) * t)])
      }
      out.push(curr)
    } else if (dp >= -1e-6) {
      const t = dp / (dp - dc)
      out.push([clampCoord(prev[0] + (curr[0] - prev[0]) * t), clampCoord(prev[1] + (curr[1] - prev[1]) * t)])
    }
  }
  const dedup: P2[] = []
  for (const p of out) {
    if (!dedup.length || dist(dedup.at(-1)!, p) > 0.01) dedup.push(p)
  }
  if (dedup.length > 1 && dist(dedup[0]!, dedup.at(-1)!) <= 0.01) dedup.pop()
  return dedup.length >= 3 && Math.abs(polygonArea(dedup)) > 0.08 ? dedup : []
}

/** Build a validated hull part with <= 200 clamped points, or undefined if points are degenerate/coplanar. */
function makeHullPart(rawPoints: P3[], surface: Surface): Part | undefined {
  const points: P3[] = []
  for (const [x, y, z] of rawPoints) {
    const p: P3 = [clampCoord(x), clampCoord(y), clampCoord(z)]
    if (
      !points.some(
        (q) => Math.abs(q[0] - p[0]) < 0.005 && Math.abs(q[1] - p[1]) < 0.005 && Math.abs(q[2] - p[2]) < 0.005,
      )
    ) {
      points.push(p)
    }
  }
  if (points.length < 4 || points.length > 200) return undefined
  if (!hullOf(points).length) return undefined
  return { shape: 'hull', points, surface }
}

interface ShellPart {
  ring: P2[]
  area: number
  obb: Obb
  from: number
  to: number
  eaves: number
  floors?: number
  roof?: GeoRoofSpec
  wall: Surface
  top: Surface
}

function dominantRoofSurface(parts: readonly GeoBuildingPart[]): Surface | undefined {
  const weights = new Map<Surface, number>()
  for (const part of parts) {
    const surface = part.roof?.surface ?? part.roofSurface
    if (!surface || part.footprint.length < 3) continue
    const w = Math.abs(polygonArea(part.footprint))
    weights.set(surface, (weights.get(surface) ?? 0) + w)
  }
  let best: Surface | undefined
  let bestW = 0
  for (const [s, w] of weights) {
    if (best === undefined || w > bestW + 1e-6 || (Math.abs(w - bestW) <= 1e-6 && s < best)) {
      bestW = w
      best = s
    }
  }
  return best
}

function emitRoofParts(p: ShellPart, rotation: number, wallsOut: Part[], roofsOut: Part[]): void {
  const rise = p.to - p.eaves
  if (rise <= 0.05) return
  const roof = p.roof
  const type = roof?.type ?? 'hip'
  const shape = roof?.shape
  const { obb } = p

  // 1. Curved & conical shapes supported natively by Part shapes.
  if (shape === 'dome') {
    roofsOut.push({
      shape: 'sphere',
      half: true,
      size: [clampExtent(obb.width), clampExtent(obb.depth), clampExtent(rise)],
      at: [clampCoord(obb.center[0]), clampCoord(obb.center[1]), clampCoord(p.eaves)],
      rotate: roundCm(obb.angleDeg),
      surface: p.top,
    })
    return
  }
  if (shape === 'onion') {
    roofsOut.push({
      shape: 'turned',
      profile: ONION_PROFILE,
      size: [clampExtent(obb.width), clampExtent(obb.depth), clampExtent(rise)],
      at: [clampCoord(obb.center[0]), clampCoord(obb.center[1]), clampCoord(p.eaves)],
      rotate: roundCm(obb.angleDeg),
      surface: p.top,
    })
    return
  }
  if (shape === 'cone') {
    roofsOut.push({
      shape: 'cone',
      size: [clampExtent(obb.width), clampExtent(obb.depth), clampExtent(rise)],
      at: [clampCoord(obb.center[0]), clampCoord(obb.center[1]), clampCoord(p.eaves)],
      rotate: roundCm(obb.angleDeg),
      surface: p.top,
    })
    return
  }
  if (type === 'barrel' || shape === 'round') {
    const fill = p.area / Math.max(0.01, obb.width * obb.depth)
    if (fill >= 0.72) {
      let ridge: 'x' | 'y' = obb.width >= obb.depth ? 'x' : 'y'
      if (roof?.ridgeAngle !== undefined && Number.isFinite(roof.ridgeAngle)) {
        const rel = Math.abs(normalizeAngle(roof.ridgeAngle - rotation - obb.angleDeg)) % 180
        ridge = rel <= 45 || rel >= 135 ? 'x' : 'y'
      }
      roofsOut.push({
        shape: 'roof',
        form: 'barrel',
        ridge,
        size: [clampExtent(obb.width), clampExtent(obb.depth), clampExtent(rise)],
        at: [clampCoord(obb.center[0]), clampCoord(obb.center[1]), clampCoord(p.eaves)],
        rotate: roundCm(obb.angleDeg),
        surface: p.top,
      })
      return
    }
  }

  // Prepare simplified convex pieces so no concave notch is bridged by a 3D hull.
  const baseRing = p.ring.length > MAX_HULL_RING ? prepareRing(p.ring, MAX_HULL_RING) : p.ring
  if (baseRing.length < 3) return
  const pieces = decomposeConvex(baseRing)
  const at3 = (q: P2, z: number): P3 => [clampCoord(q[0]), clampCoord(q[1]), clampCoord(z)]

  // Determine ridge / fall direction in house-local coordinates.
  let long: P2 = [1, 0]
  let bestLen = 0
  for (let i = 0; i < baseRing.length; i++) {
    const q = baseRing[i]!
    const r = baseRing[(i + 1) % baseRing.length]!
    const l = dist(q, r)
    if (l > bestLen) {
      bestLen = l
      long = [(r[0] - q[0]) / l, (r[1] - q[1]) / l]
    }
  }
  const mid = ringCentroid(baseRing)

  // 2. Shed roof: single sloped plane over every convex piece.
  if (type === 'shed') {
    let lowDir: P2 = [-long[1], long[0]]
    if (roof?.fallAngle !== undefined && Number.isFinite(roof.fallAngle)) {
      const a = (roof.fallAngle - rotation) * DEG
      lowDir = [Math.sin(a), -Math.cos(a)]
    }
    const alongOf = (q: P2) => (q[0] - mid[0]) * lowDir[0] + (q[1] - mid[1]) * lowDir[1]
    const vals = baseRing.map(alongOf)
    const a0 = Math.min(...vals)
    const a1 = Math.max(...vals)
    const span = a1 - a0 || 1
    for (const poly of pieces) {
      const sub = poly.length > MAX_HULL_RING ? prepareRing(poly, MAX_HULL_RING) : poly
      if (sub.length < 3) continue
      const pts: P3[] = [
        ...sub.map((q) => at3(q, p.eaves)),
        ...sub.map((q) => at3(q, p.eaves + Math.max(0.04, (rise * (a1 - alongOf(q))) / span))),
      ]
      const hull = makeHullPart(pts, p.top)
      if (hull) roofsOut.push(hull)
    }
    return
  }

  // 3. Gable / gambrel roof: masonry gables + roof slab between them when convex; split along ridge when non-convex.
  if (type === 'gable' || type === 'gambrel') {
    if (roof?.ridgeAngle !== undefined && Number.isFinite(roof.ridgeAngle)) {
      const a = (roof.ridgeAngle - rotation) * DEG
      long = [Math.cos(a), Math.sin(a)]
    }
    const acrossDir: P2 = [-long[1], long[0]]
    const alongOf = (q: P2) => (q[0] - mid[0]) * long[0] + (q[1] - mid[1]) * long[1]
    const acrossOf = (q: P2) => (q[0] - mid[0]) * acrossDir[0] + (q[1] - mid[1]) * acrossDir[1]
    const alongs = baseRing.map(alongOf)
    const acrosses = baseRing.map(acrossOf)
    const [a0, a1] = [Math.min(...alongs), Math.max(...alongs)]
    const [c0, c1] = [Math.min(...acrosses), Math.max(...acrosses)]
    const w = (c0 + c1) / 2
    const halfSpan = Math.max(0.1, (c1 - c0) / 2)

    if (pieces.length === 1) {
      const poly = pieces[0]!
      const ridgePt = (k: number, z: number): P3 =>
        at3([mid[0] + long[0] * k + acrossDir[0] * w, mid[1] + long[1] * k + acrossDir[1] * w], z)
      const low = poly.map((q) => at3(q, p.eaves))
      const inset = Math.min(0.35, (a1 - a0) / 8)
      const lift = Math.min(0.15, rise * 0.2)
      if (rise > 0.3 && a1 - a0 > 0.8 && inset > 0.05) {
        const gableWall = makeHullPart([...low, ridgePt(a0, p.to - lift), ridgePt(a1, p.to - lift)], p.wall)
        if (gableWall) wallsOut.push(gableWall)
        const pulled = poly.map((q) => {
          const al = alongOf(q)
          const shift = clamp(al, a0 + inset, a1 - inset) - al
          return at3([q[0] + long[0] * shift, q[1] + long[1] * shift], p.eaves + lift)
        })
        const cover = makeHullPart([...pulled, ridgePt(a0 + inset, p.to), ridgePt(a1 - inset, p.to)], p.top)
        if (cover) roofsOut.push(cover)
        return
      }
      const simple = makeHullPart([...low, ridgePt(a0, p.to), ridgePt(a1, p.to)], p.top)
      if (simple) roofsOut.push(simple)
      return
    }

    // Non-convex outline: split each convex piece along the ridge line so each slope is a true convex prism.
    const ridgeOrigin: P2 = [mid[0] + acrossDir[0] * w, mid[1] + acrossDir[1] * w]
    const heightAt = (q: P2) => p.eaves + rise * Math.max(0, 1 - Math.abs(acrossOf(q) - w) / halfSpan)
    for (const poly of pieces) {
      for (const sign of [1, -1] as const) {
        const half = clipConvexHalfPlane(poly, ridgeOrigin, [acrossDir[0] * sign, acrossDir[1] * sign])
        if (half.length < 3) continue
        const sub = half.length > MAX_HULL_RING ? prepareRing(half, MAX_HULL_RING) : half
        if (sub.length < 3) continue
        const pts: P3[] = [
          ...sub.map((q) => at3(q, p.eaves)),
          ...sub.map((q) => at3(q, Math.max(p.eaves + 0.03, heightAt(q)))),
        ]
        const hull = makeHullPart(pts, p.top)
        if (hull) roofsOut.push(hull)
      }
    }
    return
  }

  // 4. Hip / pyramidal / mansard (and non-rectangular barrel fallback) over each convex piece.
  for (const poly of pieces) {
    const sub = poly.length > MAX_HULL_RING ? prepareRing(poly, MAX_HULL_RING) : poly
    if (sub.length < 3) continue
    const low = sub.map((q) => at3(q, p.eaves))
    const pObb = obbOfRing(sub)
    const longSide = Math.max(pObb.width, pObb.depth)
    const shortSide = Math.min(pObb.width, pObb.depth)
    const c = ringCentroid(sub)

    if (type === 'mansard' && rise > 0.6 && shortSide > 1.5) {
      const midZ = p.eaves + rise * 0.72
      const upper = sub.map((q): P2 => [c[0] + (q[0] - c[0]) * 0.84, c[1] + (q[1] - c[1]) * 0.84])
      const lowerHull = makeHullPart([...low, ...upper.map((q) => at3(q, midZ))], p.top)
      if (lowerHull) roofsOut.push(lowerHull)
      const capHull = makeHullPart([...upper.map((q) => at3(q, midZ)), at3(c, p.to)], p.top)
      if (capHull) roofsOut.push(capHull)
      continue
    }

    if (shape !== 'pyramidal' && longSide > shortSide * 1.35 && type === 'hip') {
      const ridgeAngle = pObb.width >= pObb.depth ? pObb.angleDeg : pObb.angleDeg + 90
      const rDir: P2 = [Math.cos(ridgeAngle * DEG), Math.sin(ridgeAngle * DEG)]
      const rHalf = Math.max(0.1, (longSide - shortSide) / 2)
      const rA: P2 = [pObb.center[0] - rDir[0] * rHalf, pObb.center[1] - rDir[1] * rHalf]
      const rB: P2 = [pObb.center[0] + rDir[0] * rHalf, pObb.center[1] + rDir[1] * rHalf]
      const hipPts =
        pointInPolygon(rA, sub) && pointInPolygon(rB, sub) ? [at3(rA, p.to), at3(rB, p.to)] : [at3(c, p.to)]
      const hull = makeHullPart([...low, ...hipPts], p.top)
      if (hull) roofsOut.push(hull)
    } else {
      const hull = makeHullPart([...low, at3(c, p.to)], p.top)
      if (hull) roofsOut.push(hull)
    }
  }
}

interface WallFaceCandidate {
  part: ShellPart
  q: P2
  dir: P2
  out: P2
  len: number
  wallH: number
  rotDeg: number
  score: number
}

/** Generate facade openings for a shell using `FacadeArchetype` and `repeat`, skipping occluded bays. */
function emitShellOpenings(all: readonly ShellPart[], archetype: FacadeArchetype, budget: number): Part[] {
  if (archetype === 'garage' || budget <= 0) return []
  const isChurch = archetype === 'church'
  const minWallH = isChurch ? 5.0 : 2.8
  const minEdgeLen = isChurch ? 3.0 : 2.4

  const candidates: WallFaceCandidate[] = []
  for (const p of all) {
    const wallH = p.eaves - p.from
    if (wallH < minWallH || p.area < 4) continue
    const n = p.ring.length
    for (let i = 0; i < n; i++) {
      const q = p.ring[i]!
      const r = p.ring[(i + 1) % n]!
      const len = dist(q, r)
      if (len < minEdgeLen) continue
      const dir: P2 = [(r[0] - q[0]) / len, (r[1] - q[1]) / len]
      const out: P2 = [dir[1], -dir[0]]
      candidates.push({
        part: p,
        q,
        dir,
        out,
        len,
        wallH,
        rotDeg: roundCm(Math.atan2(dir[1], dir[0]) * RAD),
        score: len * wallH,
      })
    }
  }
  if (!candidates.length) return []

  // Prioritize larger facades when a very complex shell must respect the total expanded-part budget.
  candidates.sort((a, b) => b.score - a.score)

  const glass: Part[] = []
  let expandedUsed = 0
  const windowSurface: Surface = '#2d3438'

  const isOccluded = (self: ShellPart, x: number, y: number, out: P2, z: number, tall: number): boolean => {
    const probe: P2 = [x + out[0] * 0.45, y + out[1] * 0.45]
    const zMid = z + tall * 0.5
    for (const o of all) {
      if (o === self) continue
      if (o.from < z + tall && o.to > zMid && pointInPolygon(probe, o.ring)) return true
    }
    return false
  }

  for (const face of candidates) {
    if (expandedUsed >= budget) break
    const { part: p, q, dir, out, len, wallH, rotDeg } = face

    let rows: number
    let rowH: number
    let cols: number
    let wide: number
    let tall: number
    let sillOff: number

    if (isChurch) {
      cols = Math.max(1, Math.floor(len / 4.2))
      rows = Math.max(1, Math.min(3, Math.round(wallH / 17)))
      rowH = wallH / rows
      wide = clamp((len / cols) * 0.44, 0.7, 1.7)
      tall = clamp(rowH * 0.62, 2.0, 11)
      sillOff = rowH * 0.2
    } else {
      const targetStorey =
        p.floors && p.floors >= 1 ? clamp(wallH / p.floors, 2.6, 5.5) : archetype === 'civic' ? 4.2 : 3.4
      rows = Math.max(1, Math.floor(wallH / targetStorey))
      rowH = wallH / rows
      const baySpace = archetype === 'industrial' ? 3.6 : archetype === 'civic' ? 3.2 : 3.0
      cols = Math.max(1, Math.floor(len / baySpace))
      const stepX = len / cols
      if (archetype === 'industrial') {
        wide = clamp(stepX * 0.58, 0.9, 2.1)
        tall = clamp(rowH * 0.34, 0.6, 1.1)
        sillOff = rowH * 0.52
      } else {
        wide = clamp(stepX * 0.46, 0.7, archetype === 'civic' ? 1.55 : 1.3)
        tall = clamp(rowH * 0.5, 0.85, archetype === 'civic' ? 1.9 : 1.6)
        sillOff = rowH * 0.28
      }
    }

    if (tall < 0.5 || wide < 0.4) continue
    const stepX = len / cols

    // Build visibility grid [row][col].
    const vis: boolean[][] = []
    let visibleCount = 0
    for (let j = 0; j < rows; j++) {
      const rowVis: boolean[] = []
      const z = p.from + rowH * j + sillOff
      for (let k = 0; k < cols; k++) {
        const m = ((k + 0.5) / cols) * len
        const x = q[0] + dir[0] * m
        const y = q[1] + dir[1] * m
        const ok = !isOccluded(p, x, y, out, z, tall)
        rowVis.push(ok)
        if (ok) visibleCount++
      }
      vis.push(rowVis)
    }
    if (!visibleCount || expandedUsed + visibleCount > budget) continue

    const makeWindow = (x: number, y: number, z: number, repeat?: Repeat | Repeat[]): Part => {
      const at: P3 = [clampCoord(x), clampCoord(y), clampCoord(z)]
      if (isChurch) {
        const archH = Math.min(wide, tall * 0.45)
        const outline: P2[] = [
          [-wide / 2, 0],
          [wide / 2, 0],
          [wide / 2, tall - archH],
          [wide * 0.3, tall - archH * 0.4],
          [0, tall],
          [-wide * 0.3, tall - archH * 0.4],
          [-wide / 2, tall - archH],
        ].map(([a, b]): P2 => [roundCm(a!), roundCm(b!)])
        return {
          shape: 'outline',
          outline,
          thick: 0.16,
          at,
          rotate: rotDeg,
          ...(repeat ? { repeat } : {}),
          surface: windowSurface,
        }
      }
      return {
        shape: 'box',
        size: [clampExtent(wide), 0.14, clampExtent(tall)],
        at,
        rotate: rotDeg,
        ...(repeat ? { repeat } : {}),
        surface: windowSurface,
      }
    }

    const colStep: P3 = [roundCm(dir[0] * stepX), roundCm(dir[1] * stepX), 0]
    const rowStep: P3 = [0, 0, roundCm(rowH)]

    // Full unobstructed wall -> one Part with 1D or 2D repeat.
    if (visibleCount === rows * cols) {
      const m0 = 0.5 * stepX
      const x0 = q[0] + dir[0] * m0
      const y0 = q[1] + dir[1] * m0
      const z0 = p.from + sillOff
      const steps: Repeat[] = []
      if (cols > 1) steps.push({ count: cols, step: colStep })
      if (rows > 1) steps.push({ count: rows, step: rowStep })
      const repeat = steps.length === 2 ? steps : steps[0]
      glass.push(makeWindow(x0, y0, z0, repeat))
      expandedUsed += visibleCount
      continue
    }

    // Partially occluded wall -> one Part per contiguous visible run per row.
    for (let j = 0; j < rows; j++) {
      const z = p.from + rowH * j + sillOff
      const rowVis = vis[j]!
      let k = 0
      while (k < cols) {
        if (!rowVis[k]) {
          k++
          continue
        }
        const start = k
        while (k < cols && rowVis[k]) k++
        const count = k - start
        const m0 = (start + 0.5) * stepX
        const x0 = q[0] + dir[0] * m0
        const y0 = q[1] + dir[1] * m0
        const repeat: Repeat | undefined = count > 1 ? { count, step: colStep } : undefined
        glass.push(makeWindow(x0, y0, z, repeat))
        expandedUsed += count
      }
    }
  }

  return glass
}

export interface BuildShellContext {
  index: number
  ways: readonly GeoWay[]
  options: ImportOptions
}

/** Convert a complex multi-part GeoBuilding into a validated roomless shell House. */
export function buildGeoShell(building: GeoBuilding, ctx: BuildShellContext): ImportedHouse | undefined {
  const worldRing = prepareRing(building.footprint)
  if (worldRing.length < 3 || Math.abs(polygonArea(worldRing)) < 3) return undefined
  const rawParts = building.parts
  if (!rawParts?.length) return undefined

  const { options, ways, index } = ctx
  const defaultWall: Surface = building.wallSurface ?? options.wallSurface ?? 'plaster:#ece6da'
  const defaultRoof: Surface =
    building.roof?.surface ??
    building.roofSurface ??
    dominantRoofSurface(rawParts) ??
    options.roofSurface ??
    'rooftiles'

  const baseAngle = dominantAngle(worldRing, building.roof?.ridgeAngle)
  const preRot = worldRing.map((p) => rotatePoint(p, -baseAngle))
  const [pw, ps, pe, pn] = pointsBounds(preRot)
  const approxCenter = rotatePoint([(pw + pe) / 2, (ps + pn) / 2], baseAngle)
  const approxHalf: P2 = [(pe - pw) / 2, (pn - ps) / 2]

  const rotation = pickFrontRotation(approxCenter, approxHalf, baseAngle, building.frontAngle, ways)

  const rotatedMain = worldRing.map((p) => rotatePoint(p, -rotation))
  const validRawParts = rawParts.filter((p) => p.footprint.length >= 3)
  const allRotPts: P2[] = [...rotatedMain]
  for (const part of validRawParts) {
    for (const p of part.footprint) allRotPts.push(rotatePoint(p, -rotation))
  }
  const [rw, rs, re, rn] = pointsBounds(allRotPts)
  const localMid: P2 = [(rw + re) / 2, (rs + rn) / 2]
  const at = rotatePoint(localMid, rotation).map(roundCm) as P2

  const toLocal = (p: P2): P2 => {
    const r = rotatePoint(p, -rotation)
    return [clampCoord(r[0] - localMid[0]), clampCoord(r[1] - localMid[1])]
  }

  const all: ShellPart[] = []
  const pushPart = (part: GeoBuildingPart) => {
    const ring = prepareRing(part.footprint.map(toLocal))
    if (ring.length < 3) return
    const partArea = Math.abs(polygonArea(ring))
    if (partArea <= 0.2) return
    const obb = obbOfRing(ring)
    const from = roundCm(clamp(part.minHeight ?? 0, 0, MAX_PART_COORD - 5))
    const rawTop = part.height ?? part.roof?.top ?? (part.floors ? from + part.floors * 3 : 6)
    const to = roundCm(clamp(Math.max(rawTop, from + 0.3), from + 0.3, MAX_PART_COORD))
    const roof = part.roof
    let eaves: number
    if (!roof || roof.type === 'flat') {
      eaves = to
    } else if (roof.eaves !== undefined && Number.isFinite(roof.eaves)) {
      eaves = roundCm(clamp(roof.eaves, from, to))
    } else {
      const span = Math.min(obb.width, obb.depth)
      if (roof.shape === 'dome' || roof.type === 'barrel') {
        eaves = roundCm(Math.max(from, to - Math.min(to - from, span / 2)))
      } else if (roof.shape === 'onion') {
        eaves = roundCm(Math.max(from, to - Math.min(to - from, span)))
      } else if (roof.pitch !== undefined && roof.pitch > 0) {
        const run = roof.type === 'shed' ? span : span / 2
        eaves = roundCm(Math.max(from, to - run * Math.tan(Math.min(roof.pitch, 85) * DEG)))
      } else {
        eaves = roundCm(Math.max(from, to - (to - from) * 0.3))
      }
    }
    all.push({
      ring,
      area: partArea,
      obb,
      from,
      to,
      eaves,
      ...(part.floors !== undefined ? { floors: part.floors } : {}),
      ...(roof ? { roof } : {}),
      wall: part.wallSurface ?? defaultWall,
      top: part.roofSurface ?? roof?.surface ?? defaultRoof,
    })
  }

  for (const part of validRawParts) pushPart(part)
  if (!all.length) return undefined

  // If every part starts above the ground, include the building's base footprint so nothing floats.
  if (!all.some((p) => p.from < 1.0)) {
    const lowest = Math.min(...all.map((p) => p.from))
    pushPart({
      footprint: building.footprint,
      minHeight: 0,
      height: Math.max(lowest, 1.5),
      roof: { type: 'flat' },
      wallSurface: defaultWall,
      roofSurface: defaultRoof,
    })
  }

  // A roof without an explicit height is flat when another substantial part stands directly on top of it.
  for (const p of all) {
    if (!p.roof || p.roof.type === 'flat' || p.roof.eaves !== undefined) continue
    const supported = all.some(
      (o) =>
        o !== p &&
        Math.abs(o.from - p.to) < 1.0 &&
        o.area > 0.25 * p.area &&
        pointInPolygon(interiorSample(o.ring), p.ring),
    )
    if (supported) p.eaves = p.to
  }

  const walls: Part[] = []
  const roofs: Part[] = []
  for (const p of all) {
    if (p.eaves - p.from > 0.05) {
      walls.push({
        shape: 'outline',
        flat: true,
        outline: p.ring,
        at: [0, 0, clampCoord(p.from)],
        thick: clampExtent(p.eaves - p.from),
        surface: p.wall,
      })
    }
    emitRoofParts(p, rotation, walls, roofs)
  }

  const structuralCount = walls.length + roofs.length
  const archetype = classifyBuildingUse(building.use)
  const glass =
    options.openings !== false
      ? emitShellOpenings(all, archetype, Math.max(0, MAX_SHELL_EXPANDED - structuralCount))
      : []

  const parts: Part[] = [...walls, ...roofs, ...glass]
  if (!parts.length) return undefined

  const allLocalPts: P2[] = all.flatMap((p) => p.ring)
  const [lw, ls, le, ln] = pointsBounds(allLocalPts)
  const half: P2 = [
    roundCm(Math.max((re - rw) / 2, Math.abs(lw), Math.abs(le))),
    roundCm(Math.max((rn - rs) / 2, Math.abs(ls), Math.abs(ln))),
  ]
  if (half[0] < 1.0 || half[1] < 1.0 || half[0] > 195 || half[1] > 195) return undefined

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
    floors: [
      {
        id: 'ground',
        name: 'Ground floor',
        height: 3,
        walls: [],
        rooms: [],
      },
    ],
    roofs: [],
    objects: [
      {
        id: 'shell',
        type: 'custom',
        name,
        position: [0, 0],
        rotation: 0,
        solid: false,
        parts,
      },
    ],
  }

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
