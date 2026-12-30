/** Finished 3D models that a house names (`from: "sofa.glb"`): what their files say, and which of them are taken. */
import { colorOf, cornersOf, type Glb, moved, numbersIn, openGlb, type Placed, shapesOf } from './glb.js'
import type { P3 } from './schema.js'

/** By the name: `sofa.glb`. */
export const isModel = (name: unknown): name is string => typeof name === 'string' && /\.glb$/i.test(name)

/** In bytes. */
export const LARGEST_MODEL = 50_000_000
export const MOST_TRIANGLES = 500_000
/** Pixels a side of its pictures. They are drawn with 2048 at most, but have to be unpacked before. */
export const LARGEST_TEXTURE = 8192
const SMALLER = 'gltf-transform or gltfpack make it smaller'

export interface ModelFacts {
  /** Width, depth and height in metres as the file has them. */
  size: P3
  triangles: number
  /** That of what has the most triangles. */
  color: string
}

const known = new WeakMap<Uint8Array, ModelFacts | Error>()

/** What a file says; throws what is wrong with it. */
export function readModel(bytes: Uint8Array): ModelFacts {
  let facts = known.get(bytes)
  if (!facts) {
    try {
      facts = factsOf(bytes)
    } catch (error) {
      // A file may break any rule: what it leads to is no mistake of ours.
      facts = error instanceof TypeError || error instanceof RangeError ? new Error('is broken') : (error as Error)
    }
    known.set(bytes, facts)
  }
  if (facts instanceof Error) throw facts
  return facts
}

function factsOf(bytes: Uint8Array): ModelFacts {
  if (bytes.length > LARGEST_MODEL)
    throw new Error(`is too large: ${(bytes.length / 1e6).toFixed(1)} MB, at most ${LARGEST_MODEL / 1e6}; ${SMALLER}`)
  const glb = openGlb(bytes)
  const { buffers = [], images = [], accessors = [], skins, extensionsUsed = [] } = glb.json
  if (skins?.length) throw new Error('has a skeleton that moves it: export it without')
  if (extensionsUsed.includes('EXT_mesh_gpu_instancing')) throw new Error('has instances: export it without')
  const outside = [...buffers, ...images].find(({ uri }) => uri !== undefined && !uri.startsWith('data:'))
  if (outside) throw new Error(`needs another file, "${outside.uri!.slice(0, 80)}": export it with everything in it`)
  for (const image of images) {
    const side = Math.max(...pictureSize(glb, image))
    if (side > LARGEST_TEXTURE)
      throw new Error(`has a picture of ${side} pixels, at most ${LARGEST_TEXTURE}; ${SMALLER}`)
  }
  if (accessors.some(({ count }) => count > 3 * MOST_TRIANGLES)) throw new Error(`has too many points; ${SMALLER}`)
  const shapes = shapesOf(glb)
  const trianglesOf = ({ primitive: { indices, attributes } }: Placed) =>
    (accessors[indices ?? attributes.POSITION!]?.count ?? 0) / 3
  const triangles = shapes.reduce((sum, one) => sum + trianglesOf(one), 0)
  if (!triangles) throw new Error('has no triangles: there is nothing to see in it')
  if (triangles > MOST_TRIANGLES) throw new Error(`has ${triangles} triangles, at most ${MOST_TRIANGLES}; ${SMALLER}`)
  const [low, high] = boundsOf(glb, shapes)
  const [x, y, z] = high.map((most, i) => most - low[i]!) as P3
  if (![x, y, z].every(Number.isFinite) || !Math.max(x, y, z)) throw new Error('is broken: it has no size')
  const largest = shapes.reduce((a, b) => (trianglesOf(b) > trianglesOf(a) ? b : a))
  const { color, pictured } = colorOf(glb, largest.primitive.material)
  // What a picture looks like nobody knows without unpacking it.
  return { size: [x, z, y], triangles, color: pictured && color === '#ffffff' ? '#b9b2a6' : color }
}

function boundsOf(glb: Glb, shapes: Placed[]): [P3, P3] {
  const [low, high]: [P3, P3] = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ]
  for (const { primitive, matrix } of shapes) {
    const index = primitive.attributes.POSITION!
    const [min, max] = cornersOf(glb, index)
    // The corners of its box are all there is of one that is compressed: enough, unless it is turned.
    const corners = Array.from({ length: 24 }, (_, i) => (((i / 3) >> (i % 3)) & 1 ? max : min)[i % 3]!)
    const points = numbersIn(glb, index) ?? corners
    for (let i = 0; i < points.length; i += 3) {
      const at = moved(matrix, [points[i]!, points[i + 1]!, points[i + 2]!])
      for (const k of [0, 1, 2] as const) {
        low[k] = Math.min(low[k], at[k])
        high[k] = Math.max(high[k], at[k])
      }
    }
  }
  return [low, high]
}

/** Width and height of a picture in pixels, by its first bytes; 0 where they don't say it. */
function pictureSize({ json, bin }: Glb, { bufferView }: { bufferView?: number }): [number, number] {
  const view = bufferView === undefined ? undefined : json.bufferViews?.[bufferView]
  if (!view) return [0, 0]
  const at = new DataView(bin.buffer, bin.byteOffset + (view.byteOffset ?? 0), view.byteLength)
  if (at.byteLength < 30) return [0, 0]
  const start = at.getUint32(0)
  if (start === 0x89504e47) return [at.getUint32(16), at.getUint32(20)]
  if (start === 0x52494646) {
    const kind = at.getUint8(15)
    // VP8X, VP8L and VP8 each have it somewhere else.
    if (kind === 0x58) return [(at.getUint32(23, true) >>> 8) + 1, (at.getUint32(26, true) >>> 8) + 1]
    if (kind === 0x4c) return [(at.getUint16(21, true) & 0x3fff) + 1, ((at.getUint32(21, true) >> 14) & 0x3fff) + 1]
    return [at.getUint16(26, true) & 0x3fff, at.getUint16(28, true) & 0x3fff]
  }
  if (start >>> 8 !== 0xffd8ff) return [0, 0]
  for (let i = 2; i + 9 < at.byteLength; i += 2 + at.getUint16(i + 2)) {
    const mark = at.getUint8(i + 1)
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark))
      return [at.getUint16(i + 7), at.getUint16(i + 5)]
  }
  return [0, 0]
}
