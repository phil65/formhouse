/** Deterministic coordinate projection, polygon cleaning, clipping and surface mapping for geo importers. */
import type { P2, Rect, Roof, Surface } from '../house/schema.js'
import { CSS_COLORS, FINISHES, TEXTURES } from '../house/surface.js'
import type { GeoBbox, GeoLonLat, GeoOrigin, GeoRoofShape } from './types.js'

/** WGS84 equatorial radius in metres. */
const WGS84_A = 6_378_137
/** WGS84 flattening. */
const WGS84_F = 1 / 298.257223563
const WGS84_E2 = WGS84_F * (2 - WGS84_F)
const DEG = Math.PI / 180
const RAD = 180 / Math.PI

export const roundMm = (n: number): number => Math.round(n * 1000) / 1000 || 0
export const roundCm = (n: number): number => Math.round(n * 100) / 100 || 0

/** Deterministic Euclidean distance without Math.hypot (consistent across JS engines). */
export function dist(a: P2, b: P2): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  return Math.sqrt(dx * dx + dy * dy)
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Normalize an angle in degrees to (-180, 180]. */
export function normalizeAngle(deg: number): number {
  let a = ((deg % 360) + 360) % 360
  if (a > 180) a -= 360
  return roundCm(a)
}

/** Metres per degree of longitude and latitude on the WGS84 ellipsoid at `lat`. */
export function metresPerDegree(lat: number): [number, number] {
  const phi = lat * DEG
  const sin = Math.sin(phi)
  const cos = Math.cos(phi)
  const denom = Math.sqrt(1 - WGS84_E2 * sin * sin)
  const n = WGS84_A / denom
  const m = (WGS84_A * (1 - WGS84_E2)) / (denom * denom * denom)
  return [n * cos * DEG, m * DEG]
}

/** A longitude written so that it is less than half the world away from `around`, also when that is beyond 180. */
export const lonNear = (lon: number, around: number): number => lon - 360 * Math.round((lon - around) / 360)

/** Project WGS84 [lon, lat] to local tangent-plane metres [east, north] relative to `origin`. */
export function wgs84ToLocal(point: GeoLonLat, origin: Pick<GeoOrigin, 'lon' | 'lat'>): P2 {
  const [mx, my] = metresPerDegree(origin.lat)
  return [roundMm((lonNear(point[0], origin.lon) - origin.lon) * mx), roundMm((point[1] - origin.lat) * my)]
}

/** Project local metres [east, north] back to WGS84 [lon, lat]. */
export function localToWgs84(point: P2, origin: Pick<GeoOrigin, 'lon' | 'lat'>): GeoLonLat {
  const [mx, my] = metresPerDegree(origin.lat)
  return [origin.lon + point[0] / mx, origin.lat + point[1] / my]
}

/** Center of a WGS84 bounding box [west, south, east, north]. */
export function bboxCenter([west, south, east, north]: GeoBbox): GeoLonLat {
  // East is less than west where it crosses the date line.
  const lon = west > east ? lonNear((west + east + 360) / 2, 0) : (west + east) / 2
  return [lon, (south + north) / 2]
}

/** The box as map servers take it, from -180 to 180: two of them when it crosses the date line. */
export function boxesOf(bbox: GeoBbox): GeoBbox[] {
  const [west, south, east, north] = bbox
  if (west >= -180 && east <= 180 && west <= east) return [bbox]
  if (east - west >= 360) return [[-180, south, 180, north]]
  const [from, to] = [lonNear(west, 0), lonNear(east, 0)]
  if (from <= to) return [[from, south, to, north]]
  return [
    [from, south, 180, north],
    [-180, south, to, north],
  ]
}

/** Build a WGS84 bounding box of `sizeMetres` x `sizeMetres` around `[lon, lat]`. */
export function bboxFromCenter(center: GeoLonLat, sizeMetres: number): GeoBbox {
  const [mx, my] = metresPerDegree(center[1])
  const halfLon = sizeMetres / 2 / mx
  const halfLat = sizeMetres / 2 / my
  return [center[0] - halfLon, center[1] - halfLat, center[0] + halfLon, center[1] + halfLat]
}

/**
 * Convert UTM (ETRS89 / WGS84, e.g. EPSG:25832 zone 32 or EPSG:25833 zone 33) [easting, northing]
 * to WGS84 [lon, lat] in degrees. Pure series expansion accurate to < 1 mm across Germany.
 */
export function utmToWgs84(easting: number, northing: number, zone: number, southern = false): GeoLonLat {
  const k0 = 0.9996
  const e1 = (1 - Math.sqrt(1 - WGS84_E2)) / (1 + Math.sqrt(1 - WGS84_E2))
  const ep2 = WGS84_E2 / (1 - WGS84_E2)
  const x = easting - 500_000
  const y = southern ? northing - 10_000_000 : northing
  const m = y / k0
  const e4 = WGS84_E2 * WGS84_E2
  const e6 = e4 * WGS84_E2
  const mu = m / (WGS84_A * (1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256))
  const e12 = e1 * e1
  const e13 = e12 * e1
  const e14 = e12 * e12
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e13) / 32) * Math.sin(2 * mu) +
    ((21 * e12) / 16 - (55 * e14) / 32) * Math.sin(4 * mu) +
    ((151 * e13) / 96) * Math.sin(6 * mu) +
    ((1097 * e14) / 512) * Math.sin(8 * mu)

  const sin1 = Math.sin(phi1)
  const cos1 = Math.cos(phi1)
  const tan1 = Math.tan(phi1)
  const n1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sin1 * sin1)
  const t1 = tan1 * tan1
  const c1 = ep2 * cos1 * cos1
  const r1 = (WGS84_A * (1 - WGS84_E2)) / Math.sqrt((1 - WGS84_E2 * sin1 * sin1) ** 3)
  const d = x / (n1 * k0)
  const d2 = d * d
  const d3 = d2 * d
  const d4 = d2 * d2
  const d5 = d4 * d
  const d6 = d4 * d2

  const lat =
    phi1 -
    ((n1 * tan1) / r1) *
      (d2 / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d6) / 720)
  const lon0 = ((zone - 1) * 6 - 180 + 3) * DEG
  const lon =
    lon0 +
    (d - ((1 + 2 * t1 + c1) * d3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d5) / 120) /
      cos1
  return [lon * RAD, lat * RAD]
}

/** Convert WGS84 [lon, lat] to UTM [easting, northing, zone]. */
export function wgs84ToUtm(point: GeoLonLat, forcedZone?: number): { easting: number; northing: number; zone: number } {
  const [lonDeg, latDeg] = point
  const zone = forcedZone ?? Math.floor((lonDeg + 180) / 6) + 1
  const k0 = 0.9996
  const ep2 = WGS84_E2 / (1 - WGS84_E2)
  const phi = latDeg * DEG
  const lam = lonDeg * DEG
  const lam0 = ((zone - 1) * 6 - 180 + 3) * DEG
  const sin = Math.sin(phi)
  const cos = Math.cos(phi)
  const tan = Math.tan(phi)
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sin * sin)
  const t = tan * tan
  const c = ep2 * cos * cos
  const a = cos * (lam - lam0)
  const e4 = WGS84_E2 * WGS84_E2
  const e6 = e4 * WGS84_E2
  const m =
    WGS84_A *
    ((1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * WGS84_E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  const a2 = a * a
  const a3 = a2 * a
  const a4 = a2 * a2
  const a5 = a4 * a
  const a6 = a4 * a2
  const easting =
    500_000 + k0 * n * (a + ((1 - t + c) * a3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * ep2) * a5) / 120)
  let northing =
    k0 *
    (m +
      n *
        tan *
        (a2 / 2 + ((5 - t + 9 * c + 4 * c * c) * a4) / 24 + ((61 - 58 * t + t * t + 600 * c - 330 * ep2) * a6) / 720))
  if (latDeg < 0) northing += 10_000_000
  return { easting, northing, zone }
}

/** Project UTM [easting, northing] directly to local metres relative to a UTM origin [originEasting, originNorthing]. */
export function utmToLocal(easting: number, northing: number, originUtm: P2): P2 {
  return [roundMm(easting - originUtm[0]), roundMm(northing - originUtm[1])]
}

/** Signed area of a 2D polygon; positive for counter-clockwise, negative for clockwise. */
export function polygonArea(points: readonly P2[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    sum += a[0] * b[1] - b[0] * a[1]
  }
  return sum / 2
}

/** Ensure polygon ring is counter-clockwise and open (without repeating the first point at the end). */
export function ensureCcw(points: readonly P2[]): P2[] {
  const open = stripClosingPoint(points)
  return polygonArea(open) < 0 ? [...open].reverse() : [...open]
}

export function stripClosingPoint(points: readonly P2[], eps = 0.005): P2[] {
  if (points.length < 2) return [...points]
  const out = [...points]
  while (out.length > 1 && dist(out[0]!, out.at(-1)!) <= eps) out.pop()
  return out
}

/** Remove duplicate vertices, near-collinear vertices, and ensure CCW winding. */
export function cleanPolygon(points: readonly P2[], minEdge = 0.12, collinearTol = 0.03): P2[] {
  let ring = stripClosingPoint(points).map(([x, y]): P2 => [roundMm(x), roundMm(y)])
  // Remove consecutive near-duplicates.
  ring = ring.filter((p, i) => i === 0 || dist(p, ring[i - 1]!) >= minEdge)
  while (ring.length > 2 && dist(ring[0]!, ring.at(-1)!) < minEdge) ring.pop()
  if (ring.length < 3) return []

  // Drop near-collinear vertices so walls aren't split into tiny jagged segments.
  let changed = true
  let guard = 0
  while (changed && ring.length > 3 && guard++ < 8) {
    changed = false
    const next: P2[] = []
    for (let i = 0; i < ring.length; i++) {
      const prev = ring[(i - 1 + ring.length) % ring.length]!
      const curr = ring[i]!
      const after = ring[(i + 1) % ring.length]!
      const ab = dist(prev, after)
      if (ab < 1e-6) {
        changed = true
        continue
      }
      const cross = Math.abs((curr[0] - prev[0]) * (after[1] - prev[1]) - (curr[1] - prev[1]) * (after[0] - prev[0]))
      if (cross / ab <= collinearTol) {
        changed = true
        continue
      }
      next.push(curr)
    }
    ring = next
  }
  if (ring.length < 3 || Math.abs(polygonArea(ring)) < 0.2) return []
  return ensureCcw(ring)
}

/** True when a 2D polygon has at least 3 non-degenerate edges, area > 0.1 m², and no self-crossing edges. */
export function isSimplePolygon(outline: readonly P2[]): boolean {
  const n = outline.length
  if (n < 3 || Math.abs(polygonArea(outline)) <= 0.1) return false
  const cross = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const touches = (a: P2, b: P2, p: P2, q: P2): boolean => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]]
    const denom = dx * ey - dy * ex
    if (Math.abs(denom) < 1e-12) return false
    const t = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / denom
    const u = ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / denom
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 && Math.abs(cross(a, b, p)) + Math.abs(cross(a, b, q)) > 1e-12
  }
  for (let i = 0; i < n; i++) {
    const a = outline[i]!
    const b = outline[(i + 1) % n]!
    if (dist(a, b) <= 0.01) return false
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      if (touches(a, b, outline[j]!, outline[(j + 1) % n]!)) return false
    }
  }
  return true
}

/** Axis-aligned bounding box [west, south, east, north] of 2D points. */
export function pointsBounds(points: readonly P2[]): Rect {
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  for (const [x, y] of points) {
    if (x < w) w = x
    if (x > e) e = x
    if (y < s) s = y
    if (y > n) n = y
  }
  return [roundMm(w), roundMm(s), roundMm(e), roundMm(n)]
}

/** Sutherland-Hodgman polygon clip against axis-aligned rectangle [w, s, e, n]. */
export function clipPolygon(ring: readonly P2[], rect: Rect): P2[] {
  const [w, s, e, n] = rect
  type Edge = { inside: (p: P2) => boolean; intersect: (a: P2, b: P2) => P2 }
  const edges: Edge[] = [
    {
      inside: (p) => p[0] >= w,
      intersect: (a, b) => [w, a[1] + ((b[1] - a[1]) * (w - a[0])) / (b[0] - a[0])],
    },
    {
      inside: (p) => p[0] <= e,
      intersect: (a, b) => [e, a[1] + ((b[1] - a[1]) * (e - a[0])) / (b[0] - a[0])],
    },
    {
      inside: (p) => p[1] >= s,
      intersect: (a, b) => [a[0] + ((b[0] - a[0]) * (s - a[1])) / (b[1] - a[1]), s],
    },
    {
      inside: (p) => p[1] <= n,
      intersect: (a, b) => [a[0] + ((b[0] - a[0]) * (n - a[1])) / (b[1] - a[1]), n],
    },
  ]
  let out: P2[] = [...ring]
  for (const edge of edges) {
    if (!out.length) return []
    const input = out
    out = []
    for (let i = 0; i < input.length; i++) {
      const prev = input[(i - 1 + input.length) % input.length]!
      const curr = input[i]!
      const prevIn = edge.inside(prev)
      const currIn = edge.inside(curr)
      if (currIn) {
        if (!prevIn) out.push(edge.intersect(prev, curr))
        out.push(curr)
      } else if (prevIn) {
        out.push(edge.intersect(prev, curr))
      }
    }
  }
  return cleanPolygon(out, 0.05, 0.01)
}

/** Liang-Barsky clip of a single segment to rect [w, s, e, n]. */
function clipSegment(a: P2, b: P2, [w, s, e, n]: Rect): [P2, P2, number, number] | undefined {
  let t0 = 0
  let t1 = 1
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const checks: [number, number][] = [
    [-dx, a[0] - w],
    [dx, e - a[0]],
    [-dy, a[1] - s],
    [dy, n - a[1]],
  ]
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return undefined
    } else {
      const r = q / p
      if (p < 0) {
        if (r > t1) return undefined
        if (r > t0) t0 = r
      } else {
        if (r < t0) return undefined
        if (r < t1) t1 = r
      }
    }
  }
  const p0: P2 = [roundMm(a[0] + t0 * dx), roundMm(a[1] + t0 * dy)]
  const p1: P2 = [roundMm(a[0] + t1 * dx), roundMm(a[1] + t1 * dy)]
  return [p0, p1, t0, t1]
}

/** Clip a polyline (and optional per-vertex levels) to an axis-aligned rectangle; may return multiple runs. */
export function clipPolyline(
  line: readonly P2[],
  rect: Rect,
  levels?: readonly number[],
): { line: P2[]; levels?: number[] }[] {
  const runs: { line: P2[]; levels?: number[] }[] = []
  let cur: P2[] = []
  let curZ: number[] = []
  const flush = () => {
    if (cur.length >= 2) runs.push(levels ? { line: cur, levels: curZ } : { line: cur })
    cur = []
    curZ = []
  }
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!
    const b = line[i]!
    const clipped = clipSegment(a, b, rect)
    if (!clipped) {
      flush()
      continue
    }
    const [p0, p1, t0, t1] = clipped
    const z0 = levels ? roundCm(levels[i - 1]! + t0 * (levels[i]! - levels[i - 1]!)) : 0
    const z1 = levels ? roundCm(levels[i - 1]! + t1 * (levels[i]! - levels[i - 1]!)) : 0
    if (dist(p0, p1) < 0.01) continue
    if (!cur.length || dist(cur.at(-1)!, p0) > 0.01) {
      flush()
      cur.push(p0)
      if (levels) curZ.push(z0)
    }
    cur.push(p1)
    if (levels) curZ.push(z1)
  }
  flush()
  return runs
}

/** Simplify a polyline using Ramer-Douglas-Peucker while preserving endpoints and optional levels. */
export function simplifyPolyline(
  line: readonly P2[],
  tolerance = 0.25,
  levels?: readonly number[],
  zTolerance?: number,
): { line: P2[]; levels?: number[] } {
  if (line.length <= 2) return levels ? { line: [...line], levels: [...levels] } : { line: [...line] }
  const keep = new Uint8Array(line.length)
  keep[0] = 1
  keep[line.length - 1] = 1
  const stack: [number, number][] = [[0, line.length - 1]]
  const checkZ = Boolean(levels && levels.length === line.length && zTolerance !== undefined && zTolerance > 0)
  while (stack.length) {
    const [start, end] = stack.pop()!
    const a = line[start]!
    const b = line[end]!
    const ab = dist(a, b)
    const ab2 = ab * ab
    let bestScore = -1
    let bestIdx = -1
    for (let i = start + 1; i < end; i++) {
      const p = line[i]!
      const dXY = ab < 1e-6 ? dist(a, p) : Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / ab
      let score = tolerance > 0 ? dXY / tolerance : dXY > 0 ? Infinity : 0
      if (checkZ) {
        const t =
          ab2 < 1e-12
            ? (i - start) / (end - start)
            : clamp(((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / ab2, 0, 1)
        const zInterp = levels![start]! + t * (levels![end]! - levels![start]!)
        const dZ = Math.abs(levels![i]! - zInterp)
        score = Math.max(score, dZ / zTolerance!)
      }
      if (score > bestScore) {
        bestScore = score
        bestIdx = i
      }
    }
    if (bestScore > 1 && bestIdx !== -1) {
      keep[bestIdx] = 1
      stack.push([start, bestIdx], [bestIdx, end])
    }
  }
  const out: P2[] = []
  const outZ: number[] = []
  for (let i = 0; i < line.length; i++) {
    if (!keep[i]) continue
    out.push(line[i]!)
    if (levels) outZ.push(levels[i]!)
  }
  return levels ? { line: out, levels: outZ } : { line: out }
}

/** Convert an arbitrary text label into a valid formhouse lowercase hyphenated id (max 50 chars). */
export function slugId(raw: string, fallback = 'item'): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/ä/gi, 'ae')
    .replace(/ö/gi, 'oe')
    .replace(/ü/gi, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '')
  return cleaned || fallback
}

const MATERIAL_MAP: Record<string, string> = {
  brick: 'brick',
  bricks: 'brick',
  plaster: 'plaster',
  stucco: 'plaster',
  render: 'plaster',
  concrete: 'concrete',
  cement: 'concrete',
  cement_block: 'concrete',
  stone: 'stone',
  limestone: 'stone',
  sandstone: 'stone',
  granite: 'stone',
  wood: 'wood',
  timber: 'wood',
  timber_framing: 'plaster',
  glass: 'glass',
  mirror: 'glass',
  metal: 'metal',
  steel: 'metal',
  copper: 'metal',
  zinc: 'metal',
  slate: 'slate',
  roof_tiles: 'terracotta',
  tiles: 'terracotta',
  tile: 'terracotta',
  clay: 'terracotta',
  terracotta: 'terracotta',
  tar_paper: 'asphalt',
  asphalt: 'asphalt',
  bitumen: 'asphalt',
  gravel: 'gravel',
  thatch: 'wood',
  grass: 'grass',
}

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

/** Normalize a source material and/or color tag into a valid formhouse Surface string. */
export function normalizeSurface(material?: string, color?: string, fallback: Surface = 'plaster'): Surface {
  const cleanColor = normalizeColor(color)
  const cleanMat = material
    ? MATERIAL_MAP[
        material
          .trim()
          .toLowerCase()
          .replace(/[\s-]+/g, '_')
      ]
    : undefined
  if (cleanMat && cleanColor) return `${cleanMat}:${cleanColor}`
  if (cleanMat) return cleanMat
  if (cleanColor) {
    const base = fallback.split(':')[0] ?? 'plaster'
    return Object.hasOwn(TEXTURES, base) || Object.hasOwn(FINISHES, base) ? `${base}:${cleanColor}` : cleanColor
  }
  return fallback
}

function normalizeColor(raw?: string): string | undefined {
  if (!raw) return undefined
  const s = raw.trim().toLowerCase()
  if (HEX_COLOR.test(s)) return s
  if (/^[0-9a-f]{6}$/i.test(s)) return `#${s}`
  const compact = s.replace(/[\s_-]+/g, '')
  if (CSS_COLORS.has(compact)) return compact
  const aliases: Record<string, string> = {
    grey: 'gray',
    lightgrey: '#d3d3d3',
    darkgrey: '#555555',
    darkred: '#8b2500',
    darkbrown: '#5c4033',
    lightbrown: '#b58863',
    lightyellow: '#f2e6b6',
    cream: '#f5eedc',
    ochre: '#cc9944',
    terracotta: '#b85a3a',
    anthracite: '#383e42',
    charcoal: '#36454f',
  }
  return aliases[compact]
}

/** Map OSM / Overture / CityGML roof shape strings to a formhouse Roof['type']. */
export function mapRoofType(raw?: string): Roof['type'] | undefined {
  if (!raw) return undefined
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
  switch (key) {
    case 'flat':
    case 'flachdach':
      return 'flat'
    case 'gabled':
    case 'gable':
    case 'satteldach':
    case 'saltbox':
    case 'double_saltbox':
    case 'sawtooth':
    case 'cross_gabled':
      return 'gable'
    case 'hipped':
    case 'hip':
    case 'half_hipped':
    case 'side_hipped':
    case 'pyramidal':
    case 'walmdach':
    case 'krueppelwalmdach':
    case 'zeltdach':
    case 'kegeldach':
      return 'hip'
    case 'skillion':
    case 'shed':
    case 'lean_to':
    case 'mono_pitched':
    case 'pultdach':
      return 'shed'
    case 'mansard':
    case 'mansarddach':
    case 'mansardendach':
      return 'mansard'
    case 'gambrel':
    case 'gambrel_roof':
      return 'gambrel'
    case 'round':
    case 'barrel':
    case 'dome':
    case 'onion':
    case 'spherical':
    case 'tonnendach':
    case 'kuppeldach':
      return 'barrel'
    default:
      return undefined
  }
}

/** Preserve finer source roof shapes (dome, onion, cone, pyramidal, round) for shell builders. */
export function mapRoofShape(raw?: string): GeoRoofShape | undefined {
  if (!raw) return undefined
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
  switch (key) {
    case 'pyramidal':
    case 'zeltdach':
      return 'pyramidal'
    case 'dome':
    case 'spherical':
    case 'kuppeldach':
      return 'dome'
    case 'onion':
      return 'onion'
    case 'cone':
    case 'conical':
    case 'kegeldach':
      return 'cone'
    case 'round':
    case 'barrel':
    case 'tonnendach':
      return 'round'
    default:
      return undefined
  }
}
