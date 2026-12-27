/** The way of a camera from where one looked at the house down into the eyes of someone who stands in it. */
import * as THREE from 'three'
import type { House } from '../house/schema.js'
import { type Standing, Walk } from './walk.js'

/** In milliseconds. */
const FALL = 1200
/** The lens of someone who stands in a room, from top to bottom, in degrees. */
export const EYE_FOV = 64

const half = (fov: number) => Math.tan(THREE.MathUtils.degToRad(fov / 2))

/** The way someone looks. */
export const gaze = ({ yaw, pitch }: Pick<Walk, 'yaw' | 'pitch'>): THREE.Vector3 =>
  new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))

/** What a picture shows: from which way, around which point, and how much of the house, in metres. */
interface Sight {
  yaw: number
  pitch: number
  focus: THREE.Vector3
  size: number
}

export class Descent {
  #from: Sight & { fov: number }
  #to: Sight

  /** `target`: what the camera turned around; `spot`: where they will stand in this `house`; `start` in milliseconds. */
  constructor(
    camera: THREE.PerspectiveCamera,
    target: THREE.Vector3,
    readonly spot: Standing,
    readonly house: House,
    private start: number,
  ) {
    const walk = new Walk(spot)
    const eyes = new THREE.Vector3(spot.position[0], walk.eyes, -spot.position[1])
    const now = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ')
    // The shorter way around.
    const turn = Math.atan2(Math.sin(walk.yaw + now.y), Math.cos(walk.yaw + now.y))
    this.#from = {
      yaw: walk.yaw - turn,
      pitch: now.x,
      focus: target.clone(),
      size: camera.position.distanceTo(target) * half(camera.fov),
      fov: camera.fov,
    }
    this.#to = { yaw: walk.yaw, pitch: walk.pitch, focus: eyes.add(gaze(walk)), size: half(EYE_FOV) }
  }

  /**
   * Puts the camera where it is on its way; false when it has arrived. The lens changes on the way, too: so it goes by
   * how much the picture shows, and the camera stands as far away as the lens needs for that.
   */
  move(camera: THREE.PerspectiveCamera, now: number): boolean {
    const [from, to] = [this.#from, this.#to]
    const t = Math.min(Math.max(now - this.start, 0) / FALL, 1)
    if (t === 1) return false
    const k = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
    const size = from.size * (to.size / from.size) ** k
    const left = Math.abs(from.size - to.size) > 0.01 ? (size - to.size) / (from.size - to.size) : 1 - k
    camera.fov = THREE.MathUtils.lerp(from.fov, EYE_FOV, k)
    const far = size / half(camera.fov)
    camera.near = THREE.MathUtils.clamp(far / 50, 0.05, 5)
    camera.far = far + 400
    camera.updateProjectionMatrix()
    // Turning and tilting apart: the horizon stays level.
    const [yaw, pitch] = [THREE.MathUtils.lerp(from.yaw, to.yaw, k), THREE.MathUtils.lerp(from.pitch, to.pitch, k)]
    camera.rotation.set(pitch, -yaw, 0, 'YXZ')
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
    camera.position.lerpVectors(to.focus, from.focus, left).addScaledVector(ahead, -far)
    return true
  }
}
