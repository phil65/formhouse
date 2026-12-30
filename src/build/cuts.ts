/** Parts whose skin the format itself knows (`src/house/solids.ts`): those with something taken out, a hull, flat edges. */
import * as THREE from 'three'
import { type Faces, trianglesOf } from '../house/carve.js'
import { cutFaces } from '../house/cuts.js'
import type { P3, Part } from '../house/schema.js'
import { skinOf } from '../house/solids.js'

/** Around the origin of the part, neither turned nor moved. */
export function cutGeometry(part: Part): THREE.BufferGeometry {
  const geometry = skinGeometry(cutFaces(part))
  geometry.userData.manyFaces = true
  return geometry
}
/** The same for a part as it is. */
export const solidGeometry = (part: Part): THREE.BufferGeometry => skinGeometry(trianglesOf(skinOf(part)))

function skinGeometry({ positions, normals }: Faces): THREE.BufferGeometry {
  // Plan axes x, y, z are three's x, -z, y.
  const attribute = (list: P3[]) =>
    new THREE.Float32BufferAttribute(
      list.flatMap(([x, y, z]) => [x, z, -y]),
      3,
    )
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', attribute(positions))
  geometry.setAttribute('normal', attribute(normals))
  return geometry
}
