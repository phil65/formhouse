/** From where a person looks and what is in the middle of their picture, in words for the agent. */
import * as THREE from 'three'
import { CATALOG, objectSize } from '../house/catalog.js'
import { isOverhead } from '../house/place.js'
import { buried, roomAt } from '../house/plan.js'
import type { P2, View } from '../house/schema.js'
import type { Stage } from './stage.js'

export interface Eyes {
  camera: THREE.PerspectiveCamera
  /** What the camera turns around. */
  target: THREE.Vector3
  view: View
  /** Nearer than for all of the view. */
  close: boolean
  /** They stand there, at eye level. */
  standing?: { floor?: string | undefined; position: P2 } | null
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
const direction = (x: number, z: number) => COMPASS[Math.round(Math.atan2(x, -z) / (Math.PI / 4) + 8) % 8]!

export function sees(stage: Stage, eyes: Eyes): string {
  eyes.camera.updateMatrixWorld()
  const list = inTheMiddle(stage, eyes).join(', ') || 'nothing special'
  return `${whereabouts(stage, eyes)}. In the middle of their picture, left to right: ${list}`
}

function whereabouts({ house }: Stage, { camera, target, view, close, standing }: Eyes): string {
  if (standing) {
    const floor = house.floors.find((f) => f.id === standing.floor)
    const room = floor && roomAt(floor, standing.position)
    const ahead = camera.getWorldDirection(new THREE.Vector3())
    return `they stand ${room ? `in ${room.id}` : 'outside'} at eye level and look ${direction(ahead.x, ahead.z)}`
  }
  const from = camera.position.clone().sub(target)
  const at = house.floors.find((f) => f.id === view)
  const room = at && close ? roomAt(at, [target.x, -target.z]) : undefined
  const above = from.y > 0.93 * from.length()
  return `seen from ${above ? 'straight above, north is up' : `the ${direction(from.x, from.z)}`}${close ? ', close' : ', all of it'}${room ? `, ${room.id}` : ''}`
}

/** Ids of things, from left to right, but not what stands behind the house. */
function inTheMiddle(stage: Stage, { camera, view, standing }: Eyes): string[] {
  const garden = !standing && !buried(stage.house, view)
  const things = stage.house.objects.flatMap((object) => {
    const shown =
      view === 'outside'
        ? !object.floor
        : object.floor === view || (!object.floor && garden && !isOverhead(stage.house, object, view))
    if (!shown) return []
    const height = objectSize(object)[2] / 2
    const spot = stage
      .group(object.id)
      .position.clone()
      .add(new THREE.Vector3(0, CATALOG[object.type]?.stands === 'ceiling' ? -height : height, 0))
    const far = spot.distanceTo(camera.position)
    const { x, y, z } = spot.project(camera)
    if (z > 1 || Math.abs(x) > 0.95 || Math.abs(y) > 0.95 || (standing && far > 9)) return []
    const off = Math.hypot(x, y * 0.8) + (standing ? far / 12 : 0)
    return [{ id: object.id, x, off, far, at: spot.unproject(camera) }]
  })
  const ray = new THREE.Raycaster()
  const middle: typeof things = []
  for (const thing of things.sort((a, b) => a.off - b.off).slice(0, 20)) {
    if (middle.length === 8) break
    ray.set(camera.position, thing.at.clone().sub(camera.position).normalize())
    ray.far = Math.max(0.1, thing.far - 0.7)
    if (!stage.hidden(ray)) middle.push(thing)
  }
  return middle.sort((a, b) => a.x - b.x).map((thing) => thing.id)
}
