/**
 * Windows of houses one sees from outside only: a face each, on which the card draws the frame and the panes, and a light
 * behind some of them in the evening. All of them share one number for how dark it is, so a whole city follows it without
 * being built again and without another program for the card.
 */
import * as THREE from 'three'

/** Metres: from the edge of a window to its panes, and what the frame takes of each pane at its sides, below and above. */
const EDGE = 0.04
const BAR = 0.03
const RAIL = 0.07

/**
 * What each point says about its window, the same at all corners: how wide and high it is, how many panes it has, and its light
 * (`lampOf`). With fewer than 0 panes it is a row of windows without frames, each with a light of its own.
 */
export const WINDOW = 'pane'

/** `share`: how likely there is light, from 0 to 1; `roll`: from 0 to 1, which one it is of all windows. */
export const lampOf = (share: number, roll: number): number => Math.round(share * 100) + Math.min(roll, 0.9999)

/** What the points of windows say (`WINDOW`), with other ones that have light: as many as before. */
export const shifted = (windows: Float32Array, roll: number): Float32Array =>
  windows.map((n, i) => (i % 4 === 3 ? Math.floor(n) + Math.min(((n % 1) + roll) % 1, 0.9999) : n))

const VERTEX = /* glsl */ `
  attribute vec4 ${WINDOW};
  flat varying vec4 vWindow;
  varying vec2 vPlace;`

const FRAGMENT = /* glsl */ `
  uniform float dark;
  flat varying vec4 vWindow;
  varying vec2 vPlace;
  // How much of the panes of a row there is up to a point.
  float upTo(float x, float each, float bar) {
    float pane = max(each - 2.0 * bar, 0.0);
    return floor(x / each) * pane + clamp(mod(x, each) - bar, 0.0, pane);
  }
  // What of a pixel is glass: exact however many panes are in it, so that nothing flickers from afar.
  float glassAt(vec2 at, vec2 size, float each, float count) {
    vec2 wide = max(fwidth(at), vec2(1e-4));
    vec2 low = at - 0.5 * wide;
    vec2 high = at + 0.5 * wide;
    float whole = each * count - 1e-4;
    float across = upTo(clamp(high.x - ${EDGE}, 0.0, whole), each, ${BAR}) - upTo(clamp(low.x - ${EDGE}, 0.0, whole), each, ${BAR});
    float top = max(size.y - ${RAIL}, ${RAIL});
    float up = clamp(high.y, ${RAIL}, top) - clamp(low.y, ${RAIL}, top);
    return clamp(across / wide.x, 0.0, 1.0) * clamp(up / wide.y, 0.0, 1.0);
  }
  // Color of the light in a window, and in alpha how much of it there is. They go on one after the other.
  vec4 lightIn(float lamp, float cell) {
    float roll = fract(fract(lamp) + 0.618034 * cell);
    if (roll * 100.0 >= floor(lamp)) return vec4(0.0);
    float hue = fract(roll * 37.0);
    float late = 0.06 + 0.66 * fract(roll * 61.0);
    vec3 color = hue > 0.86 ? vec3(0.78, 0.88, 1.0) : mix(vec3(1.0, 0.5, 0.17), vec3(1.0, 0.76, 0.43), hue / 0.86);
    return vec4(color * (0.55 + 0.6 * fract(roll * 23.0)), smoothstep(late, late + 0.22, dark));
  }`

/** Its color is that of the panes; frames have theirs in the points. `dark` is shared by all of a library, and by copies of them. */
export class WindowMaterial extends THREE.MeshStandardMaterial {
  dark = { value: 0 }
  /** Real glass one sees through, in a frame that is there: only the light is drawn. */
  clear = false

  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.uniforms.dark = this.dark
    const into = (from: 'vertexShader' | 'fragmentShader', chunk: string, more: string) => {
      shader[from] = shader[from].replace(`#include <${chunk}>`, `#include <${chunk}>\n${more}`)
    }
    into('vertexShader', 'common', VERTEX)
    into('vertexShader', 'begin_vertex', `vWindow = ${WINDOW};\nvPlace = uv;`)
    into('fragmentShader', 'common', FRAGMENT)
    into(
      'fragmentShader',
      'color_fragment',
      this.clear
        ? `vec4 lit = lightIn(vWindow.w, 0.0);
          float glass = 1.0;
          diffuseColor.a = mix(diffuseColor.a, 0.92, lit.a);
          lit.rgb *= 0.8;`
        : `float count = abs(vWindow.z);
          bool isRow = vWindow.z < 0.0;
          float each = (vWindow.x - (isRow ? 0.0 : ${2 * EDGE})) / count;
          float cell = clamp(floor((vPlace.x - (isRow ? 0.0 : ${EDGE})) / each), 0.0, count - 1.0);
          float glass = isRow ? 1.0 : glassAt(vPlace, vWindow.xy, each, count);
          vec4 lit = lightIn(vWindow.w, isRow ? cell : 0.0);
          // Lamps hang from ceilings, and no two panes show the same of a room.
          lit.rgb *= (0.62 + 0.5 * clamp(vPlace.y / vWindow.y, 0.0, 1.0)) * (0.8 + 0.2 * fract(fract(vWindow.w) * 13.0 + 0.41 * cell));
          diffuseColor.rgb = mix(vColor.rgb, diffuse, glass);`,
    )
    into('fragmentShader', 'emissivemap_fragment', 'totalEmissiveRadiance += glass * lit.a * lit.rgb;')
    if (!this.clear) {
      into('fragmentShader', 'roughnessmap_fragment', 'roughnessFactor = mix(0.85, roughnessFactor, glass);')
      into('fragmentShader', 'metalnessmap_fragment', 'metalnessFactor *= glass;')
    }
    // The sky it mirrors gets dark as well. A sky of its own is only in the panes, one of the scene on all there is.
    // Its light from all around is in another variable before three 0.188.
    const isApart = THREE.ShaderChunk.lights_fragment_maps.includes('iblIrradiance')
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_maps>',
      `vec3 without = irradiance;
      #include <lights_fragment_maps>
      float mirrored = ${this.envMap ? 'glass * ' : ''}mix(1.0, 0.25, dark * glass);
      radiance *= mirrored;
      irradiance = mix(without, irradiance, mirrored);
      ${isApart ? 'iblIrradiance *= mirrored;' : ''}`,
    )
  }

  override customProgramCacheKey(): string {
    return `window ${this.clear} ${this.envMap !== null}`
  }

  override copy(source: this): this {
    super.copy(source)
    this.dark = source.dark
    this.clear = source.clear
    return this
  }
}
