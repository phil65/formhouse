/** How much there is to draw. */
import * as THREE from 'three'
import type { Weight } from '../agent/tools.js'
import { copiesOf, wholeOf } from './slice.js'

/** Of everything in it, whether it is visible or not; what is drawn in many places counts as often as it is drawn. */
export function weightOf(object: THREE.Object3D): Weight {
  const weight = { meshes: 0, triangles: 0 }
  object.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const { material }: { material: THREE.Material | THREE.Material[] } = node
    const geometry = wholeOf(node)
    // Each material of a mesh is a call of its own for the card.
    weight.meshes += Array.isArray(material) ? Math.max(1, geometry.groups.length) : 1
    const corners = geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0
    weight.triangles += (corners / 3) * (node instanceof THREE.InstancedMesh ? copiesOf(node) : 1)
  })
  return weight
}
