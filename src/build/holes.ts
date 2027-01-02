/** Pictures with holes in them, such as a net, a fence or a grid: cut out of the surface, not blended with what is behind. */
import * as THREE from 'three'

/** What is less there than this is a hole. */
const HOLE = 0.5
/** So many points a side are looked at for holes, and so many of them have to be in one. */
const [LOOKED_AT, FEW] = [128, 4]

const known = new WeakMap<THREE.Texture, boolean>()

/** Whether something of a picture is left out. False as long as it isn't there. */
export function hasHoles(texture: THREE.Texture | undefined): boolean {
  if (!texture?.image || texture instanceof THREE.DataTexture || typeof document === 'undefined') return false
  const before = known.get(texture)
  if (before !== undefined) return before
  const found = isCut(texture.image as CanvasImageSource)
  // Else the points in the holes, which are black, would darken it from afar.
  if (found) {
    texture.premultiplyAlpha = true
    texture.needsUpdate = true
  }
  known.set(texture, found)
  return found
}

function isCut(image: CanvasImageSource): boolean {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = LOOKED_AT
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(image, 0, 0, LOOKED_AT, LOOKED_AT)
    const { data } = context.getImageData(0, 0, LOOKED_AT, LOOKED_AT)
    let holes = 0
    for (let i = 3; i < data.length; i += 4) if (data[i]! < 255 * HOLE) holes++
    return holes >= FEW
  } catch {
    // Nobody may look into a picture from another site.
    return false
  }
}

const PLAIN = new THREE.MeshStandardMaterial().customProgramCacheKey()

/** The surface of a photo or a pattern. Without holes it is the usual one, for the card, too. */
export class PictureMaterial extends THREE.MeshStandardMaterial {
  #cut = false
  boards = false

  /** Its picture has holes: both sides are drawn, and one sees through. */
  get cut(): boolean {
    return this.#cut
  }
  set cut(cut: boolean) {
    if (cut === this.#cut) return
    this.#cut = cut
    this.side = cut ? THREE.DoubleSide : THREE.FrontSide
    // Shadows go by it, too.
    this.alphaTest = cut ? HOLE : 0
    this.alphaToCoverage = cut
    // How much of a point is there is for its samples only: in the picture's own alpha the page would shine through.
    this.blending = cut ? THREE.CustomBlending : THREE.NormalBlending
    this.blendSrc = THREE.OneFactor
    this.blendDst = THREE.ZeroFactor
    this.blendSrcAlpha = this.blendDstAlpha = THREE.OneFactor
    this.needsUpdate = true
  }

  /**
   * From near an edge is as sharp as the screen. From afar a point of the screen has several threads and holes in it: it is
   * there as much as they are, else a thin net would be gone.
   */
  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    if (this.boards && this.map) {
      // The joints stay fourteen centimetres apart even when the grain is scaled.
      shader.uniforms.boardSize = { value: new THREE.Vector2(1 / this.map.repeat.x, 1 / this.map.repeat.y) }
      shader.fragmentShader =
        'uniform vec2 boardSize;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        vec2 board = vMapUv * boardSize / vec2(1.2, 0.14);
        vec2 pixel = max(fwidth(board), vec2(0.0001));
        board.x += fract(floor(board.y) * 0.618);
        vec2 gap = abs(fract(board + 0.5) - 0.5);
        vec2 line = clamp((vec2(0.0015, 0.013) - gap) / pixel + 0.5, 0.0, 1.0);
        line *= min(vec2(1.0), vec2(0.003, 0.026) / pixel);
        float tone = fract(dot(floor(board), vec2(0.37, 0.73)));
        diffuseColor.rgb *= (0.90 + 0.16 * tone) * (1.0 - 0.67 * max(line.x, line.y));`,
        )
    }
    if (!this.#cut) return
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `vec4 texel = texture2D(map, vMapUv);
        vec2 across = dFdx(vMapUv) * vec2(textureSize(map, 0));
        vec2 down = dFdy(vMapUv) * vec2(textureSize(map, 0));
        float far = smoothstep(0.25, 1.0, max(dot(across, across), dot(down, down)));
        float edge = clamp((texel.a - ${HOLE}) / max(fwidth(texel.a), 0.001) + 0.5, 0.0, 1.0);
        diffuseColor.rgb *= min(texel.rgb / max(texel.a, 0.01), vec3(1.0));
        diffuseColor.a = mix(edge, texel.a, far);`,
      )
      .replace(
        '#include <alphatest_fragment>',
        // There are only a few samples a point: a grain between their steps.
        `float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (diffuseColor.a < 0.999) diffuseColor.a += (grain - 0.5) * 0.25 * far;
        if (diffuseColor.a < 0.12) discard;`,
      )
  }

  override customProgramCacheKey(): string {
    return (this.#cut ? 'picture with holes' : PLAIN) + (this.boards ? ' boards' : '')
  }

  override copy(source: this): this {
    super.copy(source)
    this.#cut = source.cut
    this.boards = source.boards
    return this
  }
}
