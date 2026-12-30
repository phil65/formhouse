/** Small models for tests, written by hand: each shape is a box with a node of its own. */
type V3 = [number, number, number]
export interface GlbBox {
  name: string
  /** Along x (to the left of the front), y (up) and z (to the front). */
  size: V3
  /** Its middle. */
  at: V3
  /** Linear, as glTF has it. */
  color?: V3
  /** Degrees around y. */
  turn?: number
}

const FACES = [
  [1, 3, 7, 5],
  [0, 4, 6, 2],
  [2, 6, 7, 3],
  [0, 1, 5, 4],
  [4, 5, 7, 6],
  [0, 2, 3, 1],
]

/** `more` is laid over what the file says of itself, `bytes` come behind the numbers of its shapes. */
export function glbOf(boxes: GlbBox[], more: object = {}, bytes: number[] = []): Uint8Array {
  const corner = ([x, y, z]: V3, i: number) => [i & 1 ? x / 2 : -x / 2, i & 2 ? y / 2 : -y / 2, i & 4 ? z / 2 : -z / 2]
  // Four points for each side, as files with hard edges have them.
  const points = boxes.flatMap(({ size }) => FACES.flatMap((face) => face.flatMap((i) => corner(size, i))))
  const indices = FACES.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k))
  const shapes = points.length * 4 + indices.length * 2
  const bin = new Uint8Array(shapes + bytes.length)
  bin.set(bytes, shapes)
  bin.set(new Uint8Array(new Float32Array(points).buffer))
  bin.set(new Uint8Array(new Uint16Array(indices).buffer), points.length * 4)
  const json = {
    asset: { version: '2.0' },
    scenes: [{ nodes: [...boxes.keys()] }],
    nodes: boxes.map(({ name, at, turn = 0 }, mesh) => {
      const half = (turn * Math.PI) / 360
      return { name, mesh, translation: at, rotation: [0, Math.sin(half), 0, Math.cos(half)] }
    }),
    meshes: boxes.map((_, i) => ({ primitives: [{ attributes: { POSITION: i + 1 }, indices: 0, material: i }] })),
    materials: boxes.map(({ color = [0.5, 0.5, 0.5] }) => ({
      pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0 },
    })),
    accessors: [
      { bufferView: 1, componentType: 5123, count: indices.length, type: 'SCALAR' },
      ...boxes.map(({ size }, i) => ({
        bufferView: 0,
        byteOffset: i * 24 * 12,
        componentType: 5126,
        count: 24,
        type: 'VEC3',
        min: corner(size, 0),
        max: corner(size, 7),
      })),
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: points.length * 4 },
      { buffer: 0, byteOffset: points.length * 4, byteLength: indices.length * 2 },
    ],
    buffers: [{ byteLength: bin.length }],
    ...more,
  }
  const text = new TextEncoder().encode(JSON.stringify(json))
  const padded = (n: number) => Math.ceil(n / 4) * 4
  const file = new Uint8Array(28 + padded(text.length) + padded(bin.length)).fill(0x20, 20, 20 + padded(text.length))
  const view = new DataView(file.buffer)
  const head = [0x46546c67, 2, file.length, padded(text.length), 0x4e4f534a]
  head.forEach((value, i) => view.setUint32(i * 4, value, true))
  file.set(text, 20)
  view.setUint32(20 + padded(text.length), padded(bin.length), true)
  view.setUint32(24 + padded(text.length), 0x004e4942, true)
  file.set(bin, 28 + padded(text.length))
  return file
}

const WOOD: V3 = [0.3, 0.15, 0.06]

/** 1.6 x 0.9 x 0.75 m, in the middle of its file's axes, or anywhere else. */
export const tableGlb = (scale = 1): Uint8Array => {
  const by = (v: V3) => v.map((n) => n * scale) as V3
  const legs = [-1, 1].flatMap((x) =>
    [-1, 1].map((z): GlbBox => {
      return {
        name: `leg ${x} ${z}`,
        size: by([0.06, 0.71, 0.06]),
        at: by([5 + x * 0.75, 0.355, z * 0.4]),
        color: WOOD,
      }
    }),
  )
  return glbOf([{ name: 'top', size: by([1.6, 0.04, 0.9]), at: by([5, 0.73, 0]), color: WOOD }, ...legs])
}

/** 0.8 x 0.3 x 1.8 m: two sides, five boards at even distances, a thin back. */
export const shelfGlb = (): Uint8Array =>
  glbOf([
    ...[-1, 1].map((x): GlbBox => ({ name: 'side', size: [0.02, 1.8, 0.3], at: [x * 0.39, 0.9, 0], color: WOOD })),
    ...[0, 1, 2, 3, 4].map((i): GlbBox => ({
      name: 'board',
      size: [0.76, 0.02, 0.28],
      at: [0, 0.07 + i * 0.43, 0],
      color: WOOD,
    })),
    { name: 'back', size: [0.76, 1.74, 0.006], at: [0, 0.93, -0.145], color: [0.8, 0.8, 0.75] },
  ])
