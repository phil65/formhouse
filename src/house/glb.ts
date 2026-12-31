/**
 * What is in the file of a finished 3D model (`.glb`, glTF 2.0), as far as numbers tell it: its shapes, where they are and their
 * colors. Such a file comes from strangers: nothing outside of it is ever asked for, and what is wrong with it is an `Error` for
 * whoever named it. Its axes are kept: x to its left, y up, z to its front.
 */

import { ModelError } from './problem.js'

type V3 = [number, number, number]
/** By columns, as glTF and three.js have it. */
export type Matrix = readonly number[]

interface Accessor {
  bufferView?: number
  byteOffset?: number
  componentType: number
  count: number
  type: string
  normalized?: boolean
  min?: number[]
  max?: number[]
  sparse?: unknown
}
export interface Primitive {
  attributes: Record<string, number>
  /** Other places of its points, which it can change to. */
  targets?: unknown[]
  indices?: number
  material?: number
  mode?: number
  extensions?: Record<string, unknown>
}
interface GlbNode {
  name?: string
  mesh?: number
  children?: number[]
  matrix?: number[]
  translation?: V3
  rotation?: [number, number, number, number]
  scale?: V3
  extensions?: unknown
  camera?: number
}
export interface GlbImage {
  uri?: string
  bufferView?: number
}
interface View {
  buffer?: number
  byteOffset?: number
  byteLength: number
  byteStride?: number
  extensions?: Record<string, { byteStride?: number; count?: number }>
}
interface Document {
  asset: { version: string }
  scene?: number
  scenes?: { nodes?: number[] }[]
  nodes?: GlbNode[]
  meshes?: { name?: string; primitives: Primitive[] }[]
  accessors?: Accessor[]
  bufferViews?: View[]
  buffers?: { uri?: string }[]
  images?: GlbImage[]
  materials?: { name?: string; pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: unknown } }[]
  skins?: unknown[]
  animations?: unknown[]
  cameras?: unknown[]
  textures?: unknown[]
  extensionsUsed?: string[]
}
export interface Glb {
  json: Document
  bin: DataView
}
/** One shape at the place it has in the model. */
export interface Placed {
  name: string
  primitive: Primitive
  matrix: Matrix
}

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
/** What a file says of a length may be anything that JSON can hold. */
const isWhole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0

const [JSON_CHUNK, BIN_CHUNK] = [0x4e4f534a, 0x004e4942]

/** Takes the file apart. */
export function openGlb(bytes: Uint8Array): Glb {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67)
    throw new ModelError('other', 'is no .glb: it begins with other bytes')
  const version = view.getUint32(4, true)
  if (version !== 2) throw new ModelError('other', `is glTF ${version}: only 2.0 is read, export it again`)
  const all = view.getUint32(8, true)
  if (all > bytes.length) throw new Error('is cut off: it says it is longer than it is')
  const end = 20 + view.getUint32(12, true)
  if (view.getUint32(16, true) !== JSON_CHUNK) throw new Error('is broken: it does not begin with its JSON')
  if (end > all) throw new Error('is broken: its JSON goes on behind its end')
  let json: unknown
  try {
    json = JSON.parse(text(bytes.subarray(20, end)))
  } catch {
    throw new Error('is broken: what it says of itself is no JSON')
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json))
    throw new Error('is broken: what it says of itself is no JSON object')
  // A file without shapes of its own has no second part, and one of another kind is to be passed over.
  const isThere = end + 8 <= all && view.getUint32(end + 4, true) === BIN_CHUNK
  const long = isThere ? view.getUint32(end, true) : 0
  if (isThere && long > all - end - 8) throw new Error('is broken: its data goes on behind its end')
  return { json: json as Document, bin: new DataView(view.buffer, view.byteOffset + (isThere ? end + 8 : end), long) }
}

/** The bytes of a view: only those of the file, which may lie in a larger buffer. */
export function bytesIn({ bin }: Glb, { byteOffset, byteLength }: View): DataView {
  const start = byteOffset ?? 0
  if (!isWhole(start) || !isWhole(byteLength) || start + byteLength > bin.byteLength)
    throw new Error('is broken: a bufferView of it is not within its data')
  return new DataView(bin.buffer, bin.byteOffset + start, byteLength)
}

function times(a: Matrix, b: Matrix): number[] {
  return Array.from({ length: 16 }, (_, i) =>
    [0, 1, 2, 3].reduce((sum, k) => sum + a[(i % 4) + k * 4]! * b[i - (i % 4) + k]!, 0),
  )
}
export const moved = (m: Matrix, [x, y, z]: V3): V3 =>
  [0, 1, 2].map((i) => m[i]! * x + m[i + 4]! * y + m[i + 8]! * z + m[i + 12]!) as V3

function matrixOf({
  matrix,
  translation: t = [0, 0, 0],
  rotation = [0, 0, 0, 1],
  scale: s = [1, 1, 1],
}: GlbNode): Matrix {
  if (matrix) return matrix
  const [x, y, z, w] = rotation
  const columns = [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  ]
  return [...columns.flatMap((column, i) => [...column.map((one) => one * s[i]!), 0]), ...t, 1]
}

/** A few hundred are many. A mesh may be in many places, so a small file can name billions of them. */
export const MOST_SHAPES = 10_000

/** What its scene shows, with the shapes of a node below another one where that puts them. */
export function shapesOf({ json }: Glb): Placed[] {
  const { nodes = [], meshes = [], scenes = [], scene = 0 } = json
  const all: Placed[] = []
  const seen = new Set<number>()
  const visit = (index: number, outer: Matrix) => {
    const node = nodes[index]
    if (!node || seen.has(index)) throw new Error('is broken: its nodes are no tree')
    seen.add(index)
    const matrix = times(outer, matrixOf(node))
    const mesh = node.mesh === undefined ? undefined : meshes[node.mesh]
    const { primitives = [] } = mesh ?? {}
    if (all.length + primitives.length > MOST_SHAPES)
      throw new ModelError(
        'large',
        `has more than ${MOST_SHAPES} shapes: "gltf-transform join in.glb out.glb" makes fewer of them`,
      )
    for (const primitive of primitives) all.push({ name: node.name ?? mesh?.name ?? '', primitive, matrix })
    for (const child of node.children ?? []) visit(child, matrix)
  }
  for (const root of scenes[scene]?.nodes ?? []) visit(root, matrixOf({}))
  return all
}

/** Bytes from one point to the next, as far apart as glTF allows. */
const LONGEST_STRIDE = 252
const READ = {
  5120: ['getInt8', 1, 127],
  5121: ['getUint8', 1, 255],
  5122: ['getInt16', 2, 32767],
  5123: ['getUint16', 2, 65535],
  5125: ['getUint32', 4, 1],
  5126: ['getFloat32', 4, 1],
} as const
const WIDE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }

/** Bytes all its shapes take once they are unpacked, as the file says before anybody does it. */
export function unpackedSize(glb: Glb): number {
  const { accessors = [], bufferViews = [] } = glb.json
  const lists = accessors.map(({ count, componentType, type }) => {
    if (!Number.isInteger(count) || count < 1) throw new Error('is broken: it has lists without a length')
    if (!Object.hasOwn(READ, componentType) || !Object.hasOwn(WIDE, type))
      throw new Error('is broken: it has lists of a componentType or type that glTF has not')
    return count * READ[componentType as keyof typeof READ][1] * WIDE[type]!
  })
  const packed = bufferViews.flatMap(({ extensions = {} }) =>
    Object.values(extensions).map(({ count = 0, byteStride = 0 }) => {
      if (!isWhole(count) || !isWhole(byteStride)) throw new Error('is broken: it has packed lists without a length')
      return count * byteStride
    }),
  )
  // A loader copies each view, and they may all be of the same bytes.
  const copied = bufferViews.map((view) => (view.buffer ? 0 : bytesIn(glb, view).byteLength))
  const total = (sizes: number[]) => sizes.reduce((sum, one) => sum + one, 0)
  return Math.max(total([...lists, ...packed]), total(copied))
}

/** The numbers of an accessor; nothing when they are compressed, so that somebody has to unpack them first. */
export function numbersIn(glb: Glb, index: number): Float64Array | undefined {
  const { json } = glb
  const accessor = json.accessors?.[index]
  const view = accessor?.bufferView === undefined ? undefined : json.bufferViews?.[accessor.bufferView]
  // What is in another buffer is there for those who can't unpack.
  if (!accessor || !view || view.extensions || view.buffer) return undefined
  const [read, bytes, whole] = READ[accessor.componentType as keyof typeof READ]
  const wide = WIDE[accessor.type] ?? 1
  const { count } = accessor
  const start = accessor.byteOffset ?? 0
  const stride = view.byteStride ?? wide * bytes
  const within = bytesIn(glb, view)
  if (!isWhole(stride) || stride < wide * bytes)
    throw new Error('is broken: the byteStride of its shapes is less than one of their points takes')
  if (!isWhole(start) || start + (count - 1) * stride + wide * bytes > within.byteLength)
    throw new Error('is broken: its shapes go on behind its end')
  const values = new Float64Array(count * wide)
  for (let i = 0; i < values.length; i++) {
    const value = within[read](start + Math.floor(i / wide) * stride + (i % wide) * bytes, true)
    values[i] = accessor.normalized ? value / whole : value
  }
  return values
}

/** The lowest and the highest corner of an accessor, as it says itself: that is there for compressed ones, too. */
export function cornersOf({ json }: Glb, index: number): [number[], number[]] {
  const { min = [], max = [], normalized, componentType } = json.accessors![index]!
  const whole = normalized ? READ[componentType as keyof typeof READ][2] : 1
  return [min.map((n) => n / whole), max.map((n) => n / whole)]
}

/** The color of a surface without its picture, as #rrggbb; `pictured`: it has one, so it looks different. */
export function colorOf({ json }: Glb, material: number | undefined): { color: string; pictured: boolean } {
  const { baseColorFactor = [1, 1, 1], baseColorTexture } =
    (material === undefined ? undefined : json.materials?.[material])?.pbrMetallicRoughness ?? {}
  const hex = baseColorFactor.slice(0, 3).map((linear) => {
    const value = linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055
    return Math.round(Math.min(1, Math.max(0, value)) * 255)
      .toString(16)
      .padStart(2, '0')
  })
  return { color: `#${hex.join('')}`, pictured: baseColorTexture !== undefined }
}

/** The views whose lists all end within them, but one without the gap behind its last point. One that goes on behind its end stays as it is. */
function gapless({ accessors = [], bufferViews = [] }: Document): Set<number> {
  const [found, broken] = [new Set<number>(), new Set<number>()]
  for (const { bufferView: i, byteOffset = 0, componentType, count, type } of accessors) {
    const view = i === undefined ? undefined : bufferViews[i]
    if (!view || view.buffer || view.extensions || !isWhole(view.byteStride) || view.byteStride > LONGEST_STRIDE)
      continue
    const [, bytes] = READ[componentType as keyof typeof READ] ?? []
    const end = byteOffset + (count - 1) * view.byteStride + (bytes ?? NaN) * (WIDE[type] ?? NaN)
    if (!(end <= view.byteLength)) broken.add(i!)
    else if (Math.floor(byteOffset / view.byteStride + count) * view.byteStride > view.byteLength) found.add(i!)
  }
  return new Set([...found].filter((i) => !broken.has(i)))
}

/**
 * The file with nothing but its scene: no other scenes, animations, cameras, lights or notes, which a loader would read as well.
 * `pictures`: with them; without there are plain colors.
 */
export function onlyScene({ json, bin }: Glb, pictures: boolean): ArrayBuffer {
  const { nodes = [], scenes = [], scene = 0, images, textures, bufferViews, ...rest } = json
  const withGap = gapless(json)
  const own = {
    ...rest,
    // The last point of a list needs no gap behind it, but three.js reads one along.
    bufferViews: bufferViews?.map((view, i) =>
      withGap.has(i) ? { ...view, byteLength: view.byteLength + view.byteStride! } : view,
    ),
    ...(pictures && { images, textures }),
    scene: 0,
    scenes: [{ nodes: scenes[scene]?.nodes ?? [] }],
    nodes: nodes.map(({ camera: _, extensions: __, ...node }) => node),
    animations: undefined,
    cameras: undefined,
  }
  const words = JSON.stringify(own, (key, value: unknown) =>
    key === 'extras' || (!pictures && key.endsWith('Texture')) ? undefined : value,
  )
  const head = new TextEncoder().encode(words)
  const long = Math.ceil(head.length / 4) * 4
  const data = Math.ceil(bin.byteLength / 4) * 4 + LONGEST_STRIDE
  const file = new Uint8Array(28 + long + data).fill(0x20, 20, 20 + long)
  const view = new DataView(file.buffer)
  const numbers = [0x46546c67, 2, file.length, long, JSON_CHUNK]
  for (const [i, value] of numbers.entries()) view.setUint32(i * 4, value, true)
  file.set(head, 20)
  view.setUint32(20 + long, data, true)
  view.setUint32(24 + long, BIN_CHUNK, true)
  file.set(new Uint8Array(bin.buffer, bin.byteOffset, bin.byteLength), 28 + long)
  return file.buffer
}
