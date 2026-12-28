/** Many small meshes as one for each material: a village in a few draw calls. */
import * as THREE from 'three'
import { PAINT } from '../materials.js'
import type { Materials } from '../types.js'
import { isPaint } from './shell.js'

interface Bucket {
  material: THREE.Material
  casts: boolean
  position: number[]
  normal: number[]
  uv: number[]
  color: number[]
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
      bucket = { material, casts: mesh.castShadow, position: [], normal: [], uv: [], color: [] }
      this.#buckets.set(key, bucket)
    }
    const { position, normal, uv, color } = mesh.geometry.attributes
    const index = mesh.geometry.index
    const turn = new THREE.Matrix3().getNormalMatrix(matrix)
    const p = new THREE.Vector3()
    for (let i = 0; i < (index ?? position!).count; i++) {
      const k = index ? index.getX(i) : i
      bucket.position.push(...p.fromBufferAttribute(position!, k).applyMatrix4(matrix).toArray())
      bucket.normal.push(...p.fromBufferAttribute(normal!, k).applyMatrix3(turn).normalize().toArray())
      bucket.uv.push(uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0)
      if (painted) bucket.color.push(own.color.r, own.color.g, own.color.b)
      else if (material.vertexColors)
        bucket.color.push(...(color ? [color.getX(k), color.getY(k), color.getZ(k)] : [1, 1, 1]))
    }
  }

  meshes(): THREE.Mesh[] {
    for (const copies of this.#copies) copies.matrixWorld.decompose(copies.position, copies.quaternion, copies.scale)
    const merged = [...this.#buckets.values()].map(({ material, casts, position, normal, uv, color }) => {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      if (color.length) geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = casts
      mesh.receiveShadow = !material.transparent
      return mesh
    })
    return [...merged, ...this.#copies]
  }
}
