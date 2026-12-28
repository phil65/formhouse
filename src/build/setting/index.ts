/** A grown setting as three.js objects. */
import * as THREE from 'three'
import type { Grown, GrownHouse } from '../../setting/schema.js'
import type { Materials } from '../types.js'
import { buildLand } from './land.js'
import { Merger } from './merge.js'
import { buildShell } from './shell.js'
import { buildLindens, buildTrees } from './trees.js'

/** The house on its plot: turned about the middle of its walls. */
function onPlot({ house, walls, at, rotation, height }: GrownHouse, lib: Materials): THREE.Group {
  const group = new THREE.Group()
  const shell = buildShell(house, lib)
  shell.position.set(-(walls[0] + walls[2]) / 2, 0, (walls[1] + walls[3]) / 2)
  group.add(shell)
  group.position.set(at[0], height, -at[1])
  group.rotation.y = THREE.MathUtils.degToRad(rotation)
  return group
}

/**
 * The whole place in a few draw calls: ground, square, ways, all houses from outside, and trees. Light, sky and haze are
 * the host's, and so are the materials: they stay when the next place is built. In a page `finishPainting()` before the
 * first picture has all textures done at once.
 */
export function buildSetting(grown: Grown, lib: Materials): { group: THREE.Group; dispose: () => void } {
  const merger = new Merger(lib)
  for (const house of grown.houses) merger.add(onPlot(house, lib))
  for (const linden of buildLindens(grown, lib)) merger.add(linden)
  const group = new THREE.Group()
  group.name = 'setting'
  group.add(...buildLand(grown, lib), ...merger.meshes(), ...buildTrees(grown, lib))
  return {
    group,
    dispose: () => {
      group.traverse((node) => {
        if (node instanceof THREE.Mesh) node.geometry.dispose()
        if (node instanceof THREE.InstancedMesh) node.dispose()
      })
    },
  }
}
