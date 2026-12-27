/** The names and sizes of the rooms, over a floor seen from above. */
import * as THREE from 'three'
import { roomArea } from '../house/place.js'
import { bounds, floorElevation } from '../house/plan.js'
import type { Floor, House } from '../house/schema.js'

/** Narrower than this many pixels a room has no name. */
const NARROW = 60

export class RoomNames {
  /** Goes over the picture and lets every touch through; `.room-names` for the page's own looks. */
  readonly element = document.createElement('div')
  #shown: { house: House; floor: Floor } | null = null

  constructor() {
    this.element.className = 'room-names'
    Object.assign(this.element.style, { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none' })
    this.element.hidden = true
  }

  /** Of this floor; without one there are none. */
  show(house: House, floor?: Floor): void {
    this.#shown = floor ? { house, floor } : null
    this.element.hidden = !floor
    const language = document.documentElement.lang || 'en'
    this.element.replaceChildren(
      ...(floor?.rooms ?? []).map((room) => {
        const label = document.createElement('div')
        const [name, size] = [document.createElement('strong'), document.createElement('span')]
        name.textContent = room.name
        const area = roomArea(house, floor!, room)
        size.textContent = `${area.toLocaleString(language, { maximumFractionDigits: 1 })} m²`
        label.append(name, size)
        const { style } = label
        Object.assign(style, { position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center' })
        return label
      }),
    )
  }

  /** Each in the middle of its room, as this camera sees them in a picture of this size. */
  place(camera: THREE.PerspectiveCamera, width: number, height: number): void {
    if (!this.#shown) return
    const { house, floor } = this.#shown
    camera.updateMatrixWorld()
    const y = floorElevation(house, floor.id)
    for (const [i, room] of floor.rooms.entries()) {
      const label = this.element.children[i] as HTMLElement
      const [w, s, e, n] = bounds(room.outline)
      const [a, b] = [new THREE.Vector3(w, y, -n), new THREE.Vector3(e, y, -s)].map((p) => p.project(camera))
      const [left, right] = [a!.x, b!.x].map((x) => ((x + 1) * width) / 2) as [number, number]
      const [top, low] = [a!.y, b!.y].map((y) => ((1 - y) * height) / 2) as [number, number]
      label.style.transform = `translate(${(left + right) / 2}px, ${(top + low) / 2}px) translate(-50%, -50%)`
      label.style.visibility = right - left > NARROW ? 'visible' : 'hidden'
    }
  }
}
