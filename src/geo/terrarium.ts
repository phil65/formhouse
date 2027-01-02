/** Pure AWS Mapzen Terrarium elevation tile math and bilinear height sampler (no network or image decoder). */
import type { P2 } from '../house/schema.js'
import { clamp, localToWgs84, roundCm } from './project.js'
import type { GeoBbox, GeoOrigin, RequestSpec } from './types.js'

/** Public AWS Open Data Terrarium tile URL template (no API key required). */
export const TERRARIUM_URL_TEMPLATE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'

/** One slippy-map Terrarium tile coordinate and its pure HTTP request descriptor. */
export interface TerrariumTileSpec {
  z: number
  x: number
  y: number
  /** Geographic bounds [west, south, east, north] of this tile in WGS84 degrees. */
  bbox: GeoBbox
  request: RequestSpec
}

/** A decoded Terrarium tile supplied by the host (typically 256 x 256 RGBA pixels from canvas/sharp/png). */
export interface DecodedTerrariumTile {
  z: number
  x: number
  y: number
  width: number
  height: number
  /** Interleaved RGBA or RGB bytes (length >= width * height * stride). */
  data: Uint8Array | Uint8ClampedArray
  /** Bytes per pixel (default 4 for RGBA; 3 for RGB). */
  stride?: 3 | 4
}

export interface TerrariumTileOptions {
  /** Slippy zoom level (0 to 15; default 14, ~10 m ground resolution at mid-latitudes). */
  zoom?: number
  /** Custom tile URL template with `{z}`, `{x}`, `{y}` placeholders. */
  urlTemplate?: string
}

const DEG = Math.PI / 180
const MAX_LAT = 85.05112878

/** Convert WGS84 (lon, lat) to fractional Web Mercator tile coordinates [fx, fy] at zoom `z`. */
export function lonLatToTileFraction(lon: number, lat: number, z: number): P2 {
  const n = 2 ** z
  const clampedLat = clamp(lat, -MAX_LAT, MAX_LAT)
  const rad = clampedLat * DEG
  const fx = ((lon + 180) / 360) * n
  const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n
  return [fx, fy]
}

/** Convert integer Web Mercator tile (z, x, y) to its WGS84 bounding box [west, south, east, north]. */
export function tileBbox(z: number, x: number, y: number): GeoBbox {
  const n = 2 ** z
  const west = (x / n) * 360 - 180
  const east = ((x + 1) / n) * 360 - 180
  const north = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI
  const south = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI
  return [west, south, east, north]
}

/** Decode a single Terrarium RGB pixel into elevation in metres above sea level. */
export function decodeTerrariumPixel(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768
}

/** Compute the Terrarium tiles covering a WGS84 bounding box, with pure RequestSpecs for each tile. */
export function terrariumTilesFor(bbox: GeoBbox, options: TerrariumTileOptions = {}): TerrariumTileSpec[] {
  const z = Math.round(clamp(options.zoom ?? 14, 0, 15))
  const template = options.urlTemplate ?? TERRARIUM_URL_TEMPLATE
  const n = 2 ** z
  const [west, south, east, north] = bbox

  const [fxWest, fyNorth] = lonLatToTileFraction(west, north, z)
  const [fxEast, fySouth] = lonLatToTileFraction(east, south, z)

  const xWest = clamp(Math.floor(fxWest), 0, n - 1)
  const xEast = clamp(Math.floor(fxEast), 0, n - 1)
  const y0 = clamp(Math.floor(Math.min(fyNorth, fySouth)), 0, n - 1)
  const y1 = clamp(Math.floor(Math.max(fyNorth, fySouth)), 0, n - 1)

  // Handle antimeridian-crossing bboxes (west > east) by wrapping from xWest..n-1 and 0..xEast.
  const xRanges: [number, number][] =
    west > east
      ? [
          [xWest, n - 1],
          [0, xEast],
        ]
      : [[Math.min(xWest, xEast), Math.max(xWest, xEast)]]

  const tiles: TerrariumTileSpec[] = []
  // Cap at 64 tiles so accidental continent-wide boxes cannot OOM a browser.
  for (let y = y0; y <= y1 && tiles.length < 64; y++) {
    for (const [rx0, rx1] of xRanges) {
      for (let x = rx0; x <= rx1 && tiles.length < 64; x++) {
        const url = template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
        tiles.push({
          z,
          x,
          y,
          bbox: tileBbox(z, x, y),
          request: { url, method: 'GET' },
        })
      }
    }
  }
  return tiles
}

function sampleTile(tile: DecodedTerrariumTile, u: number, v: number): number {
  const stride = tile.stride ?? 4
  const px = clamp(u * (tile.width - 1), 0, tile.width - 1)
  const py = clamp(v * (tile.height - 1), 0, tile.height - 1)
  const x0 = Math.floor(px)
  const y0 = Math.floor(py)
  const x1 = Math.min(tile.width - 1, x0 + 1)
  const y1 = Math.min(tile.height - 1, y0 + 1)
  const tx = px - x0
  const ty = py - y0

  const at = (ix: number, iy: number): number => {
    const idx = (iy * tile.width + ix) * stride
    return decodeTerrariumPixel(tile.data[idx] ?? 128, tile.data[idx + 1] ?? 0, tile.data[idx + 2] ?? 0)
  }

  const h00 = at(x0, y0)
  const h10 = at(x1, y0)
  const h01 = at(x0, y1)
  const h11 = at(x1, y1)
  const top = h00 + (h10 - h00) * tx
  const bottom = h01 + (h11 - h01) * tx
  return top + (bottom - top) * ty
}

export interface TerrariumSamplerOptions {
  /** Explicit reference elevation in metres above sea level that maps to local z = 0. */
  baseElevation?: number
}

export interface TerrariumSamplerResult {
  /** Absolute elevation in metres above sea level at local [east, north], or undefined outside loaded tiles. */
  absoluteAt: (east: number, north: number) => number | undefined
  /** Relative elevation in metres above `baseElevation` (ready to pass directly as `ImportOptions.elevationAt`). */
  elevationAt: (east: number, north: number) => number
  /** Reference elevation in metres above sea level corresponding to local z = 0. */
  baseElevation: number
}

/**
 * Create a bilinear elevation sampler from host-decoded Terrarium tiles, ready to pass into
 * `ImportOptions.elevationAt`. When neither `options.baseElevation` nor a non-zero `origin.elevation`
 * is provided, the sampled elevation at `[0, 0]` (or the minimum across loaded tiles when `[0, 0]` is
 * outside) is used as the zero reference so local heights stay cleanly near 0.
 */
export function terrariumSampler(
  tiles: readonly DecodedTerrariumTile[],
  origin: Pick<GeoOrigin, 'lon' | 'lat'> & { elevation?: number },
  options: TerrariumSamplerOptions = {},
): TerrariumSamplerResult {
  const byKey = new Map<string, DecodedTerrariumTile>()
  const validTiles: DecodedTerrariumTile[] = []
  let zoom = tiles[0]?.z ?? 14
  for (const tile of tiles) {
    if (tile.width < 1 || tile.height < 1) continue
    const stride = tile.stride ?? 4
    if (tile.data.length < tile.width * tile.height * stride) continue
    zoom = tile.z
    byKey.set(`${tile.z}/${tile.x}/${tile.y}`, tile)
    validTiles.push(tile)
  }

  const n = 2 ** zoom
  const absoluteAt = (east: number, north: number): number | undefined => {
    const [lon, lat] = localToWgs84([east, north], origin)
    const [fx, fy] = lonLatToTileFraction(lon, lat, zoom)
    const rawTx = Math.floor(fx)
    const tx = ((rawTx % n) + n) % n
    const ty = Math.floor(fy)
    const tile = byKey.get(`${zoom}/${tx}/${ty}`)
    if (!tile) return undefined
    return roundCm(sampleTile(tile, fx - rawTx, fy - ty))
  }

  const tileMinElevation = (): number | undefined => {
    let min = Infinity
    for (const tile of validTiles) {
      for (const u of [0, 0.5, 1]) {
        for (const v of [0, 0.5, 1]) {
          const h = sampleTile(tile, u, v)
          if (h < min) min = h
        }
      }
    }
    return Number.isFinite(min) ? roundCm(min) : undefined
  }

  const baseElevation =
    options.baseElevation !== undefined
      ? options.baseElevation
      : origin.elevation !== undefined && origin.elevation !== 0
        ? origin.elevation
        : (absoluteAt(0, 0) ?? tileMinElevation() ?? 0)
  const elevationAt = (east: number, north: number): number => {
    const abs = absoluteAt(east, north)
    return abs === undefined ? 0 : roundCm(abs - baseElevation)
  }

  return { absoluteAt, elevationAt, baseElevation }
}
