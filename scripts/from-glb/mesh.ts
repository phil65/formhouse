/** Triangles of a model and of a piece, in the frame of a piece: metres, x to the right, y to the back, z up, in the middle on the floor. */
import * as THREE from 'three'
import { buildObject, MaterialLibrary } from '../../src/build/index'
import { type Glb, moved, numbersIn, openGlb, shapesOf } from '../../src/house/glb'
import { refuseOthers } from '../../src/house/model'
import type { HouseObject, Part, Scene } from '../../src/house/schema'
import { spotsOn } from './near'
import { type Look, lookOf, seenAt } from './texture'

export type V3 = [number, number, number]
/** One connected shape of a model, or one part of a piece. */
export interface Shape {
  name: string
  color: string
  /** What its material is called in the file. */
  material: string
  /** From 0 to 1, as its picture says. */
  metal: number
  /** Nine numbers for each triangle. */
  corners: Float64Array
  low: V3
  high: V3
}

const AXES = [0, 1, 2] as const
/** Metres: what is larger or smaller isn't in metres. */
const LARGEST = 10
const SMALLEST = 0.03
/** Points nearer than that are the same one. */
const SAME = 1e-4

export function shapeOf(name: string, color: string, material: string, corners: ArrayLike<number>, metal = 0): Shape {
  const low: V3 = [Infinity, Infinity, Infinity]
  const high: V3 = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < corners.length; i++) {
    const k = (i % 3) as 0 | 1 | 2
    low[k] = Math.min(low[k], corners[i]!)
    high[k] = Math.max(high[k], corners[i]!)
  }
  return { name, color, material, metal, corners: Float64Array.from(corners), low, high }
}

export const boundsOf = (shapes: readonly Shape[]): [V3, V3] => [
  AXES.map((k) => Math.min(...shapes.map(({ low }) => low[k]))) as V3,
  AXES.map((k) => Math.max(...shapes.map(({ high }) => high[k]))) as V3,
]

/** A model, taken apart where nothing connects it. `turn`: degrees until its front is in front; `scale`: for one that isn't in metres. */
export async function modelShapes(bytes: Uint8Array, { turn = 0, scale = 1 } = {}): Promise<Shape[]> {
  const glb = openGlb(bytes)
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)]
  const placed = shapesOf(glb)
  // What isn't read here must not be missing in silence: the piece would be compared with the rest.
  refuseOthers(glb, placed)
  const looks = new Map<number | undefined, Look>()
  for (const { primitive } of placed)
    if (!looks.has(primitive.material)) looks.set(primitive.material, await lookOf(glb, primitive.material))
  const all = placed.flatMap(({ name, primitive, matrix }) => {
    const points = numbersIn(glb, primitive.attributes.POSITION!)
    const order = primitive.indices === undefined ? undefined : numbersIn(glb, primitive.indices)
    if (!points || (primitive.indices !== undefined && !order))
      throw new Error(
        'The shapes in this file are packed (Draco or meshopt): unpack it first, e.g. with gltf-transform copy',
      )
    const own = [...(order ?? Array.from({ length: points.length / 3 }, (_, i) => i))]
    const corners = own.flatMap((i) => {
      const [x, y, z] = moved(matrix, [points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!])
      // Its front looks along z, that of a piece along -y.
      return [scale * (x * cos + z * sin), scale * (x * sin - z * cos), scale * y]
    })
    const slot = primitive.attributes.TEXCOORD_0
    const spots = (slot === undefined ? undefined : numbersIn(glb, slot)) ?? new Float64Array(points.length)
    const tints = tintsOf(glb, primitive.attributes.COLOR_0)
    const material = glb.json.materials?.[primitive.material ?? -1]?.name ?? ''
    return apart(corners).map((triangles) => {
      const those = triangles.flatMap((t) => corners.slice(t * 9, t * 9 + 9))
      const uv = triangles.flatMap((t) => [0, 1, 2].map((k) => own[t * 3 + k]!).map((i) => [spots[i * 2]!, spots[i * 2 + 1]!, ...(tints?.(i) ?? [1, 1, 1])] as const)) // prettier-ignore
      const seen = seenAt(looks.get(primitive.material)!, spread(those, uv))
      return shapeOf(name, seen.color, material, those, seen.metal)
    })
  })
  const [low, high] = boundsOf(all)
  const large = Math.max(...high.map((v, k) => v - low[k]!))
  if (large > LARGEST || large < SMALLEST)
    throw new Error(
      `It is ${Number(large.toPrecision(3))} m large, which no furniture is: is it in metres? --scale 0.01 is for one in centimetres`,
    )
  const shift = [-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2, -low[2]]
  return inFewColors(all).map(({ name, color, material, corners, metal }) =>
    shapeOf(
      name,
      color,
      material,
      corners.map((n, i) => n + shift[i % 3]!),
      metal,
    ),
  )
}

/** The linear color a model has at a corner, on top of that of its material. */
function tintsOf(glb: Glb, slot: number | undefined): ((corner: number) => V3) | undefined {
  const all = slot === undefined ? undefined : numbersIn(glb, slot)
  if (!all) return undefined
  const wide = glb.json.accessors![slot!]!.type === 'VEC4' ? 4 : 3
  return (i) => [all[i * wide]!, all[i * wide + 1]!, all[i * wide + 2]!]
}

/** Places on the picture, with the tint there, under places spread evenly over some triangles. */
function spread(corners: number[], uv: (readonly [number, number, ...V3])[]): [number, number, ...V3][] {
  return spotsOn([{ corners }], 300).map(({ triangle: t, shares }) => {
    const three = [uv[t * 3]!, uv[t * 3 + 1]!, uv[t * 3 + 2]!]
    return [0, 1, 2, 3, 4].map((k) => three.reduce((sum, one, i) => sum + one[k]! * shares[i]!, 0)) as [
      number,
      number,
      ...V3,
    ]
  })
}

const labOf = (color: string): V3 => {
  const { r, g, b } = new THREE.Color(color)
  const [l, m, s] = [
    0.4122 * r + 0.5363 * g + 0.0515 * b,
    0.2119 * r + 0.6807 * g + 0.1074 * b,
    0.0883 * r + 0.2817 * g + 0.63 * b,
  ].map(Math.cbrt) as V3
  return [
    0.2105 * l + 0.7936 * m - 0.0041 * s,
    1.978 * l - 2.4286 * m + 0.4506 * s,
    0.026 * l + 0.7828 * m - 0.8087 * s,
  ]
}
/** From 0 to about 1, as an eye tells colors apart (OKLab). */
export const colorsApart = (one: string, other: string): number => {
  const [a, b] = [labOf(one), labOf(other)]
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

/** The same wood never has quite the same color in two places: those nobody tells apart are one, that of the largest. */
function inFewColors(shapes: readonly Shape[]): Shape[] {
  const found: { color: string; metal: number }[] = []
  const large = shapes.toSorted((a, b) => surfaceOf(b) - surfaceOf(a))
  const own = new Map<Shape, string>()
  for (const shape of large) {
    const same = found.find(
      ({ color, metal }) => colorsApart(color, shape.color) < 0.06 && Math.abs(metal - shape.metal) < 0.4,
    )
    if (!same) found.push(shape)
    own.set(shape, (same ?? shape).color)
  }
  return shapes.map((shape) => ({ ...shape, color: own.get(shape)! }))
}
const surfaceOf = ({ low, high }: Shape) => {
  const [w, d, h] = AXES.map((k) => high[k] - low[k]) as V3
  return w * d + d * h + h * w
}

/** Triangles that share a point, by its place: files have it once for each side of an edge. Their numbers. */
export function apart(corners: ArrayLike<number>): number[][] {
  const above = new Map<string, string>()
  const topOf = (key: string): string => {
    let top = key
    while (above.get(top) !== top) top = above.get(top)!
    above.set(key, top)
    return top
  }
  const keyAt = (i: number) => [0, 1, 2].map((k) => Math.round(corners[i + k]! / SAME)).join()
  const keys: string[] = []
  for (let i = 0; i < corners.length; i += 3) {
    const key = keyAt(i)
    keys.push(key)
    if (!above.has(key)) above.set(key, key)
    if (i % 9) above.set(topOf(key), topOf(keys.at(-2)!))
  }
  const groups = new Map<string, number[]>()
  for (let t = 0; t < corners.length / 9; t++) {
    const top = topOf(keys[t * 3]!)
    const group = groups.get(top)
    if (group) group.push(t)
    else groups.set(top, [t])
  }
  return [...groups.values()]
}

const SCENE = { time: 'day', season: 'summer', plot: [-5, -5, 5, 5] } as unknown as Scene
const library = new MaterialLibrary()

/** The same of a piece, one for each of its parts, as formhouse builds them, with its doors shut or all of them open. */
export const partShapes = (parts: readonly Part[], open = false): Shape[] =>
  parts.map((part) => {
    const object = { id: 'piece', type: 'custom', parts: [part], floor: 'any', position: [0, 0], rotation: 0, open }
    const group = buildObject(object as unknown as HouseObject, library, SCENE, { shut: !open })
    group.updateMatrixWorld(true)
    const corners: number[] = []
    const at = new THREE.Vector3()
    let color = new THREE.Color('#cccccc')
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      const geometry = node.geometry as THREE.BufferGeometry
      const [position, painted] = [geometry.getAttribute('position'), geometry.getAttribute('color')]
      if (painted) color = new THREE.Color(painted.getX(0), painted.getY(0), painted.getZ(0))
      else color = (node.material as THREE.MeshStandardMaterial).color
      for (let i = 0; i < (geometry.index?.count ?? position.count); i++) {
        at.fromBufferAttribute(position, geometry.index?.getX(i) ?? i).applyMatrix4(node.matrixWorld)
        corners.push(at.x, -at.z, at.y)
      }
      geometry.dispose()
    })
    return shapeOf(part.name ?? part.shape, `#${color.getHexString()}`, part.surface ?? '', corners)
  })
