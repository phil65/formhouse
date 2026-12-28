/** Many small meshes as one for each material: a village in a few draw calls. */
import * as THREE from 'three'
import { PAINT } from '../materials.js'
import type { Materials } from '../types.js'
import { isPaint } from './shell.js'

/** Lists of numbers for the graphics card, of one mesh. */
interface Piece {
  position: Float32Array
  normal: Float32Array
  uv: Float32Array
  color?: Float32Array
}

interface Bucket {
  material: THREE.Material
  casts: boolean
  pieces: Piece[]
}

export class Merger {
  #buckets = new Map<string, Bucket>()
  #lib: Materials
  /** Copies with a color each (bulbs, baubles), whose material can't have it in its points: they stay as they are. */
  #copies: THREE.InstancedMesh[] = []

  constructor(lib: Materials) {
    this.#lib = lib
  }

  /** Takes all shapes in a group as they stand; the group itself is not needed after that. */
  add(group: THREE.Object3D): void {
    group.updateMatrixWorld(true)
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return
      if (node instanceof THREE.InstancedMesh && node.instanceColor) return void this.#copies.push(node)
      const own = new THREE.Matrix4()
      for (let i = 0; i < (node instanceof THREE.InstancedMesh ? node.count : 1); i++) {
        if (node instanceof THREE.InstancedMesh) node.getMatrixAt(i, own)
        this.#take(node, own.premultiply(node.matrixWorld))
      }
      node.geometry.dispose()
    })
  }

  #take(mesh: THREE.Mesh, matrix: THREE.Matrix4): void {
    const own = mesh.material as THREE.MeshStandardMaterial
    const painted = isPaint(own)
    // Plain colors go into the points of one mesh.
    const material = painted ? this.#lib.get(PAINT) : own
    const key = `${material.uuid} ${mesh.castShadow}`
    let bucket = this.#buckets.get(key)
    if (!bucket) {
      bucket = { material, casts: mesh.castShadow, pieces: [] }
      this.#buckets.set(key, bucket)
    }
    const { position, normal, uv, color } = mesh.geometry.attributes
    const index = mesh.geometry.index
    const { count } = index ?? position!
    const to = new Float32Array(count * 3)
    const turned = new Float32Array(count * 3)
    const at = new Float32Array(count * 2)
    const colors = painted || material.vertexColors ? new Float32Array(count * 3).fill(1) : undefined
    // Written out, without a list or an object for each point: a village has millions of them.
    const [from, facing, places] = [position!.array, normal!.array, uv?.array]
    const [a, b, c, , d, e, f, , g, h, i, , x0, y0, z0] = matrix.elements
    const [n0, n1, n2, n3, n4, n5, n6, n7, n8] = new THREE.Matrix3().getNormalMatrix(matrix).elements
    for (let j = 0; j < count; j++) {
      const k = index ? index.getX(j) : j
      const x = from[k * 3]!
      const y = from[k * 3 + 1]!
      const z = from[k * 3 + 2]!
      to[j * 3] = a * x + d * y + g * z + x0
      to[j * 3 + 1] = b * x + e * y + h * z + y0
      to[j * 3 + 2] = c * x + f * y + i * z + z0
      const u = facing[k * 3]!
      const v = facing[k * 3 + 1]!
      const w = facing[k * 3 + 2]!
      const nx = n0 * u + n3 * v + n6 * w
      const ny = n1 * u + n4 * v + n7 * w
      const nz = n2 * u + n5 * v + n8 * w
      const long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      turned[j * 3] = nx / long
      turned[j * 3 + 1] = ny / long
      turned[j * 3 + 2] = nz / long
      if (places) {
        at[j * 2] = places[k * 2]!
        at[j * 2 + 1] = places[k * 2 + 1]!
      }
      if (!colors) continue
      if (painted) {
        colors[j * 3] = own.color.r
        colors[j * 3 + 1] = own.color.g
        colors[j * 3 + 2] = own.color.b
      } else if (color) {
        colors[j * 3] = color.getX(k)
        colors[j * 3 + 1] = color.getY(k)
        colors[j * 3 + 2] = color.getZ(k)
      }
    }
    bucket.pieces.push({ position: to, normal: turned, uv: at, ...(colors && { color: colors }) })
  }

  meshes(): THREE.Mesh[] {
    for (const copies of this.#copies) copies.matrixWorld.decompose(copies.position, copies.quaternion, copies.scale)
    const merged = [...this.#buckets.values()].map(({ material, casts, pieces }) => {
      const geometry = new THREE.BufferGeometry()
      const join = (name: keyof Piece, size: number) => {
        const lists = pieces.flatMap((piece) => piece[name] ?? [])
        if (!lists.length) return
        const all = new Float32Array(lists.reduce((sum, { length }) => sum + length, 0))
        let at = 0
        for (const list of lists) {
          all.set(list, at)
          at += list.length
        }
        geometry.setAttribute(name, new THREE.BufferAttribute(all, size))
      }
      join('position', 3)
      join('normal', 3)
      join('uv', 2)
      join('color', 3)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = casts
      mesh.receiveShadow = !material.transparent
      return mesh
    })
    return [...merged, ...this.#copies]
  }
}
