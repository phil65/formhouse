/** Plans and aerial pictures to draw over: flat, to scale, a hair above the floor or the plot. */
import * as THREE from 'three'
import { floorElevation } from '../house/plan.js'
import type { House, Underlay, View } from '../house/schema.js'
import { UNDERLAY_OPACITY, underlaySize } from '../house/underlay.js'
import type { MaterialLibrary } from './materials.js'

/** All that are not hidden, in world coordinates; `showUnderlays` picks those of a view. */
export function buildUnderlays(house: House, lib: MaterialLibrary): THREE.Group {
  const group = new THREE.Group()
  group.name = 'underlays'
  const shown = (house.underlays ?? []).filter((one) => !one.hidden)
  for (const [i, one] of shown.entries()) group.add(sheet(house, one, i, lib))
  return group
}

/** Those of a floor, with what lies on the plot around it; a cellar is looked at without the garden. */
export function showUnderlays(group: THREE.Group, house: House, view: View): void {
  const buried = view !== 'outside' && floorElevation(house, view) < 0
  for (const one of group.children) {
    const { floor } = one.userData as { floor?: string }
    one.visible = floor === undefined ? !buried : floor === view
  }
}

function sheet(house: House, underlay: Underlay, index: number, lib: MaterialLibrary): THREE.Mesh {
  const { id, floor, surface, position, rotation = 0, opacity = UNDERLAY_OPACITY } = underlay
  const [width, height] = underlaySize(house, underlay)
  const geometry = new THREE.PlaneGeometry(width, height).rotateX(-Math.PI / 2)
  // Textures of the library repeat by the size their material says: here it is seen once.
  const [w, h] = Object.hasOwn(house.materials, surface) ? house.materials[surface]!.size : [1, 1]
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h)
  const mesh = new THREE.Mesh(geometry, lib.sheet(surface, opacity))
  // On the plot it lies over the paths and beds, which are a step apart each.
  const ground = floor === undefined ? house.scene.zones.length * 0.004 + 0.012 : floorElevation(house, floor)
  mesh.position.set(position[0], ground + 0.008 + index * 0.002, -position[1])
  mesh.rotation.y = THREE.MathUtils.degToRad(rotation)
  // Before glass and other things one sees through.
  mesh.renderOrder = index - 100
  // Nobody means the picture when they point at the floor.
  mesh.raycast = () => {}
  Object.assign(mesh.userData, { id, kind: 'underlay', floor })
  return mesh
}
