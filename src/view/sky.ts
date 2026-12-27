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
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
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

/** Falling snow over the plot. */
export class Snowfall {
  readonly points: THREE.Points
  #speed: Float32Array
  #area: THREE.Box3

  constructor(area: THREE.Box3, count = 2200) {
    this.#area = area
    const position = new Float32Array(count * 3)
    this.#speed = new Float32Array(count)
    const size = area.getSize(new THREE.Vector3())
    for (let i = 0; i < count; i++) {
      position[i * 3] = area.min.x + Math.random() * size.x
      position[i * 3 + 1] = area.min.y + Math.random() * size.y
      position[i * 3 + 2] = area.min.z + Math.random() * size.z
      this.#speed[i] = 0.6 + Math.random() * 0.7
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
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

  step(seconds: number, now: number): void {
    const attribute = this.points.geometry.getAttribute('position') as THREE.BufferAttribute
    const p = attribute.array as Float32Array
    for (let i = 0; i < this.#speed.length; i++) {
      const speed = this.#speed[i]!
      p[i * 3]! += Math.sin(now * 0.7 + i) * 0.18 * seconds
      p[i * 3 + 1]! -= speed * seconds
      if (p[i * 3 + 1]! < this.#area.min.y) p[i * 3 + 1] = this.#area.max.y
    }
    attribute.needsUpdate = true
  }

  /** Keeps it around the camera of a film: over a big garden it would be thin. */
  follow(camera: THREE.Vector3): void {
    const size = this.#area.getSize(new THREE.Vector3())
    this.#area.setFromCenterAndSize(camera, size)
    const { min } = this.#area
    const p = this.points.geometry.getAttribute('position').array
    for (let i = 0; i < p.length; i += 3) {
      p[i] = min.x + THREE.MathUtils.euclideanModulo(p[i]! - min.x, size.x)
      p[i + 1] = min.y + THREE.MathUtils.euclideanModulo(p[i + 1]! - min.y, size.y)
      p[i + 2] = min.z + THREE.MathUtils.euclideanModulo(p[i + 2]! - min.z, size.z)
    }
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
