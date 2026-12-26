/**
 * Materials by surface string: "#a33", "brick", "brick:#c8a27a" or a photo texture of the house.
 * Every surface is made once and shared; the viewer never disposes them.
 */
import * as THREE from 'three'
import type { House, PhotoMaterial, Surface } from '../house/schema.js'
import { cssColor, FINISHES, isPlainColor, splitSurface, TEXTURES } from '../house/surface.js'
import { onPainted, paintTextures, RECIPES, roomTexture, setUpTexture, skyTexture } from './textures.js'
import type { Materials } from './types.js'

/** Reserved surfaces: white, colored per vertex. Many colors in one mesh, matt or glossy. */
export const PAINT = '@paint'
export const GLOSS = '@gloss'

/** How strong the sky shows in glass, metal and gloss. */
const REFLECTION = { day: 1, evening: 0.4, night: 0.14 }

/** A CSS color, or undefined when the text is none (three.js would only warn). */
export function parseColor(text: string): THREE.Color | undefined {
  const color = cssColor(text)
  return color === undefined ? undefined : new THREE.Color(color)
}

/** The color of a surface that is nothing but one. "gold" is the metal, not the CSS color. */
export const plainColor = (surface: Surface): THREE.Color | undefined =>
  isPlainColor(surface) ? parseColor(surface) : undefined

/** The main color of a surface, also for textured ones: to pick matching shades. */
export function surfaceColor(surface: Surface): THREE.Color {
  const plain = plainColor(surface)
  if (plain) return plain
  const { name, tint } = splitSurface(surface)
  return (tint && parseColor(tint)) || new THREE.Color((TEXTURES[name] ?? FINISHES[name])?.tint ?? '#a9a9a9')
}

/** Multiplies the tint only where the texture's alpha says so, so mortar and joints keep their color. */
class TintedMaterial extends THREE.MeshStandardMaterial {
  /** Large, soft brightness changes that hide the repetition. */
  patches = 0
  /** Pile: dark from the front, light at the rims. */
  sheen = 0
  /** The texture's alpha cuts holes instead of masking the tint. */
  holes = false

  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    const patches = this.patches.toFixed(3)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec4 texel = texture2D(map, vMapUv);
        ${
          this.holes
            ? 'diffuseColor = vec4(texel.rgb * diffuse, texel.a);'
            : 'diffuseColor.rgb = texel.rgb * mix(vec3(1.0), diffuse, texel.a);'
        }
        #define PATCHES ${patches}
        if (PATCHES > 0.0) {
          vec2 far = mat2(0.8, 0.6, -0.6, 0.8) * vMapUv;
          float soft = texture2D(map, far * 0.21, 5.0).g + texture2D(map, far * 0.067 + 0.37, 5.0).g;
          float mean = 2.0 * textureLod(map, vMapUv, 9.0).g;
          diffuseColor.rgb *= clamp(1.0 + PATCHES * 9.0 * (soft - mean), 1.0 - PATCHES, 1.0 + 0.5 * PATCHES);
        }
      #endif`,
    )
    if (!this.sheen) return
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      vec3 pile = diffuseColor.rgb * mix(0.5, 2.0, rim * rim) + 0.12 * rim * rim * rim;
      diffuseColor.rgb = mix(diffuseColor.rgb, pile, ${this.sheen.toFixed(3)});`,
    )
  }

  override customProgramCacheKey(): string {
    return `tinted ${this.patches} ${this.sheen} ${this.holes}`
  }

  override copy(source: this): this {
    super.copy(source)
    this.patches = source.patches
    this.sheen = source.sheen
    this.holes = source.holes
    return this
  }
}

/** Clear glass: hardly there from the front, denser at its rims and where something reflects. */
class ClearMaterial extends THREE.MeshStandardMaterial {
  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      float shine = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
      diffuseColor.a = clamp(diffuseColor.a + 0.6 * rim * rim * rim + shine, 0.0, 0.95);
      #include <opaque_fragment>`,
    )
  }

  override customProgramCacheKey(): string {
    return 'clear'
  }
}

/** More color than asked for: tone mapping washes out what shines. */
export function deepen(color: THREE.Color): THREE.Color {
  return color.setRGB(color.r ** 1.45, color.g ** 1.45, color.b ** 1.45)
}

/** Shines by itself, a little less at its rim; takes instance and vertex colors. */
class GlowMaterial extends THREE.MeshStandardMaterial {
  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#ifdef USE_COLOR
        totalEmissiveRadiance *= vColor.rgb;
      #endif
      totalEmissiveRadiance *= mix(0.55, 1.1, abs(normal.z));`,
    )
  }

  override customProgramCacheKey(): string {
    return 'glow'
  }
}

interface Photo {
  source: PhotoMaterial
  /** Missing when the picture could not be loaded. */
  texture: THREE.Texture | undefined
}

export class MaterialLibrary implements Materials {
  /** Called when a picture has finished loading: time to draw again. */
  onLoad: () => void = () => {}

  #materials = new Map<string, THREE.Material>()
  #photos = new Map<string, Photo>()
  #unknown = new Set<string>()
  #sky: THREE.Texture | undefined
  #room: THREE.Texture | undefined
  #time: House['scene']['time'] = 'day'
  #painted = () => this.onLoad()
  /** Pictures on their way, and who waits for them. */
  #pending = 0
  #waiting: (() => void)[] = []
  /** Pictures kept by `prepare`, by their address. */
  #ready = new Map<string, HTMLImageElement>()
  /** Changes whenever surfaces got other materials: what was built with them must be built again. */
  revision = 0

  constructor(house?: House) {
    onPainted.add(this.#painted)
    if (house) this.setHouse(house)
  }

  /**
   * Takes the photo materials and the time of day of a house. Call it before building: surfaces
   * whose photo changed get a new material.
   */
  setHouse(house: House): void {
    const wanted = house.materials ?? {}
    for (const name of new Set([...this.#photos.keys(), ...Object.keys(wanted)])) {
      const old = this.#photos.get(name)
      const next = wanted[name]
      if (old && next && JSON.stringify(old.source) === JSON.stringify(next)) continue
      this.revision++
      const sameImage = old && next && old.source.image === next.image
      if (!sameImage) old?.texture?.dispose()
      this.#photos.delete(name)
      if (next) {
        const texture = sameImage ? old.texture : this.#load(name, next.image)
        if (texture) setUpTexture(texture, next.size)
        this.#photos.set(name, { source: structuredClone(next), texture })
      }
      for (const [surface, material] of this.#materials) {
        if (splitSurface(surface).name !== name) continue
        material.dispose()
        this.#materials.delete(surface)
      }
    }
    this.#time = house.scene.time
    for (const material of this.#materials.values()) this.#reflect(material)
  }

  /** Photos are on their way: until they are here, what they cover is black. */
  get loading(): boolean {
    return this.#pending > 0
  }

  /** When the pictures that are loading now have come, or failed; `most`: not later than this (ms). */
  loaded(most = 3000): Promise<void> {
    if (!this.#pending) return Promise.resolve()
    return new Promise((done) => {
      const late = setTimeout(done, most)
      this.#waiting.push(() => (clearTimeout(late), done()))
    })
  }

  /**
   * Loads the pictures of a house that is shown for one picture only: until `release`, going there and back with
   * `setHouse` has them at once.
   */
  async prepare(house: House, most = 3000): Promise<void> {
    if (typeof document === 'undefined') return
    for (const { source, texture } of this.#photos.values()) {
      if (texture?.image) this.#ready.set(source.image, texture.image as HTMLImageElement)
    }
    const ready = this.#ready
    const missing = new Set(Object.values(house.materials).map(({ image }) => image))
    const loading = [...missing]
      .filter((image) => !this.#ready.has(image))
      .map(async (image) => ready.set(image, await new THREE.ImageLoader().loadAsync(image)))
    await Promise.race([Promise.allSettled(loading), new Promise((done) => setTimeout(done, most))])
  }

  release(): void {
    // What is still on its way arrives in the old one.
    this.#ready = new Map()
  }

  #arrived(): void {
    if (--this.#pending === 0) for (const done of this.#waiting.splice(0)) done()
  }

  get(surface: Surface): THREE.Material {
    let material = this.#materials.get(surface)
    if (!material) {
      material = this.#create(surface)
      material.name = surface
      this.#materials.set(surface, material)
    }
    return material
  }

  /** Window glass; `lit`: a warm light behind it. */
  glass(lit: boolean): THREE.Material {
    return this.#cached(lit ? '@glass-lit' : '@glass', () => {
      const material = new THREE.MeshStandardMaterial({
        color: lit ? '#3a3027' : '#8fb7cc',
        roughness: 0.06,
        metalness: lit ? 0 : 0.35,
        transparent: true,
        // At night the rooms' own lamps show through it
        opacity: lit ? 0.62 : 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      if (lit) {
        material.emissive.set('#ffc98a')
        material.emissiveIntensity = 0.32
      }
      return this.#mirrorSky(material)
    })
  }

  /** Something that shines: bulbs, flames, lampshades. Intensity 1 = clearly on. */
  glow(color: string, intensity = 1): THREE.Material {
    const light = parseColor(color) ?? surfaceColor(color)
    return this.#cached(
      `@glow ${light.getHexString()} ${intensity}`,
      () =>
        new GlowMaterial({
          color: light.clone().multiplyScalar(0.12),
          emissive: deepen(light.clone()),
          emissiveIntensity: intensity,
          roughness: 0.6,
        }),
    )
  }

  dispose(): void {
    for (const material of this.#materials.values()) material.dispose()
    onPainted.delete(this.#painted)
    for (const { texture } of this.#photos.values()) texture?.dispose()
    this.#sky?.dispose()
    this.#sky = undefined
    this.#room?.dispose()
    this.#room = undefined
    this.#materials.clear()
    this.#photos.clear()
    this.release()
    this.onLoad = () => {}
    for (const done of this.#waiting.splice(0)) done()
  }

  #cached<T extends THREE.Material>(key: string, create: () => T): THREE.Material {
    let material = this.#materials.get(key)
    if (!material) {
      material = create()
      material.name = key
      this.#materials.set(key, material)
    }
    return material
  }

  #create(surface: Surface): THREE.Material {
    if (surface === PAINT || surface === GLOSS) {
      const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: surface === GLOSS ? 0.22 : 0.85,
        side: THREE.DoubleSide,
        // Thin leaves are double-sided; casting from the back keeps shadow acne off the front.
        shadowSide: THREE.BackSide,
      })
      return surface === GLOSS ? this.#mirrorSky(material) : material
    }
    const { name, tint } = splitSurface(surface)
    const photo = this.#photos.get(name)
    if (photo) {
      return new THREE.MeshStandardMaterial({
        color: (tint && parseColor(tint)) || (photo.texture ? '#ffffff' : '#a9a9a9'),
        map: photo.texture ?? null,
        roughness: photo.source.roughness ?? 0.9,
      })
    }
    const recipe = Object.hasOwn(RECIPES, name) ? RECIPES[name] : undefined
    const finish = Object.hasOwn(FINISHES, name) ? FINISHES[name] : undefined
    const known = recipe ?? finish
    let color = tint && known ? parseColor(tint) : undefined
    if (tint && known && !color) this.#warn(surface)
    color ??= known && new THREE.Color((TEXTURES[name] ?? FINISHES[name])!.tint)
    if (finish) {
      const { roughness, metalness = 0, clear } = finish
      if (!clear) return this.#mirrorRoom(new THREE.MeshStandardMaterial({ color, roughness, metalness }))
      return this.#mirrorRoom(
        new ClearMaterial({
          color,
          roughness,
          transparent: true,
          opacity: tint ? 0.38 : 0.13,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      )
    }
    if (recipe) {
      const material = new TintedMaterial({
        ...paintTextures(recipe),
        color,
        roughness: recipe.roughness,
        metalness: recipe.metalness ?? 0,
      })
      material.patches = recipe.patches ?? 0
      material.sheen = recipe.sheen ?? 0
      if (recipe.holes) {
        material.holes = true
        material.alphaTest = 0.5
        material.side = THREE.DoubleSide
      }
      return recipe.roughness < 0.4 ? this.#mirrorSky(material) : material
    }
    color = parseColor(surface)
    if (!color) this.#warn(surface)
    return new THREE.MeshStandardMaterial({ color: color ?? '#a9a9a9', roughness: 0.9 })
  }

  #mirrorSky<T extends THREE.MeshStandardMaterial>(material: T): T {
    this.#sky ??= skyTexture()
    material.envMap = this.#sky
    this.#reflect(material)
    return material
  }

  #mirrorRoom<T extends THREE.MeshStandardMaterial>(material: T): T {
    this.#room ??= roomTexture()
    material.envMap = this.#room
    this.#reflect(material)
    return material
  }

  #reflect(material: THREE.Material): void {
    if (material instanceof THREE.MeshStandardMaterial && material.envMap) {
      material.envMapIntensity = REFLECTION[this.#time] ?? 1
    }
  }

  #load(name: string, image: string): THREE.Texture | undefined {
    if (typeof document === 'undefined') return undefined
    const ready = this.#ready.get(image)
    if (ready) {
      const texture = new THREE.Texture(ready)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.needsUpdate = true
      return texture
    }
    this.#pending++
    const texture = new THREE.TextureLoader().load(
      image,
      () => {
        this.#arrived()
        this.onLoad()
      },
      undefined,
      () => {
        this.#arrived()
        console.warn(`Picture of material "${name}" could not be loaded`)
        const photo = this.#photos.get(name)
        if (photo?.texture !== texture) return
        photo.texture = undefined
        for (const [surface, material] of this.#materials) {
          if (splitSurface(surface).name !== name || !(material instanceof THREE.MeshStandardMaterial)) continue
          material.map = null
          material.color.set('#a9a9a9')
          material.needsUpdate = true
        }
        this.onLoad()
      },
    )
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }

  #warn(surface: string): void {
    if (this.#unknown.has(surface)) return
    this.#unknown.add(surface)
    console.warn(`Unknown surface "${surface}", using grey`)
  }
}
