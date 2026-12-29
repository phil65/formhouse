/**
 * Leaves for the crowns of trees that are seen from close by, too: flat cards that turn to whoever looks, each with a painted spray of leaves.
 * A card is lit as the mass of leaves it lies on and not by its own plane, so light falls over a crown in soft volumes while its
 * outline stays ragged. The idea is that of https://github.com/andrewtdiz/anime-meadow (MIT).
 */
import * as THREE from 'three'
import { hash } from './textures.js'
import { share } from './shared.js'

/** Pixels a spray, and sprays a side. */
const SPRAY = 256
export const SPRAYS = 2
const LEAVES = 130
/** Radians from one to the next: never two in a row. */
export const GOLDEN = 2.39996

interface Leaf {
  /** Where its stalk ends, in which direction it goes, how long and how wide it is. */
  x: number
  y: number
  turn: number
  long: number
  wide: number
  tone: number
}

/** Leaves from the rim of a spray inwards, each over those before it. Those at the rim point outwards. */
function* leavesOf(spray: number): Generator<Leaf> {
  const random = (i: number, k: number) => hash(i, k, 40 + spray)
  const [half, lobes, phase, hang] = [SPRAY / 2, 3 + (spray % 3), random(0, 9) * 6, random(1, 9) * 6]
  const middle = [(spray % SPRAYS) * SPRAY + half, Math.floor(spray / SPRAYS) * SPRAY + half] as const
  for (let i = LEAVES; i > 0; i--) {
    const angle = i * GOLDEN
    const edge = 0.53 + 0.07 * Math.cos(lobes * angle + phase) + 0.05 * Math.cos(5 * angle + phase * 2)
    const far = Math.sqrt(i / LEAVES) * edge
    yield {
      x: middle[0] + Math.cos(angle) * far * half,
      y: middle[1] + Math.sin(angle) * far * half,
      turn: far > 0.45 ? angle + (random(i, 0) - 0.5) * 1.3 : hang + (random(i, 0) - 0.5) * 2.4,
      long: half * (0.25 + 0.08 * random(i, 1)),
      wide: half * 0.075,
      tone: 0.5 + (random(i, 2) - 0.5) * 0.42,
    }
  }
}

/** How bright each leaf is, one half of it more than the other, and in the alpha its shape. */
export function paintLeaves(): { data: Uint8Array; side: number } {
  const side = SPRAY * SPRAYS
  const data = new Uint8Array(side * side * 4)
  // The same tone between the leaves: seen from afar it runs into them.
  for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 0 : 128
  for (let spray = 0; spray < SPRAYS ** 2; spray++)
    for (const { x, y, turn, long, wide, tone } of leavesOf(spray)) {
      const [c, s] = [Math.cos(turn), Math.sin(turn)]
      const [endX, endY] = [x + c * long, y + s * long]
      for (let j = Math.floor(Math.min(y, endY) - wide); j <= Math.max(y, endY) + wide; j++)
        for (let i = Math.floor(Math.min(x, endX) - wide); i <= Math.max(x, endX) + wide; i++) {
          const along = ((i - x) * c + (j - y) * s) / long
          if (along <= 0 || along >= 1) continue
          const off = (j - y) * c - (i - x) * s
          const t = along ** 0.85
          const share = Math.min(1, Math.max(0, wide * 4 * t * (1 - t) - Math.abs(off) + 0.5))
          if (!share) continue
          const at = (j * side + i) * 4
          const bright = 255 * (tone + (off > 0 ? 0.07 : -0.07))
          for (let k = 0; k < 3; k++) data[at + k] = data[at + k]! + (bright - data[at + k]!) * share
          data[at + 3] = Math.max(data[at + 3]!, 255 * share)
        }
    }
  return { data, side }
}

let painted: THREE.DataTexture | undefined
function leafTexture(): THREE.DataTexture {
  if (painted) return painted
  const { data, side } = paintLeaves()
  painted = share(new THREE.DataTexture(data, side, side))
  Object.assign(painted, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    anisotropy: 4,
    needsUpdate: true,
  })
  return painted
}

/** Less than this of a leaf is nothing. */
const CUT = 0.45
/** Puts a card into the plane of the picture: all its corners are at its middle, and `corner` says how far each is from there. */
const turn = (vertex: string) =>
  vertex.replace('#include <common>', '#include <common>\nattribute vec2 corner;').replace(
    '#include <project_vertex>',
    `mat4 own = mat4(1.0);
    #ifdef USE_INSTANCING
      own = instanceMatrix;
    #endif
    vec4 mvPosition = modelViewMatrix * own * vec4(position, 1.0);
    mvPosition.xy += corner * length((modelViewMatrix * own)[0].xyz);
    gl_Position = projectionMatrix * mvPosition;`,
  )

class LeafMaterial extends THREE.MeshLambertMaterial {
  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.vertexShader = turn(shader.vertexShader)
      // Shadows are looked up a little outside the crown: else each card would lie in that of its neighbours.
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed += normal * 0.55 + vec3(0.0, 0.25, 0.0);',
      )
      // Each spray bulges a little of its own.
      .replace(
        '#include <defaultnormal_vertex>',
        '#include <defaultnormal_vertex>\ntransformedNormal = normalize(transformedNormal) + vec3(corner, 0.0) * 0.9;',
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `vec4 leaf = texture2D(map, vMapUv);
      // From afar single leaves would only flicker.
      float near = 1.0 - 0.75 * smoothstep(25.0, 110.0, vViewPosition.z);
      diffuseColor.rgb *= mix(1.0, mix(0.55, 1.35, leaf.r), near);
      diffuseColor.a = leaf.a;`,
    )
  }

  override customProgramCacheKey(): string {
    return 'leaves'
  }
}

/** For their shadows: a card turns to the sun there. */
class LeafDepthMaterial extends THREE.MeshDepthMaterial {
  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.vertexShader = turn(shader.vertexShader)
  }

  override customProgramCacheKey(): string {
    return 'leaves-depth'
  }
}

export function leafMaterial(): THREE.Material {
  return new LeafMaterial({
    map: leafTexture(),
    vertexColors: true,
    alphaTest: CUT,
    alphaToCoverage: true,
    shadowSide: THREE.DoubleSide,
    // The soft edges are for the samples of a pixel only. In the picture's own alpha they would let the page shine through.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
  })
}
export const leafDepthMaterial = (): THREE.Material => new LeafDepthMaterial({ map: leafTexture(), alphaTest: CUT })
