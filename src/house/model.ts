/** Finished 3D models that a house names (`from: "sofa.glb"`): what their files say, and which of them are taken. */
import {
  bytesIn,
  colorOf,
  cornersOf,
  type Glb,
  type GlbImage,
  type Matrix,
  moved,
  numbersIn,
  openGlb,
  type Placed,
  shapesOf,
  unpackedSize,
} from './glb.js'
import { ModelError } from './problem.js'
import type { P3 } from './schema.js'

/** By the name: `sofa.glb`. */
export const isModel = (name: unknown): name is string => typeof name === 'string' && /\.glb$/i.test(name)

/** In bytes. */
export const LARGEST_MODEL = 50_000_000
export const MOST_TRIANGLES = 500_000
/** Pixels a side of its pictures. They are drawn with 2048 at most, but have to be unpacked before. */
export const LARGEST_TEXTURE = 8192
/** Pixels of all its pictures together. */
const MOST_PIXELS = 200_000_000
/** Bytes of its shapes once they are unpacked: a small file can hold gigabytes. */
const LARGEST_UNPACKED = 200_000_000
/** Of all its shapes, each counted wherever it is in the model: as many have to be looked at to know its size. */
const MOST_POINTS = 10_000_000
const OPTIMIZE = '"gltf-transform optimize in.glb out.glb --compress meshopt"'
const SMALLER = `${OPTIMIZE} makes it smaller`
const ANEW = `${OPTIMIZE} writes it anew`
const AS_WEBP = '"gltf-transform webp in.glb out.glb" writes it anew'

export interface ModelFacts {
  /** Width, depth and height in metres as the file has them. */
  size: P3
  /** False: it is packed and has turned shapes, so it may be somewhat smaller. */
  exact: boolean
  triangles: number
  /** That of what has the most triangles. */
  color: string
}

const known = new WeakMap<Uint8Array, ModelFacts | ModelError>()

/** What a file says; throws a `ModelError` that says what is wrong with it. */
export function readModel(bytes: Uint8Array): ModelFacts {
  let facts = known.get(bytes)
  if (!facts) {
    try {
      facts = factsOf(bytes)
    } catch (error) {
      // A file may break any rule: what it leads to is no mistake of ours.
      const isOurs = !(error instanceof TypeError || error instanceof RangeError)
      facts =
        error instanceof ModelError
          ? error
          : new ModelError('broken', isOurs ? (error as Error).message : 'is broken', { cause: error })
    }
    known.set(bytes, facts)
  }
  if (facts instanceof ModelError) throw facts
  return facts
}

/**
 * Only part of what glTF can do is measured here. The rest is refused with what to do about it: measured wrongly it would be drawn
 * wrongly as well, or blocked where it isn't.
 */
export function refuseOthers({ json }: Glb, shapes: Placed[]): void {
  const { buffers = [], images = [], accessors = [], skins, extensionsUsed = [] } = json
  const outside = [...buffers, ...images].find(({ uri }) => uri !== undefined)?.uri
  if (outside?.startsWith('data:')) throw new ModelError('unread', `has data written as text: ${asBinary}`)
  if (outside) throw new ModelError('apart', `needs another file, "${outside.slice(0, 80)}": ${asBinary}`)
  const modes = shapes.map(({ primitive: { mode = 4 } }) => mode)
  if (modes.some((mode) => mode > 4))
    throw new ModelError('unread', `has strips or fans of triangles, which aren't read: ${ANEW}`)
  if (accessors.some(({ sparse }) => sparse))
    throw new ModelError('unread', `has sparse lists, which aren't read: ${ANEW}`)
  const targets = shapes.some(({ primitive }) => primitive.targets?.length)
  const others = [
    skins?.length && 'a skeleton',
    targets && 'shapes that change into others (morph targets)',
    extensionsUsed.includes('EXT_mesh_gpu_instancing') && 'instances (EXT_mesh_gpu_instancing)',
    modes.some((mode) => mode < 4) && 'lines or points',
  ].filter(Boolean)
  if (others.length)
    throw new ModelError(
      skins?.length || targets ? 'moving' : 'unread',
      `has ${others.join(', ')}, and only triangles that stand still are read: export it without`,
    )
}
const asBinary = '"gltf-transform copy in.gltf out.glb" makes one file of it'

function factsOf(bytes: Uint8Array): ModelFacts {
  if (bytes.length > LARGEST_MODEL)
    throw new ModelError(
      'large',
      `is too large: ${(bytes.length / 1e6).toFixed(1)} MB, at most ${LARGEST_MODEL / 1e6}; ${SMALLER}`,
    )
  const glb = openGlb(bytes)
  const { images = [], accessors = [] } = glb.json
  const shapes = shapesOf(glb)
  refuseOthers(glb, shapes)
  let pixels = 0
  for (const image of images) {
    const size = pictureSize(glb, image)
    if (!size) throw new ModelError('unread', `has a picture whose size it doesn't say: ${AS_WEBP}`)
    const side = Math.max(...size)
    if (side > LARGEST_TEXTURE)
      throw new ModelError('large', `has a picture of ${side} pixels, at most ${LARGEST_TEXTURE}; ${SMALLER}`)
    pixels += size[0] * size[1]
  }
  if (pixels > MOST_PIXELS)
    throw new ModelError(
      'large',
      `has pictures of ${Math.round(pixels / 1e6)} million pixels together, at most ${MOST_PIXELS / 1e6}; ${SMALLER}`,
    )
  const unpacked = unpackedSize(glb)
  if (unpacked > LARGEST_UNPACKED)
    throw new ModelError(
      'large',
      `has ${Math.round(unpacked / 1e6)} MB of shapes, at most ${LARGEST_UNPACKED / 1e6}; ${SMALLER}`,
    )
  const trianglesOf = ({ primitive: { indices, attributes } }: Placed) =>
    accessors[indices ?? attributes.POSITION!]!.count / 3
  const triangles = shapes.reduce((sum, one) => sum + trianglesOf(one), 0)
  if (!triangles) throw new ModelError('broken', 'has no triangles: there is nothing to see in it')
  if (triangles > MOST_TRIANGLES)
    throw new ModelError('large', `has ${triangles} triangles, at most ${MOST_TRIANGLES}; ${SMALLER}`)
  const points = shapes.reduce((sum, { primitive }) => sum + accessors[primitive.attributes.POSITION!]!.count, 0)
  if (points > MOST_POINTS)
    throw new ModelError(
      'large',
      `has ${Math.round(points / 1e6)} million points to look at, at most ${MOST_POINTS / 1e6}; ${SMALLER}`,
    )
  const { low, high, exact } = boundsOf(glb, shapes)
  const [x, y, z] = high.map((most, i) => most - low[i]!) as P3
  if (![x, y, z].every(Number.isFinite) || !Math.max(x, y, z))
    throw new ModelError('broken', 'is broken: it has no size')
  const largest = shapes.reduce((a, b) => (trianglesOf(b) > trianglesOf(a) ? b : a))
  const { color, pictured } = colorOf(glb, largest.primitive.material)
  // What a picture looks like nobody knows without unpacking it.
  return { size: [x, z, y], exact, triangles, color: pictured && color === '#ffffff' ? '#b9b2a6' : color }
}

function boundsOf(glb: Glb, shapes: Placed[]): { low: P3; high: P3; exact: boolean } {
  const low: P3 = [Infinity, Infinity, Infinity]
  const high: P3 = [-Infinity, -Infinity, -Infinity]
  let exact = true
  const read = new Map<number, ReturnType<typeof numbersIn>>()
  for (const { primitive, matrix } of shapes) {
    const index = primitive.attributes.POSITION!
    if (!read.has(index)) read.set(index, numbersIn(glb, index))
    const known = read.get(index)
    // Of one that is packed the corners of its box are all there is.
    if (!known && !isLevel(matrix)) exact = false
    const [min, max] = cornersOf(glb, index)
    const points = known ?? Array.from({ length: 24 }, (_, i) => (((i / 3) >> (i % 3)) & 1 ? max : min)[i % 3]!)
    for (let i = 0; i < points.length; i += 3) {
      const at = moved(matrix, [points[i]!, points[i + 1]!, points[i + 2]!])
      for (const k of [0, 1, 2] as const) {
        low[k] = Math.min(low[k], at[k])
        high[k] = Math.max(high[k], at[k])
      }
    }
  }
  return { low, high, exact }
}

/** Turned by quarters at most: then a box around it is still one. */
const isLevel = (matrix: Matrix): boolean =>
  [0, 4, 8].every((column) => {
    const sizes = [0, 1, 2].map((row) => Math.abs(matrix[column + row]!))
    return sizes.filter((one) => one > 1e-5 * Math.max(...sizes)).length < 2
  })

/** Whether what was drawn is as large as the file says: else the checks would know another thing than one sees. */
export function sizeFault({ size, exact }: ModelFacts, drawn: P3): string | undefined {
  const off = size.some((n, k) => drawn[k]! > n * 1.01 + 0.002 || (exact && drawn[k]! < n * 0.99 - 0.002))
  const words = (list: P3) => list.map((n) => Number(n.toPrecision(3))).join(' x ')
  return off ? `is ${words(size)} m by its own numbers, but ${words(drawn)} m when it is drawn; ${ANEW}` : undefined
}

/** Width and height of a picture in pixels, by its first bytes; nothing where they don't say it. */
function pictureSize(glb: Glb, { bufferView }: GlbImage): [number, number] | undefined {
  const view = bufferView === undefined ? undefined : glb.json.bufferViews?.[bufferView]
  if (!view || view.extensions || view.buffer) return undefined
  const at = bytesIn(glb, view)
  if (at.byteLength < 30) return undefined
  const start = at.getUint32(0)
  if (start === 0x89504e47) return [at.getUint32(16), at.getUint32(20)]
  if (start === 0x52494646) {
    const kind = at.getUint8(15)
    // VP8X, VP8L and VP8 each have it somewhere else.
    if (kind === 0x58) return [(at.getUint32(23, true) >>> 8) + 1, (at.getUint32(26, true) >>> 8) + 1]
    if (kind === 0x4c) return [(at.getUint16(21, true) & 0x3fff) + 1, ((at.getUint32(21, true) >> 14) & 0x3fff) + 1]
    return [at.getUint16(26, true) & 0x3fff, at.getUint16(28, true) & 0x3fff]
  }
  // KTX2
  if (start === 0xab4b5458) return [at.getUint32(20, true), at.getUint32(24, true)]
  if (start >>> 8 !== 0xffd8ff) return undefined
  for (let i = 2; i + 9 < at.byteLength; i += 2 + at.getUint16(i + 2)) {
    if (at.getUint8(i) !== 0xff) break
    const mark = at.getUint8(i + 1)
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark))
      return [at.getUint16(i + 7), at.getUint16(i + 5)]
  }
  return undefined
}
