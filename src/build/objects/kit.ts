/**
 * A kit for building objects from simple shapes. Everything of one material becomes one mesh;
 * plain colors share a single material (colors per vertex), so most objects are one to four meshes.
 *
 * Frame: three.js axes, metres, origin at the centre of the object's base, front towards +z,
 * right-hand = +x, y up.
 */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { CATALOG, objectSize } from '../../house/catalog.js'
import { isOpen } from '../../house/joints.js'
import type { HouseObject, Joint, Scene, Surface } from '../../house/schema.js'
import { deepen, GLOSS, PAINT, parseColor, plainColor, surfaceColor } from '../materials.js'
import { barkWidth } from '../scenery/branches.js'
import { hungOn, moveLeaf } from '../moving.js'
import type { Materials } from '../types.js'

export type V3 = [number, number, number]

/** What a shape is made of: a surface, glossy paint, something that shines, or glass. */
export type Skin = Surface | { gloss: Surface } | { shine: Surface; power?: number } | { glass: true }

/** What a shape needs: colors per vertex, UVs or neither; what shines and glass cast no shadow. */
type Kind = 'paint' | 'textured' | 'plain' | 'shine' | 'glass'

export const GLASS: Skin = { glass: true }
export const gloss = (color: Surface): Skin => ({ gloss: color })
export const shine = (color: Surface, power = 1): Skin => ({ shine: color, power })

export const SNOW = '#f7fafd'
export const STEEL = gloss('#a3aaae')
export const BRASS = gloss('#c9a35a')
export const DARK = '#2c2a29'

export interface Options {
  /** Radians around x, y, z, about the middle of the lower face. */
  rot?: V3
  /** Radius of the edges of a box. */
  r?: number
}

/** Builds one catalog type. */
export type Builder = (k: Kit) => void

/** A little lighter (> 1) or darker (< 1); a textured surface gives its plain color. */
export function shade(surface: Surface, factor: number): string {
  const color = surfaceColor(surface)
  const hsl = { h: 0, s: 0, l: 0 }
  color.getHSL(hsl, THREE.SRGBColorSpace)
  hsl.l = Math.min(0.97, hsl.l * factor)
  return `#${color.setHSL(hsl.h, hsl.s, hsl.l, THREE.SRGBColorSpace).getHexString()}`
}

/** Between two colors. */
export function blend(from: Surface, to: Surface, amount: number): string {
  return `#${surfaceColor(from).lerp(surfaceColor(to), amount).getHexString()}`
}

/** Shapes that stay together: one mesh for each material. */
class Heap {
  readonly #groups = new Map<THREE.Material, { kind: Kind; parts: THREE.BufferGeometry[] }>()
  readonly extras: THREE.Object3D[] = []

  add(material: THREE.Material, kind: Kind, part: THREE.BufferGeometry): void {
    const group = this.#groups.get(material) ?? { kind, parts: [] }
    group.parts.push(part)
    this.#groups.set(material, group)
  }

  finish(): THREE.Object3D[] {
    const meshes = [...this.#groups].map(([material, { kind, parts }]) => {
      if (parts.some((part) => part.hasAttribute('foliage'))) {
        for (const part of parts)
          if (!part.hasAttribute('foliage'))
            part.setAttribute('foliage', new THREE.Uint8BufferAttribute(part.attributes.position!.count, 1))
      }
      const geometry = parts.length === 1 ? parts[0]! : mergeGeometries(parts)
      if (parts.length > 1) for (const part of parts) part.dispose()
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = mesh.receiveShadow = kind !== 'shine' && kind !== 'glass'
      return mesh
    })
    return [...meshes, ...this.extras]
  }
}

export class Kit {
  readonly w: number
  readonly d: number
  readonly h: number
  readonly surface: Surface
  readonly accent: Surface
  /** The size is the catalog's own when the object has none. */
  readonly object: HouseObject
  readonly scene: Scene
  /** Stands in the garden. */
  readonly outside: boolean
  /** Stands in the garden in winter. */
  // Read from the scene only by what looks different then: the viewer builds just that again.
  get snowy(): boolean {
    return this.outside && this.scene.season === 'winter'
  }
  /** It is evening or night, or it was switched on. */
  get dark(): boolean {
    return this.object.on ?? this.scene.time !== 'day'
  }
  /** Switched off by hand: nothing of it shines. */
  get off(): boolean {
    return this.object.on === false
  }
  /** Lamps shine this strongly. */
  get power(): number {
    return this.object.on ? 1.05 : { day: 0.72, evening: 0.95, night: 1.05 }[this.scene.time]
  }

  #lib: Materials
  #matrix = new THREE.Matrix4()
  /** What stands still, what each joint moves, and each part of a piece that is built apart. */
  readonly #still = new Heap()
  readonly #hung = new Map<string, { joint: Joint; heap: Heap }>()
  readonly #parts = new Map<string, Heap>()
  /** Where what stands still goes: to the whole, or to the part that is being built. */
  #whole = this.#still
  /** Where the next shape goes. */
  #heap = this.#still
  /** Nothing opens on it: nobody sees what would be behind a door. */
  readonly isShut: boolean
  /** Each part of a piece of one's own becomes a group of its own. */
  readonly apart: boolean
  /** So many metres the parts of a piece may be from round. */
  readonly rough: number
  #seed: number
  #count = 0

  /** `shut`: all in one, with nothing that opens. `apart`: a group for each part (`part`), and nothing opens either. */
  constructor(
    object: HouseObject,
    lib: Materials,
    scene: Scene,
    { shut = false, rough = 0, apart = false }: { shut?: boolean; rough?: number; apart?: boolean } = {},
  ) {
    this.isShut = shut || apart
    this.apart = apart
    this.rough = rough
    const entry = CATALOG[object.type]
    ;[this.w, this.d, this.h] = objectSize(object)
    this.object = object
    this.scene = scene
    this.surface = object.surface ?? entry?.surface ?? '#cccccc'
    this.accent = object.accent ?? entry?.accent ?? this.surface
    this.outside = !object.floor
    this.#lib = lib
    let seed = 7
    for (const char of object.id) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) | 0
    this.#seed = seed
  }

  /** The next random number (0..1, or between two bounds), always the same for the same object. */
  random(low = 0, high = 1): number {
    this.#seed = (this.#seed + 0x6d2b79f5) | 0
    let t = Math.imul(this.#seed ^ (this.#seed >>> 15), 1 | this.#seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return low + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (high - low)
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.random() * list.length)]!
  }

  /** Everything built in `build` is moved to `at` and turned by `turn` radians around y (or x, y, z). */
  place(at: V3, turn: number | V3, build: () => void): void {
    const before = this.#matrix.clone()
    this.#matrix.multiply(transform(at, typeof turn === 'number' ? [0, turn, 0] : turn))
    build()
    this.#matrix.copy(before)
  }

  /**
   * What is built from here on hangs on this joint, which is given as large as the thing is; without one it stands still.
   * It is built as it is when it is shut.
   */
  hang(joint?: Joint): void {
    this.#heap = this.#whole
    if (!joint || this.isShut) return
    let hung = this.#hung.get(joint.name)
    if (!hung) this.#hung.set(joint.name, (hung = { joint, heap: new Heap() }))
    this.#heap = hung.heap
  }

  /**
   * What is built from here on is the part of this name, of a piece that is built apart: those of one name come into one
   * group. Else it is of the whole as always. The grain of wood goes on from part to part either way.
   */
  part(name: string): void {
    if (!this.apart) return
    let heap = this.#parts.get(name)
    if (!heap) this.#parts.set(name, (heap = new Heap()))
    this.#heap = this.#whole = heap
  }

  // Shapes: `at` is the middle of the lower face, except for balls and tubes ------------------------

  box(skin: Skin, [w, h, d]: V3, at: V3, { rot, r = 0 }: Options = {}): void {
    const radius = Math.min(r, w * 0.49, h * 0.49, d * 0.49)
    const geometry =
      radius > 0.002 ? new RoundedBoxGeometry(w, h, d, radius > 0.03 ? 2 : 1, radius) : new THREE.BoxGeometry(w, h, d)
    this.add(skin, geometry.translate(0, h / 2, 0), at, rot)
  }

  /** A soft, bulging block: cushions, bodies. `n`: 2 = ball, 10 = nearly a box. */
  soft(skin: Skin, size: V3, at: V3, { rot, n = 5, fine = 4 }: Options & { n?: number; fine?: number } = {}): void {
    this.add(skin, softBox(size, n, fine).translate(0, size[1] / 2, 0), at, rot)
  }

  /** A cylinder, or a cone with a different radius at the top. */
  rod(
    skin: Skin,
    bottom: number,
    top: number,
    h: number,
    at: V3,
    { rot, sides = 12 }: Options & { sides?: number } = {},
  ): void {
    this.add(skin, new THREE.CylinderGeometry(top, bottom, h, sides).translate(0, h / 2, 0), at, rot)
  }

  /** A round bar between two points. */
  bar(skin: Skin, from: V3, to: V3, radius: number, end = radius, sides = 7, open = false): void {
    const a = new THREE.Vector3(...from)
    const way = new THREE.Vector3(...to).sub(a)
    const length = way.length()
    if (length < 1e-6) return
    const geometry = new THREE.CylinderGeometry(end, radius, length, sides, 1, open).translate(0, length / 2, 0)
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()))
    this.add(skin, geometry, from)
  }

  /** A ball or ellipsoid around its centre. */
  ball(skin: Skin, radius: number | V3, centre: V3, { rot, fine = 12 }: Options & { fine?: number } = {}): void {
    const geometry = new THREE.SphereGeometry(1, fine, Math.max(4, Math.round(fine * 0.7)))
    const [x, y, z] = typeof radius === 'number' ? [radius, radius, radius] : radius
    this.add(skin, geometry.scale(x, y, z), centre, rot)
  }

  /** A profile [radius, height] turned around the vertical axis; `stretch` makes it oval. */
  lathe(
    skin: Skin,
    profile: [number, number][],
    at: V3,
    { rot, sides = 20, stretch = [1, 1] }: Options & { sides?: number; stretch?: [number, number] } = {},
  ): void {
    const geometry = new THREE.LatheGeometry(
      profile.map(([x, y]) => new THREE.Vector2(x, y)),
      sides,
    )
    this.add(skin, geometry.scale(stretch[0], 1, stretch[1]), at, rot)
  }

  /** A bent round bar through points. */
  tube(skin: Skin, points: V3[], radius: number, { closed = false, steps = points.length * 4, sides = 6 } = {}): void {
    const curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(...p)),
      closed,
    )
    this.add(skin, new THREE.TubeGeometry(curve, steps, radius, sides, closed), [0, 0, 0])
  }

  /** A ring around the z axis, about its centre. */
  ring(
    skin: Skin,
    radius: number,
    thickness: number,
    centre: V3,
    { rot, sides = 24 }: Options & { sides?: number } = {},
  ): void {
    this.add(skin, new THREE.TorusGeometry(radius, thickness, 8, sides), centre, rot)
  }

  /** An outline in x, y (with holes), `depth` thick along z, centred on `at` in z. */
  cutout(
    skin: Skin,
    outline: [number, number][],
    depth: number,
    at: V3,
    { rot, r = 0, holes = [] }: Options & { holes?: [number, number][][] } = {},
  ): void {
    const points = (list: [number, number][]) => list.map(([x, y]) => new THREE.Vector2(x, y))
    const shape = new THREE.Shape(points(outline))
    shape.holes.push(...holes.map((hole) => new THREE.Path(points(hole))))
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: depth - 2 * r,
      bevelEnabled: r > 0,
      bevelThickness: r,
      bevelSize: r,
      bevelOffset: -r,
      bevelSegments: 2,
      steps: 1,
    })
    this.add(skin, geometry.translate(0, 0, r - depth / 2), at, rot)
  }

  /**
   * Any geometry; `at` is where its origin goes. A `color` attribute (linear RGB) is multiplied with
   * a plain color.
   */
  add(skin: Skin, geometry: THREE.BufferGeometry, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): void {
    const { material, kind, color } = this.#material(skin)
    let part = geometry
    if (part.index) {
      part = part.toNonIndexed()
      geometry.dispose()
    }
    if (kind === 'textured') {
      const surface = typeof skin === 'string' ? skin : ''
      if (geometry instanceof THREE.CylinderGeometry && /^bark(:|$)/.test(surface)) {
        const { radiusBottom, height } = geometry.parameters
        const width = barkWidth(radiusBottom)
        const uv = part.attributes.uv!
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * height)
      } else metreUvs(part, surface, this.#count++)
    }
    part.applyMatrix4(this.#matrix.clone().multiply(transform(at, rot)))
    if (color) tint(part, color)
    for (const name of Object.keys(part.attributes)) {
      const wanted =
        name === 'position' ||
        name === 'normal' ||
        name === 'foliage' ||
        (name === 'color' && kind === 'paint') ||
        (name === 'uv' && kind === 'textured')
      if (!wanted) part.deleteAttribute(name)
    }
    this.#heap.add(material, kind, part)
  }

  /** A flat geometry (UVs 0..1) that shows the whole picture of a photo material once. */
  photo(surface: Surface, geometry: THREE.BufferGeometry, map: THREE.Texture): void {
    const part = geometry.toNonIndexed()
    geometry.dispose()
    // The library's textures repeat per metre: undo that.
    const uv = part.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / map.repeat.x, uv.getY(i) / map.repeat.y)
    part.applyMatrix4(this.#matrix)
    this.#heap.add(this.#lib.get(surface), 'textured', part)
  }

  /** Many copies of one small shape, each with its own place, size and color (bulbs, baubles). */
  copies(given: Skin, geometry: THREE.BufferGeometry, places: { at: V3; size?: number; color?: string }[]): void {
    if (!places.length) return
    const skin = this.off && typeof given === 'object' && 'shine' in given ? gloss(given.shine) : given
    const shiny = typeof skin === 'object' && 'shine' in skin
    const { material } = this.#material(shiny ? { shine: '#ffffff', power: skin.power ?? 1 } : skin)
    if (!shiny) tint(geometry, new THREE.Color('#ffffff'))
    const mesh = new THREE.InstancedMesh(geometry, material, places.length)
    const matrix = new THREE.Matrix4()
    places.forEach(({ at, size = 1, color }, i) => {
      matrix.makeScale(size, size, size).setPosition(...at)
      mesh.setMatrixAt(i, matrix.premultiply(this.#matrix))
      const own = surfaceColor(
        color ?? (shiny ? skin.shine : typeof given === 'object' && 'shine' in given ? given.shine : '#ffffff'),
      )
      mesh.setColorAt(i, shiny ? deepen(own) : own)
    })
    mesh.computeBoundingSphere()
    mesh.computeBoundingBox()
    mesh.castShadow = false
    mesh.receiveShadow = false
    this.#heap.extras.push(mesh)
  }

  /** One weak light, only in the dark. */
  light(color: Surface, at: V3, strength = 1, reach = 5): void {
    const heaps = [this.#still, ...this.#parts.values(), ...[...this.#hung.values()].map(({ heap }) => heap)]
    const all = heaps.flatMap(({ extras }) => extras)
    if (!this.dark || all.some((extra) => extra instanceof THREE.PointLight)) return
    const light = new THREE.PointLight(surfaceColor(color), strength * 3, reach, 2)
    light.position.set(...at).applyMatrix4(this.#matrix)
    light.userData.light = true
    this.#heap.extras.push(light)
  }

  /** A finished node with materials of its own. */
  extra(node: THREE.Object3D, matrix: THREE.Matrix4): void {
    node.applyMatrix4(matrix.clone().premultiply(this.#matrix))
    this.#heap.extras.push(node)
  }

  get library(): Materials {
    return this.#lib
  }

  finish(): THREE.Group {
    const group = new THREE.Group()
    group.name = this.object.id
    group.userData = { id: this.object.id, kind: 'object' }
    for (const node of this.#still.finish()) group.add(node)
    for (const [name, heap] of this.#parts) {
      const part = new THREE.Group()
      part.name = name
      part.userData = { id: name, kind: 'part' }
      for (const node of heap.finish()) part.add(node)
      group.add(part)
    }
    for (const { joint, heap } of this.#hung.values()) {
      const { group: leaf, moves } = hungOn(joint)
      // Its shapes stay where they are, though it has its origin at the hinge.
      for (const node of heap.finish()) {
        node.position.sub(leaf.position)
        leaf.add(node)
      }
      moveLeaf(leaf, moves, Number(isOpen(this.object, joint.name)))
      group.add(leaf)
    }
    return group
  }

  /** The library's material for a skin, for the few that need to look at it (photos). */
  material(surface: Surface): THREE.Material {
    return this.#lib.get(surface)
  }

  /** Whether a surface is a photo or a pattern of the house, which may be called like a color. */
  isPhoto(surface: Surface): boolean {
    return this.#lib.isPhoto?.(surface) ?? false
  }

  /** Whether a surface is a color and no photo or pattern that is called like one. */
  isColor(surface: Surface): boolean {
    return parseColor(surface) !== undefined && !this.isPhoto(surface)
  }

  #material(skin: Skin): {
    material: THREE.Material
    kind: Kind
    color?: THREE.Color
  } {
    if (this.off && typeof skin === 'object' && 'shine' in skin) return this.#material(shade(skin.shine, 0.85))
    if (typeof skin === 'object') {
      if ('glass' in skin) return { material: this.#lib.glass(false), kind: 'glass' }
      if ('shine' in skin) {
        const color = `#${surfaceColor(skin.shine).getHexString()}`
        return { material: this.#lib.glow(color, Math.round((skin.power ?? 1) * 100) / 100), kind: 'shine' }
      }
    }
    const surface = typeof skin === 'string' ? skin : skin.gloss
    const color = this.isPhoto(surface) ? undefined : plainColor(surface)
    if (color) return { material: this.#lib.get(typeof skin === 'string' ? PAINT : GLOSS), kind: 'paint', color }
    const material = this.#lib.get(surface)
    if (material.transparent) return { material, kind: 'glass' }
    return { material, kind: 'map' in material && material.map ? 'textured' : 'plain' }
  }
}

// Geometry helpers --------------------------------------------------------------------------------

function transform(at: V3, rot: V3): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at)
}

/** Colors every vertex, multiplied with what is there already. */
function tint(geometry: THREE.BufferGeometry, color: THREE.Color): void {
  const count = geometry.getAttribute('position').count
  const old = geometry.getAttribute('color')
  const data = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    data[i * 3] = color.r * (old ? old.getX(i) : 1)
    data[i * 3 + 1] = color.g * (old ? old.getY(i) : 1)
    data[i * 3 + 2] = color.b * (old ? old.getZ(i) : 1)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3))
}

const A = new THREE.Vector3()
const B = new THREE.Vector3()
const C = new THREE.Vector3()

/**
 * UVs in metres, projected from the side a triangle faces. Wood runs along the longer side of a
 * face, and every part starts at another place in the grain; other materials stay level.
 */
function metreUvs(geometry: THREE.BufferGeometry, surface: Surface, part: number): void {
  geometry.computeBoundingBox()
  const size = geometry.boundingBox!.getSize(new THREE.Vector3())
  const wood = /^wood\b/.test(surface)
  const shift = wood ? part * 0.377 : 0
  const position = geometry.getAttribute('position')
  const uv = new Float32Array(position.count * 2)
  // A side made of many triangles, some thin as a hair: its texture goes by the side, and one at 45 degrees by one rule.
  const sides = geometry.userData.manyFaces ? geometry.getAttribute('normal') : undefined
  const even = sides ? 1.0001 : 1
  for (let i = 0; i < position.count; i += 3) {
    A.fromBufferAttribute(position, i)
    B.fromBufferAttribute(position, i + 1).sub(A)
    C.fromBufferAttribute(position, i + 2).sub(A)
    B.cross(C)
    if (sides) for (let k = i; k < i + 3; k++) B[k === i ? 'copy' : 'add'](C.fromBufferAttribute(sides, k))
    const nx = Math.abs(B.x)
    const ny = Math.abs(B.y)
    const nz = Math.abs(B.z)
    const [across, up] =
      ny * even >= nx && ny * even >= nz
        ? (['x', 'z'] as const)
        : nx > nz * even
          ? (['z', 'y'] as const)
          : (['x', 'y'] as const)
    const upright = wood && size[up] > size[across]
    for (let k = i; k < i + 3; k++) {
      A.fromBufferAttribute(position, k)
      const v = up === 'z' ? -A.z : A[up]
      uv[k * 2] = (upright ? v : A[across]) + shift
      uv[k * 2 + 1] = (upright ? A[across] : v) + shift * 0.61
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** A box blown up towards an ellipsoid, with smooth normals; around its centre. */
export function softBox([w, h, d]: V3, n: number, fine: number): THREE.BufferGeometry {
  const cube = new THREE.BoxGeometry(2, 2, 2, fine, fine, fine)
  cube.deleteAttribute('uv')
  cube.deleteAttribute('normal')
  const geometry = mergeVertices(cube)
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    // The tangent spreads the points evenly when the shape is close to a ball.
    const spread = (value: number) => (n < 4 ? Math.tan((value * Math.PI) / 4) : value)
    const x = spread(position.getX(i))
    const y = spread(position.getY(i))
    const z = spread(position.getZ(i))
    const length = (Math.abs(x) ** n + Math.abs(y) ** n + Math.abs(z) ** n) ** (1 / n)
    position.setXYZ(i, ((x / length) * w) / 2, ((y / length) * h) / 2, ((z / length) * d) / 2)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** A leaf or petal lying along +z from the origin, `bend` metres higher or lower at its tip. */
export function leaf(length: number, width: number, bend = 0, fold = 0.15): THREE.BufferGeometry {
  const steps = 4
  const points: V3[][] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const half = (width / 2) * Math.sin(Math.PI * Math.min(0.98, t * 0.92 + 0.06)) ** 0.8
    const y = bend * t * t
    points.push([
      [-half, y + half * fold, t * length],
      [0, y, t * length],
      [half, y + half * fold, t * length],
    ])
  }
  const data: number[] = []
  for (let i = 0; i < steps; i++) {
    for (const side of [0, 1]) {
      const [a, b, c, d] = [points[i]![side]!, points[i]![side + 1]!, points[i + 1]![side + 1]!, points[i + 1]![side]!]
      data.push(...a, ...d, ...c, ...a, ...c, ...b)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data), 3))
  geometry.computeVertexNormals()
  return geometry
}

/** `count` values evenly spread between two bounds, the bounds included. */
export function spread(count: number, from: number, to: number): number[] {
  if (count === 1) return [(from + to) / 2]
  return Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1))
}
