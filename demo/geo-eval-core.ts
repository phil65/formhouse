/** Shared benchmark corpus, metrics computation, and history diffing for `demo/geo-eval.ts` and `scripts/geo-eval.ts`. */
import { buildGeoScenery, type GeoImportResult, type GeoLonLat, type GeoScene } from '../src/geo/index.js'
import { checkHouse } from '../src/index.js'
import type { P2 } from '../src/house/schema.js'
import { checkScenery, growScenery, type Drawn, type Grown } from '../src/scenery/index.js'

export interface EvalPlace {
  id: string
  name: string
  tag: string
  coords: GeoLonLat
  size: number
}

export interface EvalMetrics {
  sourceBuildingsInBounds: number
  placedBuildings: number
  /** Present since the change to free plots. Earlier milestones counted centres. */
  eligibleBuildings?: number
  missingBuildings?: { sourceId: string; reason: string }[]
  buildingAreaRecallPct: number
  sourceDrivableLenM: number
  importedDrivableLenM: number
  streetRecallPct: number
  sourceOpenAreaM2: number
  placedOpenAreaM2: number
  openRecallPct: number
  sourceRailLenM: number
  placedRailLenM: number
  railRecallPct: number | null
  sourcePoisInBounds: number
  placedThings: number
  sourceTreesInBounds: number
  placedTrees: number
  sceneryErrors: number
  sceneryWarnings: number
  houseErrors: number
  houseWarnings: number
  growProblems: number
  elapsedMs: number
}

export interface EvalMilestone {
  id: string
  commit: string
  date: string
  note: string
  places: Record<string, EvalMetrics>
}

export interface EvalHistory {
  version: 1
  milestones: EvalMilestone[]
}

export interface MetricDelta {
  buildingAreaRecallPct: number
  streetRecallPct: number
  openRecallPct: number
  railRecallPct: number | null
  placedBuildings: number
  placedThings: number
  placedTrees: number
  totalErrors: number
  hasRegression: boolean
}

export const EVAL_PLACES: readonly EvalPlace[] = [
  {
    id: 'cologne-suedstadt',
    name: 'Chlodwigplatz, Köln-Südstadt',
    tag: 'Residential · KVB transit',
    coords: [6.9598, 50.9212],
    size: 340,
  },
  {
    id: 'cologne-deutz',
    name: 'Köln Messe/Deutz',
    tag: 'Rail hub · Trams · Trees',
    coords: [6.975, 50.9408],
    size: 340,
  },
  {
    id: 'cologne-volksgarten',
    name: 'Volksgarten, Köln',
    tag: 'City park · Pond · Paths',
    coords: [6.953, 50.9222],
    size: 340,
  },
  {
    id: 'cologne-dom',
    name: 'Kölner Dom & Plaza',
    tag: 'Cathedral · Multi-part · Transit',
    coords: [6.9583, 50.9413],
    size: 300,
  },
  {
    id: 'rothenburg',
    name: 'Rothenburg ob der Tauber',
    tag: 'Medieval old town',
    coords: [10.1789, 49.3769],
    size: 300,
  },
  {
    id: 'munich-park',
    name: 'Englischer Garten, München',
    tag: 'Large park · Paths · Trees',
    coords: [11.5921, 48.1525],
    size: 340,
  },
  {
    id: 'munich-suburb',
    name: 'München-Bogenhausen',
    tag: 'Suburban · Cul-de-sacs',
    coords: [11.6175, 48.1518],
    size: 340,
  },
  {
    id: 'hamburg-speicher',
    name: 'Hamburg Speicherstadt',
    tag: 'Historic canals · Bridges',
    coords: [9.9922, 53.5438],
    size: 340,
  },
  {
    id: 'tuebingen',
    name: 'Tübingen Altstadt',
    tag: 'Hilltop · Narrow lanes',
    coords: [9.0534, 48.52],
    size: 300,
  },
  {
    id: 'amsterdam',
    name: 'Amsterdam Jordaan',
    tag: 'Canals · Row houses',
    coords: [4.8812, 52.3745],
    size: 300,
  },
  {
    id: 'barcelona',
    name: 'Barcelona Eixample',
    tag: 'Chamfered superblocks',
    coords: [2.1649, 41.3917],
    size: 300,
  },
  {
    id: 'san-francisco',
    name: 'San Francisco Russian Hill',
    tag: 'Steep grid · Stairs',
    coords: [-122.4187, 37.802],
    size: 300,
  },
  {
    id: 'manhattan-soho',
    name: 'Manhattan SoHo',
    tag: 'Dense grid · Commercial',
    coords: [-74.0005, 40.7233],
    size: 300,
  },
  {
    id: 'tokyo-yanaka',
    name: 'Tokyo Yanaka',
    tag: 'Fine-grain lanes · Shrines',
    coords: [139.766, 35.727],
    size: 300,
  },
  {
    id: 'hallstatt',
    name: 'Hallstatt, Austria',
    tag: 'Alpine lake · Slope',
    coords: [13.6493, 47.5622],
    size: 300,
  },
  {
    id: 'venice',
    name: 'Venice San Polo',
    tag: 'Car-free alleys · Canals',
    coords: [12.3308, 45.4375],
    size: 280,
  },
]

export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
] as const

export function polylineLength(line: readonly P2[]): number {
  let total = 0
  for (let i = 1; i < line.length; i++) {
    const dx = line[i]![0] - line[i - 1]![0]
    const dy = line[i]![1] - line[i - 1]![1]
    total += Math.sqrt(dx * dx + dy * dy)
  }
  return total
}

export function insideHalf(p: P2, half: number): boolean {
  return Math.abs(p[0]) <= half && Math.abs(p[1]) <= half
}

export function clipLengthToSquare(line: readonly P2[], half: number): number {
  let total = 0
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!
    const b = line[i]!
    const mid: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    if (insideHalf(a, half) || insideHalf(b, half) || insideHalf(mid, half)) {
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      total += Math.sqrt(dx * dx + dy * dy)
    }
  }
  return total
}

export function polygonArea(ring: readonly P2[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    sum += a[0] * b[1] - b[0] * a[1]
  }
  return sum / 2
}

export function ringCentroid(ring: readonly P2[]): P2 {
  if (!ring.length) return [0, 0]
  let sx = 0
  let sy = 0
  for (const p of ring) {
    sx += p[0]
    sy += p[1]
  }
  return [sx / ring.length, sy / ring.length]
}

export function computeMetrics(
  place: EvalPlace,
  scene: GeoScene,
  result: GeoImportResult,
  grown: Grown | undefined,
  sceneryProblems: ReturnType<typeof checkScenery>,
  growProblemCount: number,
  elapsedMs: number,
): EvalMetrics {
  const half = place.size / 2
  const layout = result.scenery.layout as Drawn

  const inBoundsBldgs = scene.buildings.filter((_, i) => result.buildings[i]!.touches)
  const sourceBldgArea = inBoundsBldgs.reduce((s, b) => s + Math.abs(polygonArea(b.footprint)), 0)
  const standing = new Set(grown?.houses.filter((h) => h.inPlot && !h.plain).map((h) => h.id))
  const placedSourceIds = new Set(
    result.buildings.flatMap((b) => {
      const id = b.status === 'absorbed' ? b.hostId : b.id
      return b.touches && b.status !== 'unplaced' && standing.has(id) ? [b.sourceId] : []
    }),
  )
  const outcomes = new Map(result.buildings.map((b) => [b.id, b]))
  const missingBuildings: { sourceId: string; reason: string }[] = []
  let eligibleBuildings = 0
  for (const b of result.buildings) {
    if (!b.touches) continue
    const host = b.status === 'absorbed' ? outcomes.get(b.hostId) : b
    const reason = host?.status === 'unplaced' ? host.reason : undefined
    if (reason !== 'could not be built' && reason !== 'beyond the edge' && reason !== 'no ground') eligibleBuildings++
    if (!placedSourceIds.has(b.sourceId)) {
      const detail = host?.status === 'unplaced' ? host.detail : undefined
      missingBuildings.push({
        sourceId: b.sourceId,
        reason: detail ? `${reason} (${detail})` : (reason ?? 'did not grow as itself'),
      })
    }
  }
  const placedBldgArea = inBoundsBldgs
    .filter((b) => placedSourceIds.has(b.id))
    .reduce((s, b) => s + Math.abs(polygonArea(b.footprint)), 0)

  const isDrivable = (k?: string) => k !== 'footpath' && k !== 'stairs'
  const sourceDrivableLenM = scene.ways
    .filter((w) => isDrivable(w.is))
    .reduce((s, w) => s + clipLengthToSquare(w.line, half), 0)
  const importedDrivableLenM = (layout.ways ?? [])
    .filter((w) => isDrivable(w.is))
    .reduce((s, w) => s + polylineLength(w.line), 0)

  const inBoundsOpen = scene.open.filter((o) => o.outline.length >= 3 && insideHalf(ringCentroid(o.outline), half))
  const sourceOpenAreaM2 = inBoundsOpen.reduce((s, o) => s + Math.abs(polygonArea(o.outline)), 0)
  const placedOpenAreaM2 = (layout.open ?? [])
    .filter((o) => o.id !== 'square' || Math.abs(polygonArea(o.outline)) > 160)
    .reduce((s, o) => s + Math.abs(polygonArea(o.outline)), 0)

  const sourceRailLenM = (scene.railways ?? []).reduce((s, r) => s + clipLengthToSquare(r.line, half), 0)
  const placedRailLenM = (layout.rails ?? []).reduce((s, r) => s + polylineLength(r.line), 0)

  const sourcePoisInBounds = (scene.pois ?? []).filter((p) => insideHalf(p.at, half)).length
  const sourceTreesInBounds = (scene.treePoints ?? []).filter((t) => insideHalf(t.at, half)).length

  let houseErrors = 0
  let houseWarnings = 0
  for (const h of result.houses) {
    if (!h.plot) continue
    for (const p of checkHouse(h.house)) {
      if (p.severity === 'error') houseErrors++
      else houseWarnings++
    }
  }

  const pct = (num: number, den: number) => (den > 1 ? Math.min(100, Math.round((num / den) * 100)) : 100)
  return {
    sourceBuildingsInBounds: inBoundsBldgs.length,
    placedBuildings: placedSourceIds.size,
    eligibleBuildings,
    missingBuildings,
    buildingAreaRecallPct: pct(placedBldgArea, sourceBldgArea),
    sourceDrivableLenM: Math.round(sourceDrivableLenM),
    importedDrivableLenM: Math.round(importedDrivableLenM),
    streetRecallPct: pct(importedDrivableLenM, sourceDrivableLenM),
    sourceOpenAreaM2: Math.round(sourceOpenAreaM2),
    placedOpenAreaM2: Math.round(placedOpenAreaM2),
    openRecallPct: pct(placedOpenAreaM2, sourceOpenAreaM2),
    sourceRailLenM: Math.round(sourceRailLenM),
    placedRailLenM: Math.round(placedRailLenM),
    railRecallPct: sourceRailLenM > 5 ? pct(placedRailLenM, sourceRailLenM) : null,
    sourcePoisInBounds,
    placedThings: result.stats.placedThings,
    sourceTreesInBounds,
    placedTrees: result.stats.placedTrees,
    sceneryErrors: sceneryProblems.filter((p) => p.severity === 'error').length,
    sceneryWarnings: sceneryProblems.filter((p) => p.severity !== 'error').length,
    houseErrors,
    houseWarnings,
    growProblems: grown ? growProblemCount : growProblemCount + 1,
    elapsedMs: Math.round(elapsedMs),
  }
}

export async function evaluateScene(
  place: EvalPlace,
  scene: GeoScene,
  signal?: AbortSignal,
  t0 = performance.now(),
  slope = false,
): Promise<{
  result: GeoImportResult
  grown: Grown | undefined
  metrics: EvalMetrics
  diagnostics: string[]
}> {
  const result = buildGeoScenery(scene, {
    size: place.size,
    ...(slope && { elevationAt: (x: number, y: number) => 15 + 0.04 * x + 0.02 * y }),
  })
  const scProblems = checkScenery(result.scenery)
  const { grown, problems: growProblems } = await growScenery(result.scenery, {
    ...(signal ? { signal } : {}),
    timeout: 60_000,
  })
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const elapsedMs = performance.now() - t0
  const metrics = computeMetrics(
    place,
    scene,
    result,
    grown,
    scProblems,
    growProblems.filter((p) => p.severity === 'error').length,
    elapsedMs,
  )
  const diagnostics = [
    ...(metrics.missingBuildings ?? []).map((b) => `${b.sourceId}: ${b.reason}`),
    ...result.warnings,
    ...scProblems.map((p) => `checkScenery (${p.severity}): ${p.message}`),
    ...growProblems.map((p) => `growScenery: ${p.message}`),
  ]
  return { result, grown, metrics, diagnostics }
}

export function totalErrorsOf(m: EvalMetrics): number {
  return m.sceneryErrors + m.houseErrors + m.growProblems
}

export function diffMetrics(current: EvalMetrics, baseline: EvalMetrics): MetricDelta {
  const buildingAreaRecallPct = current.buildingAreaRecallPct - baseline.buildingAreaRecallPct
  const streetRecallPct = current.streetRecallPct - baseline.streetRecallPct
  const openRecallPct = current.openRecallPct - baseline.openRecallPct
  const railRecallPct =
    current.railRecallPct !== null && baseline.railRecallPct !== null
      ? current.railRecallPct - baseline.railRecallPct
      : null
  const totalErrors = totalErrorsOf(current) - totalErrorsOf(baseline)
  const hasRegression =
    totalErrors > 0 ||
    buildingAreaRecallPct <= -4 ||
    streetRecallPct <= -4 ||
    (current.sourceOpenAreaM2 > 100 && baseline.sourceOpenAreaM2 > 100 && openRecallPct <= -5) ||
    (railRecallPct !== null && railRecallPct <= -5)
  return {
    buildingAreaRecallPct,
    streetRecallPct,
    openRecallPct,
    railRecallPct,
    placedBuildings: current.placedBuildings - baseline.placedBuildings,
    placedThings: current.placedThings - baseline.placedThings,
    placedTrees: current.placedTrees - baseline.placedTrees,
    totalErrors,
    hasRegression,
  }
}
