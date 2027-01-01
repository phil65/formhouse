/** Real places in 3D: live OSM Overpass, AWS Terrarium DEM, and drag-and-drop German LoD2 / Overture files. */
import {
  bboxFromCenter,
  buildGeoScenery,
  cropGeoScene,
  importSingleHouse,
  localToWgs84,
  lod2TileFor,
  mergeGeoScenes,
  overpassRequest,
  parseLod2,
  parseOverpass,
  parseOverture,
  terrariumSampler,
  terrariumTilesFor,
  type CityJsonDocument,
  type DecodedTerrariumTile,
  type GeoImportResult,
  type GeoLonLat,
  type GeoScene,
  type OverpassResponse,
  type OvertureInput,
  type UsualRoof,
  utmToWgs84,
  wgs84ToUtm,
} from '../src/geo/index.js'
import { growScenery, SceneryMemory } from '../src/scenery/index.js'
import { nameOf, yamlOf } from './place.js'
import { Stage } from './stage.js'

const at = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const queryInput = at<HTMLInputElement>('sentence')
const radiusSelect = at<HTMLSelectElement>('radius')
const useDem = at<HTMLInputElement>('use-dem')
const fileInput = at<HTMLInputElement>('file-input')
const progress = at<HTMLProgressElement>('progress')
const status = at('status')
const stop = at<HTMLButtonElement>('stop')
const walk = at<HTMLButtonElement>('walk')
const time = at<HTMLButtonElement>('time')
const lod2Link = at<HTMLAnchorElement>('lod2-link')
const lod2Load = at<HTMLButtonElement>('lod2-load')

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]

interface PresetPlace {
  label: string
  query: string
  coords: GeoLonLat
  size?: number
  /** Where OSM names no roofs, but everybody knows them. */
  usualRoof?: UsualRoof
}

const PRESETS: PresetPlace[] = [
  { label: 'Rothenburg', query: 'Rothenburg ob der Tauber', coords: [10.1788, 49.3768], size: 300 },
  { label: 'Köln-Südstadt', query: 'Chlodwigplatz, Köln', coords: [6.9598, 50.9212], size: 220 },
  { label: 'Delft', query: 'Markt, Delft', coords: [4.3571, 52.0116], size: 300 },
  { label: 'Tübingen', query: 'Holzmarkt, Tübingen', coords: [9.0558, 48.5204], size: 300 },
  { label: 'SoHo, NYC', query: 'SoHo, New York', coords: [-74.0005, 40.7233], size: 300, usualRoof: 'flat' },
]

interface LoadedState {
  label: string
  sources: string[]
  scene: GeoScene
  result: GeoImportResult
  elevationAt?: (east: number, north: number) => number
  size: number
  usualRoof?: UsualRoof
}

const memory = new SceneryMemory()
let stage: Stage | undefined
let current: LoadedState | undefined
let work: AbortController | undefined

try {
  stage = new Stage(at('view'))
} catch {
  say('This page needs WebGL, and this browser has none.')
}

function say(text: string, share?: number): void {
  status.textContent = text
  progress.hidden = stop.hidden = share === undefined
  if (share !== undefined) progress.value = share
  document.body.classList.toggle('busy', share !== undefined)
}

function parseCoords(text: string): GeoLonLat | undefined {
  const m = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/)
  if (!m) return undefined
  const a = Number(m[1])
  const b = Number(m[2])
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return undefined
  // Users type "lat, lon" (e.g. 50.9413, 6.9583).
  return [b, a]
}

async function geocode(query: string, signal: AbortSignal): Promise<{ coords: GeoLonLat; label: string }> {
  const direct = parseCoords(query)
  if (direct) return { coords: direct, label: `${direct[1].toFixed(4)}, ${direct[0].toFixed(4)}` }

  const preset = PRESETS.find((p) => p.query.toLowerCase() === query.toLowerCase())
  if (preset) return { coords: preset.coords, label: preset.query }

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Geocoder returned HTTP ${res.status}`)
  const hits = (await res.json()) as { lon?: string; lat?: string; display_name?: string }[]
  const first = hits[0]
  if (!first?.lon || !first.lat) throw new Error(`Could not find "${query}"`)
  return {
    coords: [Number(first.lon), Number(first.lat)],
    label: first.display_name?.split(',').slice(0, 2).join(', ') || query,
  }
}

async function fetchOverpassJson(coords: GeoLonLat, size: number, signal: AbortSignal): Promise<OverpassResponse> {
  const bbox = bboxFromCenter(coords, size)
  let lastError: unknown
  let rateLimited = false
  for (const endpoint of OVERPASS_ENDPOINTS) {
    const req = overpassRequest(bbox, { endpoint, timeout: 25 })
    try {
      const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body, signal })
      if (!res.ok) {
        if (res.status === 429 || res.status === 504) rateLimited = true
        lastError = new Error(`Overpass returned HTTP ${res.status}`)
        continue
      }
      return (await res.json()) as OverpassResponse
    } catch (err) {
      if (signal.aborted) throw err
      lastError = err
    }
  }
  if (rateLimited) {
    throw new Error('Overpass is rate-limited right now — wait a few seconds or drop a local .gml / .geojson file')
  }
  throw lastError instanceof Error ? lastError : new Error('Overpass request failed')
}

async function decodeTerrariumImage(
  url: string,
  signal: AbortSignal,
): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  const res = await fetch(url, { signal, mode: 'cors' })
  if (!res.ok) throw new Error(`Terrarium tile HTTP ${res.status}`)
  const blob = await res.blob()
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas unavailable')
    ctx.drawImage(bitmap, 0, 0)
    const { data, width, height } = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    return { width, height, data }
  } finally {
    bitmap.close()
  }
}

async function loadTerrarium(
  coords: GeoLonLat,
  size: number,
  signal: AbortSignal,
): Promise<{ elevationAt: (e: number, n: number) => number; baseElevation: number } | undefined> {
  const specs = terrariumTilesFor(bboxFromCenter(coords, size), { zoom: 14 })
  if (!specs.length || specs.length > 9) return undefined
  const settled = await Promise.allSettled(
    specs.map(async (spec): Promise<DecodedTerrariumTile> => {
      const img = await decodeTerrariumImage(spec.request.url, signal)
      return { z: spec.z, x: spec.x, y: spec.y, width: img.width, height: img.height, data: img.data }
    }),
  )
  const decoded = settled.flatMap((s) => (s.status === 'fulfilled' ? [s.value] : []))
  if (!decoded.length) return undefined
  const sampler = terrariumSampler(decoded, { lon: coords[0], lat: coords[1] })
  return { elevationAt: sampler.elevationAt, baseElevation: sampler.baseElevation }
}

function tell(state: LoadedState): void {
  const { scene, result, sources, label } = state
  const { stats, origin, warnings } = result
  at('place').hidden = false
  at('short').textContent = `${label} · ${stats.placedInScenery} houses, ${stats.importedWays} streets`

  const transitParts: string[] = []
  if (stats.pois > 0) {
    transitParts.push(`${stats.pois} stops/POIs (${stats.placedThings} placed in 3D)`)
  }
  if (stats.railways > 0) {
    transitParts.push(`${stats.railways} rail ${stats.railways === 1 ? 'line' : 'lines'} (${stats.placedRails} in 3D)`)
  }

  const treeText =
    stats.placedTrees > 0
      ? `${stats.placedTrees} mapped in 3D${scene.trees && scene.trees > stats.placedTrees ? ` (${scene.trees} total)` : ''}`
      : scene.trees
        ? `${scene.trees}`
        : ''

  const rows: [string, string][] = [
    ['Sources', sources.join(' + ')],
    [
      'Origin',
      `${origin.lat.toFixed(5)}° N, ${origin.lon.toFixed(5)}° E${origin.elevation ? ` · ${origin.elevation} m ASL` : ''}`,
    ],
    ['Buildings', `${stats.placedInScenery} placed in 3D (${stats.sourceBuildings} in source)`],
    [
      'Streets',
      `${stats.importedWays} ways (${stats.openSpaces} open places${stats.canals ? `, ${stats.canals} canals` : ''})`,
    ],
    ...(transitParts.length ? [['Transit & POIs', transitParts.join(', ')] as [string, string]] : []),
    ...(treeText ? [['Trees', treeText] as [string, string]] : []),
  ]
  at('facts').replaceChildren(
    ...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt')
      const dd = document.createElement('dd')
      dt.textContent = k
      dd.textContent = v
      return [dt, dd]
    }),
  )

  at('unsaid').hidden = !warnings.length
  at('unsaid').textContent = warnings.slice(0, 3).join(' · ')

  // Show direct NRW or Bayern LoD2 tile download shortcut whenever the origin falls inside either state.
  const inNrw = origin.lon >= 5.85 && origin.lon <= 9.5 && origin.lat >= 50.3 && origin.lat <= 52.55
  // South of 49.5°N Bavaria starts east of the Iller (~10.05°E), keeping Baden-Württemberg towns like Tübingen out.
  const inBayern =
    origin.lat >= 47.27 &&
    origin.lat <= 50.56 &&
    origin.lon <= 13.84 &&
    origin.lon >= (origin.lat >= 49.5 ? 8.98 : 10.05)
  const lod2State = inBayern ? 'bayern' : inNrw ? 'nrw' : undefined
  if (lod2State) {
    const tile = lod2TileFor([origin.lon, origin.lat], lod2State)
    if (tile.request) {
      lod2Link.href = tile.request.url
      lod2Link.textContent = `${lod2State === 'nrw' ? 'NRW' : 'Bayern'} LoD2 (${tile.tileName})`
      lod2Link.hidden = false
    } else {
      lod2Link.hidden = true
    }
  } else {
    lod2Link.hidden = true
  }
  // Bavaria's server lets no other page read its files: there the link and a drop have to do.
  lod2Load.hidden = lod2State !== 'nrw' || sources.some((s) => s.includes('LoD2'))

  for (const btn of at('examples').querySelectorAll('button')) {
    btn.ariaPressed = String(btn.dataset.query === queryInput.value.trim())
  }
}

async function renderScene(
  label: string,
  scene: GeoScene,
  sources: string[],
  size: number,
  elevationAt: ((e: number, n: number) => number) | undefined,
  signal: AbortSignal,
): Promise<void> {
  if (!stage) return
  say('Building formhouse scenery', 0.48)
  const { lon, lat } = scene.origin
  const usualRoof = PRESETS.find(({ coords }) => coords[0] === lon && coords[1] === lat)?.usualRoof
  const result = buildGeoScenery(scene, { size, elevationAt, usualRoof })

  say('Growing streets and houses', 0.65)
  const { grown, problems } = await growScenery(result.scenery, { memory, signal, timeout: 120_000 })
  if (signal.aborted) return
  if (!grown) throw new Error(problems[0]?.message ?? 'Could not grow scenery')

  say('Drawing 3D scene', 0.85)
  const ids = new Set(grown.plots.map((p) => p.id))
  await stage.set(grown, ids, signal)
  if (signal.aborted) return
  // Only now: who stops it before keeps the place that is on the stage, with its facts and downloads.
  current = { label, sources, scene, result, elevationAt, size, usualRoof }
  tell(current)
  say('')
}

async function loadPlace(query: string, explicitCoords?: GeoLonLat, explicitSize?: number): Promise<void> {
  if (!stage) return
  work?.abort()
  const own = (work = new AbortController())
  const { signal } = own
  const size = explicitSize ?? Number(radiusSelect.value)
  try {
    say('Finding coordinates', 0.08)
    const { coords, label } = explicitCoords ? { coords: explicitCoords, label: query } : await geocode(query, signal)
    if (signal.aborted) return

    say(`Fetching OpenStreetMap around ${label}`, 0.22)
    const [osmJson, dem] = await Promise.all([
      fetchOverpassJson(coords, size, signal),
      useDem.checked ? loadTerrarium(coords, size, signal).catch(() => undefined) : Promise.resolve(undefined),
    ])
    if (signal.aborted) return

    const origin = { lon: coords[0], lat: coords[1], elevation: dem?.baseElevation ?? 0 }
    const scene = parseOverpass(osmJson, { origin })
    const sources = ['OSM Overpass', ...(dem ? ['Terrarium DEM'] : [])]
    await renderScene(label, scene, sources, size, dem?.elevationAt, signal)
  } catch (err) {
    if (work !== own) return
    say(signal.aborted ? 'Stopped.' : err instanceof Error ? err.message : String(err))
  }
}

/** The measured roofs of NRW for the place on the stage. A tile has 16 to 67 MB, so only when somebody asks. */
async function loadMeasured(): Promise<void> {
  if (!stage || !current) return
  work?.abort()
  const own = (work = new AbortController())
  const { signal } = own
  const { scene, label, sources, elevationAt, size } = current
  try {
    // A place at the edge of a tile has houses on the next one. The tiles lie along the UTM grid, the square does not.
    const utm = [-size / 2, size / 2].flatMap((x) =>
      [-size / 2, size / 2].map((y) => wgs84ToUtm(localToWgs84([x, y], scene.origin), 32)),
    )
    const ends = (values: number[]) => [Math.min(...values), Math.max(...values)]
    const urls = new Set(
      ends(utm.map((p) => p.easting)).flatMap((e) =>
        ends(utm.map((p) => p.northing)).flatMap((n) => lod2TileFor(utmToWgs84(e, n, 32), 'nrw').request?.url ?? []),
      ),
    )
    const measured: GeoScene[] = []
    let n = 0
    for (const url of urls) {
      say(`Fetching measured roofs, file ${++n} of ${urls.size}`, 0.1 + (0.35 * n) / urls.size)
      const res = await fetch(url, { signal })
      // Beyond the border there is no tile.
      if (res.status === 404) continue
      if (!res.ok) throw new Error(`NRW's server returned HTTP ${res.status}`)
      const text = await res.text()
      if (signal.aborted) return
      measured.push(cropGeoScene(parseLod2(text, { origin: scene.origin }), { radius: size / 2 + 25 }))
    }
    // All tiles at once: merged one after the other, neighbors across the edge would be taken for the same house.
    const buildings = measured.flatMap((m) => m.buildings)
    if (!buildings.length) throw new Error('NRW has no measured roofs here')
    const merged = mergeGeoScenes(scene, { ...measured[0]!, buildings })
    await renderScene(label, merged, [...sources, 'NRW LoD2 (measured)'], size, elevationAt, signal)
  } catch (err) {
    if (work !== own) return
    say(signal.aborted ? 'Stopped.' : err instanceof Error ? err.message : String(err))
  }
}

async function loadDroppedFile(file: File): Promise<void> {
  if (!stage) return
  work?.abort()
  const own = (work = new AbortController())
  const { signal } = own
  const size = Number(radiusSelect.value)
  try {
    say(`Reading ${file.name} (${(file.size / 1e6).toFixed(1)} MB)`, 0.15)
    const text = await file.text()
    if (signal.aborted) return

    const lower = file.name.toLowerCase()
    let parsed: GeoScene
    let sourceLabel: string

    if (lower.endsWith('.gml') || lower.endsWith('.xml') || text.trimStart().startsWith('<')) {
      say('Parsing German Open LoD2 CityGML', 0.32)
      parsed = parseLod2(text, current ? { origin: current.scene.origin } : undefined)
      sourceLabel = 'German Open LoD2 (CityGML)'
    } else {
      const json = JSON.parse(text) as Record<string, unknown>
      if (json.type === 'CityJSON') {
        say('Parsing CityJSON LoD2', 0.32)
        parsed = parseLod2(json as unknown as CityJsonDocument, current ? { origin: current.scene.origin } : undefined)
        sourceLabel = 'LoD2 (CityJSON)'
      } else if (Array.isArray(json.elements)) {
        say('Parsing Overpass JSON', 0.32)
        parsed = parseOverpass(json as unknown as OverpassResponse)
        sourceLabel = 'OSM Overpass (file)'
      } else {
        say('Parsing Overture GeoJSON', 0.32)
        parsed = parseOverture(json as unknown as OvertureInput)
        sourceLabel = 'Overture Maps (GeoJSON)'
      }
    }

    // If an OSM place is already loaded and overlaps the dropped LoD2 file, fuse them cleanly!
    let finalScene = cropGeoScene(parsed, { radius: size / 2 + 25 })
    let label = file.name
    let sources = [sourceLabel]
    let elevationAt: ((e: number, n: number) => number) | undefined

    if (current && sourceLabel.includes('LoD2') && finalScene.buildings.length > 0) {
      finalScene = cropGeoScene(mergeGeoScenes(current.scene, parsed), { radius: size / 2 + 25 })
      label = current.label
      sources = [...current.sources.filter((s) => !s.includes('LoD2')), sourceLabel]
      elevationAt = current.elevationAt
    } else if (!finalScene.buildings.length) {
      // File did not overlap the current origin; re-parse centered on the file's own centroid.
      const ownOriginScene =
        lower.endsWith('.gml') || lower.endsWith('.xml') || text.trimStart().startsWith('<') ? parseLod2(text) : parsed
      finalScene = cropGeoScene(ownOriginScene, { radius: size / 2 + 25 })
    }

    await renderScene(label, finalScene, sources, size, elevationAt, signal)
  } catch (err) {
    if (work !== own) return
    say(signal.aborted ? 'Stopped.' : err instanceof Error ? err.message : String(err))
  }
}

function downloadText(filename: string, text: string): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

at('ask').addEventListener('submit', (e) => {
  e.preventDefault()
  const q = queryInput.value.trim()
  if (!q) return queryInput.focus()
  queryInput.blur()
  void loadPlace(q)
})

stop.addEventListener('click', () => work?.abort())
lod2Load.addEventListener('click', () => void loadMeasured())
at('upload').addEventListener('click', () => fileInput.click())
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]
  fileInput.value = ''
  if (file) void loadDroppedFile(file)
})

// Drag-and-drop support anywhere on the viewport for .gml / .city.json / .geojson files.
const view = at('view')
view.addEventListener('dragover', (e) => {
  e.preventDefault()
  view.classList.add('dropping')
})
view.addEventListener('dragleave', () => view.classList.remove('dropping'))
view.addEventListener('drop', (e) => {
  e.preventDefault()
  view.classList.remove('dropping')
  const file = e.dataTransfer?.files[0]
  if (file) void loadDroppedFile(file)
})

for (const preset of PRESETS) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = preset.label
  button.dataset.query = preset.query
  button.addEventListener('click', () => {
    queryInput.value = preset.query
    if (preset.size) radiusSelect.value = String(preset.size)
    void loadPlace(preset.query, preset.coords, preset.size)
  })
  at('examples').append(button)
}

at('scenery').addEventListener('click', () => {
  if (!current) return
  const slug = nameOf(current.label)
  downloadText(`${slug}.scenery.yaml`, `# ${current.label}${yamlOf(current.result.scenery)}\n`)
})

at('scene-json').addEventListener('click', () => {
  if (!current) return
  const slug = nameOf(current.label)
  downloadText(`${slug}.geoscene.json`, `${JSON.stringify(current.scene, null, 2)}\n`)
})

at('center-house').addEventListener('click', () => {
  if (!current || !current.scene.buildings.length) return
  let bestIdx = 0
  let bestD = Infinity
  for (let i = 0; i < current.scene.buildings.length; i++) {
    const fp = current.scene.buildings[i]!.footprint
    if (!fp.length) continue
    const cx = fp.reduce((s, p) => s + p[0], 0) / fp.length
    const cy = fp.reduce((s, p) => s + p[1], 0) / fp.length
    const d = Math.sqrt(cx * cx + cy * cy)
    if (d < bestD) {
      bestD = d
      bestIdx = i
    }
  }
  const single = importSingleHouse(current.scene, bestIdx, { usualRoof: current.usualRoof })
  if (!single) return
  const slug = nameOf(single.name)
  downloadText(`${slug}.house.json`, `${JSON.stringify(single.house, null, 2)}\n`)
})

walk.addEventListener('click', () => (stage?.walking ? stage.leave() : stage?.walk()))
if (stage) {
  stage.onWalk = (on) => {
    walk.ariaPressed = String(on)
    at('hint').hidden = !on
    at('hint').textContent = matchMedia('(pointer: coarse)').matches
      ? 'Tap the ground to go there, drag to look around.'
      : 'W A S D or the arrows to walk, drag to look around, Escape to leave.'
  }
}

function setTime(isEvening: boolean): void {
  time.ariaPressed = String(isEvening)
  document.documentElement.dataset.time = isEvening ? 'evening' : 'day'
  if (stage) stage.time = isEvening ? 'evening' : 'day'
}
time.addEventListener('click', () => setTime(time.ariaPressed !== 'true'))
const dark = matchMedia('(prefers-color-scheme: dark)')
dark.addEventListener('change', () => setTime(dark.matches))
setTime(dark.matches)

// Honor `?q=...&size=...` deep links (e.g. from geo-eval.html), otherwise load the first preset immediately.
const params = new URLSearchParams(location.search)
const urlQuery = params.get('q')?.trim()
const urlSize = Number(params.get('size'))
if (urlQuery) {
  queryInput.value = urlQuery
  if (Number.isFinite(urlSize) && urlSize >= 180 && urlSize <= 400) {
    const allowed = ['220', '300', '380']
    const nearest = allowed.reduce((a, b) => (Math.abs(Number(b) - urlSize) < Math.abs(Number(a) - urlSize) ? b : a))
    radiusSelect.value = nearest
  }
  void loadPlace(
    urlQuery,
    undefined,
    Number.isFinite(urlSize) && urlSize >= 180 && urlSize <= 400 ? urlSize : undefined,
  )
} else {
  const first = PRESETS[0]!
  queryInput.value = first.query
  if (first.size) radiusSelect.value = String(first.size)
  void loadPlace(first.query, first.coords, first.size)
}
