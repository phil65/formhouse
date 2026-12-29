/** What is taken out of a part (`cut`): which cuts can be made exactly, what is wrong with the others, and what is left. */
import { type Box, partBoxes, partSize, turnedPart } from './catalog.js'
import { type Block, carve, type Faces, facesOf, type Prism, type Ring, SKIN, volumeOf } from './carve.js'
import { curved } from './curve.js'
import { area } from './plan.js'
import type { Cut, P2, P3, Part } from './schema.js'

export interface CutFault {
  message: string
  /** Which cut it is about, else the part. */
  cut?: number
  key?: keyof Part | keyof Cut
}

/** Sides of a round cut: those of a cylinder, so that one of the same size fits. */
const ROUND = 28
/** A part whose edges are rounded by less is drawn with sharp ones. */
const SHARP = 0.002
/** Of all cuts in one part. */
const MOST_CORNERS = 600
/** Cubic metres that are nothing. */
const NOTHING = 1e-12

const number = (n: number) => String(Math.round(n * 1e4) / 1e4 + 0)

/** What is wrong with the cuts of a part whose fields are fine. */
export function cutFaults(part: Part): CutFault[] {
  const { cut: cuts, shape, round = 0, top = 1 } = part
  if (!cuts?.length) return []
  if (shape !== 'box') {
    const instead =
      shape === 'outline' ? 'an outline has `holes`' : 'make it of boxes, or leave out there what would be taken away'
    return [{ message: `cut is only for shape "box", not "${shape}": ${instead}`, key: 'cut' }]
  }
  if (round > SHARP) return [{ message: 'a box with cut has sharp edges: leave out round, or cut', key: 'round' }]
  if (top !== 1) return [{ message: 'a box with cut is as wide above as below: leave out top, or cut', key: 'top' }]
  const missing = cuts.flatMap((one, cut) =>
    (one.shape === 'outline' ? (['outline', 'thick'] as const) : (['size'] as const))
      .filter((key) => one[key] === undefined)
      .map((key): CutFault => ({ message: `shape "${one.shape}" needs ${key}`, cut, key })),
  )
  if (missing.length || !part.size) return missing

  const corners = cuts.reduce((sum, one) => sum + ringsOf(one).reduce((all, { points }) => all + points.length, 0), 0)
  if (corners > MOST_CORNERS) {
    const message = `its cuts have ${corners} corners together, at most ${MOST_CORNERS}: a smooth one has eight for each given`
    return [{ message, key: 'cut' }]
  }
  const ways = cuts.map((cut) => waysOf(part, cut))
  const askew = ways.flatMap(({ size }, cut): CutFault[] =>
    size ? [] : [{ message: askewIn(part), cut, key: 'rotate' }],
  )
  if (askew.length) return askew
  const way = commonWay(ways)
  if (way === undefined) {
    const first = ways.findIndex((one) => one.size === 1)
    const [along] = ways[first]!
    const other = ways.findIndex((one) => !one.has(along!))
    const message = `goes another way through the part than cut ${first + 1}: round and slanted cuts of one part all go the same way. Make the part of two boxes that touch, each with its own cuts`
    return [{ message, cut: other }]
  }

  const block = blockOf(part, way)
  const whole = volumeOf(carve(block, []))
  const prisms = cuts.map((cut) => prismOf(part, cut, way))
  const missed = prisms.flatMap((prism, cut): CutFault[] =>
    whole - volumeOf(carve(block, [prism])) > NOTHING ? [] : [{ message: missedBy(part, cuts[cut]!), cut, key: 'at' }],
  )
  if (missed.length) return missed
  if (volumeOf(carve(block, prisms)) > NOTHING) return []
  return [{ message: 'its cuts take all of it away: make them smaller, or leave the part out', key: 'cut' }]
}

/** The faces of a part with its cuts, in the frame of the piece; `mx`, `my`: -1 for its copy on the other side. */
export function cutFaces(part: Part, mx = 1, my = 1): Faces | undefined {
  const { cut: cuts = [] } = part
  const way = commonWay(cuts.map((cut) => waysOf(part, cut)))
  if (way === undefined) return undefined
  const { positions, normals } = facesOf(
    carve(
      blockOf(part, way),
      cuts.map((cut) => prismOf(part, cut, way)),
    ),
  )
  const { rotate } = part
  // u, v and w are the axes of the part in this order, beginning elsewhere.
  const own = ([u, v, w]: P3): P3 => (way === 2 ? [u, v, w] : way === 1 ? [v, w, u] : [w, u, v])
  const there = ([x, y, z]: P3): P3 => [x * mx, y * my, z]
  const out = {
    positions: positions.map((p) => there(turnedPart(part, own(p)))),
    normals: normals.map((n) => there(turnedPart({ shape: 'box', rotate }, own(n)))),
  }
  // Seen in a mirror the corners run the other way around.
  if (mx * my < 0) {
    for (const list of [out.positions, out.normals])
      for (let i = 0; i < list.length; i += 3) [list[i + 1], list[i + 2]] = [list[i + 2]!, list[i + 1]!]
  }
  return out
}

/** The part somewhere else, with its cuts. */
export function movedTo(part: Part, at: P3): Part {
  if (!part.cut) return { ...part, at }
  const by = at.map((v, i) => v - (part.at?.[i] ?? 0))
  const cut = part.cut.map((one) => ({ ...one, at: (one.at ?? [0, 0, 0]).map((v, i) => exact(v + by[i]!)) as P3 }))
  return { ...part, at, cut }
}

/** Finer than the numbers of a file: a cut that is flush with its part has to stay so. */
export const exact = (n: number): number => Math.round(n * 1e7) / 1e7 + 0

type Axis = 0 | 1 | 2
const AXES: Axis[] = [2, 1, 0]
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
/** The own axes of something turned like this, in the piece. */
const axesOf = ({ rotate }: Pick<Part, 'rotate'>): [P3, P3, P3] => {
  const at = (axis: P3) => turnedPart({ shape: 'box', rotate }, axis)
  return [at([1, 0, 0]), at([0, 1, 0]), at([0, 0, 1])]
}
const isAlong = (a: P3, b: P3) => Math.abs(dot(a, b)) > 1 - 1e-10

/** The axis of its own that it goes along: a box along any. */
const ownWay = ({ shape, flat }: Cut): Axis | undefined =>
  shape === 'box' ? undefined : shape === 'outline' && !flat ? 1 : 2

/** The axes of the part that a cut goes along. */
function waysOf(part: Part, cut: Cut): Set<Axis> {
  const [axes, own] = [axesOf(part), axesOf(cut)]
  const way = ownWay(cut)
  return new Set(AXES.filter((k) => own.some((axis, i) => (way === undefined || way === i) && isAlong(axis, axes[k]!))))
}

const commonWay = (ways: Set<Axis>[]): Axis | undefined => AXES.find((k) => ways.every((one) => one.has(k)))

/** The part as a block, with w along this axis of its own. */
function blockOf(part: Part, way: Axis): Block {
  const [w, d, h] = partSize(part)
  const own: P2[] = [
    [-w / 2, w / 2],
    [-d / 2, d / 2],
    [0, h],
  ]
  return [own[(way + 1) % 3]!, own[(way + 2) % 3]!, own[way]!]
}

/** How far a cut goes along an axis of its own. */
function reachOf(cut: Cut, axis: Axis): P2 {
  const { shape, thick = 0, flat } = cut
  if (shape === 'outline') return flat ? [0, thick] : [-thick / 2, thick / 2]
  const [w, d, h] = partSize(cut)
  return axis === 2 ? [0, h] : axis === 1 ? [-d / 2, d / 2] : [-w / 2, w / 2]
}

/** Its outline and its holes; of a box and a cylinder as shares of the size. */
function ringsOf({ shape, outline = [], holes = [], smooth }: Cut): Ring[] {
  if (shape === 'outline')
    return [outline, ...holes].map((points) => ({ points: smooth ? (curved(points, true, 240) as P2[]) : points }))
  if (shape === 'box') return [{ points: BOX }]
  return [{ points: CIRCLE }]
}
const BOX: P2[] = [
  [-0.5, -0.5],
  [0.5, -0.5],
  [0.5, 0.5],
  [-0.5, 0.5],
]
const CIRCLE = Array.from({ length: ROUND }, (_, i): P2 => {
  const angle = (i / ROUND) * 2 * Math.PI
  return [Math.sin(angle) / 2, Math.cos(angle) / 2]
})

function prismOf(part: Part, cut: Cut, way: Axis): Prism {
  const [axes, own] = [axesOf(part), axesOf(cut)]
  const along = AXES.find((i) => (ownWay(cut) ?? i) === i && isAlong(own[i]!, axes[way]!))!
  const [across, up] = [axes[(way + 1) % 3]!, axes[(way + 2) % 3]!]
  const [px, py, pz] = part.at ?? [0, 0, 0]
  const from = ([x, y, z]: P3): P3 => [x - px, y - py, z - pz]
  // The two others of its axes, with the size along them.
  const [a, b] = ([0, 1, 2] as const).filter((i) => i !== along) as [Axis, Axis]
  const point = (on: Record<number, number>): P3 => [on[0] ?? 0, on[1] ?? 0, on[2] ?? 0]
  const size = cut.shape === 'outline' ? [1, 1, 1] : partSize(cut)
  // A box stands on its lower face.
  const shift = (i: Axis) => (cut.shape === 'box' && i === 2 ? size[2]! / 2 : 0)
  const rings = ringsOf(cut).map(({ points }): Ring => {
    const at = points.map(([p, q]): P2 => {
      const there = from(turnedPart(cut, point({ [a]: p * size[a]! + shift(a), [b]: q * size[b]! + shift(b) })))
      return [dot(there, across), dot(there, up)]
    })
    if (cut.shape !== 'cylinder') return { points: at }
    const normals = points.map(([p, q]): P2 => {
      const out = turnedPart({ shape: 'box', rotate: cut.rotate }, point({ [a]: p / size[a]!, [b]: q / size[b]! }))
      return [dot(out, across), dot(out, up)]
    })
    return { points: at, normals: normals.map(([u, v]) => unit([u, v])) }
  })
  const [low, high] = reachOf(cut, along)
    .map((w) => dot(from(turnedPart(cut, point({ [along]: w }))), axes[way]!))
    .sort((m, n) => m - n) as P2
  return { rings, low, high }
}

const unit = ([u, v]: P2): P2 => {
  const length = Math.sqrt(u * u + v * v) || 1
  return [u / length, v / length]
}

function askewIn({ rotate }: Part): string {
  const turned = rotate === undefined || rotate === 0 ? undefined : JSON.stringify(rotate)
  const how = turned
    ? `rotate ${turned} as the part has, or that with 90 degrees more`
    : 'no rotate, or steps of 90 degrees'
  return `goes askew through the part: a cylinder or an outline goes along one of the part's own axes, and a box is turned around one of them at most. Give it ${how}`
}

const SIDES = [
  ['left of', 'right of'],
  ['in front of', 'behind'],
  ['below', 'above'],
] as const

/** Why a cut takes nothing away, with the gap between the two. */
function missedBy(part: Part, cut: Cut): string {
  const nothing = 'takes nothing away'
  if (cut.shape === 'outline' && Math.abs(area(cut.outline!)) < 1e-9) return `${nothing}: its outline has no area`
  const [there] = partBoxes({ ...part, mirror: undefined }) as [Box]
  const [own] = partBoxes(cut) as [Box]
  const gaps = SIDES.flatMap(([before, after], i) => [
    { gap: there.min[i]! - own.max[i]!, side: before },
    { gap: own.min[i]! - there.max[i]!, side: after },
  ])
  const { gap, side } = gaps.reduce((most, one) => (one.gap > most.gap ? one : most))
  const where = gap > -SKIN ? `is ${number(Math.max(0, gap))} m ${side}` : 'passes beside'
  const reach = ['x', 'y', 'z'].map((name, i) => `${name} ${number(there.min[i]!)} to ${number(there.max[i]!)}`)
  return `${nothing}: it ${where} the part, which is at ${reach.join(', ')}. The place of a cut is in the frame of the piece, not of the part, and \`at\` is the middle of its lower face`
}
