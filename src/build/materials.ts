/**
 * Materials by surface string: "#a33", "brick", "brick:#c8a27a" or a photo texture of the house.
 * Every surface is made once and shared; the viewer never disposes them.
 */
import * as THREE from 'three'
import { type FileContent, type Files, pictureIn } from '../house/files.js'
import { isModel } from '../house/model.js'
import { isAddress, isPattern } from '../house/pattern.js'
import type { ModelError } from '../house/problem.js'
import type { House, Part, PhotoMaterial, Surface } from '../house/schema.js'
import { cssColor, FINISHES, isPlainColor, splitSurface, TEXTURES } from '../house/surface.js'
import { hasHoles, PictureMaterial } from './holes.js'
import { BladeMaterial, fieldTexture, landTexture } from './blades.js'
import { leafDepthMaterial, leafMaterial } from './leaves.js'
import { extrudeLetters, type Lettering, paintLettering } from './lettering.js'
import { disposeModel, loadModel, type ModelDecoders } from './models.js'
import {
  missingPicture,
  onPainted,
  paintRelief,
  paintTextures,
  RECIPES,
  roomTexture,
  setUpTexture,
  skyTexture,
} from './textures.js'
import type { Field, Land, Materials } from './types.js'
import { WindowMaterial } from './windows.js'

/** Reserved surfaces: white, colored per vertex. Many colors in one mesh, matt or glossy. */
export const PAINT = '@paint'
export const GLOSS = '@gloss'

/** Panes one doesn't look through. */
export const PANE = 'lacquer:#3f5059'
/** How dark it is at each time of day. */
const DARK = { day: 0, evening: 0.6, night: 1 }

/** How far each layer of ground is put behind the next, in what the card can tell apart, and by how much more at a slant. */
const UNDER = { slope: 0.5, steps: 4 }
/** No farther behind than so many layers: else what is in the ground shows through it, such as a foundation. */
const DEEPEST = 6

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

/** Schlick reflectance for air over water. Use the sky already sampled by the material, or the fill light without one. */
const waterLight = `
  float grazing = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
  float fresnel = mix(0.02037, 1.0, pow(grazing, 5.0));
  #ifdef USE_ENVMAP
    vec3 sky = radiance;
  #else
    vec3 sky = irradiance * RECIPROCAL_PI;
  #endif
  outgoingLight = reflectedLight.directSpecular + mix(totalDiffuse, 0.7 * sky, fresnel) + totalEmissiveRadiance;
  #ifdef USE_COLOR_ALPHA
    // Keep opacity outside the mix so a fully visible surface rounds as before.
    diffuseColor.a = opacity * mix(vColor.a, 1.0, fresnel);
  #endif
  #include <opaque_fragment>`

interface Hills {
  earth: THREE.Color
  rock: THREE.Color
  level: number
  turf: number
  cloud?: THREE.Texture
  grit: THREE.Texture
}

/** Only the ground and its thin coverings. The same grass on a lawn keeps its own material. */
export function hillside(
  material: THREE.Material,
  earth: Surface,
  rock: Surface,
  turf: number,
  level: number,
): THREE.Material {
  if (!(material instanceof TintedMaterial)) return material
  const key = `${earth} ${rock} ${turf} ${level}`
  let copy = material.slopes.get(key)
  if (!copy) {
    copy = material.clone()
    copy.hills = {
      earth: surfaceColor(earth),
      rock: surfaceColor(rock),
      level,
      turf,
      ...(turf && { cloud: paintTextures(RECIPES.concrete!).map }),
      grit: paintTextures(RECIPES.gravel!).map,
    }
    material.slopes.set(key, copy)
  }
  return copy
}

function shadeHills(shader: THREE.WebGLProgramParametersWithUniforms, hills: Hills): void {
  if (hills.cloud) shader.uniforms.cloud = { value: hills.cloud }
  shader.uniforms.grit = { value: hills.grit }
  shader.uniforms.earth = { value: hills.earth }
  shader.uniforms.rock = { value: hills.rock }
  shader.uniforms.waterLevel = { value: hills.level }
  shader.vertexShader =
    'varying vec4 vHill;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
    vHill = vec4(position, normal.y);`,
    )
  shader.fragmentShader =
    `varying vec4 vHill;
    ${hills.turf ? `#define TURF ${hills.turf}` : ''}
    uniform sampler2D cloud;
    uniform sampler2D grit;
    uniform vec3 earth, rock;
    uniform float waterLevel;
  ` +
    shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
    // Enlarge the gravel into outcrops. Project up the face as well as across it.
    vec2 face = vHill.xz + vHill.y * vec2(0.61, -0.79);
    #ifdef TURF
    // Turf holds in patches on a cut bank. Only the steepest parts show stone.
    float patchiness = texture2D(cloud, face / 16.0, 1.5).g - 0.75;
    float fleck = texture2D(cloud, face / 2.8).g - 0.75;
    float grain = texture2D(grit, (face + patchiness * 2.0) / vec2(38.0, 17.0)).g;
    float slope = 1.0 - vHill.w + clamp(2.2 * patchiness + 0.65 * fleck, -0.21, 0.21);
    float bare = smoothstep(0.16, 0.43, slope - TURF);
    float cliff = smoothstep(0.55, 0.78, slope);
    vec3 bank = mix(earth, rock, cliff) * (0.9 + patchiness + fleck + 0.2 * grain);
    #else
    vec3 chips = texture2D(grit, face / vec2(9.0, 5.0)).rgb;
    float grain = texture2D(grit, vHill.xz / 2.0).g;
    float slope = 1.0 - vHill.w + 0.18 * (chips.g - 0.45);
    float bare = smoothstep(0.16, 0.43, slope);
    float cliff = smoothstep(0.39, 0.62, slope);
    vec3 bank = mix(earth * (0.66 + 0.65 * grain), rock * (0.38 + 0.62 * chips + 0.55 * grain), cliff);
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, bank, bare);
    float wet = 1.0 - smoothstep(0.0, 0.14, abs(vHill.y - waterLevel));
    diffuseColor.rgb *= 1.0 - 0.46 * wet;
    roughnessFactor *= 1.0 - 0.28 * wet;`,
    )
}

/** Multiplies the tint only where the texture's alpha says so, so mortar and joints keep their color. */
class TintedMaterial extends THREE.MeshStandardMaterial {
  hills: Hills | undefined
  readonly slopes = new Map<string, TintedMaterial>()

  override dispose(): void {
    for (const material of this.slopes.values()) material.dispose()
    this.slopes.clear()
    super.dispose()
  }

  /** Large, soft brightness changes that hide the repetition. */
  patches = 0
  /** Pile: dark from the front, light at the rims. */
  sheen = 0
  /** The texture's alpha cuts holes instead of masking the tint. */
  holes = false
  /** Runs out where the alpha of the points does, between its blades and grains. */
  fades = false
  water = false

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
    if (this.fades)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#if defined(USE_MAP) && defined(USE_COLOR_ALPHA)
          float lift = texel.g - textureLod(map, vMapUv, 9.0).g;
          diffuseColor.a *= smoothstep(0.3, 0.7, vColor.a + 0.55 * lift);
        #endif`,
      )
    if (this.water) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', waterLight)
    if (this.hills) shadeHills(shader, this.hills)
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
    return `tinted ${this.patches} ${this.sheen} ${this.holes} ${this.fades} ${this.water} ${this.hills?.turf ?? 'none'}`
  }

  override copy(source: this): this {
    super.copy(source)
    this.patches = source.patches
    this.sheen = source.sheen
    this.holes = source.holes
    this.fades = source.fades
    this.water = source.water
    this.hills = source.hills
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

/** The color a photo is seen through, or that of a surface without its picture. */
const photoColor = (surface: Surface, texture: THREE.Texture | undefined): THREE.Color =>
  parseColor(splitSurface(surface).tint ?? '') ?? new THREE.Color(texture ? '#ffffff' : '#a9a9a9')

interface Photo {
  source: PhotoMaterial
  normalMap?: THREE.DataTexture
  /** Where its picture comes from; missing when the file is. */
  image: string | undefined
  /** Missing when the picture could not be loaded. */
  texture: THREE.Texture | undefined
  /** What its surfaces show until this one is here. */
  before?: THREE.Texture[]
}

export interface MaterialOptions {
  /**
   * Glass, metal and gloss mirror a sky and a room that come with the library, by the time of day of the house. False: they
   * mirror what the scene has around it (`scene.environment`), for a host with a light of its own.
   */
  reflections?: boolean
  /** For models (`from: "sofa.glb"`) that are packed with Draco, or have pictures in KTX2. */
  modelDecoders?: ModelDecoders
}

export class MaterialLibrary implements Materials {
  /** Called when a picture has finished loading: time to draw again. */
  onLoad: () => void = () => {}
  /** Called when surfaces show another picture than before, which is gone: copies of them are out of date. */
  onSwap: () => void = () => {}

  /** Called when all models that were asked for are there: `revision` is another one, and what was built is to be built again. */
  onModel: () => void = () => {}
  /** Why a model can't be shown, by the name of its file: a box stands there. */
  readonly modelProblems = new Map<string, ModelError>()

  #materials = new Map<string, THREE.Material>()
  #letters = new Map<string, THREE.BufferGeometry>()
  #lettering = new Map<string, Lettering & { map: THREE.CanvasTexture }>()
  #models = new Map<string, { content: Uint8Array; group?: THREE.Group }>()
  /** Models on their way. */
  #unpacking = 0
  #modelDecoders: ModelDecoders | undefined
  /** What is in the files a house names. */
  #files: Files
  /** They came with the library: then every name is a file, else those that aren't among them are addresses. */
  readonly #isAll: boolean
  /** The pictures in them. */
  #read = new Map<string, { content: FileContent; image: string | undefined }>()
  #photos = new Map<string, Photo>()
  #unknown = new Set<string>()
  #reflections: boolean
  #sky: THREE.Texture | undefined
  #room: THREE.Texture | undefined
  #time: House['scene']['time'] = 'day'
  #painted = () => this.onLoad()
  /** Shared by all windows of a scenery. */
  #dark = { value: 0 }
  #said: number | undefined
  /** Pictures on their way, and who waits for them. */
  #pending = 0
  #waiting: (() => void)[] = []
  /** Pictures kept by `prepare`, by their address. */
  #ready = new Map<string, HTMLImageElement>()
  /** Changes whenever surfaces got other materials: what was built with them must be built again. */
  revision = 0

  constructor(house?: House, files?: Files, { reflections = true, modelDecoders }: MaterialOptions = {}) {
    this.#reflections = reflections
    this.#modelDecoders = modelDecoders
    // The host's own may change before it says so.
    this.#files = { ...files }
    this.#isAll = files !== undefined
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
      const source = wanted[name]
      const next: PhotoMaterial | undefined = source && !('from' in source) ? source : undefined
      if (!old && !next) continue
      if (old && next && JSON.stringify(old.source) === JSON.stringify(next)) continue
      this.revision++
      const image = next && this.#imageOf(next.image)
      const sameImage = old && next && old.source.image === next.image && old.image === image
      if (!sameImage) old?.texture?.dispose()
      old?.normalMap?.dispose()
      for (const one of old?.before ?? []) one.dispose()
      this.#photos.delete(name)
      if (next) {
        const texture = sameImage ? old.texture : this.#load(name, image)
        if (texture) setUpTexture(texture, next.size)
        const photo: Photo = { source: structuredClone(next), image, texture }
        this.#photos.set(name, photo)
        if (next.relief && isPattern(next.relief.image) && typeof document !== 'undefined')
          this.#relief(name, photo, next.relief)
      }
      this.#forget(name)
    }
    this.#time = house.scene.time
    this.#dark.value = this.#said ?? DARK[this.#time] ?? 0
    for (const material of this.#materials.values()) this.#reflect(material)
  }

  /**
   * How dark it is, from 0 to 1, as `darkness` tells it for a sun: with it the windows of a scenery light up, one after the
   * other. It may change with every picture, for nothing is built again. As long as nobody sets it, it follows the time of day of the house.
   */
  get darkness(): number {
    return this.#dark.value
  }
  set darkness(dark: number) {
    this.#said = this.#dark.value = Math.min(1, Math.max(0, dark))
  }

  /**
   * Takes what is in files the house names (`filesOf`), all of them or those that have changed. What is built stays, only its picture
   * is another one. A name that was never handed in, not even as null, is an address, unless the library was made with `files`.
   */
  setFiles(files: Files): void {
    const before = this.#files
    this.#files = { ...before, ...files }
    // What shows one asks for it anew.
    if (Object.keys(files).some((name) => isModel(name) && files[name] !== before[name])) this.revision++
    // Nothing may ask for one any more. What was out of date before is on no view now; what is only since now may be, until a host
    // has built it anew.
    for (const [name, { content, group }] of this.#models)
      if (content !== this.#files[name] && (!group || content !== before[name])) this.#dropModel(name)
    for (const [name, photo] of this.#photos) {
      const image = this.#imageOf(photo.source.image)
      if (image === photo.image) continue
      const old = photo.texture
      photo.image = image
      photo.texture = this.#load(name, image)
      if (photo.texture) setUpTexture(photo.texture, photo.source.size)
      if (old && photo.texture) {
        photo.before = [...(photo.before ?? []), old]
        if (photo.texture.image) this.#hang(name, photo)
        continue
      }
      if (!old && !photo.texture) continue
      // What is built without a picture is built differently.
      old?.dispose()
      this.#forget(name)
      this.revision++
    }
  }

  /** It is read when something is built that shows it for the first time, and once for all of these. */
  model(name: string): THREE.Group | undefined {
    const content = this.#files[name]
    const known = this.#models.get(name)
    if (known && known.content === content) return known.group
    this.#dropModel(name)
    if (!(content instanceof Uint8Array)) return undefined
    const one: { content: Uint8Array; group?: THREE.Group } = { content }
    this.#models.set(name, one)
    this.#pending++
    this.#unpacking++
    void loadModel(content, this.#modelDecoders)
      .then(
        (group) => {
          // Another one has come after it, or nobody looks any more.
          if (this.#models.get(name) !== one) return disposeModel(group)
          one.group = group
        },
        (error: ModelError) => {
          if (this.#models.get(name) !== one) return
          this.modelProblems.set(name, error)
          console.warn(`The file "${name}" ${error.message}`)
        },
      )
      .finally(() => {
        // Once for all of them, for a whole house is built again.
        if (--this.#unpacking === 0 && this.#models.size) {
          this.revision++
          this.onModel()
          this.onLoad()
        }
        this.#arrived()
      })
    return undefined
  }

  #dropModel(name: string): void {
    const { group } = this.#models.get(name) ?? {}
    if (group) disposeModel(group)
    this.#models.delete(name)
    this.modelProblems.delete(name)
  }

  /** The address of a picture; undefined when its file has none. */
  #imageOf(name: string): string | undefined {
    const isGiven = Object.hasOwn(this.#files, name)
    if (isAddress(name) || (!this.#isAll && !isGiven)) return name
    const content = isGiven ? this.#files[name] : undefined
    const known = this.#read.get(name)
    if (known && known.content === content) return known.image
    const image = pictureIn(this.#files, name).image
    this.#read.set(name, { content, image })
    return image
  }

  /** The surfaces with a photo of the house. */
  *#showing(name: string): Generator<[string, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial]> {
    for (const [surface, material] of this.#materials) {
      // Without what a copy of it is for.
      const plain = surface.replace(/:@.*$/, '')
      const parts = splitSurface(plain)
      if (parts.name === name || parts.tint === name) yield [surface, material as THREE.MeshStandardMaterial]
    }
  }

  /** Its surfaces are made anew when they are asked for again. */
  #forget(name: string): void {
    for (const [surface, material] of this.#showing(name)) {
      material.dispose()
      this.#materials.delete(surface)
    }
  }

  /** Puts the picture a photo has now on its surfaces, in place of the one before. */
  #hang(name: string, photo: Photo): void {
    const { texture, before } = photo
    for (const [surface, material] of this.#showing(name)) {
      // On the horizon there is only its color.
      if (surface.endsWith(':@far')) continue
      material.map = texture ?? null
      const plain = surface.replace(/:@.*$/, '')
      material.color.copy(photoColor(splitSurface(plain).tint === name ? name : plain, texture))
      if (material instanceof PictureMaterial) material.cut = hasHoles(texture)
      material.needsUpdate = true
    }
    delete photo.before
    for (const one of before ?? []) one.dispose()
    if (before) this.onSwap()
    this.onLoad()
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
    for (const { image, texture } of this.#photos.values()) {
      // Not the cross in place of one that is broken.
      if (image && texture?.image && !(texture instanceof THREE.DataTexture))
        this.#ready.set(image, texture.image as HTMLImageElement)
    }
    const ready = this.#ready
    const wanted = new Set<string>()
    for (const source of Object.values(house.materials)) {
      if ('from' in source) continue
      const image = this.#imageOf(source.image)
      if (image) wanted.add(image)
      const { relief } = source
      if (relief && isPattern(relief.image)) wanted.add(relief.image)
    }
    const loading = [...wanted]
      .filter((image) => !ready.has(image))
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
    const tint = splitSurface(surface).tint
    if (tint && this.#photos.has(tint) && !surface.startsWith('planks:')) surface = tint
    let material = this.#materials.get(surface)
    if (!material) {
      material = this.#create(surface)
      material.name = surface
      this.#materials.set(surface, material)
    }
    return material
  }

  fading(surface: Surface): THREE.Material {
    const material = this.#cached(`${surface}:@fading`, () => {
      const copy = this.get(surface).clone()
      Object.assign(copy, { vertexColors: true, transparent: true, depthWrite: false })
      if (copy instanceof TintedMaterial) {
        const { name } = splitSurface(surface)
        copy.fades = !RECIPES[name]?.even
        copy.water = name === 'water'
      }
      return copy
    })
    material.name = surface
    return material
  }

  under(surface: Surface, layers: number): THREE.Material {
    if (layers <= 0) return this.get(surface)
    layers = Math.min(layers, DEEPEST)
    const material = this.#cached(`${surface}:@under ${layers}`, () =>
      Object.assign(this.get(surface).clone(), {
        polygonOffset: true,
        polygonOffsetFactor: layers * UNDER.slope,
        polygonOffsetUnits: layers * UNDER.steps,
      }),
    )
    material.name = surface
    return material
  }

  creeping(surface: Surface): THREE.Material {
    const material = this.#cached(`${surface}:@creeping`, () =>
      Object.assign(this.fading(surface).clone(), {
        polygonOffset: true,
        polygonOffsetFactor: -UNDER.slope,
        polygonOffsetUnits: -UNDER.steps,
      }),
    )
    material.name = surface
    return material
  }

  blades(surface: Surface, one: Field, land?: Land) {
    const ground = this.get(surface) as TintedMaterial
    // A plain color has no patches: those of grass.
    const { map, patches } = ground instanceof TintedMaterial ? ground : (this.get('grass') as TintedMaterial)
    const field = fieldTexture(one)
    const [w, s, e, n] = one.rect
    const material = new BladeMaterial({ map, color: ground.color, roughness: 1, side: THREE.DoubleSide })
    Object.assign(material, { name: surface, field, patches })
    material.place.set(w, -s, e - w, n - s)
    if (land) material.lieOn(land, landTexture(land))
    const dispose = () => {
      material.dispose()
      field.dispose()
      material.land?.dispose()
    }
    return { material, dispose }
  }

  far(surface: Surface): THREE.Material {
    const material = this.#cached(
      `${surface}:@far`,
      () =>
        new THREE.MeshLambertMaterial({
          color: surfaceColor(surface),
          vertexColors: true,
          transparent: true,
          fog: false,
        }),
    )
    material.name = surface
    return material
  }

  bark(): THREE.Material {
    return this.#cached('@bark', () => {
      const recipe = RECIPES.bark!
      return new THREE.MeshStandardMaterial({
        ...paintTextures(recipe),
        // Divide out the bark recipe's mean linear RGB so the species supplies the color.
        color: new THREE.Color(1.74, 1.82, 1.95),
        vertexColors: true,
        roughness: recipe.roughness,
        side: THREE.DoubleSide,
      })
    })
  }

  leaves(): { material: THREE.Material; depth: THREE.Material } {
    return { material: this.#cached('@leaves', leafMaterial), depth: this.#cached('@leaves-depth', leafDepthMaterial) }
  }

  /** Whether a surface is a photo or a pattern of the house, which may be called like a color. */
  isPhoto(surface: Surface): boolean {
    const { name, tint } = splitSurface(surface)
    return this.#photos.has(name) || (!!tint && this.#photos.has(tint))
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

  windows(clear = false): THREE.Material {
    return this.#cached(clear ? '@windows-clear' : '@windows', () => {
      const like = (clear ? this.glass(false) : this.get(PANE)) as THREE.MeshStandardMaterial
      const { color, roughness, metalness, transparent, opacity, depthWrite, side, envMap, envMapIntensity } = like
      const material = new WindowMaterial({ color, roughness, metalness, transparent, opacity, depthWrite, side, envMap, envMapIntensity, vertexColors: !clear }) // prettier-ignore
      return Object.assign(material, { clear, dark: this.#dark })
    })
  }

  /** A photo of the house that lies somewhere to be drawn over: as it is, without light and shade. */
  sheet(name: string, opacity: number): THREE.Material {
    // As if this were a tint, so that it goes along with the other surfaces of the photo.
    return this.#cached(`${name}:@sheet ${opacity}`, () => {
      const map = this.#photos.get(name)?.texture ?? null
      const color = photoColor(name, map ?? undefined)
      return new THREE.MeshBasicMaterial({
        map,
        color,
        opacity,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      })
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

  /** Only the copies reach the renderer. The original needs neither a material nor a place on the card. */
  solidLetters(text: string, font: NonNullable<Part['font']> = 'plain'): THREE.BufferGeometry | undefined {
    const key = font + ':' + text
    let geometry = this.#letters.get(key)
    if (!geometry) {
      geometry = extrudeLetters(text, font)
      if (!geometry) return undefined
      if (this.#letters.size >= 60) this.#letters.delete(this.#letters.keys().next().value!)
      this.#letters.set(key, geometry)
    }
    return geometry.clone()
  }

  /** The material and width / height of painted text; undefined where there is no page to draw on. */
  lettering(
    text: string,
    color: string,
    font: NonNullable<Part['font']> = 'plain',
    glow = false,
  ): Lettering | undefined {
    const key = JSON.stringify([text, color, font, glow])
    const known = this.#lettering.get(key)
    if (known) return known
    const made = paintLettering(text, color, font, glow)
    if (!made) return undefined
    // Someone who tries many texts shouldn't fill the graphics card. In a town with many signs the oldest may still
    // hang: it is only forgotten here, and once nothing shows it its picture goes with the next garbage collection.
    if (this.#lettering.size > 60) this.#lettering.delete(this.#lettering.keys().next().value!)
    this.#lettering.set(key, made)
    return made
  }

  dispose(): void {
    for (const material of this.#materials.values()) material.dispose()
    for (const { material, map } of this.#lettering.values()) {
      material.dispose()
      map.dispose()
    }
    this.#letters.clear()
    this.#lettering.clear()
    onPainted.delete(this.#painted)
    for (const { texture, normalMap, before = [] } of this.#photos.values())
      for (const one of [texture, normalMap, ...before]) one?.dispose()
    this.#sky?.dispose()
    this.#sky = undefined
    this.#room?.dispose()
    this.#room = undefined
    for (const { group } of this.#models.values()) if (group) disposeModel(group)
    this.#models.clear()
    this.#materials.clear()
    this.#photos.clear()
    this.release()
    this.onLoad = () => {}
    this.onSwap = () => {}
    this.onModel = () => {}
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
    const boards = name === 'planks' && tint && this.#photos.has(tint)
    const photo = this.#photos.get(boards ? tint : name)
    if (photo) {
      const material = new PictureMaterial({
        color: photoColor(boards ? tint : surface, photo.texture),
        map: photo.texture ?? null,
        normalMap: photo.normalMap ?? null,
        roughness: photo.source.roughness ?? 0.9,
      })
      if (photo.source.grain) material.userData.grain = true
      if (boards) material.boards = true
      material.cut = hasHoles(photo.texture)
      return material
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
    if (!this.#reflections) return material
    this.#sky ??= skyTexture()
    material.envMap = this.#sky
    this.#reflect(material)
    return material
  }

  #mirrorRoom<T extends THREE.MeshStandardMaterial>(material: T): T {
    if (!this.#reflections) return material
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

  #relief(name: string, photo: Photo, { image, depth }: NonNullable<PhotoMaterial['relief']>): void {
    const texture = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1)
    setUpTexture(texture, photo.source.size)
    texture.needsUpdate = true
    photo.normalMap = texture
    const ready = this.#ready.get(image)
    if (ready) {
      paintRelief(ready, photo.source.size, depth, texture)
      return
    }
    this.#pending++
    void new THREE.ImageLoader()
      .loadAsync(image)
      .then((picture) => {
        if (this.#photos.get(name) !== photo) return
        paintRelief(picture, photo.source.size, depth, texture)
        this.onLoad()
      })
      .catch(() => console.warn(`Relief of material "${name}" could not be drawn`))
      .finally(() => this.#arrived())
  }

  #load(name: string, image: string | undefined): THREE.Texture | undefined {
    if (image === undefined) return missingPicture()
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
        const photo = this.#photos.get(name)
        if (photo?.texture === texture) this.#hang(name, photo)
        // Another one has come after it.
        else texture.dispose()
      },
      undefined,
      () => {
        this.#arrived()
        console.warn(`Picture of material "${name}" could not be loaded`)
        const photo = this.#photos.get(name)
        if (photo?.texture !== texture) return texture.dispose()
        photo.before = [...(photo.before ?? []), texture]
        const isFile = this.#isAll || Object.hasOwn(this.#files, photo.source.image)
        photo.texture = isFile ? missingPicture() : undefined
        if (photo.texture) setUpTexture(photo.texture, photo.source.size)
        this.#hang(name, photo)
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
