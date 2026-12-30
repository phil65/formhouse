/** The names and sizes of the rooms, over a floor seen from above. */
import * as THREE from 'three'
import { roomArea } from '../house/place.js'
import { bounds, floorElevation, middleIn } from '../house/plan.js'
import type { Floor, House } from '../house/schema.js'

/** Narrower than this many pixels a room has no name. */
const NARROW = 60

export class RoomNames {
  /** Goes over the picture and lets every touch through; `.room-names` for the page's own looks. */
  readonly element = document.createElement('div')
  #labels: { label: HTMLElement; w: number; x: number; e: number; y: number; z: number }[] = []
  #point = new THREE.Vector3()

  constructor() {
    this.element.className = 'room-names'
    Object.assign(this.element.style, { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none' })
    this.element.hidden = true
  }

  /** Of this floor; without one there are none. */
  show(house: House, floor?: Floor): void {
    this.element.hidden = !floor
    if (!floor) {
      this.#labels = []
      this.element.replaceChildren()
      return
    }
    const language = document.documentElement.lang || 'en'
    const y = floorElevation(house, floor.id)
    this.#labels = floor.rooms.map((room) => {
      const label = document.createElement('div')
      const [name, size] = [document.createElement('strong'), document.createElement('span')]
      name.textContent = room.name
      const area = roomArea(house, floor, room)
      size.textContent = `${area.toLocaleString(language, { maximumFractionDigits: 1 })} m²`
      label.append(name, size)
      const { style } = label
      Object.assign(style, { position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center' })
      const [w, , e] = bounds(room.outline)
      const [x, north] = middleIn(room.outline)
      return { label, w, x, e, y, z: -north }
    })
    this.element.replaceChildren(...this.#labels.map(({ label }) => label))
  }

  /** Each in the middle of its room (around a corner: of its widest part), as this camera sees them in a picture of this size. */
  place(camera: THREE.PerspectiveCamera, width: number, height: number): void {
    if (!this.#labels.length) return
    camera.updateMatrixWorld()
    for (const { label, w, x, e, y, z } of this.#labels) {
      const left = this.#point.set(w, y, z).project(camera).x
      const at = this.#point.set(x, y, z).project(camera)
      const [px, py] = [((at.x + 1) * width) / 2, ((1 - at.y) * height) / 2]
      const right = this.#point.set(e, y, z).project(camera).x
      label.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%)`
      label.style.visibility = ((right - left) * width) / 2 > NARROW ? 'visible' : 'hidden'
    }
  }
}
