/**
 * Build complex real-world buildings that the storey-and-roof house format cannot represent as shells:
 * a valid roomless House whose custom object carries extruded outlines, roof shapes and repeated facade openings.
 */
import { hullOf } from '../house/hull.js'
import { pointInPolygon } from '../house/plan.js'
import type { House, P2, P3, Part, Repeat, Surface } from '../house/schema.js'
import { LONGEST_PART } from '../house/shapes.js'
import { isCanopy } from './canopy.js'
import {
  classifyBuildingUse,
  cleanWorldRing,
  clipConvexHalfPlane,
  closestOnSegment,
  cross2,
  decomposeConvex,
  dedupRing,
  dominantAngle,
  type FacadeArchetype,
  interiorSample,
  isConvexEnough,
  type Obb,
  obbOfRing,
  overlapFraction,
  pickFrontRotation,
  ringCentroid,
  rotatePoint,
  simplifyRing,
  weightedRoofSurface,
} from './geom.js'
import { clamp, dist, normalizeAngle, pointsBounds, polygonArea, roundCm, slugId } from './project.js'
import type { GeoBuilding, GeoBuildingPart, GeoRoofSpec, GeoWay, ImportedHouse, ImportOptions } from './types.js'

const DEG = Math.PI / 180
const RAD = 180 / Math.PI
/** Maximum eaves/elevation and storey count in the House format (house.ts clamps eaves to 58 m, floors to 18). */
const MAX_HOUSE_EAVES = 58
const MAX_HOUSE_STOREYS = 18
/** Maximum roof pitch in the House schema (75°). */
const MAX_HOUSE_PITCH_TAN = Math.tan(75 * DEG)
/** Ignore tiny stray parts (under 1.5 m²) when deciding whether a building must be a shell. */
const MIN_SIGNIFICANT_AREA = 1.5
const MAX_RING_CORNERS = 190
const MAX_HULL_RING = 95
const MAX_PART_COORD = LONGEST_PART
/** Keep total expanded parts strictly below fit.ts's MOST = 1500 cap. */
const MAX_SHELL_STRUCTURAL = 1400
const MAX_SHELL_WINDOW_BUDGET = 1200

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

/** Clean, clamp and simplify an already-localized ring to at most `maxCorners` vertices. */
function prepareLocalRing(raw: readonly P2[], maxCorners = MAX_RING_CORNERS): P2[] {
  const dedup = dedupRing(raw.map(([x, y]): P2 => [clampCoord(x), clampCoord(y)]))
  if (dedup.length < 3) return []
  let tol = 0.08
  let ring = simplifyRing(dedup, tol)
  while (ring.length > maxCorners && tol < 50) {
    tol *= 1.5
    ring = simplifyRing(dedup, tol)
  }
  if (ring.length > maxCorners) ring = ring.slice(0, maxCorners)
  if (polygonArea(ring) < 0) ring.reverse()
  return ring.length >= 3 && Math.abs(polygonArea(ring)) > 0.2 ? ring : []
}

interface WorldPart {
  part: GeoBuildingPart
  ring: P2[]
  area: number
  from: number
  to: number
}

interface PreparedBuilding {
  parentRing: P2[]
  parentArea: number
  parentTop?: number
  parts: WorldPart[]
}

/** Clean parent & part rings, drop unusable/far/heightless-floating parts, and resolve heights using `storeyH`. */
function prepareWorldParts(building: GeoBuilding, storeyH: number): PreparedBuilding | undefined {
  const parentRing = cleanWorldRing(building.footprint)
  if (parentRing.length < 3) return undefined
  const parentArea = Math.abs(polygonArea(parentRing))
  const [pw, ps, pe, pn] = pointsBounds(parentRing)
  const parentTop =
    building.height ?? building.roof?.top ?? (building.floors ? roundCm(building.floors * storeyH) : undefined)

  const parts: WorldPart[] = []
  for (const part of building.parts ?? []) {
    const ring = cleanWorldRing(part.footprint)
    if (ring.length < 3) continue
    const [w, s, e, n] = pointsBounds(ring)
    if (Math.max(Math.max(pe, e) - Math.min(pw, w), Math.max(pn, n) - Math.min(ps, s)) > 390) continue
    const area = Math.abs(polygonArea(ring))
    const from = roundCm(clamp(part.minHeight ?? 0, 0, MAX_PART_COORD - 0.5))

    let rawTop = part.height ?? part.roof?.top
    if (rawTop === undefined && part.floors !== undefined && part.floors >= 1) {
      rawTop = roundCm(from + part.floors * storeyH)
    }
    if (rawTop === undefined && part.roof?.eaves !== undefined && part.roof.eaves > from + 0.3) {
      rawTop = part.roof.eaves
    }
    if (rawTop === undefined) {
      if (from > 0.05) {
        // Elevated part without height needs a credible parent top above its base; otherwise drop it.
        if (parentTop !== undefined && parentTop > from + 0.3 && area >= 0.1 * parentArea) rawTop = parentTop
        else continue
      } else {
        // Only substantial ground parts inherit parent height; small untagged details never become parent-tall spikes.
        rawTop = parentTop !== undefined && area >= 0.5 * parentArea ? parentTop : Math.min(parentTop ?? 6, 6)
      }
    }
    if (rawTop <= from + 0.05) continue
    const to = roundCm(clamp(Math.max(rawTop, from + 0.3), from + 0.3, MAX_PART_COORD))
    parts.push({ part, ring, area, from, to })
  }
  return { parentRing, parentArea, ...(parentTop !== undefined ? { parentTop } : {}), parts }
}

function effectiveEaves(
  eaves: number | undefined,
  top: number | undefined,
  floors: number | undefined,
  roof: GeoRoofSpec | undefined,
  storeyH: number,
  from = 0,
): number {
  if (eaves !== undefined) return eaves
  if (!roof || roof.type === 'flat') return top ?? (floors ? from + floors * storeyH : 0)
  if (top !== undefined) return top - clamp(top * 0.28, 1.2, 4.5)
  return floors ? from + floors * storeyH : 0
}

function roofRunFor(ring: readonly P2[], roof: GeoRoofSpec): number {
  const projectSpan = (dir: P2): number => {
    let lo = Infinity
    let hi = -Infinity
    for (const [x, y] of ring) {
      const v = x * dir[0] + y * dir[1]
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
    return Math.max(0.05, hi - lo)
  }
  if (roof.type === 'shed' && roof.fallAngle !== undefined && Number.isFinite(roof.fallAngle)) {
    const a = roof.fallAngle * DEG
    return projectSpan([Math.sin(a), -Math.cos(a)])
  }
  if (
    roof.type !== 'shed' &&
    roof.ridgeAngle !== undefined &&
    Number.isFinite(roof.ridgeAngle) &&
    roof.shape !== 'cone' &&
    roof.shape !== 'pyramidal' &&
    roof.shape !== 'dome' &&
    roof.shape !== 'onion'
  ) {
    const a = roof.ridgeAngle * DEG
    return projectSpan([-Math.sin(a), Math.cos(a)]) / 2
  }
  const obb = obbOfRing(ring)
  const span = Math.min(obb.width, obb.depth)
  return roof.type === 'shed' ? span : span / 2
}

/**
 * Decide from usable building geometry and part metadata whether a building cannot be represented
 * by the storey-and-roof House format and should be built as a shell instead.
 */
export function shellReason(building: GeoBuilding, options?: Pick<ImportOptions, 'storeyHeight'>): string | undefined {
  if (!building.parts?.length) return undefined
  const storeyH = clamp(options?.storeyHeight ?? 3.0, 2.4, 4.5)
  const prep = prepareWorldParts(building, storeyH)
  if (!prep || !prep.parts.length) return undefined
  const totalPartArea = prep.parts.reduce((s, p) => s + p.area, 0)
  if (totalPartArea < MIN_SIGNIFICANT_AREA) return undefined

  // 1. Eaves, elevated base, or storey count beyond the House format's limits (pitched roof tops above 60 m stay houses).
  const bEaves = effectiveEaves(
    building.eaves ?? building.roof?.eaves,
    building.height ?? building.roof?.top,
    building.floors,
    building.roof,
    storeyH,
  )
  if (
    bEaves > MAX_HOUSE_EAVES ||
    (building.eaves === undefined && building.roof?.eaves === undefined && (building.floors ?? 0) > MAX_HOUSE_STOREYS)
  ) {
    return 'exceeds storey height limit'
  }
  const sig = prep.parts.filter((p) => p.area >= MIN_SIGNIFICANT_AREA)
  if (!sig.length) return undefined
  for (const p of sig) {
    const pEaves = effectiveEaves(p.part.roof?.eaves, p.to, p.part.floors, p.part.roof, storeyH, p.from)
    if (
      pEaves > MAX_HOUSE_EAVES ||
      p.from > MAX_HOUSE_EAVES ||
      (p.part.roof?.eaves === undefined && (p.part.floors ?? 0) > MAX_HOUSE_STOREYS)
    ) {
      return 'exceeds storey height limit'
    }
  }

  // 2. Roof steeper than the House format's 75° pitch limit by more than 0.5 m of rise.
  for (const p of sig) {
    const roof = p.part.roof
    if (!roof || roof.type === 'flat' || roof.eaves === undefined || p.area < 4) continue
    const rise = p.to - roof.eaves
    if (rise < 3) continue
    if (rise - roofRunFor(p.ring, roof) * MAX_HOUSE_PITCH_TAN > 0.5) return 'roof steeper than 75°'
  }

  // 3. Three or more vertically stacked tiers standing on top of each other without building storey counts.
  if (building.floors === undefined) {
    const order = sig.map((_, i) => i).sort((a, b) => sig[a]!.from - sig[b]!.from)
    const tiers = sig.map(() => 1)
    const samples = sig.map((p) => interiorSample(p.ring))
    for (const i of order) {
      const a = sig[i]!
      if (a.from < 1.5) continue
      const sampleA = samples[i]!
      for (const j of order) {
        if (i === j) continue
        const b = sig[j]!
        const bEaves = Math.min(b.part.roof?.eaves ?? b.to, b.to)
        if (a.from < b.from + 1.5 || a.from < bEaves - 1.5 || a.from > b.to + 1.5 || a.to <= b.to + 0.5) continue
        if (a.part.floors !== undefined && (b.part.floors !== undefined || tiers[j]! < 2)) continue
        if (pointInPolygon(sampleA, b.ring)) {
          tiers[i] = Math.max(tiers[i]!, tiers[j]! + 1)
          if (tiers[i]! >= 3) return 'stacked non-storey parts'
        }
      }
    }
  }

  return undefined
}

/** True when `building` cannot be represented as a storeyed house and should become a shell. */
export function shouldBeShell(building: GeoBuilding, options?: Pick<ImportOptions, 'storeyHeight'>): boolean {
  return shellReason(building, options) !== undefined
}

function rebaseRoof(roof: GeoRoofSpec | undefined, dz: number, minH: number): GeoRoofSpec | undefined {
  if (!roof) return undefined
  if (dz === 0) return { ...roof }
  return {
    ...roof,
    ...(roof.eaves !== undefined ? { eaves: roundCm(Math.max(minH, roof.eaves + dz)) } : {}),
    ...(roof.top !== undefined ? { top: roundCm(Math.max(minH + 0.3, roof.top + dz)) } : {}),
  }
}

/** Convert a contained building into parts rebased to its enclosing host's ground level (`dz = cand.ground - host.ground`). */
function buildingAsParts(b: GeoBuilding, dz = 0): GeoBuildingPart[] {
  if (b.parts?.length) {
    return b.parts.map((part) => {
      const minH = roundCm(Math.max(0, (part.minHeight ?? 0) + dz))
      const roof = rebaseRoof(part.roof, dz, minH)
      return {
        ...part,
        ...(minH > 0 ? { minHeight: minH } : {}),
        ...(part.height !== undefined ? { height: roundCm(Math.max(minH + 0.3, part.height + dz)) } : {}),
        ...(roof ? { roof } : {}),
        wallSurface: part.wallSurface ?? b.wallSurface,
        roofSurface: part.roofSurface ?? b.roofSurface,
      }
    })
  }
  const minH = roundCm(Math.max(0, dz))
  const rawRoof: GeoRoofSpec | undefined =
    b.roof ?? (b.eaves !== undefined ? { type: 'flat', eaves: b.eaves } : undefined)
  const roof = rebaseRoof(rawRoof, dz, minH)
  return [
    {
      footprint: b.footprint,
      ...(minH > 0 ? { minHeight: minH } : {}),
      ...(b.height !== undefined ? { height: roundCm(Math.max(minH + 0.3, b.height + dz)) } : {}),
      ...(b.floors !== undefined ? { floors: b.floors } : {}),
      ...(roof ? { roof } : {}),
      ...(b.wallSurface ? { wallSurface: b.wallSurface } : {}),
      ...(b.roofSurface ? { roofSurface: b.roofSurface } : {}),
    },
  ]
}

/**
 * Compute a deterministic single-owner absorption map (`hostIdx -> candidate indices[]`), independent of input order.
 * Only candidates with a strict majority (> 50%) of their area inside a larger shell host (excluding courtyard holes)
 * are assigned to their single best owner.
 */
export function shellAbsorptionPlan(
  buildings: readonly GeoBuilding[],
  options?: Pick<ImportOptions, 'storeyHeight'>,
): Map<number, number[]> {
  const rings = buildings.map((b) => (isCanopy(b) ? [] : cleanWorldRing(b.footprint)))
  const areas = rings.map((r) => (r.length >= 3 ? Math.abs(polygonArea(r)) : 0))
  const shellHosts = buildings
    .map((b, i) => ({ i, area: areas[i]!, id: b.id, shell: areas[i]! > 0 && shouldBeShell(b, options) }))
    .filter((entry) => entry.shell)
    .sort((a, b) => b.area - a.area || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  const plan = new Map<number, number[]>()
  if (!shellHosts.length) return plan

  // First exclude shell hosts that are themselves strictly contained inside a larger shell host.
  const absorbedHosts = new Set<number>()
  for (let a = 0; a < shellHosts.length; a++) {
    const host = shellHosts[a]!
    if (absorbedHosts.has(host.i)) continue
    for (let b = a + 1; b < shellHosts.length; b++) {
      const inner = shellHosts[b]!
      if (absorbedHosts.has(inner.i) || inner.area >= host.area) continue
      if (overlapFraction(rings[inner.i]!, rings[host.i]!, buildings[host.i]!.holes) > 0.5 + 1e-6) {
        absorbedHosts.add(inner.i)
      }
    }
  }
  const topHosts = shellHosts.filter((h) => !absorbedHosts.has(h.i))

  for (let j = 0; j < buildings.length; j++) {
    const candArea = areas[j]!
    if (candArea <= 0) continue
    let bestHost = -1
    let bestFrac = 0.5 + 1e-6
    let bestArea = -1
    let bestId = ''
    for (const host of topHosts) {
      if (host.i === j || candArea >= host.area) continue
      const frac = overlapFraction(rings[j]!, rings[host.i]!, buildings[host.i]!.holes)
      if (frac <= 0.5 + 1e-6) continue
      const better =
        frac > bestFrac + 1e-6 ||
        (Math.abs(frac - bestFrac) <= 1e-6 &&
          (host.area > bestArea + 1e-4 || (Math.abs(host.area - bestArea) <= 1e-4 && host.id < bestId)))
      if (better) {
        bestHost = host.i
        bestFrac = frac
        bestArea = host.area
        bestId = host.id
      }
    }
    if (bestHost >= 0) {
      const list = plan.get(bestHost)
      if (list) list.push(j)
      else plan.set(bestHost, [j])
    }
  }
  return plan
}

/** Merge `candidates` into `host`, rebasing heights only when both carry explicit source grounds. */
export function mergeAbsorbedBuilding(host: GeoBuilding, candidates: readonly GeoBuilding[]): GeoBuilding {
  if (!candidates.length) return host
  const extra = candidates.flatMap((cand) => {
    const dz =
      host.ground !== undefined &&
      cand.ground !== undefined &&
      Number.isFinite(host.ground) &&
      Number.isFinite(cand.ground)
        ? roundCm(cand.ground - host.ground)
        : 0
    return buildingAsParts(cand, dz)
  })
  return { ...host, parts: [...(host.parts ?? []), ...extra] }
}

/** Fold strictly-contained buildings (> 50% area, outside courtyard holes) into their single deterministic shell owner. */
export function absorbContainedBuildings(
  buildings: readonly GeoBuilding[],
  options?: Pick<ImportOptions, 'storeyHeight'>,
): { buildings: GeoBuilding[]; absorbed: Set<number> } {
  const plan = shellAbsorptionPlan(buildings, options)
  const absorbed = new Set<number>()
  if (!plan.size) return { buildings: [...buildings], absorbed }
  const out = [...buildings]
  for (const [hostIdx, candIdxs] of plan) {
    out[hostIdx] = mergeAbsorbedBuilding(
      buildings[hostIdx]!,
      candIdxs.map((c) => buildings[c]!),
    )
    for (const c of candIdxs) absorbed.add(c)
  }
  return { buildings: out, absorbed }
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
  if (points.length < 4 || points.length > 200 || !hullOf(points).length) return undefined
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

function emitRoofParts(p: ShellPart, rotation: number, wallsOut: Part[], roofsOut: Part[]): void {
  const rise = p.to - p.eaves
  if (rise <= 0.05) return
  const roof = p.roof
  const type = roof?.type ?? 'hip'
  const shape = roof?.shape
  const { obb } = p
  const fill = p.area / Math.max(0.01, obb.width * obb.depth)
  const aspect = Math.max(obb.width, obb.depth) / Math.max(0.01, Math.min(obb.width, obb.depth))
  const convex = isConvexEnough(p.ring)
  const roundEnough = convex && fill >= 0.72 && aspect <= 1.8

  // 1. Curved & conical shapes only when the outline is convex, round and full enough.
  if (roundEnough && (shape === 'dome' || shape === 'onion' || shape === 'cone')) {
    const common = {
      size: [clampExtent(obb.width), clampExtent(obb.depth), clampExtent(rise)] as P3,
      at: [clampCoord(obb.center[0]), clampCoord(obb.center[1]), clampCoord(p.eaves)] as P3,
      rotate: roundCm(obb.angleDeg),
      surface: p.top,
    }
    roofsOut.push(
      shape === 'dome'
        ? { shape: 'sphere', half: true, ...common }
        : shape === 'onion'
          ? { shape: 'turned', profile: ONION_PROFILE, ...common }
          : { shape: 'cone', ...common },
    )
    return
  }
  if ((type === 'barrel' || shape === 'round') && convex && fill >= 0.72) {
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

  // Prepare simplified convex pieces so no concave notch is bridged by a 3D hull.
  const baseRing = p.ring.length > MAX_HULL_RING ? prepareLocalRing(p.ring, MAX_HULL_RING) : p.ring
  if (baseRing.length < 3) return
  const pieces = decomposeConvex(baseRing)
  const at3 = (q: P2, z: number): P3 => [clampCoord(q[0]), clampCoord(q[1]), clampCoord(z)]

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
    const [a0, a1] = [Math.min(...vals), Math.max(...vals)]
    const span = a1 - a0 || 1
    for (const poly of pieces) {
      const sub = poly.length > MAX_HULL_RING ? prepareLocalRing(poly, MAX_HULL_RING) : poly
      if (sub.length < 3) continue
      const hull = makeHullPart(
        [
          ...sub.map((q) => at3(q, p.eaves)),
          ...sub.map((q) => at3(q, p.eaves + Math.max(0.04, (rise * (a1 - alongOf(q))) / span))),
        ],
        p.top,
      )
      if (hull) roofsOut.push(hull)
    }
    return
  }

  // 3. Gable / gambrel roof: clip ridge to polygon boundary on convex outlines; split along ridge when non-convex.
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
      const hits: number[] = []
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!
        const b = poly[(i + 1) % poly.length]!
        const da = acrossOf(a) - w
        const db = acrossOf(b) - w
        if (Math.abs(da) <= 1e-6) hits.push(alongOf(a))
        if ((da < -1e-6 && db > 1e-6) || (da > 1e-6 && db < -1e-6)) {
          hits.push(alongOf(a) + ((alongOf(b) - alongOf(a)) * da) / (da - db))
        }
      }
      const [r0, r1] = hits.length ? [Math.min(...hits), Math.max(...hits)] : [a0, a1]
      const ridgePt = (k: number, z: number): P3 =>
        at3([mid[0] + long[0] * k + acrossDir[0] * w, mid[1] + long[1] * k + acrossDir[1] * w], z)
      const low = poly.map((q) => at3(q, p.eaves))
      const inset = Math.min(0.35, (r1 - r0) / 8)
      const lift = Math.min(0.15, rise * 0.2)
      const insideConvex = (pt: P2) => poly.every((u, k) => cross2(u, poly[(k + 1) % poly.length]!, pt) >= -1e-4)
      if (rise > 0.3 && r1 - r0 > 0.8 && inset > 0.05) {
        const gableWall = makeHullPart([...low, ridgePt(r0, p.to - lift), ridgePt(r1, p.to - lift)], p.wall)
        if (gableWall) wallsOut.push(gableWall)
        const pulled = poly.map((q) => {
          const al = alongOf(q)
          const shift = clamp(al, a0 + inset, a1 - inset) - al
          const cand: P2 = [q[0] + long[0] * shift, q[1] + long[1] * shift]
          return at3(insideConvex(cand) ? cand : q, p.eaves + lift)
        })
        const cover = makeHullPart([...pulled, ridgePt(r0 + inset, p.to), ridgePt(r1 - inset, p.to)], p.top)
        if (cover) roofsOut.push(cover)
        return
      }
      const ridgeTops = r1 - r0 > 0.1 ? [ridgePt(r0, p.to), ridgePt(r1, p.to)] : [ridgePt((r0 + r1) / 2, p.to)]
      const simple = makeHullPart([...low, ...ridgeTops], p.top)
      if (simple) roofsOut.push(simple)
      return
    }

    const ridgeOrigin: P2 = [mid[0] + acrossDir[0] * w, mid[1] + acrossDir[1] * w]
    const heightAt = (q: P2) => p.eaves + rise * Math.max(0, 1 - Math.abs(acrossOf(q) - w) / halfSpan)
    for (const poly of pieces) {
      for (const sign of [1, -1] as const) {
        const half = clipConvexHalfPlane(poly, ridgeOrigin, [acrossDir[0] * sign, acrossDir[1] * sign])
        if (half.length < 3 || Math.abs(polygonArea(half)) <= 0.08) continue
        const sub = half.length > MAX_HULL_RING ? prepareLocalRing(half, MAX_HULL_RING) : half
        if (sub.length < 3) continue
        const hull = makeHullPart(
          [...sub.map((q) => at3(q, p.eaves)), ...sub.map((q) => at3(q, Math.max(p.eaves + 0.03, heightAt(q))))],
          p.top,
        )
        if (hull) roofsOut.push(hull)
      }
    }
    return
  }

  // 4. Hip / pyramidal / mansard (and non-round fallback) over each convex piece.
  for (const poly of pieces) {
    const sub = poly.length > MAX_HULL_RING ? prepareLocalRing(poly, MAX_HULL_RING) : poly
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

/** Generate facade openings for a shell using `FacadeArchetype` and `repeat.to` (no cumulative slant drift). */
function emitShellOpenings(all: readonly ShellPart[], archetype: FacadeArchetype, budget: number): Part[] {
  if (archetype === 'garage' || budget <= 0) return []
  const isChurch = archetype === 'church'
  const minWallH = isChurch ? 5.0 : 2.8
  const minEdgeLen = isChurch ? 3.0 : 2.4

  const candidates: {
    part: ShellPart
    q: P2
    dir: P2
    out: P2
    len: number
    wallH: number
    rotDeg: number
    score: number
  }[] = []
  for (const p of all) {
    const wallH = p.eaves - p.from
    if (wallH < minWallH || p.area < 4) continue
    for (let i = 0; i < p.ring.length; i++) {
      const q = p.ring[i]!
      const r = p.ring[(i + 1) % p.ring.length]!
      const len = dist(q, r)
      if (len < minEdgeLen) continue
      const dir: P2 = [(r[0] - q[0]) / len, (r[1] - q[1]) / len]
      candidates.push({
        part: p,
        q,
        dir,
        out: [dir[1], -dir[0]],
        len,
        wallH,
        rotDeg: roundCm(Math.atan2(dir[1], dir[0]) * RAD),
        score: len * wallH,
      })
    }
  }
  if (!candidates.length) return []
  candidates.sort((a, b) => b.score - a.score)

  const glass: Part[] = []
  let expandedUsed = 0
  const windowSurface: Surface = '#2d3438'

  const isOccluded = (self: ShellPart, x: number, y: number, out: P2, z: number, tall: number): boolean => {
    const probe: P2 = [x + out[0] * 0.45, y + out[1] * 0.45]
    const zMid = z + tall * 0.5
    return all.some((o) => o !== self && o.from < z + tall && o.to > zMid && pointInPolygon(probe, o.ring))
  }

  for (const { part: p, q, dir, out, len, wallH, rotDeg } of candidates) {
    if (expandedUsed >= budget) break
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

    const vis: boolean[][] = []
    let visibleCount = 0
    for (let j = 0; j < rows; j++) {
      const rowVis: boolean[] = []
      const z = p.from + rowH * j + sillOff
      for (let k = 0; k < cols; k++) {
        const m = ((k + 0.5) / cols) * len
        const ok = !isOccluded(p, q[0] + dir[0] * m, q[1] + dir[1] * m, out, z, tall)
        rowVis.push(ok)
        if (ok) visibleCount++
      }
      vis.push(rowVis)
    }
    if (!visibleCount || expandedUsed + visibleCount > budget) continue

    const spotAt = (m: number, z: number): P3 => [
      clampCoord(q[0] + dir[0] * m),
      clampCoord(q[1] + dir[1] * m),
      clampCoord(z),
    ]
    const makeWindow = (at: P3, repeat?: Repeat | Repeat[]): Part => {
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

    if (visibleCount === rows * cols) {
      const z0 = p.from + sillOff
      const at = spotAt(0.5 * stepX, z0)
      const steps: Repeat[] = []
      if (cols > 1) steps.push({ count: cols, to: spotAt((cols - 0.5) * stepX, z0) })
      if (rows > 1) steps.push({ count: rows, to: [at[0], at[1], clampCoord(z0 + (rows - 1) * rowH)] })
      glass.push(makeWindow(at, steps.length === 2 ? steps : steps[0]))
      expandedUsed += visibleCount
      continue
    }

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
        const at = spotAt((start + 0.5) * stepX, z)
        const repeat: Repeat | undefined =
          count > 1 ? { count, to: spotAt((start + count - 0.5) * stepX, z) } : undefined
        glass.push(makeWindow(at, repeat))
        expandedUsed += count
      }
    }
  }
  return glass
}

function unionCoverage(baseRing: P2[], parts: readonly ShellPart[]): number {
  if (!parts.length) return 0
  const [w, s, e, n] = pointsBounds(baseRing)
  const steps = 16
  const dx = (e - w) / steps
  const dy = (n - s) / steps
  if (dx < 1e-4 || dy < 1e-4) return 0
  let inBase = 0
  let covered = 0
  for (let ix = 0; ix < steps; ix++) {
    const x = w + (ix + 0.5) * dx
    for (let iy = 0; iy < steps; iy++) {
      const pt: P2 = [x, s + (iy + 0.5) * dy]
      if (!pointInPolygon(pt, baseRing)) continue
      inBase++
      if (parts.some((p) => pointInPolygon(pt, p.ring))) covered++
    }
  }
  return inBase > 0 ? covered / inBase : 0
}

function overlapsInPlan(a: ShellPart, b: ShellPart): boolean {
  return (
    pointInPolygon(interiorSample(a.ring), b.ring) ||
    a.ring.some((pt) => pointInPolygon(pt, b.ring)) ||
    pointInPolygon(interiorSample(b.ring), a.ring)
  )
}

function ringsTouchOrOverlap(a: ShellPart, b: ShellPart, tol = 0.25): boolean {
  const [aw, as, ae, an] = pointsBounds(a.ring)
  const [bw, bs, be, bn] = pointsBounds(b.ring)
  if (ae + tol < bw || aw - tol > be || an + tol < bs || as - tol > bn) return false
  if (overlapsInPlan(a, b)) return true
  for (const pt of a.ring) {
    for (let i = 0; i < b.ring.length; i++) {
      if (dist(pt, closestOnSegment(pt, b.ring[i]!, b.ring[(i + 1) % b.ring.length]!)) <= tol) return true
    }
  }
  for (const pt of b.ring) {
    for (let i = 0; i < a.ring.length; i++) {
      if (dist(pt, closestOnSegment(pt, a.ring[i]!, a.ring[(i + 1) % a.ring.length]!)) <= tol) return true
    }
  }
  return false
}

/** Parts transitively held by the ground: standing on or leaning beside a supported part at its height. */
function supportedParts(all: readonly ShellPart[]): Set<ShellPart> {
  const supported = new Set<ShellPart>(all.filter((p) => p.from < 1.0))
  let changed = true
  while (changed) {
    changed = false
    for (const e of all) {
      if (supported.has(e)) continue
      for (const q of supported) {
        const under = q.from < e.from && q.to >= e.from - 0.5 && overlapsInPlan(e, q)
        const beside = q.from < e.to - 0.1 && q.to > e.from + 0.1 && ringsTouchOrOverlap(e, q)
        if (under || beside) {
          supported.add(e)
          changed = true
          break
        }
      }
    }
  }
  return supported
}

export interface BuildShellContext {
  index: number
  ways: readonly GeoWay[]
  options: ImportOptions
}

/** Convert a complex multi-part GeoBuilding into a validated roomless shell House. */
export function buildGeoShell(building: GeoBuilding, ctx: BuildShellContext): ImportedHouse | undefined {
  const { options, ways, index } = ctx
  const storeyH = clamp(options.storeyHeight ?? 3.0, 2.4, 4.5)
  const prep = prepareWorldParts(building, storeyH)
  if (!prep || prep.parentArea < 3 || !prep.parts.length) return undefined

  const defaultWall: Surface = building.wallSurface ?? options.wallSurface ?? 'plaster:#ece6da'
  const defaultRoof: Surface =
    building.roof?.surface ??
    building.roofSurface ??
    weightedRoofSurface(
      prep.parts.map((p) => ({ area: p.area, surface: p.part.roof?.surface ?? p.part.roofSurface })),
    ) ??
    options.roofSurface ??
    'rooftiles'

  const baseAngle = dominantAngle(prep.parentRing, building.roof?.ridgeAngle)
  const preRot = prep.parentRing.map((p) => rotatePoint(p, -baseAngle))
  const [pw, ps, pe, pn] = pointsBounds(preRot)
  const approxCenter = rotatePoint([(pw + pe) / 2, (ps + pn) / 2], baseAngle)
  const rotation = pickFrontRotation(approxCenter, [(pe - pw) / 2, (pn - ps) / 2], baseAngle, building.frontAngle, ways)

  const rotatedMain = prep.parentRing.map((p) => rotatePoint(p, -rotation))
  const allRotPts: P2[] = [...rotatedMain]
  for (const { ring } of prep.parts) {
    for (const p of ring) allRotPts.push(rotatePoint(p, -rotation))
  }
  const [rw, rs, re, rn] = pointsBounds(allRotPts)
  const localMid: P2 = [(rw + re) / 2, (rs + rn) / 2]
  const at = rotatePoint(localMid, rotation).map(roundCm) as P2

  const toLocal = (p: P2): P2 => {
    const r = rotatePoint(p, -rotation)
    return [clampCoord(r[0] - localMid[0]), clampCoord(r[1] - localMid[1])]
  }

  const all: ShellPart[] = []
  const pushPart = (
    worldRing: readonly P2[],
    from: number,
    to: number,
    part: Pick<GeoBuildingPart, 'floors' | 'roof' | 'wallSurface' | 'roofSurface'>,
  ) => {
    const ring = prepareLocalRing(worldRing.map(toLocal))
    if (ring.length < 3) return
    const partArea = Math.abs(polygonArea(ring))
    const obb = obbOfRing(ring)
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

  for (const p of prep.parts) pushPart(p.ring, p.from, p.to, p.part)
  if (!all.length) return undefined

  // Ensure the parent body is present when ground parts cover little of it, and support truly floating parts.
  const localParent = prepareLocalRing(prep.parentRing.map(toLocal))
  const groundParts = all.filter((p) => p.from < 1.0)
  const coverage = localParent.length >= 3 ? unionCoverage(localParent, groundParts) : 1
  let supported = supportedParts(all)
  const unsupported = all.filter((p) => !supported.has(p))
  const maxGroundTop = groundParts.length ? Math.max(...groundParts.map((p) => p.to)) : 0
  const maxAllTop = Math.max(...all.map((p) => p.to))

  if (coverage < 0.5 && unsupported.length && maxGroundTop < Math.min(...unsupported.map((p) => p.from))) {
    const baseH = roundCm(clamp(Math.max(Math.min(...unsupported.map((p) => p.from)), 1.5), 0.3, MAX_PART_COORD))
    pushPart(prep.parentRing, 0, baseH, { roof: { type: 'flat' } })
    supported = supportedParts(all)
  } else if (
    (coverage < 0.2 || (coverage < 0.5 && maxAllTop < (prep.parentTop ?? 0) * 0.75)) &&
    prep.parentTop !== undefined &&
    prep.parentTop > 0.3
  ) {
    pushPart(prep.parentRing, 0, roundCm(clamp(prep.parentTop, 0.3, MAX_PART_COORD)), {
      ...(building.roof ? { roof: building.roof } : { roof: { type: 'flat' } }),
    })
    supported = supportedParts(all)
  }
  for (const e of all) {
    if (supported.has(e)) continue
    let highest = 0
    for (const q of all) {
      if (q !== e && q.from < e.from && q.to > highest && overlapsInPlan(e, q)) highest = q.to
    }
    e.from = roundCm(highest)
  }

  // A heightless roof is flat up to any upper part standing on it (whatever that upper part's area share).
  for (const p of all) {
    if (!p.roof || p.roof.type === 'flat' || p.roof.eaves !== undefined) continue
    for (const o of all) {
      if (o === p || o.from <= p.eaves + 0.5 || o.from > p.to + 1.0 || !overlapsInPlan(o, p)) continue
      p.eaves = Math.abs(o.from - p.to) < 1.0 ? p.to : Math.max(p.eaves, Math.min(p.to, o.from))
    }
  }

  // Prioritize largest & tallest volumes when capping total structural parts below `fit.ts`'s MOST limit.
  const ordered = [...all].sort((a, b) => b.area * (b.to - b.from) - a.area * (a.to - a.from) || b.to - a.to)
  const walls: Part[] = []
  const roofs: Part[] = []
  const kept: ShellPart[] = []
  for (const p of ordered) {
    const pWalls: Part[] = []
    const pRoofs: Part[] = []
    if (p.eaves - p.from > 0.05) {
      pWalls.push({
        shape: 'outline',
        flat: true,
        outline: p.ring,
        at: [0, 0, clampCoord(p.from)],
        thick: clampExtent(p.eaves - p.from),
        surface: p.wall,
      })
    }
    emitRoofParts(p, rotation, pWalls, pRoofs)
    if (walls.length + roofs.length + pWalls.length + pRoofs.length > MAX_SHELL_STRUCTURAL) continue
    walls.push(...pWalls)
    roofs.push(...pRoofs)
    kept.push(p)
  }

  const structuralCount = walls.length + roofs.length
  const archetype = classifyBuildingUse(building.use)
  const glass =
    options.openings !== false
      ? emitShellOpenings(kept, archetype, Math.max(0, MAX_SHELL_WINDOW_BUDGET - structuralCount))
      : []

  const parts: Part[] = [...walls, ...roofs, ...glass]
  if (!parts.length) return undefined

  const [lw, ls, le, ln] = pointsBounds(kept.flatMap((p) => p.ring))
  const half: P2 = [
    roundCm(Math.max((re - rw) / 2, Math.abs(lw), Math.abs(le))),
    roundCm(Math.max((rn - rs) / 2, Math.abs(ls), Math.abs(ln))),
  ]
  if (half[0] < 1.0 || half[1] < 1.0 || half[0] > 195 || half[1] > 195) return undefined

  const pad = Math.max(1.5, Math.min(4, Math.max(half[0], half[1]) * 0.2))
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
      plot: [roundCm(-half[0] - pad), roundCm(-half[1] - pad), roundCm(half[0] + pad), roundCm(half[1] + pad)],
      zones: [],
    },
    materials: {},
    floors: [{ id: 'ground', name: 'Ground floor', height: 3, walls: [], rooms: [] }],
    roofs: [],
    objects: [{ id: 'shell', type: 'custom', name, position: [0, 0], rotation: 0, solid: false, parts }],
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
