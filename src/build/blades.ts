/**
 * Blades of grass around whoever looks. There is one patch of them that goes along with the camera: the card puts each tuft where it is
 * nearest to it, on a grid of its own, so none moves while the camera does, and nothing has to be done from picture to picture. Farther
 * away the painted surface of the ground is all there is.
 */
import * as THREE from 'three'
import type { Rect } from '../house/schema.js'
import { hash } from './textures.js'
import type { Field } from './types.js'

/** A field of grass knows distances up to this one, metres. */
export const FAR_FROM_EDGE = 0.5
/** Tufts, and blades in each. */
const [TUFTS, BLADES] = [20_000, 4]
/** Each tuft comes again after so many metres: many close by, few far away. */
const REACHES = [4, 6, 6, 10, 16]
/** From higher up no blade is seen as one. */
const HIGHEST = 9
/** Along a blade: how high, and how much of its width is left. */
const BLADE = [[0, -1], [0, 1], [0.55, -0.75], [0.55, 0.75], [1, 0]] as const // prettier-ignore
const TRIANGLES = [0, 1, 2, 2, 1, 3, 2, 3, 4]

let parts: { index: number[]; blade: Float32Array; tuft: Float32Array } | undefined
function partsOf(): NonNullable<typeof parts> {
  if (parts) return parts
  const index: number[] = []
  const blade: number[] = []
  for (let k = 0; k < BLADES; k++) {
    index.push(...TRIANGLES.map((i) => i + k * BLADE.length))
    for (const [up, side] of BLADE) blade.push(up, side, k)
  }
  const tuft = new Float32Array(TUFTS * 4)
  for (let i = 0; i < TUFTS; i++) {
    tuft.set([hash(i, 0, 881), hash(i, 1, 881), hash(i, 2, 881), REACHES[i % REACHES.length]!], i * 4)
  }
  return (parts = { index, blade: new Float32Array(blade), tuft })
}

/** All points are at one place: who doesn't know the material (a ray, a box, a renderer of its own) finds nothing there. */
export function bladeGeometry([w, s, e, n]: Rect): THREE.InstancedBufferGeometry {
  const { index, blade, tuft } = partsOf()
  const count = blade.length / 3
  const middle = [(w + e) / 2, 0, -(s + n) / 2] as const
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.instanceCount = TUFTS
  geometry.setIndex(index)
  const position = Float32Array.from({ length: count * 3 }, (_, i) => middle[i % 3]!)
  const normal = Float32Array.from({ length: count * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0))
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
  geometry.setAttribute('blade', new THREE.BufferAttribute(blade, 3))
  geometry.setAttribute('tuft', new THREE.InstancedBufferAttribute(tuft, 4))
  // They are wherever the camera is.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(...middle), Infinity)
  return geometry
}

/** Heights in a field go up to this one, metres. */
const HIGH = 0.1

/** A field as a picture for the card: in the first of its colors 128 is the edge of the grass, the second is how high it lies. */
export function fieldTexture({ values, heights, columns, rows }: Field): THREE.DataTexture {
  const data = new Uint8Array(values.length * 2)
  for (let i = 0; i < values.length; i++) {
    data[i * 2] = Math.round(128 + (127 * values[i]!) / FAR_FROM_EDGE)
    data[i * 2 + 1] = Math.round((255 * heights[i]!) / HIGH)
  }
  const texture = new THREE.DataTexture(data, columns, rows, THREE.RGFormat)
  texture.unpackAlignment = 1
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export class BladeMaterial extends THREE.MeshStandardMaterial {
  field: THREE.DataTexture | null = null
  /** The field's place in the scene: x and z of its south-western corner, its size to the east and to the north. */
  place = new THREE.Vector4()
  /** As on the ground below them. */
  patches = 0

  override onBeforeRender(
    _renderer: THREE.WebGLRenderer,
    _scene: THREE.Scene,
    camera: THREE.Camera,
    geometry: THREE.BufferGeometry,
    object: THREE.Object3D,
  ): void {
    const height = camera.matrixWorld.elements[13]! - object.matrixWorld.elements[13]!
    ;(geometry as THREE.InstancedBufferGeometry).instanceCount = height > 0 && height < HIGHEST ? TUFTS : 0
  }

  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    Object.assign(shader.uniforms, { field: { value: this.field }, place: { value: this.place } })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 blade;
        attribute vec4 tuft;
        uniform sampler2D field;
        uniform sampler2D map;
        uniform vec4 place;
        // How bright the ground is here, how high up the blade this is, and which blade; the picture of the ground below it.
        varying vec3 shade;
        varying vec4 tone;
        #define PATCHES ${this.patches.toFixed(3)}
        float chance(vec2 at) { return fract(sin(dot(at, vec2(12.9898, 78.233))) * 43758.5453); }`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float reach = tuft.w;
          // The camera as the house sees it, which may stand anywhere in a scene and be turned.
          float size = length(modelViewMatrix[0].xyz);
          vec3 eye = -(modelViewMatrix[3].xyz * mat3(modelViewMatrix)) / (size * size);
          // More of them before the camera than behind it.
          vec2 ahead = -vec2(modelViewMatrix[0][2], modelViewMatrix[2][2]) / size;
          vec2 middle = eye.xz + ahead * reach * 0.38;
          vec2 tile = floor((middle - tuft.xy * reach) / reach + 0.5);
          vec2 root = (tile + tuft.xy) * reach;
          float own = chance(tile + tuft.xy + blade.z * 0.37);
          float other = chance(tuft.yx + tile * 1.7 + blade.z * 0.71);
          float turn = 6.2832 * own;
          root += vec2(cos(turn), sin(turn)) * 0.05 * other;
          vec2 off = abs(root - middle) / reach;
          // Wider far away, where they would be thinner than a pixel.
          float away = distance(eye, vec3(root.x, 0.0, root.y));
          float there = 1.0 - smoothstep(0.36, 0.5, max(off.x, off.y));
          there *= 1.0 - smoothstep(9.0, 15.0, away);
          vec2 lawn = texture2D(field, vec2(root.x - place.x, place.y - root.y) / place.zw).rg;
          float inside = (lawn.r * 255.0 - 128.0) / 127.0 * ${FAR_FROM_EDGE};
          // A little over the edge here and there.
          there *= smoothstep(-0.045, 0.02, inside - 0.03 * tuft.z);
          float high = there * mix(0.03, 0.075, tuft.z * 0.5 + own * 0.5);
          vec2 side = vec2(-sin(turn), cos(turn)) * blade.y * 0.0028 * there * (1.0 + 0.16 * away);
          vec2 lean = vec2(cos(turn), sin(turn)) * blade.x * blade.x * high * (0.35 + 0.75 * other);
          transformed = vec3(root.x + side.x + lean.x, lawn.g * ${HIGH} + high * blade.x * (1.0 - 0.25 * other * blade.x), root.y + side.y + lean.y);
          // Of the ground: where it is darker or drier the blades are, too. The small levels of its picture have no single strokes.
          vec2 below = (mapTransform * vec3(root.x, -root.y, 1.0)).xy;
          vec2 far = mat2(0.8, 0.6, -0.6, 0.8) * below;
          vec4 texel = textureLod(map, below, 3.0);
          float soft = textureLod(map, far * 0.21, 5.0).g + textureLod(map, far * 0.067 + 0.37, 5.0).g;
          float mean = 2.0 * textureLod(map, below, 9.0).g;
          float patchy = clamp(1.0 + PATCHES * 9.0 * (soft - mean), 1.0 - PATCHES, 1.0 + 0.5 * PATCHES);
          shade = vec3(patchy, blade.x, own);
          tone = texel;
        }`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 shade;\nvarying vec4 tone;')
      .replace(
        '#include <map_fragment>',
        `diffuseColor.rgb = tone.rgb * mix(vec3(1.0), diffuse, tone.a) * shade.x;
        // Dark between them, light at their tips; some are drier than others.
        diffuseColor.rgb *= mix(0.62, 1.42, shade.y) * mix(0.84, 1.16, shade.z);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.22, 1.04, 0.8), smoothstep(0.8, 1.0, shade.z));`,
      )
      // Lit as the ground they stand on, from whichever side one sees them.
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal = nonPerturbedNormal = normalize(vNormal);',
      )
  }

  /** Whether it draws the same: each house has one of its own, and so has each season of a film. */
  like(other: BladeMaterial): boolean {
    const [a, b] = [this.field?.image.data, other.field?.image.data]
    if (this.map !== other.map || !this.color.equals(other.color) || !this.place.equals(other.place)) return false
    return a === b || (a?.length === b?.length && a!.every((value, i) => value === b![i]))
  }

  override customProgramCacheKey(): string {
    return `blades ${this.patches}`
  }

  override copy(source: this): this {
    super.copy(source)
    this.field = source.field
    this.place.copy(source.place)
    this.patches = source.patches
    return this
  }
}
