/**
 * Hills, mountains or mesas on the horizon: three ranges around the place, one behind the other. They get their haze from
 * what is behind them: the further away one is, and the lower on it, the more of the sky one sees through. So they suit
 * every light and every color of the sky, and need no fog of the host.
 */
import * as THREE from 'three'
import type { P2, Surface } from '../../house/schema.js'
import { bumps, smooth, towards } from '../../scenery/dice.js'
import { heightAt, openAt } from '../../scenery/ground.js'
import type { Horizon } from '../../scenery/horizon.js'
import { groundSurfaces } from '../../scenery/kinds.js'
import type { Grown } from '../../scenery/schema.js'
import type { Steps } from '../../steps.js'
import type { Materials } from '../types.js'

type Shape = 'round' | 'sharp' | 'flat'
interface Range {
  /** Metres from the edge of the place to its crest, and from there to its foot: that lies behind the crest of the one before. */
  out: number
  deep: number
  /** Metres: its lowest and its highest crest. */
  high: readonly [number, number]
  shape: Shape
  /** How much of it one sees at its top; the rest is haze. */
  clear: number
}

const FRONT = { out: 125, deep: 62, clear: 0.86 }
const MIDDLE = { out: 205, deep: 66, clear: 0.64 }
const BACK = { out: 295, deep: 78, clear: 0.42 }
const RANGES: Record<Horizon, readonly Range[]> = {
  hills: [
    { ...FRONT, high: [5, 24], shape: 'round' },
    { ...MIDDLE, high: [14, 44], shape: 'round' },
    { ...BACK, high: [24, 72], shape: 'round' },
  ],
  mountains: [
    { ...FRONT, high: [5, 22], shape: 'round' },
    { ...MIDDLE, deep: 80, high: [12, 62], shape: 'sharp', clear: 0.8 },
    { ...BACK, out: 325, deep: 118, high: [38, 132], shape: 'sharp', clear: 0.66 },
  ],
  mesas: [
    { ...FRONT, high: [2, 10], shape: 'round' },
    { ...MIDDLE, high: [-6, 46], shape: 'flat', clear: 0.76 },
    { ...BACK, high: [-6, 78], shape: 'flat', clear: 0.54 },
  ],
}

/** Cuts around a range. */
const AROUND = 216
/** From the foot in front to a little behind the crest, and how high it is there as a share of the crest. */
const CUTS: Record<Shape, readonly (readonly [at: number, high: number])[]> = {
  round: [[-1, 0], [-0.76, 0.16], [-0.52, 0.42], [-0.3, 0.72], [-0.12, 0.94], [0, 1], [0.3, 0.8]], // prettier-ignore
  sharp: [[-1, 0], [-0.8, 0.12], [-0.6, 0.27], [-0.42, 0.45], [-0.26, 0.64], [-0.12, 0.84], [0, 1], [0.25, 0.6]], // prettier-ignore
  // A slope of rubble, then a wall.
  flat: [[-1, 0], [-0.7, 0.13], [-0.45, 0.34], [-0.4, 0.62], [-0.34, 0.97], [-0.28, 1], [0.3, 1]], // prettier-ignore
}
/** Its foot lies so far below the ground, and all of it where nothing is to be seen. */
const SUNK = 3
/** Metres: so far a range swings to and fro, all three together. */
const SWING = 15
/** How much of the height is left where a way of a village goes on through. */
const PASS = 0.3

const ROCK: Record<Shape, Surface | undefined> = { round: undefined, sharp: '#646d78', flat: '#b0683f' }
/** As shares of the color of the surface. */
const PLAIN = [1, 1, 1] as const
/** Of what grows: seen from afar it is darker than from close by. */
const MEADOW = [0.6, 0.68, 0.56] as const
const WOODS = [0.27, 0.4, 0.36] as const
const DUSKY = [0.8, 0.76, 0.74] as const
const SNOW = [6, 5.2, 4.4] as const
type Tone = readonly [number, number, number]
const between = (a: Tone, b: Tone, t: number) => a.map((n, i) => n + (b[i]! - n) * t)

/** From 0 to 1 all along a range: where its crest is high. */
function crestOf(shape: Shape, far: number, who: (string | number)[]): (p: P2) => number {
  const [large, middle, small] = [0.62, 0.2, 0.07].map((wide, i) => bumps(far * wide, ...who, i))
  const ridge = (n: number) => 1 - Math.abs(2 * n - 1)
  return (p) => {
    const [a, b, c] = [large!(...p), middle!(...p), small!(...p)]
    if (shape === 'round') return 0.62 * smooth(a * 1.25 - 0.14) + 0.3 * b + 0.08 * c
    if (shape === 'sharp') return 0.42 * smooth(a * 1.3 - 0.15) + 0.36 * ridge(b) + 0.22 * ridge(c)
    // Tables of three heights with gaps between them.
    const table = 0.45 * a + 0.55 * b
    return table < 0.47 ? 0 : (table < 0.56 ? 0.62 : table < 0.68 ? 0.86 : 1) - 0.03 * c
  }
}

interface Skin {
  points: number[]
  colors: number[]
  index: number[]
}

function rangeOf(grown: Grown, range: Range, number: number, isWooded: boolean): Skin {
  const { out, deep, high, shape, clear } = range
  // The ranges lie on circles, the ground is a square: its corners stay before them, too.
  const half = grown.ground.size / 2
  const far = Math.max(half, half * Math.SQRT2 - (FRONT.out - FRONT.deep - SWING)) + out
  const who = [grown.seed, 'horizon', number]
  const crest = crestOf(shape, far, who)
  const [spur, bend, patch] = [bumps(far * 0.1, ...who, 'spur'), bumps(half, grown.seed, 'horizon', 'bend'), bumps(21, ...who, 'patch')] // prettier-ignore
  const cuts = CUTS[shape]
  const skin: Skin = { points: [], colors: [], index: [] }
  for (let i = 0; i < AROUND; i++) {
    const [east, north] = towards((i / AROUND) * 360)
    const on = (r: number): P2 => [east * r, north * r]
    const top = on(far)
    // Lower where a way goes on, and nothing where there is water.
    const open = openAt(grown, top)
    const tall = (high[0] + (high[1] - high[0]) * crest(top)) * open.water * (grown.city ? 1 : PASS + (1 - PASS) * open.ways) // prettier-ignore
    for (const [k, [at, share]] of cuts.entries()) {
      // Spurs and gullies run down from the crest.
      const down = Math.max(0, -at) * (1 + at) * 4
      const r =
        far + (bend(...on(half)) - 0.5) * 2 * SWING + at * deep * (1 + (spur(...on(far + at * 40)) - 0.5) * 0.7 * down)
      const p = on(r)
      const up = tall * share - SUNK * (1 - share)
      skin.points.push(p[0], heightAt(grown, p) + (open.water ? up : -SUNK), -p[1])
      const rough = patch(p[0], p[1] + up * 1.7)
      const tone =
        shape === 'round'
          ? isWooded
            ? between(MEADOW, WOODS, smooth((rough - 0.46) * 5))
            : between(PLAIN, DUSKY, rough)
          : shape === 'sharp'
            ? between(PLAIN, SNOW, smooth((up - 30 - 44 * rough) / 9))
            : between(PLAIN, DUSKY, smooth(rough * 0.6 + (k % 2) * 0.4))
      // Mist lies at its foot.
      skin.colors.push(...tone, clear * (0.3 + 0.7 * smooth(up / 16)))
      const [a, b] = [i * cuts.length + k, ((i + 1) % AROUND) * cuts.length + k]
      if (k + 1 < cuts.length) skin.index.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  return skin
}

function meshOf({ points, colors, index }: Skin, hasEdges: boolean, material: THREE.Material): THREE.Mesh {
  let geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  const uvs = points.flatMap((n, i) => (i % 3 === 0 ? [n, -points[i + 2]!] : []))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(index)
  if (hasEdges) geometry = geometry.toNonIndexed()
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return new THREE.Mesh(geometry, material)
}

/** Before the ground's patches. The nearest first, and each hides what is behind it: one looks through it at the sky only. */
const ORDER = -10

export function* horizonOf(grown: Grown, lib: Materials): Steps<THREE.Mesh[]> {
  const { horizon, kind = 'meadow' } = grown.ground
  if (!horizon) return []
  const meshes: THREE.Mesh[] = []
  for (const [i, range] of RANGES[horizon].entries()) {
    const surface = ROCK[range.shape] ?? groundSurfaces(grown.ground).ground
    const skin = rangeOf(grown, range, i, kind === 'meadow' || kind === 'heath')
    const mesh = meshOf(skin, range.shape !== 'round', lib.far?.(surface) ?? lib.get(surface))
    mesh.name = `horizon-${i + 1}`
    mesh.userData = { id: mesh.name, kind: 'horizon' }
    mesh.renderOrder = ORDER + i
    meshes.push(mesh)
    yield
  }
  return meshes
}
