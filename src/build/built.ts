/** What of a house, a place or a piece is there by a share of the order in which it would be built. */
import * as THREE from 'three'
import { isModel } from '../house/model.js'
import type { BuildStep } from '../house/order.js'
import type { HouseObject, Scene } from '../house/schema.js'
import { buildObject } from './objects.js'
import type { Lid } from './slabs.js'
import type { Materials } from './types.js'

const draws = (node: THREE.Object3D): boolean =>
  node instanceof THREE.Mesh ||
  node instanceof THREE.Line ||
  node instanceof THREE.Points ||
  node instanceof THREE.Sprite

/**
 * Shows of something that was built exactly what is there by this share of its order, from 0 (nothing of it) to 1 (all): of
 * a house `buildOrder(house)`, of a place `growthOrder(grown)`, of a piece in parts `partOrder(object)`. It depends on the
 * share alone, so one can go back, and call it for every picture. It finds things by the id and kind they were built with,
 * anywhere in `built`, and sets `visible` of the meshes in them and of nothing else: the groups stay their host's, and so do
 * the lamps, which shine as before. What is in no step is left as it is. What was built after the last call is all there:
 * a `Stage` builds the whole house for the shadows of a storey that is cut open only with the picture that needs them, so
 * `stage.structure()` comes before this, and `stage.shade()` after it.
 */
export function showBuilt(built: THREE.Object3D, order: readonly BuildStep[], share: number): void {
  const due = new Map(order.map(({ kind, id, at }) => [`${kind} ${id}`, at]))
  const visit = (node: THREE.Object3D, around: number | undefined): void => {
    const { id, kind, lid } = node.userData as { id?: unknown; kind?: unknown; lid?: Lid }
    let at = (typeof id === 'string' && typeof kind === 'string' ? due.get(`${kind} ${id}`) : undefined) ?? around
    // The flat ceiling under a roof is in the group of its room, and comes with the roof.
    if (lid && at !== undefined) at = Math.max(at, due.get(`roof ${lid.roof}`) ?? 0)
    if (at !== undefined && draws(node)) node.visible = at <= share
    for (const child of node.children) visit(child, at)
  }
  visit(built, undefined)
}

/**
 * A piece of one's own as `buildObject` makes it, but each of its parts in a group of its own, marked with its name: so
 * `showBuilt` can put it together part by part. With all of them there it is the same picture, to the grain of its wood:
 * one builder makes both. It costs a draw call or more for each name, and nothing of it opens. A thing without parts is
 * built as always, and so is a finished model, whose parts only say how large it is.
 */
export function buildInParts(object: HouseObject, lib: Materials, scene: Scene): THREE.Group {
  const apart = object.type === 'custom' && !!object.parts?.length && !isModel(object.from)
  return buildObject(object, lib, scene, { apart })
}
