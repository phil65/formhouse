import * as THREE from 'three'

const COLOR = '#ff8a3c'
/** As high as a person, but never lower than this many pixels. */
export const TALL = 1.75
const LOWEST = 54

/** Head and body as on a sign; `rim` makes them larger all around. */
export function personOutline(rim: number): THREE.Shape[] {
  const [top, bottom, shoulder, foot] = [1.24 + rim, -rim, 0.27 + rim, 0.13 + rim]
  const body = new THREE.Shape()
    .moveTo(-foot, bottom)
    .lineTo(foot, bottom)
    .lineTo(foot + 0.03, 0.62)
    .lineTo(shoulder, 0.7)
    .lineTo(shoulder, top - 0.18)
    .quadraticCurveTo(shoulder, top, shoulder - 0.18, top)
    .lineTo(0.18 - shoulder, top)
    .quadraticCurveTo(-shoulder, top, -shoulder, top - 0.18)
    .lineTo(-shoulder, 0.7)
    .lineTo(-foot - 0.03, 0.62)
  return [body, new THREE.Shape().absarc(0, 1.53, 0.22 + rim, 0, Math.PI * 2)]
}

/** The figure one sets down in the house to walk from there: like a sign it always faces who looks. */
export class Figure extends THREE.Group {
  #sign = new THREE.Group()

  constructor() {
    super()
    const flat = (color: string, opacity = 1) =>
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, side: THREE.DoubleSide })
    const onFloor = (geometry: THREE.BufferGeometry) => geometry.rotateX(-Math.PI / 2)
    const spot = new THREE.Mesh(onFloor(new THREE.CircleGeometry(0.5, 48)), flat(COLOR, 0.3))
    const edge = new THREE.Mesh(onFloor(new THREE.RingGeometry(0.46, 0.53, 48)), flat(COLOR))
    const rim = new THREE.Mesh(new THREE.ShapeGeometry(personOutline(0.05)), flat('#ffffff'))
    const person = new THREE.Mesh(new THREE.ShapeGeometry(personOutline(0)), flat(COLOR))
    this.#sign.add(rim, person)
    this.add(spot, edge, this.#sign)
    for (const [i, mesh] of [spot, edge, rim, person].entries()) {
      mesh.renderOrder = 15 + i
      mesh.raycast = () => {}
    }
    this.visible = false
  }

  /** On a spot of the plan, its height above the ground; null: nowhere. */
  put(spot: { position: [number, number]; height: number } | null): void {
    this.visible = spot !== null
    if (spot) this.position.set(spot.position[0], spot.height + 0.02, -spot.position[1])
  }

  /** Towards the camera, and not too small from far away. */
  face(camera: THREE.PerspectiveCamera, height: number): void {
    if (!this.visible) return
    const metres = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(this.position)
    this.scale.setScalar(Math.max(1, ((metres / height) * LOWEST) / TALL))
    this.#sign.quaternion.copy(camera.quaternion)
  }

  dispose(): void {
    this.removeFromParent()
    this.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.geometry.dispose()
      ;(node.material as THREE.Material).dispose()
    })
  }
}
