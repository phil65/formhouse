/** Pictures of shapes from the same sides and at one scale, without a graphics card: a row for the model, a row for the piece. */
import { deflateSync } from 'node:zlib'
import { covered } from './near'
import { boundsOf, type Shape, type V3 } from './mesh'

/** For each picture: what goes to the right, what goes up, and what comes towards who looks at it. */
const [C, S] = [Math.cos(0.55), Math.sin(0.55)]
const [UP, DOWN] = [Math.cos(0.4), Math.sin(0.4)]
export const VIEWS: Record<string, [V3, V3, V3]> = {
  front: [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  right: [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  above: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  angle: [[C, S, 0], [-S * DOWN, C * DOWN, UP], [S * UP, -C * UP, DOWN]],
  behind: [[-C, -S, 0], [S * DOWN, -C * DOWN, UP], [-S * UP, C * UP, DOWN]],
} // prettier-ignore

const ALL = Object.keys(VIEWS)

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const GAP = 12
const PAPER = 250
/** Each point is made of so many by so many. */
const FINE = 2

/** Metres: a step from there on has a line, such as that around a door. */
const STEP = 0.0025

export interface SheetOptions {
  /** Points a picture is wide. */
  cell?: number
  /** Names of `VIEWS`. */
  views?: readonly string[]
  /** All in one light gray, to compare shapes: dark furniture shows none. */
  isPlain?: boolean
  /** One beside the other instead of one below the other. */
  isAcross?: boolean
}

export function sheet(rows: readonly (readonly Shape[])[], options: SheetOptions = {}): Uint8Array {
  const { cell = 360, views = ALL, isPlain = false, isAcross = false } = options
  const bounds = rows.map(boundsOf)
  const [low, high] = [0, 1].map((end) =>
    [0, 1, 2].map((k) => Math[end ? 'max' : 'min'](...bounds.map((one) => one[end]![k]!))),
  ) as [V3, V3]
  const middle = low.map((v, k) => (v + high[k]!) / 2) as V3
  const ends = Array.from({ length: 8 }, (_, i) => low.map((v, k) => ((i >> k) & 1 ? high[k]! : v) - middle[k]!) as V3)
  const [across, down] = isAcross ? [rows.length, views.length] : [views.length, rows.length]
  const [wide, tall] = [cell * across, cell * down]
  const pixels = new Uint8Array(wide * tall * 3)
  for (const [i, name] of views.entries()) {
    const view = VIEWS[name]!
    // Each side as large as it fits, but the same in all rows.
    const reach = Math.max(...ends.flatMap((one) => [Math.abs(dot(one, view[0])), Math.abs(dot(one, view[1]))]))
    for (const [k, shapes] of rows.entries()) {
      const [column, row] = isAcross ? [k, i] : [i, k]
      const one = drawn(shapes, view, middle, cell * FINE, (cell / 2 - GAP) / reach, isPlain)
      for (let y = 0; y < cell; y++)
        for (let x = 0; x < cell * 3; x++)
          pixels[((row * cell + y) * wide + column * cell) * 3 + x] = one[y * cell * 3 + x]!
    }
  }
  return png(pixels, wide, tall)
}

/** What lies in front, and dark lines where one face ends and another begins. */
function drawn(
  shapes: readonly Shape[],
  view: [V3, V3, V3],
  middle: V3,
  size: number,
  scale: number,
  isPlain: boolean,
) {
  const [right, up, near] = view
  // The light comes from the upper left behind who looks; both sides of a face are as bright.
  const light = [0, 1, 2].map((k) => (near[k]! + 0.45 * up[k]! - 0.35 * right[k]!) / 1.15) as V3
  const depth = new Float32Array(size * size).fill(-Infinity)
  const looks = new Float32Array(size * size * 3)
  const colors = new Float32Array(size * size * 3).fill(PAPER)
  for (const { corners, color } of shapes) {
    const own = [1, 3, 5].map((i) => Number.parseInt((isPlain ? '#d9d6cf' : color).slice(i, i + 2), 16))
    // Black and nearly black ones would hide their edges.
    const rgb = own.map((v) => 34 + v * 0.85)
    for (let t = 0; t < corners.length; t += 9) {
      const [a, b, c] = [0, 3, 6].map((i) => middle.map((v, k) => corners[t + i + k]! - v) as V3) as [V3, V3, V3]
      const [u, v] = [b.map((n, k) => n - a[k]!) as V3, c.map((n, k) => n - a[k]!) as V3]
      const cross: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      const length = Math.sqrt(dot(cross, cross)) * (dot(cross, near) < 0 ? -1 : 1) || 1
      const normal = cross.map((n) => n / length) as V3
      // To the right, up, and to who looks.
      const turned = view.map((way) => dot(normal, way)) as V3
      const bright = 0.4 + 0.6 * Math.min(1, Math.abs(dot(normal, light)))
      const flat = [a, b, c].map((one) => [
        size / 2 + dot(one, right) * scale * FINE,
        size / 2 - dot(one, up) * scale * FINE,
      ])
      const far = [a, b, c].map((one) => dot(one, near))
      covered(flat, (x, y, [p, q, r]) => {
        const [i, z] = [y * size + x, p * far[0]! + q * far[1]! + r * far[2]!]
        if (z <= depth[i]!) return
        depth[i] = z
        for (const k of [0, 1, 2]) {
          looks[i * 3 + k] = turned[k]!
          colors[i * 3 + k] = rgb[k]! * bright
        }
      })
    }
  }
  const pixel = 1 / (scale * FINE)
  /** `k`: 0 for the one to the right of `i`, 1 for the one below it. */
  const isEdge = (i: number, j: number, k: 0 | 1) => {
    const [a, b] = [depth[i]!, depth[j]!]
    if (a === -Infinity && b === -Infinity) return false
    if (a === -Infinity || b === -Infinity) return true
    // How much farther a face goes on that far, as it leans.
    const slope = (at: number) => ((k ? 1 : -1) * looks[at * 3 + k]! * pixel) / Math.max(0.05, looks[at * 3 + 2]!)
    const step = b - a
    const isStep = Math.abs(step - slope(i)) > STEP && Math.abs(step - slope(j)) > STEP
    return (
      isStep ||
      looks[i * 3]! * looks[j * 3]! + looks[i * 3 + 1]! * looks[j * 3 + 1]! + looks[i * 3 + 2]! * looks[j * 3 + 2]! <
        0.8
    )
  }
  const cell = size / FINE
  const small = new Uint8Array(cell * cell * 3)
  const sums = new Float32Array(cell * cell * 3)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const line = (x + 1 < size && isEdge(i, i + 1, 0)) || (y + 1 < size && isEdge(i, i + size, 1)) ? 0.3 : 1
      for (const k of [0, 1, 2]) sums[((y >> 1) * cell + (x >> 1)) * 3 + k]! += (colors[i * 3 + k]! * line) / FINE ** 2
    }
  for (const [i, v] of sums.entries()) small[i] = Math.min(255, Math.round(v))
  return small
}

function png(pixels: Uint8Array, wide: number, tall: number): Uint8Array {
  const lines = new Uint8Array(tall * (wide * 3 + 1))
  for (let y = 0; y < tall; y++) lines.set(pixels.subarray(y * wide * 3, (y + 1) * wide * 3), y * (wide * 3 + 1) + 1)
  const chunk = (name: string, data: Uint8Array) => {
    const bytes = Buffer.alloc(12 + data.length)
    bytes.writeUInt32BE(data.length)
    bytes.write(name, 4, 'latin1')
    bytes.set(data, 8)
    bytes.writeUInt32BE(Bun.hash.crc32(bytes.subarray(4, 8 + data.length)), 8 + data.length)
    return bytes
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(wide)
  head.writeUInt32BE(tall, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(lines)),
    chunk('IEND', new Uint8Array()),
  ])
}
