import * as THREE from 'three'
import type { Scene } from '../house/schema.js'
import { sunAt } from '../house/sun.js'

export interface Mood {
  /** Zenith, middle, horizon. Below the horizon it stays the horizon's color, where the fog ends too. */
  sky: [string, string, string]
  sun: { color: string; intensity: number; from: [number, number, number] }
  fill: number
  environment: number
  exposure: number
  stars?: boolean
}

const MOODS: Record<Scene['time'], Mood> = {
  day: {
    sky: ['#5d9fd6', '#a9d0ea', '#e4eef0'],
    sun: { color: '#fff1da', intensity: 3.2, from: [-0.55, 0.85, 0.75] },
    fill: 0.7,
    environment: 0.55,
    exposure: 1,
  },
  evening: {
    sky: ['#1f2f58', '#4d5b8c', '#c99a86'],
    sun: { color: '#ffc49a', intensity: 0.9, from: [-1, 0.42, 0.6] },
    fill: 0.6,
    environment: 0.55,
    exposure: 1.05,
  },
  night: {
    sky: ['#0a1230', '#17234a', '#2c3b63'],
    sun: { color: '#9db9ff', intensity: 0.75, from: [0.6, 0.9, 0.5] },
    fill: 0.5,
    environment: 0.6,
    exposure: 1.15,
    stars: true,
  },
}

/** For a thing that is shown alone. */
export const STUDIO: Mood = MOODS.day

export function mood(scene: Scene): Mood {
  const m = MOODS[scene.time]
  if (scene.sun) {
    const [east, north, up] = sunAt(scene.sun)
    // At night the moon stays where it is.
    if (scene.time === 'night') return m
    const from: Mood['sun']['from'] = [east, Math.max(up, 0.03), -north]
    if (scene.time === 'evening') return { ...m, sun: { ...m.sun, from, intensity: up > 0 ? 1.4 : 0.25 } }
    // Low, it is warmer and weaker.
    const high = Math.min(1, up / 0.5)
    const color = new THREE.Color('#ffb877').lerp(new THREE.Color('#fff3e0'), high)
    return { ...m, sun: { color: `#${color.getHexString()}`, intensity: 2 + 1.6 * high, from } }
  }
  if (scene.time !== 'day' || scene.season === 'summer') return m
  // A paler sky and a softer, lower sun in the cold months.
  return {
    ...m,
    sky: ['#86acd0', '#c3d6e4', '#e9eef0'],
    sun: { ...m.sun, intensity: 2.6, from: [-0.7, 0.6, 0.75] },
  }
}

/** Numbers from 0 to 1 that look like chance, and are the same every time. */
function randomFrom(seed: number): () => number {
  let last = seed
  return () => (last = (last * 16807) % 2147483647) / 2147483647
}

/** The sky as an equirectangular picture; also lights the scene (reflections, soft light). */
export function skyTexture(m: Mood): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height)
  gradient.addColorStop(0, m.sky[0])
  gradient.addColorStop(0.3, m.sky[1])
  gradient.addColorStop(0.49, m.sky[2])
  gradient.addColorStop(1, m.sky[2])
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  if (m.stars) {
    const random = randomFrom(7)
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.7 * random()})`
      const size = random() < 0.12 ? 1.8 : 1
      ctx.fillRect(random() * canvas.width, random() * canvas.height * 0.44, size, size)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** Metres that a flake sways to each side, and how fast it does. */
const SWAY = 0.26
const SWAYING = 0.7

/** Falling snow over the plot: where a flake is depends on the second alone, not on the pictures before it. */
export class Snowfall {
  readonly points: THREE.Points
  /** Where each flake is at second 0. */
  #from: Float32Array
  #speed: Float32Array
  /** The lowest corner of the box it falls in, and how large that is. */
  #low: THREE.Vector3
  #size: THREE.Vector3

  constructor(area: THREE.Box3, count = 2200) {
    this.#low = area.min.clone()
    this.#from = new Float32Array(count * 3)
    this.#speed = new Float32Array(count)
    const size = (this.#size = area.getSize(new THREE.Vector3()))
    const random = randomFrom(11)
    for (let i = 0; i < count; i++) {
      this.#from[i * 3] = area.min.x + random() * size.x
      this.#from[i * 3 + 1] = area.min.y + random() * size.y
      this.#from[i * 3 + 2] = area.min.z + random() * size.z
      this.#speed[i] = 0.6 + random() * 0.7
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.#from.slice(), 3))
    const material = new THREE.PointsMaterial({
      color: '#ffffff',
      size: 0.09,
      map: flake(),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
    this.points = new THREE.Points(geometry, material)
    this.points.frustumCulled = false
  }

  /** The snow of this second; `around` the camera of a film: over a big garden it would be thin. */
  at(seconds: number, around?: THREE.Vector3): void {
    const size = this.#size
    const min = around ? around.clone().addScaledVector(size, -0.5) : this.#low
    // What leaves the box comes in again on its other side.
    const within = (value: number, low: number, wide: number) =>
      low + THREE.MathUtils.euclideanModulo(value - low, wide)
    const attribute = this.points.geometry.getAttribute('position') as THREE.BufferAttribute
    const [p, from] = [attribute.array, this.#from]
    for (let i = 0; i < this.#speed.length; i++) {
      const sway = SWAY * Math.cos(seconds * SWAYING + i)
      p[i * 3] = within(from[i * 3]!, min.x, size.x) - sway
      p[i * 3 + 1] = within(from[i * 3 + 1]! - this.#speed[i]! * seconds, min.y, size.y)
      p[i * 3 + 2] = within(from[i * 3 + 2]!, min.z, size.z)
    }
    attribute.needsUpdate = true
  }

  dispose(): void {
    this.points.geometry.dispose()
    const material = this.points.material as THREE.PointsMaterial
    material.map?.dispose()
    material.dispose()
  }
}

function flake(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 15)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.5, 'rgba(255,255,255,.8)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 32, 32)
  return new THREE.CanvasTexture(canvas)
}
