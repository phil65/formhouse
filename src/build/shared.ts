import * as THREE from 'three'
import { forget } from './slice.js'

/**
 * Materials and textures that all houses on a page share. Every renderer that has shown one listens for its end, so
 * they would keep hold of it: a view that goes disposes of them all, and another one gets them anew with its next
 * picture.
 */
export const shared = new Set<{ dispose(): void }>()

/** Shapes that many things show at once, and that belong to who has read them. */
const all = new WeakSet<THREE.BufferGeometry>()
export const lent = (geometry: THREE.BufferGeometry): void => void all.add(geometry)

/** Gives back the memory of a shape that a thing had, unless others show it, too. */
export const letGo = (geometry: THREE.BufferGeometry): void => {
  if (!all.has(geometry)) geometry.dispose()
}

/** Extra GPU resources (such as a lawn's blade material and field textures) owned by one built node. */
const owned = new WeakMap<THREE.Object3D, () => void>()
export const own = (node: THREE.Object3D, dispose: () => void): void => void owned.set(node, dispose)

/** Counts something among them. */
export function share<T extends { dispose(): void }>(one: T): T {
  shared.add(one)
  return one
}

/** Frees the shapes and owned resources of one built node, leaving shared models and library materials alone. */
export function disposeNode(node: THREE.Object3D): void {
  if (node instanceof THREE.Mesh) forget(node)
  if (node instanceof THREE.BatchedMesh) {
    node.dispose()
  } else {
    if (node instanceof THREE.Mesh || node instanceof THREE.Line) letGo(node.geometry)
    if (node instanceof THREE.InstancedMesh) node.dispose()
  }
  const extra = owned.get(node)
  if (extra) {
    owned.delete(node)
    extra()
  }
}

/** Removes a built group from its parent and frees its shapes and owned resources. */
export function disposeBuilt(group: THREE.Object3D): void {
  group.removeFromParent()
  group.traverse(disposeNode)
}
