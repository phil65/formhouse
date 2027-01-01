/** The sky of a film: it may change with every picture, which the viewer's own can't without a pause. */
import * as THREE from 'three'
import { clamp } from '../house/film.js'
import type { Scene } from '../house/schema.js'
import { sunAt } from '../house/sun.js'
import { type Mood, mood, SKY_STOPS, skyTexture } from './sky.js'

type Sun = NonNullable<Scene['sun']>
const between = THREE.MathUtils.lerp
/** Seconds of the film between two changes of the sky's light. */
const STEP = 0.12
const degrees = (sun: Sun) => THREE.MathUtils.radToDeg(Math.asin(sunAt(sun)[2]))

const blended = (a: string, b: string, k: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`

function mixed(a: Mood, b: Mood, k: number): Mood {
  if (k <= 0) return a
  if (k >= 1) return b
  const [from, to] = [a.sun, b.sun]
  // The sun and the moon don't slide into each other: the one goes, then the other comes.
  const swaps = Boolean(a.stars) !== Boolean(b.stars)
  const sun = swaps
    ? k < 0.5
      ? { ...from, intensity: from.intensity * (1 - 2 * k) }
      : { ...to, intensity: to.intensity * (2 * k - 1) }
    : {
        color: blended(from.color, to.color, k),
        intensity: between(from.intensity, to.intensity, k),
        from: from.from.map((v, i) => between(v, to.from[i]!, k)) as Mood['sun']['from'],
      }
  return {
    sky: a.sky.map((color, i) => blended(color, b.sky[i]!, k)) as Mood['sky'],
    sun,
    stars: Boolean(a.stars && b.stars),
    fill: between(a.fill, b.fill, k),
    environment: between(a.environment, b.environment, k),
    exposure: between(a.exposure, b.exposure, k),
  }
}

/** What it looks like with the sun of the house, on the way from one season to another. */
export function moodBetween(scene: Scene, a: Scene['season'], b: Scene['season'], k: number): Mood {
  return mixed(mood({ ...scene, season: a }), mood({ ...scene, season: b }), k)
}

/** Whether this moment shows stars. */
export const hasStars = (scene: Scene, sun?: Sun): boolean => (sun ? degrees(sun) < -1 : scene.time === 'night')

/** The light at any hour, without the steps between day, evening and night. */
export function moodAt(scene: Scene, sun: Sun): Mood & { night: number } {
  const high = degrees(sun)
  const [day, evening] = (['day', 'evening'] as const).map((time) => mood({ ...scene, time, sun })) as [Mood, Mood]
  const night = mood({ ...scene, time: 'night', sun })
  const late = clamp((-1 - high) / 8)
  const now = high > -1 ? mixed(day, evening, clamp((6 - high) / 7)) : mixed(evening, night, late)
  return { ...now, night: late }
}

const SKY = {
  vertexShader: /* glsl */ `
    varying vec3 way;
    void main() {
      way = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  // The colors as they are on the screen, the stops as in skyTexture.
  fragmentShader: /* glsl */ `
    varying vec3 way;
    uniform vec3 top, middle, low;
    uniform float stars;
    uniform sampler2D night;
    void main() {
      vec3 d = normalize(way);
      float v = acos(clamp(d.y, -1.0, 1.0)) / PI;
      vec3 color = v < ${SKY_STOPS.middle} ? mix(top, middle, v / ${SKY_STOPS.middle}) : mix(middle, low, clamp((v - ${SKY_STOPS.middle}) / ${(SKY_STOPS.horizon - SKY_STOPS.middle).toFixed(2)}, 0.0, 1.0));
      if (stars > 0.0) {
        vec3 there = textureLod(night, vec2(atan(d.z, d.x) / (2.0 * PI) + 0.5, 1.0 - v), 0.0).rgb;
        color = mix(color, max(color, sRGBTransferOETF(vec4(there, 1.0)).rgb), stars);
      }
      gl_FragColor = vec4(color, 1.0);
    }`,
}

/** The picture of the sky, and the light and reflections that come from it. */
export class ReelSky {
  readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  #pmrem: THREE.PMREMGenerator
  #light: THREE.WebGLRenderTarget | null = null
  #lit = ''
  #litAt = 0
  #night: THREE.Texture | null = null

  constructor(renderer: THREE.WebGLRenderer) {
    this.#pmrem = new THREE.PMREMGenerator(renderer)
    const color = () => ({ value: new THREE.Color() })
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(200, 32, 16),
      new THREE.ShaderMaterial({
        ...SKY,
        defines: { PI: Math.PI },
        uniforms: { top: color(), middle: color(), low: color(), stars: { value: 0 }, night: { value: null } },
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
      }),
    )
    this.dome.renderOrder = -10
    this.dome.frustumCulled = false
  }

  /** Paints the night sky picture beforehand so it isn't built halfway through a film. */
  prepareStars(): void {
    if (!this.#night) this.#night = skyTexture(mood({ time: 'night' } as Scene))
    this.dome.material.uniforms.night!.value = this.#night
  }

  /** Clears the time stamp of the last light pass so preparing never holds back the first draw. */
  reset(): void {
    this.#litAt = Number.NaN
  }

  /** The texture for the light of the scene at this second. */
  show(m: Mood, stars: number, time: number): THREE.Texture {
    const { uniforms } = this.dome.material
    const colors = m.sky.map((one) => new THREE.Color(one).convertLinearToSRGB())
    for (const [i, name] of (['top', 'middle', 'low'] as const).entries())
      (uniforms[name]!.value as THREE.Color).copy(colors[i]!)
    if (stars && !this.#night) this.#night = skyTexture(mood({ time: 'night' } as Scene))
    uniforms.night!.value = this.#night
    uniforms.stars!.value = stars
    // Its light follows in small steps: every one costs a few milliseconds.
    const key = colors.map((c) => [c.r, c.g, c.b].map((v) => Math.round(v * 24)).join()).join(' ')
    const fresh = !this.#light || Number.isNaN(this.#litAt)
    if (key !== this.#lit && (fresh || Math.abs(time - this.#litAt) >= STEP)) {
      this.#lit = key
      this.#litAt = time
      const texture = gradient(colors)
      this.#light = this.#pmrem.fromEquirectangular(texture, this.#light as never)
      texture.dispose()
    } else if (fresh) this.#litAt = time
    return this.#light!.texture
  }

  dispose(): void {
    this.#pmrem.dispose()
    this.#light?.dispose()
    this.#night?.dispose()
    this.dome.geometry.dispose()
    this.dome.material.dispose()
  }
}

/** The sky as a small picture. */
function gradient([top, middle, low]: THREE.Color[]): THREE.DataTexture {
  const [width, height] = [256, 128]
  const data = new Uint8Array(width * height * 4)
  const color = new THREE.Color()
  for (let y = 0; y < height; y++) {
    // From the bottom up.
    const v = 1 - (y + 0.5) / height
    if (v < SKY_STOPS.middle) color.lerpColors(top!, middle!, v / SKY_STOPS.middle)
    else color.lerpColors(middle!, low!, Math.min(1, (v - SKY_STOPS.middle) / (SKY_STOPS.horizon - SKY_STOPS.middle)))
    const row = y * width * 4
    data.set([color.r * 255, color.g * 255, color.b * 255, 255], row)
    // Twice as much each time.
    for (let done = 4; done < width * 4; done *= 2) data.copyWithin(row + done, row, row + done)
  }
  const texture = new THREE.DataTexture(data, width, height)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}
