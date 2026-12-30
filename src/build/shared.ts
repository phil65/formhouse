import type * as THREE from 'three'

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

/** Counts something among them. */
export function share<T extends { dispose(): void }>(one: T): T {
  shared.add(one)
  return one
}
