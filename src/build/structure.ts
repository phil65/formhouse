/** The house itself: ground, walls, openings, floors and roofs of one view. */
import * as THREE from 'three'
import { buried } from '../house/plan.js'
import type { House, View } from '../house/schema.js'
import { atOnce, type Steps } from '../steps.js'
import type { Context, FloorContext } from './context.js'
import { floorContext, joinRoofs, roofVisible, seeThrough } from './context.js'
import { buildBlock } from './block.js'
import { addAll } from './geometry.js'
import { buildGround, buildZones } from './ground.js'
import { buildLawn } from './lawn.js'
import { buildOpening } from './openings.js'
import { buildRoof } from './roofs.js'
import { share } from './shared.js'
import { buildRooms } from './slabs.js'
import type { Materials } from './types.js'
import { buildWall, wallHoles } from './walls.js'

/**
 * Everything but the objects, in world coordinates. View "outside" is the whole house; a floor's id
 * shows that floor cut open, with the floors below as its base and nothing above it.
 */
export const buildStructure = (house: House, view: View, lib: Materials): THREE.Group =>
  withLawn(atOnce(structureSteps(house, view, lib)), house, view, lib)

/** Grass belongs to the ground: a place of many houses has one of its own. */
function withLawn(structure: THREE.Group, house: House, view: View, lib: Materials): THREE.Group {
  const ground = structure.children.find(({ userData: { id, kind } }) => id === 'ground' && kind === 'ground')
  const lawn = ground ? buildLawn({ house, view, lib, winter: house.scene.season === 'winter' }) : []
  if (lawn.length) ground!.add(...lawn)
  return structure
}

/** The same, wall by wall. */
export function* structureSteps(house: House, view: View, lib: Materials): Steps<THREE.Group> {
  const group = new THREE.Group()
  group.name = 'structure'
  const shown = house.floors.findIndex((floor) => floor.id === view)
  const context: Context = {
    house,
    view,
    lib,
    // Without the roof it runs into it ends where it would end alone.
    roofs: joinRoofs(house.roofs.filter((roof) => roofVisible(house, roof, view))),
    winter: house.scene.season === 'winter',
    lit: house.scene.time !== 'day',
  }

  if (!buried(house, view)) group.add(buildGround(context), ...buildZones(context))

  if (house.building) group.add(buildBlock(context))
  yield

  for (const [index, floor] of house.floors.entries()) {
    if (shown >= 0 && index > shown) break
    const own = floorContext(context, index)
    addAll(group, buildRooms(own))
    yield
    for (const wall of floor.walls) {
      // From above only the shell of the lower floors is visible.
      if (index < shown && !wall.exterior) continue
      const holes = wallHoles(own, wall)
      group.add(buildWall(own, floor.walls, wall, holes))
      for (const hole of holes) {
        if (own.cut !== undefined && Math.min(...hole.outline.map((p) => p[1])) > own.cut - 0.01) continue
        group.add(buildOpening(own, wall, hole))
      }
      yield
    }
  }
  for (const roof of context.roofs) {
    group.add(buildRoof(context, roof))
    yield
  }
  return group
}

/** The walls one sees through, and thinner ones for doors, windows and the floors of the whole house. */
const PALE = share(
  new THREE.MeshBasicMaterial({ color: '#6f8ba1', transparent: true, opacity: 0.13, depthWrite: false }),
)
const PALER = share(
  new THREE.MeshBasicMaterial({ color: '#6f8ba1', transparent: true, opacity: 0.06, depthWrite: false }),
)
const PLAIN = share(new THREE.MeshBasicMaterial({ color: '#f6f1e6' }))
const EDGE = share(
  new THREE.LineBasicMaterial({ color: '#4c6275', transparent: true, opacity: 0.4, depthWrite: false }),
)

/**
 * The house for looking at what is in its walls, as plain as a drawing: they are whole, but one sees through them. A
 * floor is shown on its own; from outside all of them, without the roofs and the garden.
 */
export function buildSeeThrough(house: House, view: View, lib: Materials): THREE.Group {
  const group = new THREE.Group()
  group.name = 'see-through'
  const shown = house.floors.findIndex((floor) => floor.id === view)
  const context: Context = { house, view, lib, roofs: [], winter: false, lit: false }
  house.floors.forEach((floor, index) => {
    if (shown >= 0 && index !== shown) return
    const own = floorContext(context, index)
    addAll(group, buildRooms({ ...own, cut: own.ceiling, lib: seeThrough(shown < 0 ? PALER : PLAIN) }))
    const { cut: _, ...whole } = own
    for (const wall of floor.walls) {
      const pale: FloorContext = { ...whole, lib: seeThrough(PALE) }
      const holes = wallHoles(pale, wall)
      const solid = buildWall(pale, floor.walls, wall, holes)
      solid.traverse((node) => {
        if (node instanceof THREE.Mesh)
          node.add(new THREE.LineSegments(new THREE.EdgesGeometry(node.geometry, 20), EDGE))
      })
      group.add(solid, ...holes.map((hole) => buildOpening({ ...pale, lib: seeThrough(PALER) }, wall, hole)))
    }
  })
  group.traverse((node) => {
    node.castShadow = false
  })
  return group
}
