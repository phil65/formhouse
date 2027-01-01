/** Side-by-side Geo evaluation workbench: compares real OSM/Satellite tiles against formhouse semantic imports and tracks history. */
import {
  bboxFromCenter,
  localToWgs84,
  overpassRequest,
  parseOverpass,
  type GeoImportResult,
  type GeoLonLat,
  type GeoScene,
  type OverpassResponse,
} from '../src/geo/index.js'
import type { P2 } from '../src/house/schema.js'
import type { Drawn, Grown } from '../src/scenery/index.js'
import { corners, onPlan } from '../src/scenery/box.js'
import { banksOf } from '../src/scenery/water/canals.js'
import historyData from './eval-history.json' with { type: 'json' }
import {
  diffMetrics,
  EVAL_PLACES,
  evaluateScene,
  insideHalf,
  OVERPASS_ENDPOINTS,
  ringCentroid,
  totalErrorsOf,
  type EvalHistory,
  type EvalMetrics,
  type EvalMilestone,
  type EvalPlace,
} from './geo-eval-core.js'

interface EvalRun {
  place: EvalPlace
  scene: GeoScene
  result: GeoImportResult
  grown?: Grown
  metrics: EvalMetrics
  diagnostics: string[]
}

const LOCAL_HISTORY_KEY = 'formhouse.geo-eval.snapshots.v1'
const PLACES: EvalPlace[] = [...EVAL_PLACES]
const SVG_NS = 'http://www.w3.org/2000/svg'
const at = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const runs = new Map<string, EvalRun>()
const errors = new Map<string, string>()
let activeId = PLACES[0]!.id
let batchAbort: AbortController | undefined
let oneAbort: AbortController | undefined

const bundledMilestones: EvalMilestone[] = ((historyData as EvalHistory).milestones ?? []).map((m) => ({ ...m }))
let localMilestones: EvalMilestone[] = loadLocalMilestones()
let selectedBaselineId = bundledMilestones.at(-1)?.id ?? localMilestones.at(-1)?.id ?? ''

function loadLocalMilestones(): EvalMilestone[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as EvalMilestone[]) : []
  } catch {
    return []
  }
}

function saveLocalMilestones(): void {
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(localMilestones.slice(-12)))
  } catch {
    // Ignore storage quota errors in private browsing.
  }
}

function allMilestones(): EvalMilestone[] {
  return [...bundledMilestones, ...localMilestones]
}

function activeBaseline(): EvalMilestone | undefined {
  if (!selectedBaselineId) return undefined
  return allMilestones().find((m) => m.id === selectedBaselineId)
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

  for (const w of run.grown?.water?.waters ?? []) {
    frag.append(
      svgEl(
        'polygon',
        {
          points: ptsAttr(w.outline),
          fill: '#7ab8e0',
          'fill-opacity': 0.85,
          stroke: '#4d8cb5',
          'stroke-width': 0.4,
        },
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

async function evaluatePlace(place: EvalPlace, signal: AbortSignal): Promise<EvalRun> {
  const t0 = performance.now()
  const origin = { lon: place.coords[0], lat: place.coords[1], elevation: 0 }
  const bbox = bboxFromCenter(place.coords, Math.round(place.size * 0.56))
  const raw = await fetchOverpass(bbox, signal)
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')

  const scene = parseOverpass(raw, { origin })
  const { result, grown, metrics, diagnostics } = await evaluateScene(place, scene, signal, t0)
  return { place, scene, result, grown, metrics, diagnostics }
}

function scoreClass(pct: number): string {
  if (pct >= 75) return 'score-good'
  if (pct >= 45) return 'score-warn'
  return 'score-bad'
}

function makeDeltaPill(delta: number | null, suffix = '%', invert = false): HTMLSpanElement | undefined {
  if (delta === null || delta === 0) return undefined
  const good = invert ? delta < 0 : delta > 0
  const span = document.createElement('span')
  span.className = `delta-pill ${good ? 'delta-up' : 'delta-down'}`
  span.textContent = `${delta > 0 ? '+' : ''}${delta}${suffix}`
  return span
}

function renderBaselineSelector(): void {
  const select = at<HTMLSelectElement>('baseline-select')
  const items = allMilestones()
  const options: HTMLOptionElement[] = []
  const none = document.createElement('option')
  none.value = ''
  none.textContent = 'No baseline'
  options.push(none)
  for (const m of [...items].reverse()) {
    const opt = document.createElement('option')
    opt.value = m.id
    opt.textContent = `${m.commit} (${m.date})`
    opt.title = m.note
    options.push(opt)
  }
  select.replaceChildren(...options)
  if (selectedBaselineId && items.some((m) => m.id === selectedBaselineId)) {
    select.value = selectedBaselineId
  } else {
    selectedBaselineId = ''
    select.value = ''
  }
}

function renderHistoryPanel(place: EvalPlace, liveRun: EvalRun | undefined): void {
  const panel = at('history-panel')
  const entries: { label: string; date: string; metrics: EvalMetrics; live?: boolean }[] = []
  for (const m of allMilestones()) {
    const pm = m.places[place.id]
    if (pm) entries.push({ label: `${m.commit} · ${m.note}`, date: m.date, metrics: pm })
  }
  if (liveRun) {
    entries.push({ label: 'Current live run', date: 'now', metrics: liveRun.metrics, live: true })
  }
  if (!entries.length) {
    panel.hidden = true
    return
  }

  panel.hidden = false
  at('history-sub').textContent =
    `${entries.length} point${entries.length === 1 ? '' : 's'} (green = buildings %, blue = roads %)`

  // Render sparkline SVG
  const spark = document.getElementById('history-spark') as unknown as SVGSVGElement
  const w = 600
  const h = 76
  const padX = 16
  const padY = 10
  spark.setAttribute('viewBox', `0 0 ${w} ${h}`)
  const sfrag = document.createDocumentFragment()
  for (const yPct of [0, 50, 100]) {
    const y = padY + ((100 - yPct) / 100) * (h - 2 * padY)
    sfrag.append(
      svgEl('line', {
        x1: padX,
        y1: y,
        x2: w - padX,
        y2: y,
        stroke: '#9aa7bd',
        'stroke-opacity': 0.25,
        'stroke-width': 1,
      }),
    )
  }
  const drawSeries = (vals: number[], color: string) => {
    const pts = vals.map((v, i): [number, number] => {
      const x = entries.length === 1 ? w / 2 : padX + (i / (entries.length - 1)) * (w - 2 * padX)
      const y = padY + ((100 - Math.max(0, Math.min(100, v))) / 100) * (h - 2 * padY)
      return [x, y]
    })
    if (pts.length > 1) {
      sfrag.append(
        svgEl('polyline', {
          points: pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
          fill: 'none',
          stroke: color,
          'stroke-width': 2.2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      )
    }
    for (const [i, [x, y]] of pts.entries()) {
      sfrag.append(
        svgEl(
          'circle',
          { cx: x.toFixed(1), cy: y.toFixed(1), r: 3.5, fill: color },
          `${entries[i]!.label}: ${vals[i]}%`,
        ),
      )
    }
  }
  drawSeries(
    entries.map((e) => e.metrics.streetRecallPct),
    '#5b8ec9',
  )
  drawSeries(
    entries.map((e) => e.metrics.buildingAreaRecallPct),
    '#2f9e62',
  )
  spark.replaceChildren(sfrag)

  // Render history table rows (newest first)
  const tbody = at('history-body')
  tbody.replaceChildren(
    ...[...entries].reverse().map((e) => {
      const tr = document.createElement('tr')
      if (e.live) tr.className = 'is-live'
      const m = e.metrics
      const cells = [
        e.label,
        e.date,
        `${m.buildingAreaRecallPct}% (${m.placedBuildings}/${m.sourceBuildingsInBounds})`,
        `${m.streetRecallPct}%`,
        m.sourceOpenAreaM2 > 100 ? `${m.openRecallPct}%` : '—',
        m.railRecallPct !== null ? `${m.railRecallPct}%` : '—',
        String(m.placedThings),
        String(m.placedTrees),
        String(totalErrorsOf(m)),
      ]
      for (const text of cells) {
        const td = document.createElement('td')
        td.textContent = text
        tr.append(td)
      }
      return tr
    }),
  )
}

function renderList(): void {
  const list = at('place-list')
  const baseline = activeBaseline()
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
    const baseMetrics = baseline?.places[place.id]
    const err = errors.get(place.id)
    const badge = document.createElement('span')
    badge.className = 'place-tag'
    if (run) {
      const delta = baseMetrics ? diffMetrics(run.metrics, baseMetrics) : undefined
      const ok = totalErrorsOf(run.metrics) === 0
      badge.className = !ok || delta?.hasRegression ? 'score-bad' : 'score-good'
      badge.textContent = !ok ? '!' : delta?.hasRegression ? '↓' : '✓'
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

    const shown = run?.metrics ?? baseMetrics
    if (shown) {
      const scores = document.createElement('div')
      scores.className = `place-scores${run ? '' : ' is-baseline'}`
      const delta = run && baseMetrics ? diffMetrics(run.metrics, baseMetrics) : undefined
      const addSpan = (text: string, cls?: string) => {
        const s = document.createElement('span')
        if (cls) s.className = cls
        s.textContent = text
        scores.append(s)
      }
      const dBldg =
        delta && delta.buildingAreaRecallPct !== 0
          ? ` (${delta.buildingAreaRecallPct > 0 ? '+' : ''}${delta.buildingAreaRecallPct})`
          : ''
      const dRoad =
        delta && delta.streetRecallPct !== 0 ? ` (${delta.streetRecallPct > 0 ? '+' : ''}${delta.streetRecallPct})` : ''
      addSpan(`Bldg ${shown.buildingAreaRecallPct}%${dBldg}`, scoreClass(shown.buildingAreaRecallPct))
      addSpan(`Road ${shown.streetRecallPct}%${dRoad}`, scoreClass(shown.streetRecallPct))
      if (shown.sourceOpenAreaM2 > 100) addSpan(`Park ${shown.openRecallPct}%`, scoreClass(shown.openRecallPct))
      if (shown.railRecallPct !== null) addSpan(`Rail ${shown.railRecallPct}%`, scoreClass(shown.railRecallPct))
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

  const strip = at('summary-strip')
  const metricsPool = runs.size > 0 ? [...runs.values()].map((r) => r.metrics) : Object.values(baseline?.places ?? {})
  if (metricsPool.length > 0) {
    const avg = (fn: (m: EvalMetrics) => number) =>
      Math.round(metricsPool.reduce((s, m) => s + fn(m), 0) / metricsPool.length)
    const clean = metricsPool.filter((m) => totalErrorsOf(m) === 0).length
    at('summary-count').textContent =
      runs.size > 0
        ? `${runs.size}/${PLACES.length} live`
        : `Baseline ${baseline?.commit ?? ''} (${metricsPool.length})`
    at('summary-bldg').textContent = `Avg bldg ${avg((m) => m.buildingAreaRecallPct)}%`
    at('summary-ways').textContent = `Avg road ${avg((m) => m.streetRecallPct)}%`
    at('summary-health').textContent = `${clean}/${metricsPool.length} clean`
    strip.hidden = false
  } else {
    strip.hidden = true
  }
  at<HTMLButtonElement>('export-json').disabled = runs.size === 0
  at<HTMLButtonElement>('save-local').disabled = runs.size === 0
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
  renderHistoryPanel(place, run)

  if (!run) {
    svg.replaceChildren()
    at('import-sub').textContent = ''
    at('metrics-grid').hidden = true
    at('diagnostics').hidden = true
    return
  }

  renderSemanticSvg(svg, run, showDropped, overlayOn)
  const m = run.metrics
  const baseMetrics = activeBaseline()?.places[place.id]
  const delta = baseMetrics ? diffMetrics(m, baseMetrics) : undefined
  at('import-sub').textContent = `${m.placedBuildings} bldg · ${run.result.stats.importedWays} ways · ${m.elapsedMs} ms`

  const cards: [string, string, string, string | undefined, HTMLSpanElement | undefined][] = [
    [
      'Buildings (area)',
      `${m.buildingAreaRecallPct}%`,
      `${m.placedBuildings} grown of ${m.eligibleBuildings ?? m.sourceBuildingsInBounds} eligible, ${m.sourceBuildingsInBounds} touching`,
      scoreClass(m.buildingAreaRecallPct),
      delta ? makeDeltaPill(delta.buildingAreaRecallPct) : undefined,
    ],
    [
      'Drivable streets',
      `${m.streetRecallPct}%`,
      `${m.importedDrivableLenM} m / ${m.sourceDrivableLenM} m`,
      scoreClass(m.streetRecallPct),
      delta ? makeDeltaPill(delta.streetRecallPct) : undefined,
    ],
    [
      'Parks & open',
      m.sourceOpenAreaM2 > 100 ? `${m.openRecallPct}%` : '—',
      `${m.placedOpenAreaM2} m² / ${m.sourceOpenAreaM2} m²`,
      m.sourceOpenAreaM2 > 100 ? scoreClass(m.openRecallPct) : undefined,
      delta && m.sourceOpenAreaM2 > 100 ? makeDeltaPill(delta.openRecallPct) : undefined,
    ],
    [
      'Rails & trams',
      m.railRecallPct !== null ? `${m.railRecallPct}%` : '—',
      `${m.placedRailLenM} m / ${m.sourceRailLenM} m (${run.result.stats.placedRails} tracks)`,
      m.railRecallPct !== null ? scoreClass(m.railRecallPct) : undefined,
      delta ? makeDeltaPill(delta.railRecallPct) : undefined,
    ],
    [
      'Transit & POIs',
      `${m.placedThings}`,
      `${m.sourcePoisInBounds} parsed in bounds`,
      undefined,
      delta ? makeDeltaPill(delta.placedThings, '') : undefined,
    ],
    [
      'Mapped trees',
      `${m.placedTrees}`,
      `${m.sourceTreesInBounds} OSM trees in bounds`,
      undefined,
      delta ? makeDeltaPill(delta.placedTrees, '') : undefined,
    ],
    [
      'Validation',
      totalErrorsOf(m) === 0 ? 'Clean' : 'Issues',
      `scenery ${m.sceneryErrors}E/${m.sceneryWarnings}W · houses ${m.houseErrors}E/${m.houseWarnings}W · grow ${m.growProblems}`,
      totalErrorsOf(m) === 0 ? 'score-good' : 'score-bad',
      delta ? makeDeltaPill(delta.totalErrors, 'E', true) : undefined,
    ],
  ]

  const grid = at('metrics-grid')
  grid.replaceChildren(
    ...cards.map(([label, val, sub, cls, pill]) => {
      const card = document.createElement('div')
      card.className = 'metric-card'
      const l = document.createElement('div')
      l.className = 'metric-label'
      l.textContent = label
      const v = document.createElement('div')
      v.className = `metric-value${cls ? ` ${cls}` : ''}`
      v.textContent = val
      if (pill) v.append(pill)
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

at('baseline-select').addEventListener('change', () => {
  selectedBaselineId = at<HTMLSelectElement>('baseline-select').value
  renderList()
  renderActiveView()
})

at('save-local').addEventListener('click', () => {
  if (!runs.size) return
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ')
  const places: Record<string, EvalMetrics> = {}
  for (const [id, r] of runs) places[id] = r.metrics
  const snap: EvalMilestone = {
    id: `local-${Date.now()}`,
    commit: 'local',
    date: stamp,
    note: `Browser snapshot (${runs.size} places)`,
    places,
  }
  localMilestones = [...localMilestones, snap]
  saveLocalMilestones()
  selectedBaselineId = snap.id
  renderBaselineSelector()
  renderList()
  renderActiveView()
  at('stage-status').textContent = `Saved local snapshot (${runs.size} places) for comparison.`
})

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

renderBaselineSelector()
renderList()
void selectPlace(PLACES[0]!, false)
