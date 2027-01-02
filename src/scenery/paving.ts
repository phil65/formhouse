/** Lay all roads first. A pavement gets only what is left, even when it is flush with the road. */
import { counterClockwise } from '../house/clipping.js'
import { cross2 } from '../house/convex.js'
import { bounds } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import { reach } from './dice.js'
import { heightAt } from './ground.js'
import { groundSurfaces, kerbstone, roadSurface } from './kinds.js'
import { isRoad, type Paved, type Paving, visitCells } from './paved.js'
import { type Cuts, cutsOfStreets } from './paving-cuts.js'
import { roundCorners } from './paving-corners.js'
import { toFronts } from './paving-fronts.js'
import { finishEdges } from './paving-edges.js'
import type { Grown, Way } from './schema.js'
import { distinctWay, drawnLine, overBridge, WAY } from './stand.js'
import { between } from './water/canals.js'
import { walkOn } from './ways.js'

interface Station {
  p: P2
  left: P2
  height: number
  beyond: boolean
  gap: boolean
}

function stationsOf(grown: Grown, way: Way) {
  const line = drawnLine(way)
  const over = overBridge(grown, way)
  const normals = line.slice(1).map(([x, y], i): P2 => {
    const [u, v] = line[i]!
    const length = reach(x - u, y - v) || 1
    return [(v - y) / length, (x - u) / length]
  })
  // A shared cut at a bend. Limit the length of the mitre at a hairpin.
  const left = line.map((_, i): P2 => {
    const [a, b] = normals[i - 1] ?? normals[0]!
    const [c, d] = normals[i] ?? normals.at(-1)!
    const scale = 1 + a * c + b * d
    return scale < 0.5 ? [c, d] : [(a + c) / scale, (b + d) / scale]
  })
  const stations: Station[] = []
  const first = way.through ? 1 : 0
  const last = first + way.line.length - 1
  const level = (i: number) => way.levels?.[Math.min(last, Math.max(first, i)) - first]
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!,
      b = line[i]!
    const gap = over(a, b)
    const count = i <= first || i > last ? 1 : Math.ceil(reach(b[0] - a[0], b[1] - a[1]) / 2.5)
    const low = level(i - 1),
      high = level(i)
    for (let k = i === 1 ? 0 : 1; k <= count; k++) {
      const t = k / count
      const p = between(a, b, t)
      const height = WAY + (low === undefined || high === undefined ? heightAt(grown, p) : low + (high - low) * t)
      stations.push({
        p,
        left: between(left[i - 1]!, left[i]!, t),
        height,
        beyond: i - 1 + t < first || i - 1 + t > last,
        gap,
      })
    }
  }
  return stations
}

function widths(stations: Station[], way: Way, side: number, cuts: Cuts) {
  const walk = walkOn(way, side)
  const half = way.wide / 2
  if (walk !== 'fronts') return stations.map(() => half + walk)
  const rays = stations.map(({ p, left: [x, y], beyond }) => {
    const scale = reach(x, y) || 1
    if (beyond) return { wall: Infinity, stop: Infinity, scale }
    return { ...cuts.distances(p, [(side * x) / scale, (side * y) / scale], way.id), scale }
  })
  return rays.map(({ wall, stop, scale }, i) => {
    if (stations[i]!.beyond) return half + 2
    if (!Number.isFinite(wall)) {
      const near = rays
        .slice(Math.max(0, i - 4), i + 5)
        .map((r) => r.wall)
        .filter(Number.isFinite)
        .sort((a, b) => a - b)
      if (near.length >= 3) wall = (near[Math.floor((near.length - 1) / 2)]! + near[Math.floor(near.length / 2)]!) / 2
    }
    const far = Number.isFinite(wall) ? (wall + 0.4) / scale : half + 2
    return Math.max(half, Math.min(far, stop / scale))
  })
}

const at = ({ p, left }: Station, by: number): P2 => [p[0] + by * left[0], p[1] + by * left[1]]

/** The first two corners are at the same station. Cuts leave this plane alone. */
function triangle(a: P2, b: P2, c: P2, z: number, end: number): Pick<Paved, 'outline' | 'plane'> | undefined {
  const twice = cross2(a, b, c)
  if (Math.abs(twice) < 0.002) return
  const slope = (end - z) / twice
  const x = (a[1] - b[1]) * slope,
    y = (b[0] - a[0]) * slope
  return { outline: counterClockwise([a, b, c]), plane: [z - x * a[0] - y * a[1], x, y] }
}

const samePlane = (a: Paved['plane'], b: Paved['plane']) => a.every((n, i) => Math.abs(n - b[i]!) < 1e-10)
const convex = (a: P2, b: P2, c: P2, d: P2) =>
  cross2(a, b, c) * cross2(c, d, a) > 0 && cross2(b, c, d) * cross2(d, a, b) > 0

const order = { street: 0, lane: 1, alley: 2, footpath: 3, stairs: 4 }

export function pavingOf(grown: Grown): Paving {
  const cuts = cutsOfStreets(grown)
  const paving: Paving = { pieces: [], cells: {}, kerbs: [], edges: [] }
  const roads = grown.ways
    .filter((way) => isRoad(grown, way))
    .map(distinctWay)
    .filter((way) => way.line.length > 1)
    .sort(
      (a, b) =>
        order[a.is ?? 'lane'] - order[b.is ?? 'lane'] || b.wide - a.wide || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
  const rows = roads.map((way) => ({ way, stations: stationsOf(grown, way), road: roadSurface(grown, way) }))
  const square = groundSurfaces(grown.ground).square
  function put(piece: Paved, island = false) {
    const walk = piece.is === 'walk'
    const rest = cuts.free(piece.outline, walk)
    for (const outline of rest) {
      const index = paving.pieces.length
      const made = { ...piece, outline }
      paving.pieces.push(made)
      if (island) cuts.add(outline, 'laid', piece.way, made)
      visitCells(bounds(outline), (key) => (paving.cells[key] ??= []).push(index))
    }
    if (!island && rest.length) cuts.add(piece.outline, walk ? 'laid' : 'road', piece.way)
  }
  function lay(row: (typeof rows)[number], side: number) {
    const { way, stations, road } = row
    const rise = side ? (way.kerb ?? 0.12) : 0
    const surface = rise ? square : road
    const half = way.wide / 2
    const far = side ? widths(stations, way, side, cuts) : undefined
    const fronts = side !== 0 && walkOn(way, side) === 'fronts'
    const add = (part: ReturnType<typeof triangle>) => {
      if (part) put({ way: way.id, is: side ? 'walk' : 'road', surface, ...part })
    }
    for (let i = 1; i < stations.length; i++) {
      const start = stations[i - 1]!,
        end = stations[i]!
      if (end.gap) continue
      const extension = fronts && (start.beyond || end.beyond)
      const outside = (k: number) => (far ? side * (extension ? half + 2 : far[k]!) : half)
      const inner = (side || -1) * half
      const a = at(start, inner),
        b = at(start, outside(i - 1))
      const c = at(end, outside(i)),
        d = at(end, inner)
      const first = triangle(a, b, c, start.height + rise, end.height + rise)
      const second = triangle(c, d, a, end.height + rise, start.height + rise)
      // On the same plane we can cut both triangles at once.
      if (first && second && samePlane(first.plane, second.plane) && convex(a, b, c, d))
        add({ plane: first.plane, outline: counterClockwise([a, b, c, d]) })
      else {
        add(first)
        add(second)
      }
    }
  }
  for (const row of rows) lay(row, 0)
  roundCorners(grown, roads, paving, cuts, put)
  for (const row of rows) for (const side of [1, -1]) if (walkOn(row.way, side)) lay(row, side)
  toFronts(grown, roads, cuts, put)
  cuts.index(paving.pieces)
  finishEdges(grown, paving, cuts, kerbstone(grown.ground), (piece) => put(piece, true))
  return paving
}
