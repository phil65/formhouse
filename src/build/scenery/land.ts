/** What the houses stand on: the ground with its hills, the paved square and the ways. */
import * as THREE from 'three'
import type { P2, Surface } from '../../house/schema.js'
import { onPlan } from '../../scenery/box.js'
import { reach, towards } from '../../scenery/dice.js'
import { canalMeshes, cutGround } from './canals.js'
import { cutsOf, heightAt, landAt, nearestOn } from '../../scenery/ground.js'
import { type GroundKind, groundSurfaces, roadSurface, patchesOf } from '../../scenery/kinds.js'
import type { Box, Grown, Way } from '../../scenery/schema.js'
import { drawnLine, drawnWidth, EDGE, LEVEL, outOf, overBridge, SQUARE, wayUp } from '../../scenery/stand.js'
import type { Steps } from '../../steps.js'
import { Builder } from '../geometry.js'
import { hillside } from '../materials.js'
import type { Land, Materials } from '../types.js'
import { pavementsOf } from './city.js'
import { cutSurfaces, foundations } from './cut.js'
import { horizonOf } from './horizon.js'
import { outskirtsMeshes } from './outskirts.js'
import { railSteps } from './rails.js'
import { isRoad, pavingAt } from '../../scenery/paved.js'
import { streetMeshes } from './paving.js'
import { raisedWay } from './terraces.js'
import { waterOf } from './water.js'
import { housesOf } from './winter.js'

/** Metres between the cuts of a way, and the cuts across it as shares of its width; its edges go into the ground. */
const PIECE = 1
/** The ground under a way is lower than one walks: on a slope no corner of it comes through. */
const SUNK = 0.3
export const ACROSS = [-EDGE.share, -LEVEL, -LEVEL / 2, 0, LEVEL / 2, LEVEL, EDGE.share]
/** In a city also so many metres beside it: there it lies lower than the ground, and pavements cover the edge of that. */
const BESIDE = 2.9

/** Points of the plan with their heights in rows of the same length, as one skin seen from above. */
function skin(
  points: [x: number, y: number, z: number][],
  row: number,
  uvs: P2[],
  material: THREE.Material,
  /** Points at which a new one begins. */
  gaps: readonly number[] = [],
  cuts?: Grown,
): THREE.Mesh {
  const index: number[] = []
  const stops = gaps.length ? new Set(gaps) : undefined
  for (let i = 0; i + row < points.length; i++) {
    if (i % row === row - 1 || stops?.has(i - (i % row) + row)) continue
    // Cut from the north-west to the south-east, as `heightAt` has it.
    index.push(i, i + 1, i + row, i + 1, i + row + 1, i + row)
  }
  const faces = cuts ? cutGround(cuts, points, uvs, index) : index
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      points.flatMap(([x, y, z]) => [x, z, -y]),
      3,
    ),
  )
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2))
  geometry.setIndex(faces)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

/** Whether a piece of a way of a city is on one that crosses it and comes before it: that is drawn there. */
function inAnother({ city, ways }: Grown, way: Way): (a: P2, b: P2) => boolean {
  const before = city ? ways.slice(0, ways.indexOf(way)) : []
  return (a, b) => before.some(({ line, wide }) => [a, b].every((p) => nearestOn(line, p).far < wide * LEVEL + 0.02))
}

/** The points of a grid that are under a way, by their number. Looks only at those around each piece of it. */
function underWay(
  { line, wide }: Way,
  grid: number[],
  isOver: (a: P2, b: P2) => boolean,
  city: Grown['city'],
): number[] {
  const [least, most] = [wide / 2 - 0.25, wide / 2 + (city ? BESIDE : -0.25)]
  const isUnder = (p: P2, far: number) => far < least || (far < most && city !== undefined && outOf(city, p) < 0)
  const near = (a: number, b: number) =>
    grid.flatMap((n, i) => (n > Math.min(a, b) - most && n < Math.max(a, b) + most ? [i] : []))
  return line.slice(1).flatMap((b, k) => {
    const a = line[k]!
    if (isOver(a, b)) return []
    const across = near(a[0], b[0])
    return near(a[1], b[1]).flatMap((j) =>
      across
        .filter((i) => isUnder([grid[i]!, grid[j]!], nearestOn([a, b], [grid[i]!, grid[j]!]).far))
        .map((i) => j * grid.length + i),
    )
  })
}

/** Turf raises the slope (1 minus the upward normal) at which earth shows through. */
const EXPOSED: Record<GroundKind, [earth: Surface, rock: Surface, turf?: number]> = {
  meadow: ['sand:#706c60', 'gravel:#88867d', 0.2],
  heath: ['sand:#a98c66', 'gravel:#a48b73'],
  beach: ['sand:#cdb387', 'gravel:#baa381'],
  desert: ['sand:#bd8455', 'gravel:#ae7149'],
  snow: ['sand:#928679', 'gravel:#80838a'],
}

function* groundOf(grown: Grown, lib: Materials): Steps<THREE.Mesh[]> {
  const line = cutsOf(grown.ground)
  const under = new Set<number>()
  for (const way of grown.ways) {
    if (way.levels || (grown.paving && isRoad(grown, way))) continue
    for (const i of underWay({ ...way, wide: drawnWidth(grown, way) }, line, overBridge(grown, way), grown.city))
      under.add(i)
    yield
  }
  const points: [number, number, number][] = []
  for (const y of line) {
    for (const x of line) points.push([x, y, landAt(grown, [x, y]) - (under.has(points.length) ? SUNK : 0)])
    yield
  }
  const uvs = points.map(([x, y]): P2 => [x, y])
  const made = groundSurfaces(grown.ground)
  const [water] = grown.water?.waters ?? []
  const [earth, rock, turf = 0] = EXPOSED[grown.ground.kind ?? 'meadow']
  const base = lib.get(made.ground)
  const ground = skin(points, line.length, uvs, base, [], grown.layout?.canals ? grown : undefined)
  // Below 20 degrees even the lightest grains in the shader expose no earth.
  const normals = ground.geometry.getAttribute('normal')
  const hills = water || normals.array.some((n, i) => i % 3 === 1 && n < 0.94)
  const shade = (material: THREE.Material, lift = 0) =>
    hills ? hillside(material, earth, rock, turf, (water?.level ?? -1e3) + lift) : material
  ground.material = shade(base)
  const fading = (surface: Surface) => shade(lib.fading?.(surface) ?? lib.get(surface), OVER)
  const cover = patchesOf(grown)
  const all = [ground]
  if (cover && made.patches) {
    yield
    all.push(patchesOn(ground, points.map(coverOf(grown, cover)), fading(made.patches)))
  }
  if (water) {
    yield
    const wet = points.map(([, , z], i) => (water.level + WET - z - (under.has(i) ? SUNK : 0)) / 0.3)
    all.push(patchesOn(ground, wet, fading(grown.water!.bed)))
  }
  if (all.length < 2) return all
  // Before all else that one can see through, such as panes.
  for (const [i, mesh] of all.entries()) mesh.renderOrder = i ? -1 : -2
  return all
}

interface Paved {
  x: number
  y: number
  c: number
  s: number
  hw: number
  hd: number
  /** Half-extents of the box's axis-aligned envelope, adjusted for the rounding of `towards`. */
  rx: number
  ry: number
  scale: number
}

/** How much of the patches there is at a point of the ground: none from 0 down. */
export function coverOf(grown: Grown, cover: (p: P2) => number): (point: [number, number, number]) => number {
  const [water] = grown.water?.waters ?? []
  const paved: Paved[] = pavedIn(grown).map(({ at: [x, y], rotation, half: [hw, hd] }) => {
    const [c, s] = towards(rotation)
    const det = c * c + s * s
    return {
      x,
      y,
      c,
      s,
      hw,
      hd,
      rx: (Math.abs(c) * hw + Math.abs(s) * hd) / det,
      ry: (Math.abs(s) * hw + Math.abs(c) * hd) / det,
      scale: 1 / Math.sqrt(det),
    }
  })
  return ([x, y, z]) => {
    if (pavingAt(grown.paving, [x, y])) return -1
    // Nothing grows where the ground goes down to water.
    let most = water ? Math.min(cover([x, y]), (z - water.level - DRY) / 0.3) : cover([x, y])
    let limit = most * 2 + CLEAR
    if (limit <= 0) return most
    for (const box of paved) {
      const dx = x - box.x
      const dy = y - box.y
      const reachLimit = limit * box.scale + 1e-9
      if (Math.abs(dx) >= box.rx + reachLimit || Math.abs(dy) >= box.ry + reachLimit) continue
      const ox = Math.max(0, Math.abs(dx * box.c + dy * box.s) - box.hw)
      const oy = Math.max(0, Math.abs(dy * box.c - dx * box.s) - box.hd)
      const next = (reach(ox, oy) - CLEAR) / 2
      if (next < most) {
        most = next
        limit = most * 2 + CLEAR
        if (limit <= 0) break
      }
    }
    return most
  }
}

/** The ground as `mesh` has it, the first of `landSteps`, for the blades of grass on it, also beyond the edge. `patches`: they are of grass, else what is between them. */
export function* lieOf(grown: Grown, { geometry }: THREE.Mesh, patches: boolean): Steps<Land> {
  const { size, count } = grown.ground
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const cover = patchesOf(grown)
  const coverAt = cover && coverOf(grown, cover)
  // Vertices added at quay walls come after the grid. Only the grid goes into the texture.
  const row = cutsOf(grown.ground).length
  const points = new Float32Array(row * row * 2)
  for (let i = 0; i < row * row; i++) {
    const [x, z, y] = [position.getX(i), position.getY(i), -position.getZ(i)]
    const share = coverAt?.([x, y, z]) ?? -1
    points[i * 2] = patches ? z + OVER : z
    points[i * 2 + 1] = normal.getY(i) < 0.65 ? -1 : patches ? share : 0.5 - share
    if (i % 1000 === 999) yield
  }
  const [water] = grown.water?.waters ?? []
  return { size, count, points, shore: water ? water.level + WET : -1e3 }
}

/** Metres above the water from which on there are patches, and up to which its bed goes. */
const DRY = 0.5
const WET = 0.2
/** Metres around paving without patches: more than a cell of the ground from corner to corner. */
const CLEAR = 3.2
/** The terraces and yards of the houses that lie on the ground: patches would cover them. Nothing where there are no patches. */
export const pavedIn = (grown: Grown): Box[] =>
  groundSurfaces(grown.ground).patches
    ? housesOf(grown).flatMap(({ at, rotation, walls, house }) =>
        house.scene.zones
          .filter(({ elevation = 0 }) => elevation < 0.05)
          .map(({ outline }) => {
            const [xs, ys] = [outline.map(([x]) => x), outline.map(([, y]) => y)]
            const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
            const middle: P2 = [(west + east - walls[0] - walls[2]) / 2, (south + north - walls[1] - walls[3]) / 2]
            return {
              at: onPlan({ at, rotation }, middle),
              rotation,
              half: [(east - west) / 2, (north - south) / 2],
            }
          }),
      )
    : []

/** So far over the ground, so that nothing flickers. */
const OVER = 0.02
/**
 * What of the ground is covered, cut out along the line where `cover` is 0: so patches have round edges also where a host draws
 * nothing but plain colors. In the alpha of its points they begin softly.
 */
function patchesOn(ground: THREE.Mesh, cover: number[], material: THREE.Material): THREE.Mesh {
  const { position, normal, uv } = ground.geometry.attributes as Record<string, THREE.BufferAttribute>
  const index = ground.geometry.index!
  type Corner = number[]
  const corner = (i: number): Corner => [
    position!.getX(i),
    position!.getY(i) + OVER,
    position!.getZ(i),
    normal!.getX(i),
    normal!.getY(i),
    normal!.getZ(i),
    uv!.getX(i),
    uv!.getY(i),
    cover[i]!,
  ]
  const [points, normals, uvs, colors]: number[][] = [[], [], [], []]
  for (let i = 0; i < index.count; i += 3) {
    const three = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    if (three.every((k) => cover[k]! <= 0)) continue
    const outline: Corner[] = []
    for (const [k, p] of three.map(corner).entries()) {
      const q = corner(three[(k + 1) % 3]!)
      const [from, to] = [p.at(-1)!, q.at(-1)!]
      if (from > 0) outline.push(p)
      if (from > 0 !== to > 0) outline.push(p.map((n, at) => n + ((q[at]! - n) * from) / (from - to)))
    }
    for (let k = 2; k < outline.length; k++)
      for (const [x, y, z, a, b, c, u, v, share] of [outline[0]!, outline[k - 1]!, outline[k]!]) {
        points!.push(x!, y!, z!)
        normals!.push(a!, b!, c!)
        uvs!.push(u!, v!)
        colors!.push(1, 1, 1, Math.min(1, Math.max(0, share!)))
      }
  }
  const geometry = new THREE.BufferGeometry()
  const lists = {
    position: [points, 3],
    normal: [normals, 3],
    uv: [uvs, 2],
    color: [colors, 4],
  } as const
  for (const [name, [list, size]] of Object.entries(lists))
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(list!, size))
  geometry.computeBoundingSphere()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

/** Without the rows that lie on the straight line between those before and after them: on level ground a way needs only a few. */
function thinned(points: [number, number, number][], row: number, uvs: P2[], gaps: number[]) {
  const all = points.map((p, i): number[] => [...p, ...uvs[i]!])
  const isOnLine = (first: number, middle: number, last: number) => {
    const [a, b, c] = [first, middle, last].map((at) => all.slice(at, at + row)) as [number[][], number[][], number[][]]
    const t = (b[0]!.at(-1)! - a[0]!.at(-1)!) / (c[0]!.at(-1)! - a[0]!.at(-1)!)
    return b.every((p, i) => p.every((n, k) => Math.abs(a[i]![k]! + (c[i]![k]! - a[i]![k]!) * t - n) < 1e-4))
  }
  const kept: number[] = []
  for (let at = 0; at < points.length; at += row) {
    const isEnd = at === 0 || at + row >= points.length || gaps.includes(at) || gaps.includes(at + row)
    if (isEnd || !isOnLine(kept.at(-1)!, at, at + row)) kept.push(at)
  }
  const rows = kept.flatMap((at) => Array.from({ length: row }, (_, i) => at + i))
  return {
    points: rows.map((i) => points[i]!),
    uvs: rows.map((i) => uvs[i]!),
    gaps: gaps.map((gap) => kept.filter((at) => at < gap).length * row),
  }
}

interface Rows {
  points: [number, number, number][]
  uvs: P2[]
  /** Points at which it goes on after a bridge. */
  gaps: number[]
}

/** A way cut across again and again: `ACROSS.length` points each time, from its left to its right. */
export function rowsOf(grown: Grown, way: Way): Rows {
  const wide = drawnWidth(grown, way)
  const points: [number, number, number][] = []
  const uvs: P2[] = []
  const gaps: number[] = []
  let run = 0
  const ends = drawnLine(way).filter(
    (p, i, all) => !i || Math.hypot(p[0] - all[i - 1]![0], p[1] - all[i - 1]![1]) >= 1e-6,
  )
  const [isOnBridge, isInAnother] = [overBridge(grown, way), inAnother(grown, way)]
  const isOver = (a: P2, b: P2) => isOnBridge(a, b) || isInAnother(a, b)
  for (let i = 1; i < ends.length; i++) {
    const [a, b] = [ends[i - 1]!, ends[i]!]
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    // Over water there is only the bridge, which goes from one point of it to the next; and where two ways cross, the first of them.
    if (isOver(a, b)) {
      gaps.push(points.length)
      run += long
      continue
    }
    // Across in the direction between that of this piece and that of the one before: no gaps in bends.
    const pieces = Math.ceil(long / PIECE)
    for (let k = i === 1 || gaps.at(-1) === points.length ? 0 : 1; k <= pieces; k++) {
      const t = k / pieces
      const [p, q] = [across(ends, i - 1), across(ends, i)]
      const [nx, ny] = [p[0] * (1 - t) + q[0] * t, p[1] * (1 - t) + q[1] * t]
      const middle: P2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      const level = wayUp(grown, middle)
      for (const share of ACROSS) {
        const at: P2 = [middle[0] + nx * share * wide, middle[1] + ny * share * wide]
        const up = Math.abs(share) > LEVEL ? EDGE.up : level
        points.push([...at, heightAt(grown, at) + up])
        uvs.push([share * wide, run + long * t])
      }
    }
    run += long
  }
  return { points, uvs, gaps }
}

/** The direction to the right of a line at one of its points. */
function across(line: P2[], i: number): P2 {
  const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!]
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [(b[1] - a[1]) / long, (a[0] - b[0]) / long]
}

function squareOf({ square, ground }: Grown, lib: Materials): THREE.Mesh {
  // From the middle, with an edge that goes into the ground.
  const rim = [...square, square[0]!]
  const rows: [number, number, number][][] = [
    rim.map(() => [0, 0, SQUARE]),
    rim.map(([x, y]) => [x, y, SQUARE]),
    rim.map(([x, y]) => [x * 1.01, y * 1.01, -0.1]),
  ]
  const points = rows.flat()
  // Around to the left, outwards to the right.
  const mesh = skin(
    points,
    rim.length,
    points.map(([x, y]): P2 => [x, y]),
    lib.get(groundSurfaces(ground).square),
  )
  mesh.geometry.setIndex([...mesh.geometry.index!.array].toReversed())
  mesh.geometry.computeVertexNormals()
  return mesh
}

export function* landSteps(grown: Grown, lib: Materials): Steps<THREE.Mesh[]> {
  const { regions } = grown
  if (regions) grown = { ...grown, regions: undefined }
  const meshes = yield* groundOf(grown, lib)
  const groundCount = grown.paving ? meshes.length : 0
  if (grown.paving)
    yield* cutSurfaces(
      regions ?? [],
      meshes.map((m) => m.geometry),
      grown.paving,
    )
  const raised = new Builder()
  const ways = new Map<THREE.Material, Rows>()
  for (const way of grown.ways) {
    if (grown.paving && isRoad(grown, way)) continue
    if (way.levels) raisedWay(raised, way, grown, lib, overBridge(grown, way))
    else {
      const { points, uvs, gaps } = rowsOf(grown, way)
      // Row by row to the right-hand side of the one before: seen from above.
      const few = thinned(points, ACROSS.length, uvs, gaps)
      if (few.points.length) {
        const material = lib.get(roadSurface(grown, way))
        let all = ways.get(material)
        if (!all) ways.set(material, (all = { points: [], uvs: [], gaps: [] }))
        const base = all.points.length
        if (base) all.gaps.push(base)
        for (const p of few.points) all.points.push(p)
        for (const uv of few.uvs) all.uvs.push(uv)
        for (const gap of few.gaps) all.gaps.push(gap + base)
      }
    }
    yield
  }
  meshes.push(...raised.meshes())
  // At a meeting of two path surfaces, keep the first one. Leave out its sloping margins.
  const earlier: P2[][] = []
  for (const [material, { points, uvs, gaps }] of ways) {
    const row = ACROSS.length
    const path = skin(points, row, uvs, material, gaps)
    meshes.push(path)
    if (!grown.paving || ways.size === 1) continue
    if (earlier.length) yield* cutSurfaces([{ pieces: earlier }], [path.geometry])
    const at = (i: number): P2 => [points[i]![0], points[i]![1]]
    for (let i = row; i < points.length; i += row) {
      if (gaps.includes(i)) continue
      const a = at(i - row + 1),
        b = at(i - 2),
        c = at(i + row - 2),
        d = at(i + 1)
      earlier.push([a, b, d], [b, c, d])
    }
  }
  // A crossing path ends at the paving. Otherwise its strip and the road have the same height.
  if (grown.paving && meshes.length > groundCount)
    yield* cutSurfaces(
      [],
      meshes.slice(groundCount).map((m) => m.geometry),
      grown.paving,
    )
  const flat = [
    ...(grown.layout ? [] : [squareOf(grown, lib)]),
    ...(yield* pavementsOf(grown, lib)),
    ...(yield* outskirtsMeshes(grown, lib)),
    ...(yield* waterOf(grown, lib)),
    ...(grown.layout?.canals ? canalMeshes(grown, lib) : []),
  ]
  if (regions) {
    yield* cutSurfaces(
      regions,
      [...meshes.slice(groundCount), ...flat].map((m) => m.geometry),
    )
    flat.push(...foundations(regions, grown, lib, SUNK))
  }
  if (grown.paving) flat.push(...streetMeshes(grown.paving, grown.ground, meshes[0]!, lib))
  if (grown.rails?.length) flat.push(...(yield* railSteps(grown, lib)))
  return [...meshes, ...flat, ...(yield* horizonOf(grown, lib))]
}
