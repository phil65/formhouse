/** What the houses stand on: the ground with its hills, the paved square and the ways. */
import * as THREE from 'three'
import type { P2, Surface } from '../../house/schema.js'
import { farFrom, onPlan } from '../../scenery/box.js'
import { cutsOf, heightAt, nearestOn } from '../../scenery/ground.js'
import { groundSurfaces, patchesOf } from '../../scenery/kinds.js'
import type { Box, Grown, Way } from '../../scenery/schema.js'
import { drawnLine, EDGE, LEVEL, SQUARE, WAY } from '../../scenery/stand.js'
import type { Steps } from '../../steps.js'
import type { Materials } from '../types.js'
import { waterOf } from './water.js'

/** Metres between the cuts of a way, and the cuts across it as shares of its width; its edges go into the ground. */
const PIECE = 1
/** The ground under a way is lower than one walks: on a slope no corner of it comes through. */
const SUNK = 0.3
const ACROSS = [
  [-EDGE.share, EDGE.up],
  [-LEVEL, WAY],
  [-LEVEL / 2, WAY],
  [0, WAY],
  [LEVEL / 2, WAY],
  [LEVEL, WAY],
  [EDGE.share, EDGE.up],
] as const

/** Points of the plan with their heights in rows of the same length, as one skin seen from above. */
function skin(
  points: [x: number, y: number, z: number][],
  row: number,
  uvs: P2[],
  material: THREE.Material,
  /** Points at which a new one begins. */
  gaps: readonly number[] = [],
): THREE.Mesh {
  const index: number[] = []
  for (let i = 0; i + row < points.length; i++) {
    if (i % row === row - 1 || gaps.some((gap) => i < gap && i + row >= gap)) continue
    // Cut from the north-west to the south-east, as `heightAt` has it.
    index.push(i, i + 1, i + row, i + 1, i + row + 1, i + row)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      points.flatMap(([x, y, z]) => [x, z, -y]),
      3,
    ),
  )
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

/** Whether a piece of a way is on one of its bridges. */
function overBridge({ water }: Grown, way: Way): (a: P2, b: P2) => boolean {
  const decks = (water?.bridges ?? []).filter((deck) => deck.way === way.id)
  return (a, b) => decks.some((deck) => farFrom(deck, a) + farFrom(deck, b) === 0)
}

/** The points of a grid that are under a way, by their number. Looks only at those around each piece of it. */
function underWay({ line, wide }: Way, grid: number[], isOver: (a: P2, b: P2) => boolean): number[] {
  const most = wide / 2 - 0.25
  const near = (a: number, b: number) =>
    grid.flatMap((n, i) => (n > Math.min(a, b) - most && n < Math.max(a, b) + most ? [i] : []))
  return line.slice(1).flatMap((b, k) => {
    const a = line[k]!
    if (isOver(a, b)) return []
    const across = near(a[0], b[0])
    return near(a[1], b[1]).flatMap((j) =>
      across.filter((i) => nearestOn([a, b], [grid[i]!, grid[j]!]).far < most).map((i) => j * grid.length + i),
    )
  })
}

function* groundOf(grown: Grown, lib: Materials): Steps<THREE.Mesh[]> {
  const line = cutsOf(grown.ground)
  const under = new Set<number>()
  for (const way of grown.ways) {
    for (const i of underWay(way, line, overBridge(grown, way))) under.add(i)
    yield
  }
  const points: [number, number, number][] = []
  for (const y of line) {
    for (const x of line) points.push([x, y, heightAt(grown, [x, y]) - (under.has(points.length) ? SUNK : 0)])
    yield
  }
  const uvs = points.map(([x, y]): P2 => [x, y])
  const made = groundSurfaces(grown.ground)
  const ground = skin(points, line.length, uvs, lib.get(made.ground))
  const fading = (surface: Surface) => lib.fading?.(surface) ?? lib.get(surface)
  const cover = patchesOf(grown)
  const [water] = grown.water?.waters ?? []
  const all = [ground]
  if (cover && made.patches) {
    yield
    const paved = pavedIn(grown)
    all.push(
      patchesOn(
        ground,
        points.map(([x, y, z]) =>
          paved.reduce(
            (most, box) => Math.min(most, (farFrom(box, [x, y]) - CLEAR) / 2),
            // Nothing grows where the ground goes down to water.
            water ? Math.min(cover([x, y]), (z - water.level - DRY) / 0.3) : cover([x, y]),
          ),
        ),
        fading(made.patches),
      ),
    )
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

/** Metres above the water from which on there are patches, and up to which its bed goes. */
const DRY = 0.5
const WET = 0.2
/** Metres around paving without patches: more than a cell of the ground from corner to corner. */
const CLEAR = 3.2
/** The terraces and yards of the houses that lie on the ground: patches would cover them. Nothing where there are no patches. */
export const pavedIn = ({ ground, houses }: Grown): Box[] =>
  groundSurfaces(ground).patches
    ? houses.flatMap(({ at, rotation, walls, house }) =>
        house.scene.zones
          .filter(({ elevation = 0 }) => elevation < 0.05)
          .map(({ outline }) => {
            const [xs, ys] = [outline.map(([x]) => x), outline.map(([, y]) => y)]
            const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
            const middle: P2 = [(west + east - walls[0] - walls[2]) / 2, (south + north - walls[1] - walls[3]) / 2]
            return { at: onPlan({ at, rotation }, middle), rotation, half: [(east - west) / 2, (north - south) / 2] }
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
  const lists = { position: [points, 3], normal: [normals, 3], uv: [uvs, 2], color: [colors, 4] } as const
  for (const [name, [list, size]] of Object.entries(lists))
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(list!, size))
  geometry.computeBoundingSphere()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

function wayOf(grown: Grown, way: Way, lib: Materials): THREE.Mesh {
  const { wide } = way
  const points: [number, number, number][] = []
  const uvs: P2[] = []
  /** Where it goes on after a bridge. */
  const gaps: number[] = []
  let run = 0
  const ends = drawnLine(way)
  const isOver = overBridge(grown, way)
  for (let i = 1; i < ends.length; i++) {
    const [a, b] = [ends[i - 1]!, ends[i]!]
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    // Over water there is only the bridge, which goes from one point of it to the next.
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
      for (const [share, up] of ACROSS) {
        const at: P2 = [a[0] + (b[0] - a[0]) * t + nx * share * wide, a[1] + (b[1] - a[1]) * t + ny * share * wide]
        points.push([...at, heightAt(grown, at) + up])
        uvs.push([share * wide, run + long * t])
      }
    }
    run += long
  }
  // Row by row to the right-hand side of the one before: seen from above.
  return skin(points, ACROSS.length, uvs, lib.get(groundSurfaces(grown.ground).way), gaps)
}

/** The direction to the right of a line at one of its points. */
function across(line: P2[], i: number): P2 {
  const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!]
  const long = Math.hypot(b[0] - a[0], b[1] - a[1])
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
  const meshes = yield* groundOf(grown, lib)
  for (const way of grown.ways) {
    meshes.push(wayOf(grown, way, lib))
    yield
  }
  return [...meshes, squareOf(grown, lib), ...(yield* waterOf(grown, lib))]
}
