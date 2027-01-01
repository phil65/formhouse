/** Many small meshes as one for each material: a village in a few draw calls. */
import * as THREE from 'three'
import type { Steps } from '../../steps.js'
import { PAINT } from '../materials.js'
import { letGo } from '../shared.js'
import type { Materials } from '../types.js'
import { shifted, WINDOW } from '../windows.js'
import { isPaint } from './shell.js'

/** Lists of numbers for the graphics card, of one mesh. */
interface Points {
  position: Float32Array
  /** In shares of 127, four each, as cards want it: the last one says nothing. */
  normal: Int8Array
  /** Colors without a picture need none. */
  uv?: Float32Array
  /** May be brighter than white. */
  color?: Float32Array
  /** What is in a window, with its light. */
  pane?: Float32Array
  foliage?: Uint8Array
}

/** Those meshes of a thing that become one mesh, in the thing's own coordinates. */
interface Piece extends Points {
  key: string
  material: THREE.Material
  casts: boolean
  /** Around all of its points. */
  box: THREE.Box3
}

/** A house or a tree, ready to be put into a place, or into several one after the other. */
export interface Thing {
  pieces: Piece[]
  /** Copies with a color each (bulbs, baubles), whose material can't have it in its points: they stay as they are. */
  copies: THREE.InstancedMesh[]
}

const SIZES = [
  ['position', 3],
  ['normal', 4],
  ['uv', 2],
  ['color', 3],
  [WINDOW, 4],
] as const

/** One less than there is room for: turned and rounded once more it may be a little longer. */
const FACING = 126

const hasPicture = (material: THREE.Material): boolean =>
  Object.entries(material).some(([name, one]) => name !== 'envMap' && one instanceof THREE.Texture)

const pointsFor = (count: number, material: THREE.Material, isWindow: boolean): Points => ({
  position: new Float32Array(count * 3),
  normal: new Int8Array(count * 4),
  ...((!material.vertexColors || isWindow || hasPicture(material)) && { uv: new Float32Array(count * 2) }),
  ...(material.vertexColors && { color: new Float32Array(count * 3).fill(1) }),
  ...(isWindow && { [WINDOW]: new Float32Array(count * 4) }),
})

/** All meshes in a group. */
export function meshesIn(group: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = []
  group.traverse((node) => node instanceof THREE.Mesh && meshes.push(node))
  return meshes
}

/** Bytes of its lists. */
export function bytesOf(one: Thing | THREE.Group): number {
  const [pieces, meshes] = one instanceof THREE.Group ? [[], meshesIn(one)] : [one.pieces, one.copies]
  const lists = [
    ...pieces.flatMap((piece) => [...SIZES.map(([name]) => piece[name]), piece.foliage]),
    ...meshes.flatMap((mesh) => {
      const { attributes, index } = mesh.geometry
      const copies = mesh instanceof THREE.InstancedMesh ? [mesh.instanceMatrix, mesh.instanceColor] : []
      return [...Object.values(attributes), index, ...copies].map((list) => list?.array)
    }),
  ]
  return lists.reduce((sum, list) => sum + (list?.byteLength ?? 0), 0)
}

/** Takes all shapes in a group as they stand; the group itself is not needed after that. */
export function* thingOf(group: THREE.Object3D, lib: Materials): Steps<Thing> {
  group.updateMatrixWorld(true)
  const copies: THREE.InstancedMesh[] = []
  const wanted = new Map<string, { material: THREE.Material; casts: boolean; isWindow: boolean; meshes: THREE.Mesh[]; count: number }>() // prettier-ignore
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return
    if (node instanceof THREE.InstancedMesh && node.instanceColor) return void copies.push(node)
    // Plain colors go into the points of one mesh.
    const material: THREE.Material = isPaint(node.material) ? lib.get(PAINT) : withOnePlace(node.material)
    // By what the points say: a host's material for windows may be of any class.
    const isWindow = node.geometry.hasAttribute(WINDOW)
    const key = `${material.uuid} ${node.castShadow} ${isWindow}`
    let bucket = wanted.get(key)
    if (!bucket) wanted.set(key, (bucket = { material, casts: node.castShadow, isWindow, meshes: [], count: 0 }))
    bucket.meshes.push(node)
    bucket.count += (node.geometry.index ?? node.geometry.attributes.position!).count * timesOf(node)
  })
  // Else they would hold on to all the rest of it.
  for (const one of copies) one.removeFromParent()
  const pieces: Piece[] = []
  for (const [key, { material, casts, isWindow, meshes, count }] of wanted) {
    const points = pointsFor(count, material, isWindow)
    if (meshes.some((mesh) => mesh.geometry.hasAttribute('foliage'))) points.foliage = new Uint8Array(count)
    let at = 0
    for (const mesh of meshes) {
      at = write(mesh, points, at)
      letGo(mesh.geometry)
      yield
    }
    pieces.push({ key, material, casts, box: new THREE.Box3().setFromArray(points.position), ...points })
  }
  return { pieces, copies }
}

const plainer = new WeakMap<THREE.Material, THREE.Material>()
/** A model may have its shadows in a picture with places of its own. Merged, points have only one. */
function withOnePlace(material: THREE.Material): THREE.Material {
  if (!(material as THREE.MeshStandardMaterial).aoMap?.channel) return material
  let copy = plainer.get(material)
  if (!copy) {
    const own = (copy = Object.assign(material.clone(), { aoMap: null }))
    plainer.set(material, own)
    material.addEventListener('dispose', () => own.dispose())
  }
  return copy
}

const timesOf = (mesh: THREE.Mesh) => (mesh instanceof THREE.InstancedMesh ? mesh.count : 1)

/** Writes a mesh into the lists, from point number `at` on; gives back where it ends. */
function write(mesh: THREE.Mesh, to: Points, at: number): number {
  const own = mesh.material as THREE.MeshStandardMaterial
  const painted = isPaint(own)
  const { position, normal, uv, color, pane, foliage } = mesh.geometry.attributes
  const index = mesh.geometry.index
  const { count } = index ?? position!
  // Written out, without a list or an object for each point: a village has millions of them.
  const [from, facing, places] = [position!.array, normal!.array, uv?.array]
  const matrix = new THREE.Matrix4()
  for (let one = 0; one < timesOf(mesh); one++) {
    if (mesh instanceof THREE.InstancedMesh) mesh.getMatrixAt(one, matrix)
    else matrix.identity()
    matrix.premultiply(mesh.matrixWorld)
    const flip = matrix.determinant() < 0
    const [a, b, c, , d, e, f, , g, h, i, , x0, y0, z0] = matrix.elements
    const [n0, n1, n2, n3, n4, n5, n6, n7, n8] = new THREE.Matrix3().getNormalMatrix(matrix).elements
    for (let j = 0; j < count; j++, at++) {
      const r = j % 3
      const m = flip && r ? j + (r === 1 ? 1 : -1) : j
      const k = index ? index.getX(m) : m
      const x = from[k * 3]!
      const y = from[k * 3 + 1]!
      const z = from[k * 3 + 2]!
      to.position[at * 3] = a * x + d * y + g * z + x0
      to.position[at * 3 + 1] = b * x + e * y + h * z + y0
      to.position[at * 3 + 2] = c * x + f * y + i * z + z0
      const u = facing[k * 3]!
      const v = facing[k * 3 + 1]!
      const w = facing[k * 3 + 2]!
      const nx = n0 * u + n3 * v + n6 * w
      const ny = n1 * u + n4 * v + n7 * w
      const nz = n2 * u + n5 * v + n8 * w
      const long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      to.normal[at * 4] = Math.round((nx / long) * FACING)
      to.normal[at * 4 + 1] = Math.round((ny / long) * FACING)
      to.normal[at * 4 + 2] = Math.round((nz / long) * FACING)
      if (to.uv && places) {
        to.uv[at * 2] = places[k * 2]!
        to.uv[at * 2 + 1] = places[k * 2 + 1]!
      }
      if (to.foliage && foliage) to.foliage[at] = foliage.getX(k)
      if (to.pane && pane) for (let n = 0; n < 4; n++) to.pane[at * 4 + n] = pane.array[k * 4 + n]!
      if (!to.color || !(painted || color)) continue
      to.color[at * 3] = painted ? own.color.r : color!.getX(k)
      to.color[at * 3 + 1] = painted ? own.color.g : color!.getY(k)
      to.color[at * 3 + 2] = painted ? own.color.b : color!.getZ(k)
    }
  }
  return at
}

/** Writes a list of points as they stand in the place: turned and moved. */
function moved(from: Float32Array, to: Float32Array, at: number, { elements }: THREE.Matrix4): void {
  const [a, b, c, , d, e, f, , g, h, i, , x0, y0, z0] = elements
  for (let k = 0; k < from.length; k += 3) {
    const x = from[k]!
    const y = from[k + 1]!
    const z = from[k + 2]!
    to[at + k] = a * x + d * y + g * z + x0
    to[at + k + 1] = b * x + e * y + h * z + y0
    to[at + k + 2] = c * x + f * y + i * z + z0
  }
}

/** The same for directions, which only turn. */
function turned(from: Int8Array, to: Int8Array, at: number, { elements }: THREE.Matrix4): void {
  const [a, b, c, , d, e, f, , g, h, i] = elements
  for (let k = 0; k < from.length; k += 4) {
    const x = from[k]!
    const y = from[k + 1]!
    const z = from[k + 2]!
    to[at + k] = Math.round(a * x + d * y + g * z)
    to[at + k + 1] = Math.round(b * x + e * y + h * z)
    to[at + k + 2] = Math.round(c * x + f * y + i * z)
  }
}

/** A thing in a place: `at` turns and moves it, no more. `roll`: from 0 to 1, so that two alike don't have light in the same windows. */
export interface Placed {
  thing: Thing
  at: THREE.Matrix4
  roll?: number
}

/** A piece in a place. */
interface Put {
  piece: Piece
  at: THREE.Matrix4
  roll: number
}

/** Pieces of one material where they stand, as one shape. */
function* shapeOf(pieces: readonly Put[], foliage: boolean): Steps<THREE.BufferGeometry> {
  const { piece: first } = pieces[0]!
  const geometry = new THREE.BufferGeometry()
  for (const [name, size] of SIZES) {
    if (!first[name]) continue
    const Numbers = first[name].constructor as new (count: number) => Float32Array | Int8Array
    const all = new Numbers(pieces.reduce((sum, { piece }) => sum + piece[name]!.length, 0))
    let done = 0
    for (const { piece, at, roll } of pieces) {
      const list = piece[name]!
      if (name === 'position') moved(piece.position, all as Float32Array, done, at)
      else if (name === 'normal') turned(piece.normal, all as Int8Array, done, at)
      else all.set(name === WINDOW ? shifted(piece[WINDOW]!, roll) : list, done)
      done += list.length
      yield
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(all, size, name === 'normal'))
  }
  // All blocks in one batch need the same attributes.
  if (foliage) {
    const flags = new Uint8Array(geometry.attributes.position!.count)
    let offset = 0
    for (const { piece } of pieces) {
      if (piece.foliage) flags.set(piece.foliage, offset)
      offset += piece.position.length / 3
    }
    geometry.setAttribute('foliage', new THREE.BufferAttribute(flags, 1))
  }
  // From the boxes of the pieces: else the first picture looks at every single point for it.
  geometry.boundingBox = new THREE.Box3()
  for (const { piece, at } of pieces) geometry.boundingBox.union(piece.box.clone().applyMatrix4(at))
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere())
  return geometry
}

/** Metres: what stands in one square of this size is drawn or left out together. */
const BLOCK = 40
const blockOf = ({ elements }: THREE.Matrix4) =>
  `${Math.floor(elements[12]! / BLOCK)} ${Math.floor(elements[14]! / BLOCK)}`

/**
 * All things where they stand, as one mesh for each material, a draw call each. It leaves out the blocks that are not in the
 * picture, or not in the light for its shadows. The things stay as they are.
 */
export function* joined(things: readonly Placed[]): Steps<THREE.Mesh[]> {
  const buckets = new Map<string, Map<string, Put[]>>()
  for (const { thing, at, roll = 0 } of things)
    for (const piece of thing.pieces) {
      let blocks = buckets.get(piece.key)
      if (!blocks) buckets.set(piece.key, (blocks = new Map()))
      const block = blocks.get(blockOf(at))
      if (block) block.push({ piece, at, roll })
      else blocks.set(blockOf(at), [{ piece, at, roll }])
    }
  const meshes: THREE.Mesh[] = []
  for (const blocks of buckets.values()) {
    const all = [...blocks.values()]
    const { material, casts } = all[0]![0]!.piece
    const corners = all.flat().reduce((sum, { piece }) => sum + piece.position.length / 3, 0)
    const mesh = new THREE.BatchedMesh(all.length, corners, 0, material)
    const foliage = all.some((block) => block.some(({ piece }) => piece.foliage))
    for (const block of all) mesh.addInstance(mesh.addGeometry(yield* shapeOf(block, foliage)))
    // Panes behind each other would change their order while the camera moves.
    mesh.sortObjects = !material.transparent
    mesh.computeBoundingSphere()
    mesh.castShadow = casts
    mesh.receiveShadow = !material.transparent
    meshes.push(mesh)
  }
  yield* combineCopies(things, meshes)
  return meshes
}

/** Built-in shapes with the same parameters are alike; any other geometry stays by itself. */
function shapeKey(geometry: THREE.BufferGeometry): string {
  const { parameters } = geometry as THREE.BufferGeometry & { parameters?: Record<string, unknown> }
  return parameters ? `${geometry.type} ${JSON.stringify(parameters)}` : geometry.uuid
}

/** Joins `thing.copies` with the same material and shape into one `InstancedMesh` each. */
function* combineCopies(things: readonly Placed[], meshes: THREE.Mesh[]): Steps<void> {
  const groups = new Map<
    string,
    { first: THREE.InstancedMesh; count: number; entries: { copies: THREE.InstancedMesh; at: THREE.Matrix4 }[] }
  >()
  for (const { thing, at } of things) {
    for (const copies of thing.copies) {
      const material = copies.material as THREE.Material
      const key = `${material.uuid} ${copies.castShadow} ${copies.receiveShadow} ${shapeKey(copies.geometry)}`
      let group = groups.get(key)
      if (!group) groups.set(key, (group = { first: copies, count: 0, entries: [] }))
      group.entries.push({ copies, at })
      group.count += copies.count
    }
  }
  const world = new THREE.Matrix4()
  const local = new THREE.Matrix4()
  for (const { first, count, entries } of groups.values()) {
    if (!count) continue
    const combined = new THREE.InstancedMesh(first.geometry.clone(), first.material, count)
    const colors = new Float32Array(count * 3)
    combined.instanceColor = new THREE.InstancedBufferAttribute(colors, 3)
    combined.castShadow = first.castShadow
    combined.receiveShadow = first.receiveShadow
    let cursor = 0
    for (const { copies, at } of entries) {
      const start = cursor
      world.multiplyMatrices(at, copies.matrixWorld)
      for (let i = 0; i < copies.count; i++, cursor++) {
        copies.getMatrixAt(i, local)
        combined.setMatrixAt(cursor, local.premultiply(world))
      }
      colors.set(copies.instanceColor!.array.subarray(0, copies.count * 3), start * 3)
      yield
    }
    combined.computeBoundingBox()
    combined.computeBoundingSphere()
    meshes.push(combined)
  }
}
