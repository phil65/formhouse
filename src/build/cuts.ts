/** A part with something taken out of it, as geometry. */
import * as THREE from 'three'
import { cutFaces } from '../house/cuts.js'
import type { P3, Part } from '../house/schema.js'

/** Turned, in its place and mirrored already, unlike `partGeometry`. Undefined: no house that was checked has such cuts. */
export function cutGeometry(part: Part, mx: number, my: number): THREE.BufferGeometry | undefined {
  const faces = cutFaces(part, mx, my)
  if (!faces) return undefined
  // Plan axes x, y, z are three's x, -z, y.
  const attribute = (list: P3[]) =>
    new THREE.Float32BufferAttribute(
      list.flatMap(([x, y, z]) => [x, z, -y]),
      3,
    )
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', attribute(faces.positions))
  geometry.setAttribute('normal', attribute(faces.normals))
  geometry.userData.manyFaces = true
  return geometry
}
