/** Trees with crowns of leaves (`leaves.ts`): a few shapes of each kind, set up many times. */
import * as THREE from 'three'
import { chance } from '../../scenery/dice.js'
import type { Foliage } from '../../scenery/foliage.js'
import type { Tree } from '../../scenery/schema.js'
import { GOLDEN, SPRAYS } from '../leaves.js'

/** A rounded mass of leaves in a crown: its middle, half its width and half its height. */
interface Mass {
  at: THREE.Vector3
  wide: number
  high: number
}
type Shape = 'broad' | 'tall' | 'fir'
type Dice = () => number

/** Shapes of each kind; more of them cost two draw calls each. */
const VARIANTS = 2
/** Cards a crown before those within it are left out, and metres across one. */
const CARDS: Record<Shape, { count: number; size: number }> = {
  broad: { count: 420, size: 1.15 },
  tall: { count: 420, size: 1.15 },
  fir: { count: 540, size: 0.7 },
}
const GREEN = ['#4d7d35', '#45763a', '#5a8433', '#3f6f3d']
const AUTUMN = ['#b8841c', '#a85a22', '#a08d28', '#647d30']
const FIR = ['#2c533b', '#28493a']
const TAU = Math.PI * 2

export const isLeafy = ({ kind }: Tree): boolean => kind === 'round' || kind === 'linden' || kind === 'fir'

/** Numbers of its own for each shape. */
function diceOf(...who: (string | number)[]): Dice {
  let count = 0
  return () => chance('leafy', ...who, count++)
}

/** A heart, a ring of masses around it, a smaller one above and a top; some 6 m high, as the simple trees are. */
function crownOf(shape: 'broad' | 'tall', dice: Dice): Mass[] {
  const isTall = shape === 'tall'
  const slim = isTall ? 0.72 : 1
  const heart = { at: new THREE.Vector3(0, isTall ? 4.1 : 3.9, 0), wide: 1.35 * slim, high: isTall ? 1.7 : 1.15 }
  const rings = [
    { many: 6, up: 3.25, far: 1.35, wide: 0.95 },
    { many: 4, up: isTall ? 4.97 : 4.45, far: 0.85, wide: 0.92 },
    { many: 1, up: isTall ? 6.16 : 5.15, far: 0.12, wide: 0.85 },
  ]
  return [
    heart,
    ...rings.flatMap(({ many, up, far, wide }) =>
      Array.from({ length: many }, (_, i): Mass => {
        const angle = (i / many) * TAU + up * 2 + dice() * 0.5
        const out = far * slim * (0.82 + 0.4 * dice())
        return {
          at: new THREE.Vector3(Math.cos(angle) * out, up + (dice() - 0.5) * 0.35, Math.sin(angle) * out),
          wide: wide * (isTall ? 0.82 : 1) * (0.88 + 0.25 * dice()),
          high: wide * 0.74 * (isTall ? 1.15 : 1),
        }
      }),
    ),
  ]
}

const TIERS = 6
/** Boughs in tiers around a straight stem, which hang a little. */
function firOf(): Mass[] {
  return Array.from({ length: TIERS }, (_, i): Mass[] => {
    const t = i / (TIERS - 1)
    const [up, wide] = [1.7 + 4.5 * t, 0.95 - 0.72 * t]
    const many = i < TIERS - 1 ? 7 - Math.floor(i / 2) : 0
    const boughs = Array.from({ length: many }, (_, k): Mass => {
      const angle = i * 1.9 + (k / many) * TAU
      const at = new THREE.Vector3(Math.cos(angle) * wide * 1.45, up - 0.36, Math.sin(angle) * wide * 1.45)
      return { at, wide: wide * 0.56, high: 0.24 }
    })
    return [{ at: new THREE.Vector3(0, up, 0), wide, high: 0.55 + 0.1 * t }, ...boughs]
  }).flat()
}

/** How far a point is from the middle of a mass, 1 at its skin. */
const depthIn = ({ at, wide, high }: Mass, p: THREE.Vector3): number =>
  Math.sqrt(((p.x - at.x) / wide) ** 2 + ((p.y - at.y) / high) ** 2 + ((p.z - at.z) / wide) ** 2)

/** Metres of leaves right above a point. */
function leavesAbove(masses: readonly Mass[], p: THREE.Vector3): number {
  let sum = 0
  for (const { at, wide, high } of masses) {
    const off = ((p.x - at.x) / wide) ** 2 + ((p.z - at.z) / wide) ** 2
    if (off >= 1) continue
    const half = high * Math.sqrt(1 - off)
    sum += Math.max(0, at.y + half - Math.max(p.y, at.y - half))
  }
  return sum
}

/** Covers the masses of a crown with cards, evenly, and leaves out those that would be within another one. */
function cardsOn(masses: readonly Mass[], { count, size }: { count: number; size: number }, dice: Dice) {
  const lists = { position: [], normal: [], uv: [], corner: [], color: [] } as Record<string, number[]>
  const index: number[] = []
  const skin = ({ wide, high }: Mass) => wide * (wide + high)
  const area = masses.reduce((sum, mass) => sum + skin(mass), 0)
  const [low, top] = [Math.min(...masses.map(({ at, high }) => at.y - high)), Math.max(...masses.map(({ at, high }) => at.y + high))] // prettier-ignore
  const heart = new THREE.Vector3(masses[0]!.at.x, (low + top) / 2 - 0.3, masses[0]!.at.z)
  const [p, n, out] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (const mass of masses) {
    const many = Math.round((count * skin(mass)) / area)
    const turn = dice() * TAU
    for (let i = 0; i < many; i++) {
      const up = 1 - (2 * (i + 0.1 + 0.8 * dice())) / many
      const [angle, around] = [turn + i * GOLDEN, Math.sqrt(1 - up * up)]
      // One in five lies deeper and closes the gaps.
      const far = i % 5 === 4 ? 0.62 : 0.84 + 0.2 * dice()
      const [roll, large, spray] = [dice() * TAU, size * (0.4 + 0.2 * dice()), Math.floor(dice() * SPRAYS ** 2)]
      n.set(Math.cos(angle) * around, up, Math.sin(angle) * around)
      p.set(n.x * mass.wide, n.y * mass.high, n.z * mass.wide)
        .multiplyScalar(far)
        .add(mass.at)
      if (masses.some((other) => other !== mass && depthIn(other, p) < 0.74)) continue
      // Lit as its mass, and a little as the whole crown.
      n.multiplyScalar(0.7).addScaledVector(out.copy(p).sub(heart).normalize(), 0.42).normalize()
      const tone = (0.5 + 0.5 * Math.exp(-0.75 * leavesAbove(masses, p))) * (0.9 + 0.2 * dice())
      const [c, s] = [Math.cos(roll) * large, Math.sin(roll) * large]
      const first = lists.position!.length / 3
      for (const [x, y] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        // prettier-ignore
        lists.position!.push(...p.toArray())
        lists.normal!.push(...n.toArray())
        lists.corner!.push(x * c - y * s, x * s + y * c)
        lists.uv!.push(((spray % SPRAYS) + (x + 1) / 2) / SPRAYS, (Math.floor(spray / SPRAYS) + (y + 1) / 2) / SPRAYS)
        lists.color!.push(tone, tone, tone)
      }
      index.push(first, first + 1, first + 2, first, first + 2, first + 3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  for (const [name, list] of Object.entries(lists))
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, name === 'uv' || name === 'corner' ? 2 : 3))
  geometry.setIndex(index)
  geometry.computeBoundingSphere()
  // The corners are only put in their places by the card.
  geometry.boundingSphere!.radius += size
  return geometry
}

/** Between which points its wood goes, and how thick it is at both. */
type Bar = [from: THREE.Vector3, to: THREE.Vector3, thick: number, thin: number]
function woodOf(shape: Shape, masses: readonly Mass[]): Bar[] {
  const up = (y: number) => new THREE.Vector3(0, y, 0)
  if (shape === 'fir') return [[up(-0.4), up(5.6), 0.2, 0.05]]
  const fork = up(2.05)
  const limbs = masses.slice(0, 7).map(({ at }): Bar => [fork, at.clone().lerp(fork, 0.25), 0.11, 0.035])
  return [[up(-0.4), up(0.5), 0.34, 0.21], [up(0.5), fork, 0.21, 0.16], ...limbs] // prettier-ignore
}

export interface LeafyShape {
  leaves: THREE.BufferGeometry
  wood: Bar[]
  trees: Tree[]
  colors: THREE.Color[]
}

/** The trees by their shapes. Which one a tree has follows from how it is turned, so it stays when there are others. */
export function leafyShapes(trees: readonly Tree[], { season }: Foliage): LeafyShape[] {
  const shapeOf = ({ kind, rotation, way }: Tree): Shape =>
    kind === 'fir' ? 'fir' : !way && kind === 'round' && Math.floor(rotation * 1.7) % 4 === 1 ? 'tall' : 'broad'
  const tints = { fir: FIR, leaves: season === 'autumn' ? AUTUMN : GREEN }
  return (['broad', 'tall', 'fir'] as const).flatMap((shape) =>
    Array.from({ length: VARIANTS }, (_, variant) => variant).flatMap((variant): LeafyShape[] => {
      const own = trees.filter((tree) => shapeOf(tree) === shape && Math.floor(tree.rotation * 3.1) % VARIANTS === variant) // prettier-ignore
      if (!own.length) return []
      const dice = diceOf(shape, variant)
      const masses = shape === 'fir' ? firOf() : crownOf(shape, dice)
      const list = shape === 'fir' ? tints.fir : tints.leaves
      const colors = own.map(({ rotation }) => new THREE.Color(list[Math.floor(rotation * 7.3) % list.length]))
      return [{ leaves: cardsOn(masses, CARDS[shape], dice), wood: woodOf(shape, masses), trees: own, colors }]
    }),
  )
}
