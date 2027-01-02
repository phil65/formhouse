import * as THREE from 'three'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { disposeBuilt } from '../src/build/shared'
import { bench, type Part } from '../src/index'

/** Sample the nearest part along each ray from the gallery's usual direction. */
export function visible(parts: Part[]): string[] {
  const house = bench({ type: 'custom', parts })
  const lib = new MaterialLibrary()
  const group = buildObject(house.objects[0]!, lib, house.scene, { apart: true, rough: 0.005 })
  const box = new THREE.Box3().setFromObject(group, true)
  const center = box.getCenter(new THREE.Vector3())
  const radius = box.getSize(new THREE.Vector3()).length() / 2
  const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.01, 400)
  camera.position.set(0.61, 0.53, 1).setLength(100).add(center)
  camera.lookAt(center)
  camera.updateMatrixWorld()
  const ray = new THREE.Raycaster()
  const point = new THREE.Vector2()
  const names: string[] = []
  const n = 40
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      ray.setFromCamera(point.set((2 * i + 1) / n - 1, (2 * j + 1) / n - 1), camera)
      const hit = ray.intersectObject(group)[0]
      if (hit) names.push(hit.object.parent!.name)
    }
  disposeBuilt(group)
  lib.dispose()
  return names
}
