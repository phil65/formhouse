/** Things on their way through the house: the house itself doesn't know of it. */
import * as THREE from 'three'
import { objectSize } from '../house/catalog.js'
import { type Finding, floorsOf, type Motion, placed, poseAt, shapeOf } from '../house/motion.js'
import type { House, View } from '../house/schema.js'
import { edgesOf, outline, stateAt, TRAIL } from './trail.js'

export class Moves {
  /** The second that is shown. */
  time = 0
  /** Around what is carried, where it is tight. */
  #outlines = new Map<string, THREE.LineSegments>()

  constructor(
    house: House,
    readonly motion: Motion,
    private findings: Finding[],
  ) {
    for (const { id } of motion.tracks) {
      const object = house.objects.find((o) => o.id === id)
      if (object && !this.#outlines.has(id)) this.#outlines.set(id, outline(shapeOf(object)))
    }
  }

  get outlines(): THREE.LineSegments[] {
    return [...this.#outlines.values()]
  }

  /** Goes on in a changed house; false when what is carried, or a floor of its way, is no longer in it. */
  follow(house: House): boolean {
    if (!floorsOf(this.motion).every((id) => house.floors.some((floor) => floor.id === id))) return false
    for (const [id, lines] of this.#outlines) {
      const object = house.objects.find((o) => o.id === id)
      if (!object) return false
      // It may have another size now.
      lines.geometry.dispose()
      lines.geometry = edgesOf(shapeOf(object))
    }
    return true
  }

  /** Puts what is on its way where it is now, in the view that is shown. */
  carry(house: House, view: View, groupOf: (id: string) => THREE.Group | undefined): void {
    const seen = new Set<string>()
    for (const [index, track] of this.motion.tracks.entries()) {
      const object = house.objects.find((o) => o.id === track.id)
      const group = object && groupOf(track.id)
      // Carried twice: until its next way begins it is where the last one ended.
      if (!group || (seen.has(track.id) && track.from > this.time)) continue
      seen.add(track.id)
      const pose = poseAt(track, this.time)
      const { axes, origin } = placed(objectSize(object), pose)
      // On its way it may be on another floor than in the house.
      group.visible = view === 'outside' || view === pose.floor
      // The plan's x, y, z are three's x, -z, y.
      const [x, y, z] = axes
      group.matrix.set(
        ...([x[0], z[0], -y[0], origin[0]] as const),
        ...([x[2], z[2], -y[2], origin[2]] as const),
        ...([-x[1], -z[1], y[1], -origin[1]] as const),
        ...([0, 0, 0, 1] as const),
      )
      group.matrix.decompose(group.position, group.quaternion, group.scale)
      const lines = this.#outlines.get(track.id)
      if (!lines) continue
      const mine = this.findings.filter((one) => one.track === index)
      const state = stateAt(mine, this.time)
      lines.visible = group.visible && state !== 'free'
      ;(lines.material as THREE.LineBasicMaterial).color.set(TRAIL[state])
      lines.position.copy(group.position)
      lines.quaternion.copy(group.quaternion)
    }
  }

  dispose(): void {
    for (const lines of this.outlines) {
      lines.removeFromParent()
      lines.geometry.dispose()
      ;(lines.material as THREE.Material).dispose()
    }
  }
}
