/** Side-by-side Geo evaluation workbench: compares real OSM tiles against formhouse semantic imports. */
import {
  bboxFromCenter,
  buildGeoScenery,
  localToWgs84,
  overpassRequest,
  parseOverpass,
  type GeoImportResult,
  type GeoLonLat,
  type GeoScene,
  type OverpassResponse,
} from '../src/geo/index.js'
import { checkHouse } from '../src/index.js'
import type { P2 } from '../src/house/schema.js'
import { checkScenery, growScenery, type Drawn, type Grown } from '../src/scenery/index.js'
import { corners, onPlan } from '../src/scenery/box.js'
import { banksOf } from '../src/scenery/water/canals.js'

interface EvalPlace {
  id: string
  name: string
  tag: string
  coords: GeoLonLat
  size: number
}

interface EvalMetrics {
  sourceBuildingsInBounds: number
  placedBuildings: number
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

interface EvalRun {
  place: EvalPlace
  scene: GeoScene
  result: GeoImportResult
  grown?: Grown
  metrics: EvalMetrics
  diagnostics: string[]
}

const PLACES: EvalPlace[] = [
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
  { id: 'tuebingen', name: 'Tübingen Altstadt', tag: 'Hilltop · Narrow lanes', coords: [9.0534, 48.52], size: 300 },
  { id: 'amsterdam', name: 'Amsterdam Jordaan', tag: 'Canals · Row houses', coords: [4.8812, 52.3745], size: 300 },
  { id: 'barcelona', name: 'Barcelona Eixample', tag: 'Chamfered superblocks', coords: [2.1649, 41.3917], size: 300 },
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
  { id: 'tokyo-yanaka', name: 'Tokyo Yanaka', tag: 'Fine-grain lanes · Shrines', coords: [139.766, 35.727], size: 300 },
  { id: 'hallstatt', name: 'Hallstatt, Austria', tag: 'Alpine lake · Slope', coords: [13.6493, 47.5622], size: 300 },
  { id: 'venice', name: 'Venice San Polo', tag: 'Car-free alleys · Canals', coords: [12.3308, 45.4375], size: 280 },
]

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]

const SVG_NS = 'http://www.w3.org/2000/svg'
const at = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const runs = new Map<string, EvalRun>()
const errors = new Map<string, string>()
let activeId = PLACES[0]!.id
let batchAbort: AbortController | undefined
let oneAbort: AbortController | undefined

function polylineLength(line: readonly P2[]): number {
  let total = 0
  for (let i = 1; i < line.length; i++) {
    const dx = line[i]![0] - line[i - 1]![0]
    const dy = line[i]![1] - line[i - 1]![1]
    total += Math.sqrt(dx * dx + dy * dy)
  }
  return total
}

function insideHalf(p: P2, half: number): boolean {
  return Math.abs(p[0]) <= half && Math.abs(p[1]) <= half
}

function clipLengthToSquare(line: readonly P2[], half: number): number {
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

function polygonArea(ring: readonly P2[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    sum += a[0] * b[1] - b[0] * a[1]
  }
  return sum / 2
}

function ringCentroid(ring: readonly P2[]): P2 {
  if (!ring.length) return [0, 0]
  let sx = 0
  let sy = 0
  for (const p of ring) {
    sx += p[0]
    sy += p[1]
  }
  return [sx / ring.length, sy / ring.length]
}

function useCategory(use?: string): 'res' | 'com' | 'civ' | 'ind' {
  if (!use) return 'res'
  const tokens = use.toLowerCase().split(/[\s,;/_-]+/)
  const has = (list: readonly string[]) => list.some((t) => tokens.includes(t))
  if (has(['commercial', 'retail', 'shop', 'cafe', 'restaurant', 'bakery', 'supermarket', 'kiosk', 'hotel', 'bank'])) {
    return 'com'
  }
  if (
    has([
      'church',
      'chapel',
      'cathedral',
      'mosque',
      'synagogue',
      'worship',
      'school',
      'university',
      'office',
      'civic',
      'public',
      'hospital',
      'museum',
      'station',
    ])
  ) {
    return 'civ'
  }
  if (has(['garage', 'garages', 'shed', 'carport', 'barn', 'industrial', 'warehouse', 'factory'])) {
    return 'ind'
  }
  return 'res'
}

async function fetchOverpass(bbox: [number, number, number, number], signal: AbortSignal): Promise<OverpassResponse> {
  const req = overpassRequest(bbox, { timeout: 25 })
  let lastError = 'Overpass request failed'
  for (const endpoint of OVERPASS_ENDPOINTS) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    try {
      const res = await fetch(endpoint, { method: req.method, headers: req.headers, body: req.body, signal })
      if (!res.ok) {
        lastError = `${new URL(endpoint).host} HTTP ${res.status}`
        continue
      }
      const data = (await res.json()) as OverpassResponse
      if (Array.isArray(data?.elements)) return data
      lastError = `${new URL(endpoint).host} invalid payload`
    } catch (err) {
      if (signal.aborted) throw err
      lastError = err instanceof Error ? err.message : String(err)
    }
  }
  throw new Error(lastError)
}

async function geocodeCustom(query: string): Promise<{ name: string; coords: GeoLonLat }> {
  const latLon = query.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/)
  if (latLon) {
    const lat = Number(latLon[1])
    const lon = Number(latLon[2])
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      return { name: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, coords: [lon, lat] }
    }
  }
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`Geocoder HTTP ${res.status}`)
  const hits = (await res.json()) as { lat: string; lon: string; display_name?: string }[]
  const hit = hits[0]
  if (!hit) throw new Error(`Place "${query}" not found`)
  const short = (hit.display_name ?? query).split(',').slice(0, 2).join(', ')
  return { name: short, coords: [Number(hit.lon), Number(hit.lat)] }
}

/** Exact Web Mercator fractional tile coordinates for (lon, lat) at zoom z. */
function mercatorTile(lon: number, lat: number, z: number): [number, number] {
  const n = 2 ** z
  const x = ((lon + 180) / 360) * n
  const rad = (lat * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n
  return [x, y]
}

type BasemapKind = 'osm' | 'satellite' | 'street'

function tileUrl(kind: BasemapKind, z: number, tx: number, ty: number): string {
  if (kind === 'satellite') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`
  }
  if (kind === 'street') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${ty}/${tx}`
  }
  return `https://tile.openstreetmap.de/${z}/${tx}/${ty}.png`
}

/** Render real reference map tiles cropped to the exact local square [-half, +half] around origin. */
function renderReferenceTiles(container: HTMLElement, coords: GeoLonLat, size: number, kind: BasemapKind): void {
  const half = size / 2
  const origin = { lon: coords[0], lat: coords[1], elevation: 0 }
  const [west, south] = localToWgs84([-half, -half], origin)
  const [east, north] = localToWgs84([half, half], origin)
  const z = size <= 360 ? 17 : 16
  const [xMin, yMin] = mercatorTile(west, north, z)
  const [xMax, yMax] = mercatorTile(east, south, z)
  const spanX = Math.max(1e-6, xMax - xMin)
  const spanY = Math.max(1e-6, yMax - yMin)

  const tx0 = Math.floor(xMin)
  const tx1 = Math.floor(xMax)
  const ty0 = Math.floor(yMin)
  const ty1 = Math.floor(yMax)

  const frag = document.createDocumentFragment()
  for (let tx = tx0; tx <= tx1; tx++) {
    for (let ty = ty0; ty <= ty1; ty++) {
      const img = document.createElement('img')
      img.className = 'map-tile'
      img.alt = ''
      img.decoding = 'async'
      img.src = tileUrl(kind, z, tx, ty)
      if (kind === 'osm') {
        img.addEventListener(
          'error',
          () => {
            img.src = tileUrl('street', z, tx, ty)
          },
          { once: true },
        )
      }
      img.style.left = `${((tx - xMin) / spanX) * 100}%`
      img.style.top = `${((ty - yMin) / spanY) * 100}%`
      img.style.width = `${(1 / spanX) * 100 + 0.15}%`
      img.style.height = `${(1 / spanY) * 100 + 0.15}%`
      frag.append(img)
    }
  }
  container.replaceChildren(frag)
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
  title?: string,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  if (title) {
    const t = document.createElementNS(SVG_NS, 'title')
    t.textContent = title
    el.append(t)
  }
  return el
}

function ptsAttr(pts: readonly P2[]): string {
  return pts.map(([x, y]) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join(' ')
}

function renderSemanticSvg(svg: SVGSVGElement, run: EvalRun, showDropped: boolean, transparentBg: boolean): void {
  const size = run.place.size
  const half = size / 2
  svg.setAttribute('viewBox', `${-half} ${-half} ${size} ${size}`)
  const frag = document.createDocumentFragment()

  if (!transparentBg) {
    frag.append(svgEl('rect', { x: -half, y: -half, width: size, height: size, fill: '#f2efe9' }))
  }

  const layout = run.result.scenery.layout as Drawn
  const placedSourceIds = new Set(run.result.houses.filter((h) => h.plot).map((h) => h.sourceId))

  // 1. Open spaces (greens, squares, yards)
  for (const open of layout.open ?? []) {
    const fill = open.is === 'green' ? '#b7dfa0' : open.is === 'square' ? '#ece5d4' : '#e4dfd3'
    frag.append(
      svgEl(
        'polygon',
        {
          points: ptsAttr(open.outline),
          fill,
          'fill-opacity': transparentBg ? 0.55 : 0.9,
          stroke: '#8ea87c',
          'stroke-width': 0.35,
        },
        `${open.is}: ${open.id}`,
      ),
    )
  }

  // 2. Water polygons (grown procedural water + canals)
  for (const w of run.grown?.water?.waters ?? []) {
    frag.append(
      svgEl(
        'polygon',
        { points: ptsAttr(w.outline), fill: '#7ab8e0', 'fill-opacity': 0.85, stroke: '#4d8cb5', 'stroke-width': 0.4 },
        `water (${w.kind}): ${w.id}`,
      ),
    )
  }
  if (!run.grown?.water?.waters.length) {
    for (const c of layout.canals ?? []) {
      frag.append(
        svgEl('polygon', { points: ptsAttr(banksOf(c)), fill: '#7ab8e0', 'fill-opacity': 0.85 }, `canal: ${c.id}`),
      )
    }
  }

  // 3. Dropped source open spaces & ways (when toggle enabled)
  if (showDropped) {
    const keptWayNames = new Set((layout.ways ?? []).map((w) => w.name.toLowerCase()))
    for (const w of run.scene.ways) {
      if (w.name && keptWayNames.has(w.name.toLowerCase())) continue
      frag.append(
        svgEl(
          'polyline',
          {
            points: ptsAttr(w.line),
            fill: 'none',
            stroke: '#d64545',
            'stroke-width': Math.max(0.8, (w.wide ?? 3) * 0.4),
            'stroke-dasharray': '2 2',
            'stroke-opacity': 0.45,
          },
          `dropped way (${w.is ?? 'lane'}): ${w.name ?? w.id}`,
        ),
      )
    }
  }

  // 4. Imported ways (casing + fill)
  for (const w of layout.ways ?? []) {
    const wide = w.wide ?? 4
    const isFoot = w.is === 'footpath' || w.is === 'stairs'
    frag.append(
      svgEl(
        'polyline',
        {
          points: ptsAttr(w.line),
          fill: 'none',
          stroke: isFoot ? '#b8a892' : '#c6bfb2',
          'stroke-width': isFoot ? Math.max(1.2, wide) : wide + 0.8,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        `${w.is ?? 'lane'}: ${w.name}`,
      ),
    )
    frag.append(
      svgEl('polyline', {
        points: ptsAttr(w.line),
        fill: 'none',
        stroke: isFoot ? '#ebe4d6' : '#ffffff',
        'stroke-width': isFoot ? Math.max(0.8, wide * 0.7) : wide,
        'stroke-dasharray': w.is === 'stairs' ? '1.2 1' : isFoot ? '2.2 1.6' : '',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    )
  }

  // 5. Rails & Trams
  for (const r of layout.rails ?? []) {
    const isTram = r.kind === 'tram'
    frag.append(
      svgEl(
        'polyline',
        {
          points: ptsAttr(r.line),
          fill: 'none',
          stroke: isTram ? '#2f6f8f' : '#3d434a',
          'stroke-width': isTram ? 1.1 : 2.1,
          'stroke-linecap': 'round',
        },
        `${r.kind ?? 'rail'}: ${r.id}`,
      ),
    )
    if (!isTram) {
      frag.append(
        svgEl('polyline', {
          points: ptsAttr(r.line),
          fill: 'none',
          stroke: '#e8e8e8',
          'stroke-width': 1.1,
          'stroke-dasharray': '2.2 2.2',
        }),
      )
    }
  }

  // 6. Dropped source buildings (faint red dashed outlines)
  if (showDropped) {
    for (const b of run.scene.buildings) {
      if (b.footprint.length < 3 || placedSourceIds.has(b.id)) continue
      const c = ringCentroid(b.footprint)
      if (!insideHalf(c, half)) continue
      frag.append(
        svgEl(
          'polygon',
          {
            points: ptsAttr(b.footprint),
            fill: '#d64545',
            'fill-opacity': 0.14,
            stroke: '#d64545',
            'stroke-width': 0.45,
            'stroke-dasharray': '1.6 1.2',
          },
          `skipped source building: ${b.name ?? b.id}`,
        ),
      )
    }
  }

  // 7. Placed 3D houses (exact world-rotated local polygons)
  const catColors: Record<'res' | 'com' | 'civ' | 'ind', [string, string]> = {
    res: ['#d88f6c', '#9c5a3c'],
    com: ['#5b8ec9', '#325a8a'],
    civ: ['#8e6bb8', '#563b7a'],
    ind: ['#8c96a0', '#58626b'],
  }
  const bySourceId = new Map(run.scene.buildings.map((b) => [b.id, b]))
  for (const h of run.result.houses) {
    if (!h.plot) continue
    const src = bySourceId.get(h.sourceId)
    const [fill, stroke] = catColors[useCategory(src?.use)]
    const outline = h.house.floors[0]?.rooms[0]?.outline
    const worldPoly: P2[] = outline?.length ? outline.map((pt) => onPlan(h.plot!, pt)) : corners(h.plot)
    frag.append(
      svgEl(
        'polygon',
        {
          points: ptsAttr(worldPoly),
          fill,
          'fill-opacity': transparentBg ? 0.78 : 0.92,
          stroke,
          'stroke-width': 0.45,
        },
        `${h.name} (${h.house.floors.length}F${src?.use ? `, ${src.use}` : ''})`,
      ),
    )
  }

  // 8. Landmark sites (e.g. station)
  for (const site of layout.sites ?? []) {
    frag.append(
      svgEl(
        'polygon',
        {
          points: ptsAttr(corners(site)),
          fill: '#8e6bb8',
          'fill-opacity': 0.5,
          stroke: '#4e2f78',
          'stroke-width': 0.7,
        },
        `landmark site: ${site.id}`,
      ),
    )
  }

  // 9. Explicit mapped trees
  for (const tree of layout.trees ?? []) {
    frag.append(
      svgEl(
        'circle',
        {
          cx: tree.at[0].toFixed(2),
          cy: (-tree.at[1]).toFixed(2),
          r: Math.max(1.3, (tree.size ?? 1) * 1.9).toFixed(2),
          fill: '#2f7d44',
          'fill-opacity': 0.72,
          stroke: '#1c522a',
          'stroke-width': 0.3,
        },
        `tree${tree.species ? `: ${tree.species}` : ''}`,
      ),
    )
  }

  // 10. Explicit POIs / Transit stops
  for (const thing of layout.things ?? []) {
    const isStop = thing.from === 'busstop'
    const isTram = thing.options?.mode === 'tram'
    frag.append(
      svgEl(
        'circle',
        {
          cx: thing.at[0].toFixed(2),
          cy: (-thing.at[1]).toFixed(2),
          r: isStop ? 2.6 : 1.9,
          fill: isTram ? '#2f6f8f' : isStop ? '#e59029' : '#c44d80',
          stroke: '#ffffff',
          'stroke-width': 0.6,
        },
        `${thing.from}${thing.name ? `: ${thing.name}` : ''}`,
      ),
    )
  }

  svg.replaceChildren(frag)
}

function computeMetrics(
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

  // Buildings in bounds
  const inBoundsBldgs = scene.buildings.filter(
    (b) => b.footprint.length >= 3 && insideHalf(ringCentroid(b.footprint), half),
  )
  const sourceBldgArea = inBoundsBldgs.reduce((s, b) => s + Math.abs(polygonArea(b.footprint)), 0)
  const placedSourceIds = new Set(result.houses.filter((h) => h.plot).map((h) => h.sourceId))
  const placedBldgArea = inBoundsBldgs
    .filter((b) => placedSourceIds.has(b.id))
    .reduce((s, b) => s + Math.abs(polygonArea(b.footprint)), 0)

  // Drivable streets
  const isDrivable = (k?: string) => k !== 'footpath' && k !== 'stairs'
  const sourceDrivableLenM = scene.ways
    .filter((w) => isDrivable(w.is))
    .reduce((s, w) => s + clipLengthToSquare(w.line, half), 0)
  const importedDrivableLenM = (layout.ways ?? [])
    .filter((w) => isDrivable(w.is))
    .reduce((s, w) => s + polylineLength(w.line), 0)

  // Open spaces / parks
  const inBoundsOpen = scene.open.filter((o) => o.outline.length >= 3 && insideHalf(ringCentroid(o.outline), half))
  const sourceOpenAreaM2 = inBoundsOpen.reduce((s, o) => s + Math.abs(polygonArea(o.outline)), 0)
  // Exclude synthetic tiny fallback square when measuring real open area recall.
  const placedOpenAreaM2 = (layout.open ?? [])
    .filter((o) => o.id !== 'square' || Math.abs(polygonArea(o.outline)) > 160)
    .reduce((s, o) => s + Math.abs(polygonArea(o.outline)), 0)

  // Rails
  const sourceRailLenM = (scene.railways ?? []).reduce((s, r) => s + clipLengthToSquare(r.line, half), 0)
  const placedRailLenM = (layout.rails ?? []).reduce((s, r) => s + polylineLength(r.line), 0)

  // POIs & Trees inside bounds
  const sourcePoisInBounds = (scene.pois ?? []).filter((p) => insideHalf(p.at, half)).length
  const sourceTreesInBounds = (scene.treePoints ?? []).filter((t) => insideHalf(t.at, half)).length

  // Check placed houses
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
    placedBuildings: result.stats.placedInScenery,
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

async function evaluatePlace(place: EvalPlace, signal: AbortSignal): Promise<EvalRun> {
  const t0 = performance.now()
  const origin = { lon: place.coords[0], lat: place.coords[1], elevation: 0 }
  const bbox = bboxFromCenter(place.coords, Math.round(place.size * 0.56))
  const raw = await fetchOverpass(bbox, signal)
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')

  const scene = parseOverpass(raw, { origin })
  const result = buildGeoScenery(scene, { size: place.size })
  const scProblems = checkScenery(result.scenery)
  const { grown, problems: growProblems } = await growScenery(result.scenery, { signal, timeout: 60_000 })
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')

  const elapsedMs = performance.now() - t0
  const metrics = computeMetrics(place, scene, result, grown, scProblems, growProblems.length, elapsedMs)
  const diagnostics = [
    ...result.warnings,
    ...scProblems.map((p) => `checkScenery (${p.severity}): ${p.message}`),
    ...growProblems.map((p) => `growScenery: ${p.message}`),
  ]
  return { place, scene, result, grown, metrics, diagnostics }
}

function scoreClass(pct: number): string {
  if (pct >= 75) return 'score-good'
  if (pct >= 45) return 'score-warn'
  return 'score-bad'
}

function renderList(): void {
  const list = at('place-list')
  const frag = document.createDocumentFragment()
  for (const place of PLACES) {
    const li = document.createElement('li')
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'place-item'
    btn.setAttribute('aria-current', String(place.id === activeId))

    const row = document.createElement('div')
    row.className = 'place-row'
    const name = document.createElement('span')
    name.className = 'place-name'
    name.textContent = place.name
    row.append(name)

    const run = runs.get(place.id)
    const err = errors.get(place.id)
    const badge = document.createElement('span')
    badge.className = 'place-tag'
    if (run) {
      const ok = run.metrics.sceneryErrors === 0 && run.metrics.houseErrors === 0 && run.metrics.growProblems === 0
      badge.className = ok ? 'score-good' : 'score-bad'
      badge.textContent = ok ? '✓' : '!'
    } else if (err) {
      badge.className = 'score-bad'
      badge.textContent = 'err'
    } else {
      badge.textContent = `${place.size}m`
    }
    row.append(badge)

    const tag = document.createElement('div')
    tag.className = 'place-tag'
    tag.textContent = place.tag

    btn.append(row, tag)

    if (run) {
      const scores = document.createElement('div')
      scores.className = 'place-scores'
      const m = run.metrics
      const addSpan = (text: string, cls?: string) => {
        const s = document.createElement('span')
        if (cls) s.className = cls
        s.textContent = text
        scores.append(s)
      }
      addSpan(`Bldg ${m.buildingAreaRecallPct}%`, scoreClass(m.buildingAreaRecallPct))
      addSpan(`Road ${m.streetRecallPct}%`, scoreClass(m.streetRecallPct))
      if (m.sourceOpenAreaM2 > 100) addSpan(`Park ${m.openRecallPct}%`, scoreClass(m.openRecallPct))
      if (m.railRecallPct !== null) addSpan(`Rail ${m.railRecallPct}%`, scoreClass(m.railRecallPct))
      btn.append(scores)
    }

    btn.addEventListener('click', () => {
      activeId = place.id
      renderList()
      void selectPlace(place, false)
    })
    li.append(btn)
    frag.append(li)
  }
  list.replaceChildren(frag)

  // Summary strip across all completed runs
  const strip = at('summary-strip')
  if (runs.size > 0) {
    const all = [...runs.values()].map((r) => r.metrics)
    const avg = (fn: (m: EvalMetrics) => number) => Math.round(all.reduce((s, m) => s + fn(m), 0) / all.length)
    const clean = all.filter((m) => m.sceneryErrors === 0 && m.houseErrors === 0 && m.growProblems === 0).length
    at('summary-count').textContent = `${runs.size}/${PLACES.length} run`
    at('summary-bldg').textContent = `Avg bldg ${avg((m) => m.buildingAreaRecallPct)}%`
    at('summary-ways').textContent = `Avg road ${avg((m) => m.streetRecallPct)}%`
    at('summary-health').textContent = `${clean}/${all.length} clean`
    strip.hidden = false
    at<HTMLButtonElement>('export-json').disabled = false
  } else {
    strip.hidden = true
  }
}

function renderActiveView(): void {
  const place = PLACES.find((p) => p.id === activeId) ?? PLACES[0]!
  at('active-title').textContent = place.name
  at('active-meta').textContent =
    `${place.tag} · ${place.coords[1].toFixed(4)}° N, ${place.coords[0].toFixed(4)}° E · ${place.size}×${place.size} m`

  const open3d = at<HTMLAnchorElement>('open-3d')
  open3d.href = `./geo.html?q=${encodeURIComponent(`${place.coords[1].toFixed(5)}, ${place.coords[0].toFixed(5)}`)}&size=${place.size}`

  const basemap = at<HTMLSelectElement>('basemap').value as BasemapKind
  at('ref-title').textContent =
    basemap === 'satellite'
      ? 'Satellite imagery (same bbox)'
      : basemap === 'street'
        ? 'Esri Street Map (same bbox)'
        : 'OpenStreetMap (same bbox)'
  at('ref-attrib').textContent =
    basemap === 'osm' ? '© OpenStreetMap contributors' : '© Esri, Maxar, Earthstar Geographics'

  renderReferenceTiles(at('osm-frame'), place.coords, place.size, basemap)

  const overlayOn = at<HTMLInputElement>('mode-overlay').checked
  const opacity = Number(at<HTMLInputElement>('overlay-opacity').value) / 100
  const showDropped = at<HTMLInputElement>('show-dropped').checked
  at('compare').classList.toggle('overlay-mode', overlayOn)
  at('opacity-wrap').hidden = !overlayOn

  const overlayTiles = at('overlay-tiles')
  overlayTiles.hidden = !overlayOn
  if (overlayOn) renderReferenceTiles(overlayTiles, place.coords, place.size, basemap)

  const svg = document.getElementById('semantic-svg') as unknown as SVGSVGElement
  svg.style.opacity = overlayOn ? String(opacity) : '1'

  const run = runs.get(place.id)
  if (!run) {
    svg.replaceChildren()
    at('import-sub').textContent = ''
    at('metrics-grid').hidden = true
    at('diagnostics').hidden = true
    return
  }

  renderSemanticSvg(svg, run, showDropped, overlayOn)
  const m = run.metrics
  at('import-sub').textContent = `${m.placedBuildings} bldg · ${run.result.stats.importedWays} ways · ${m.elapsedMs} ms`

  const cards: [string, string, string, string?][] = [
    [
      'Buildings (area)',
      `${m.buildingAreaRecallPct}%`,
      `${m.placedBuildings} / ${m.sourceBuildingsInBounds} in bounds`,
      scoreClass(m.buildingAreaRecallPct),
    ],
    [
      'Drivable streets',
      `${m.streetRecallPct}%`,
      `${m.importedDrivableLenM} m / ${m.sourceDrivableLenM} m`,
      scoreClass(m.streetRecallPct),
    ],
    [
      'Parks & open',
      m.sourceOpenAreaM2 > 100 ? `${m.openRecallPct}%` : '—',
      `${m.placedOpenAreaM2} m² / ${m.sourceOpenAreaM2} m²`,
      m.sourceOpenAreaM2 > 100 ? scoreClass(m.openRecallPct) : undefined,
    ],
    [
      'Rails & trams',
      m.railRecallPct !== null ? `${m.railRecallPct}%` : '—',
      `${m.placedRailLenM} m / ${m.sourceRailLenM} m (${run.result.stats.placedRails} tracks)`,
      m.railRecallPct !== null ? scoreClass(m.railRecallPct) : undefined,
    ],
    ['Transit & POIs', `${m.placedThings}`, `${m.sourcePoisInBounds} parsed in bounds`],
    ['Mapped trees', `${m.placedTrees}`, `${m.sourceTreesInBounds} OSM trees in bounds`],
    [
      'Validation',
      m.sceneryErrors === 0 && m.houseErrors === 0 && m.growProblems === 0 ? 'Clean' : 'Issues',
      `scenery ${m.sceneryErrors}E/${m.sceneryWarnings}W · houses ${m.houseErrors}E/${m.houseWarnings}W · grow ${m.growProblems}`,
      m.sceneryErrors === 0 && m.houseErrors === 0 && m.growProblems === 0 ? 'score-good' : 'score-bad',
    ],
  ]

  const grid = at('metrics-grid')
  grid.replaceChildren(
    ...cards.map(([label, val, sub, cls]) => {
      const card = document.createElement('div')
      card.className = 'metric-card'
      const l = document.createElement('div')
      l.className = 'metric-label'
      l.textContent = label
      const v = document.createElement('div')
      v.className = `metric-value${cls ? ` ${cls}` : ''}`
      v.textContent = val
      const s = document.createElement('div')
      s.className = 'metric-sub'
      s.textContent = sub
      card.append(l, v, s)
      return card
    }),
  )
  grid.hidden = false

  const diag = at('diagnostics')
  if (run.diagnostics.length) {
    at('diag-list').replaceChildren(
      ...run.diagnostics.slice(0, 20).map((msg) => {
        const li = document.createElement('li')
        li.textContent = msg
        return li
      }),
    )
    diag.hidden = false
  } else {
    diag.hidden = true
  }
}

async function selectPlace(place: EvalPlace, force: boolean): Promise<void> {
  renderActiveView()
  if (!force && runs.has(place.id)) {
    at('stage-status').textContent = ''
    return
  }
  oneAbort?.abort()
  oneAbort = new AbortController()
  at('stage-status').textContent = `Fetching OpenStreetMap & evaluating ${place.name}…`
  try {
    const run = await evaluatePlace(place, oneAbort.signal)
    runs.set(place.id, run)
    errors.delete(place.id)
    if (activeId === place.id) {
      at('stage-status').textContent = ''
      renderActiveView()
    }
    renderList()
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    const msg = err instanceof Error ? err.message : String(err)
    errors.set(place.id, msg)
    if (activeId === place.id) at('stage-status').textContent = `Error: ${msg}`
    renderList()
  }
}

at('basemap').addEventListener('change', renderActiveView)
at('mode-overlay').addEventListener('change', renderActiveView)
at('overlay-opacity').addEventListener('input', renderActiveView)
at('show-dropped').addEventListener('change', renderActiveView)
at('rerun-one').addEventListener('click', () => {
  const place = PLACES.find((p) => p.id === activeId)
  if (place) void selectPlace(place, true)
})

at('run-all').addEventListener('click', async () => {
  batchAbort?.abort()
  batchAbort = new AbortController()
  const signal = batchAbort.signal
  at<HTMLButtonElement>('run-all').disabled = true
  at<HTMLButtonElement>('stop-all').hidden = false
  for (let i = 0; i < PLACES.length; i++) {
    if (signal.aborted) break
    const place = PLACES[i]!
    if (runs.has(place.id)) continue
    at('stage-status').textContent = `Batch ${i + 1}/${PLACES.length}: ${place.name}…`
    try {
      const run = await evaluatePlace(place, signal)
      runs.set(place.id, run)
      errors.delete(place.id)
      renderList()
      if (activeId === place.id) renderActiveView()
      // Polite spacing between Overpass calls to avoid 429 rate-limits.
      await new Promise((r) => setTimeout(r, 900))
    } catch (err) {
      if (signal.aborted) break
      errors.set(place.id, err instanceof Error ? err.message : String(err))
      renderList()
    }
  }
  at<HTMLButtonElement>('run-all').disabled = false
  at<HTMLButtonElement>('stop-all').hidden = true
  if (!signal.aborted) at('stage-status').textContent = `Finished batch (${runs.size}/${PLACES.length} evaluated).`
})

at('stop-all').addEventListener('click', () => {
  batchAbort?.abort()
  at('stage-status').textContent = 'Batch stopped.'
})

at('export-json').addEventListener('click', () => {
  const payload = {
    generatedAt: new Date().toISOString(),
    places: [...runs.values()].map((r) => ({
      id: r.place.id,
      name: r.place.name,
      coords: r.place.coords,
      size: r.place.size,
      metrics: r.metrics,
      warnings: r.result.warnings,
    })),
  }
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: 'formhouse-geo-eval.json' })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})

at<HTMLFormElement>('custom-form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const q = at<HTMLInputElement>('custom-query').value.trim()
  if (!q) return
  const size = Number(at<HTMLSelectElement>('custom-size').value) || 320
  at('stage-status').textContent = `Geocoding "${q}"…`
  try {
    const { name, coords } = await geocodeCustom(q)
    const id = `custom-${Date.now()}`
    const place: EvalPlace = { id, name, tag: 'Custom place', coords, size }
    PLACES.unshift(place)
    activeId = id
    at<HTMLInputElement>('custom-query').value = ''
    renderList()
    void selectPlace(place, true)
  } catch (err) {
    at('stage-status').textContent = `Geocode failed: ${err instanceof Error ? err.message : String(err)}`
  }
})

renderList()
void selectPlace(PLACES[0]!, false)
