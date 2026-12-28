/** What the houses stand on: the ground with its hills, the paved square and the ways. */
import * as THREE from 'three'
import type { P2 } from '../../house/schema.js'
import { heightAt, nearestOn } from '../../scenery/ground.js'
import type { Grown, Way } from '../../scenery/schema.js'
import type { Steps } from '../../steps.js'
import type { Materials } from '../types.js'

/** The ground goes on as at its edge, in larger and larger cells: nobody sees where the place ends. */
const BEYOND = [6, 16, 34, 70, 140, 280]
/** Above the ground: a way, and the square over the ways that begin in it. */
const WAY = 0.06
const SQUARE = 0.1
/** Metres between the cuts of a way, and the cuts across it as shares of its width; its edges go into the ground. */
const PIECE = 1
/** The ground under a way is lower than one walks: on a slope no corner of it comes through. */
const SUNK = 0.3
const ACROSS = [
  [-0.57, -0.35],
  [-0.48, WAY],
  [-0.24, WAY],
  [0, WAY],
  [0.24, WAY],
  [0.48, WAY],
  [0.57, -0.35],
] as const

/** Points of the plan with their heights in rows of the same length, as one skin seen from above. */
function skin(
  points: [x: number, y: number, z: number][],
  row: number,
  uvs: P2[],
  material: THREE.Material,
): THREE.Mesh {
  const index: number[] = []
  for (let i = 0; i + row < points.length; i++) {
    if (i % row === row - 1) continue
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

/** The points of a grid that are under a way, by their number. Looks only at those around each piece of it. */
function underWay({ line, wide }: Way, grid: number[]): number[] {
  const most = wide / 2 - 0.25
  const near = (a: number, b: number) =>
    grid.flatMap((n, i) => (n > Math.min(a, b) - most && n < Math.max(a, b) + most ? [i] : []))
  return line.slice(1).flatMap((b, k) => {
    const a = line[k]!
    const across = near(a[0], b[0])
    return near(a[1], b[1]).flatMap((j) =>
      across.filter((i) => nearestOn([a, b], [grid[i]!, grid[j]!]).far < most).map((i) => j * grid.length + i),
    )
  })
}

function* groundOf(grown: Grown, lib: Materials): Steps<THREE.Mesh> {
  const { size, count } = grown.ground
  const inner = Array.from({ length: count + 1 }, (_, i) => (i / count - 0.5) * size)
  const line = [...BEYOND.toReversed().map((far) => -size / 2 - far), ...inner, ...BEYOND.map((far) => size / 2 + far)]
  const under = new Set<number>()
  for (const way of grown.ways) {
    for (const i of underWay(way, line)) under.add(i)
    yield
  }
  const points: [number, number, number][] = []
  for (const y of line) {
    for (const x of line) points.push([x, y, heightAt(grown, [x, y]) - (under.has(points.length) ? SUNK : 0)])
    yield
  }
  const uvs = points.map(([x, y]): P2 => [x, y])
  return skin(points, line.length, uvs, lib.get('grass'))
}

function wayOf(grown: Grown, { line, wide }: Way, lib: Materials): THREE.Mesh {
  const points: [number, number, number][] = []
  const uvs: P2[] = []
  let run = 0
  // Beyond the edge of the ground it goes straight on, as far as the haze.
  const [last, before] = [line.at(-1)!, line.at(-2)!]
  const on = 40
  const ends: P2[] = [...line, [last[0] + (last[0] - before[0]) * on, last[1] + (last[1] - before[1]) * on]]
  for (let i = 1; i < ends.length; i++) {
    const [a, b] = [ends[i - 1]!, ends[i]!]
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    // Across in the direction between that of this piece and that of the one before: no gaps in bends.
    const pieces = Math.ceil(long / PIECE)
    for (let k = i === 1 ? 0 : 1; k <= pieces; k++) {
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
  return skin(points, ACROSS.length, uvs, lib.get('gravel'))
}

/** The direction to the right of a line at one of its points. */
function across(line: P2[], i: number): P2 {
  const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!]
  const long = Math.hypot(b[0] - a[0], b[1] - a[1])
  return [(b[1] - a[1]) / long, (a[0] - b[0]) / long]
}

function squareOf({ square }: Grown, lib: Materials): THREE.Mesh {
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
    lib.get('paving'),
  )
  mesh.geometry.setIndex([...mesh.geometry.index!.array].toReversed())
  mesh.geometry.computeVertexNormals()
  return mesh
}

export function* landSteps(grown: Grown, lib: Materials): Steps<THREE.Mesh[]> {
  const meshes = [yield* groundOf(grown, lib)]
  for (const way of grown.ways) {
    meshes.push(wayOf(grown, way, lib))
    yield
  }
  return [...meshes, squareOf(grown, lib)]
}
