/** What a model is made of: every shape one sees, with the simple one that fits it, and which of them are alike. */
import { type Fit, fitsOf, shiftPart } from './fit'
import { withGrooves } from './grooves'
import { apart, partShapes, type Shape, shapeOf, type V3 } from './mesh'
import { offBetween, placesOn, Surface } from './near'
import { around, boxPart, split } from './split'

export interface Bit {
  shape: Shape
  /** The one of the model it was taken from. */
  from: Shape
  /** The best first. */
  fits: Fit[]
}
/** Shapes that are the same but for their place: six drawers, four legs. */
export type Kind = Bit[]
export interface Found {
  kinds: Kind[]
  /** How many shapes have no part, and why. */
  small: number
  hidden: number
}

export const sizeOf = ({ low, high }: Pick<Shape, 'low' | 'high'>) => high.map((v, k) => v - low[k]!) as V3
/** Metres: screws and the pins of shelves are smaller, handles are not. */
const SMALL = 0.025
/** Metres two sizes may be apart and count as the same. */
const SAME = 0.003

/** Off by that much on average, or that far in one place, a shape is worth being taken apart. */
const isOff = ({ part, mean, worst }: Fit, shape: Shape) => {
  // A closed loop of piping or a hoop shouldn't be shattered into fragments once it fits closely.
  if (part.shape === 'tube' && part.closed && mean < 0.004) return false
  return mean > 0.0012 || worst > Math.max(0.01, 0.02 * Math.max(...sizeOf(shape)))
}

/** A frame of straight bars, seen from its side (or lying with a hole): flat notched boards stay one board. */
const isFrame = ({ part: { shape, outline = [], holes = [], round, rotate, flat } }: Fit) =>
  shape === 'outline' &&
  !round &&
  !Array.isArray(rotate) &&
  (!flat || holes.length > 0) &&
  holes.length <= 1 &&
  (outline.length > 4 || holes.length > 0) &&
  [outline, ...holes].every((line) =>
    line.every(([x, y], i) => {
      const [u, v] = line[(i + 1) % line.length]!
      return Math.min(Math.abs(u - x), Math.abs(v - y)) < 0.002
    }),
  )

function fitted(shape: Shape, origin = shape, depth = 0): Bit[] {
  const fits = fitsOf(shape)
  const best = fits[0]!
  const { mean, worst } = best
  const halves = isFrame(best)
    ? split(shape, { mean: mean + 0.0008, worst: worst + 0.004 }, false, 0.0001)
    : isOff(best, shape)
      ? split(shape, { mean: Math.min(0.008, mean * 0.75), worst: worst * 0.7 }, depth === 0 && mean > 0.005)
      : undefined
  // Slivers between two levels nobody misses.
  const bits = halves
    ? halves
        .filter((one) => Math.max(...sizeOf(one)) >= SMALL)
        .flatMap((one) => {
          const own = fitsOf(one)
          return depth < 1 && isOff(own[0]!, one)
            ? fitted(one, origin, depth + 1)
            : [{ shape: one, from: origin, fits: own }]
        })
    : [{ shape, from: origin, fits }]
  return depth ? bits : [...bits.flatMap(withGrooves), ...leftOver(shape, bits)]
}

/** Metres from where on something that sits on a shape is no part of it: a handle that is one piece with its door. */
const ASIDE = 0.004
/** Metres on average a shape for it may be off. */
const NEAR = 0.0025

/** What of a shape none of its parts comes near to, where something simple fits it. */
function leftOver(shape: Shape, bits: readonly Bit[]): Bit[] {
  if (Math.max(...bits.map(({ fits }) => fits[0]!.mean)) > 0.0012) return []
  // Only peel protruding fittings (handles, ledges) off flat-faced boards, never wrinkles off curved/soft shapes.
  if (bits.some(({ fits }) => !['box', 'outline'].includes(fits[0]!.part.shape))) return []
  const built = partShapes(bits.map(({ fits }) => fits[0]!.part))
  const surface = new Surface(built)
  const { corners, name, color, material, metal } = shape
  const lost: number[] = []
  for (let t = 0; t < corners.length; t += 9) {
    const middle = [0, 1, 2].map((k) => (corners[t + k]! + corners[t + 3 + k]! + corners[t + 6 + k]!) / 3) as V3
    // A groove lies within: there is nothing to be added.
    if (surface.nearest(middle).far > ASIDE && !built.some((one) => around(one, middle) > 0.5))
      for (let i = 0; i < 9; i++) lost.push(corners[t + i]!)
  }
  return apart(lost).flatMap((triangles): Bit[] => {
    const skin = shapeOf(name, color, material, triangles.flatMap((t) => lost.slice(t * 9, t * 9 + 9)), metal) // prettier-ignore
    const own = shapeOf(name, color, material, filledUp(skin, surface).corners, metal)
    if (Math.max(...sizeOf(own)) < 2 * SMALL) return []
    const fits = fitsOf(own).filter(({ mean, worst }) => mean < NEAR && worst < 0.015)
    return fits.length ? [{ shape: own, from: shape, fits }] : []
  })
}

/** Only a face of something that stands out: with what is between it and the rest. */
function filledUp(skin: Shape, surface: Surface): Shape {
  const size = sizeOf(skin)
  const k = size.indexOf(Math.min(...size))
  if (size[k]! > 0.002) return skin
  const middle = skin.low.map((v, i) => (v + skin.high[i]!) / 2) as V3
  const { far } = surface.nearest(middle)
  const farAt = (by: number) => surface.nearest(middle.map((v, i) => (i === k ? v + by : v)) as V3).far
  const [low, high] = [[...skin.low] as V3, [...skin.high] as V3]
  if (farAt(far / 2) < farAt(-far / 2)) high[k]! += far
  else low[k]! -= far
  return partShapes([boxPart([low, high])])[0]!
}

const isTouching = (one: Shape, other: Shape) =>
  [0, 1, 2].every((k) => one.low[k]! < other.high[k]! + 0.003 && one.high[k]! > other.low[k]! - 0.003)

/** What was found for a shape is taken for the next one of its size, when it is the same: all drawers have the same handle. */
function likeOthers(shape: Shape, known: readonly { shape: Shape; bits: Bit[] }[]): Bit[] | undefined {
  for (const { shape: other, bits } of known) {
    if (shape.color !== other.color || !isSameSize(shape, other)) continue
    const by = shape.low.map((v, k) => v - other.low[k]!) as V3
    const move = (one: Shape) => shapeOf(one.name, shape.color, shape.material, one.corners.map((v, i) => v + by[i % 3]!), shape.metal) // prettier-ignore
    if (offBetween(shape, move(other)).mean > 0.0008) continue
    return bits.map((bit) => ({
      shape: move(bit.shape),
      from: shape,
      fits: bit.fits.map((fit) => ({ ...fit, part: shiftPart(fit.part, by) })),
    }))
  }
  return undefined
}

export function takenApart(shapes: readonly Shape[]): Found {
  const surface = new Surface(shapes)
  const isSmall = (shape: Shape) => Math.max(...sizeOf(shape)) < SMALL
  const large = shapes.filter((shape) => !isSmall(shape))
  // What lies flat on the floor is below something.
  const seen = large.filter((shape) => shape.high[2] > 0.002 && placesOn([shape], 60).some((at) => surface.isSeen(at)))
  // Without its stem a knob would hang in the air.
  const alone = seen.filter((one) => !large.some((other) => other !== one && isTouching(one, other)))
  // And a piece without the caps below its legs above the floor, or finials/caps sticking out the very top.
  const isHigh = !seen.some(({ low }) => low[2] < 0.004)
  const topHigh = seen.reduce((most, { high }) => Math.max(most, high[2]), 0)
  const isTopCap = (shape: Shape) =>
    Math.max(...sizeOf(shape)) >= 0.015 &&
    shape.high[2] > topHigh + 0.004 &&
    placesOn([shape], 24).some((at) => surface.isSeen(at))
  const stems = shapes.filter(
    (shape) =>
      isSmall(shape) &&
      ((isHigh && shape.low[2] < 0.004) || isTopCap(shape) || alone.some((one) => isTouching(one, shape))),
  )
  const known: { shape: Shape; bits: Bit[] }[] = []
  const bits = [...seen, ...stems].flatMap((shape) => {
    const like = likeOthers(shape, known)
    const own = like ?? fitted(shape)
    if (!like) known.push({ shape, bits: own })
    return own
  })
  const kinds: Kind[] = []
  for (const bit of bits) {
    const same = kinds.find(([one]) => isAlike(one!, bit))
    if (same) same.push(bit)
    else kinds.push([bit])
  }
  // From the floor up, and from the left, as one would build it.
  for (const kind of kinds) kind.sort((a, b) => order(a) - order(b))
  return {
    kinds: kinds.toSorted((a, b) => order(a[0]!) - order(b[0]!)),
    small: shapes.length - large.length - stems.length,
    hidden: large.length - seen.length,
  }
}
const order = ({ shape: { low } }: Bit) => Math.round(low[2] * 100) * 1000 + low[0]

function isAlike(one: Bit, other: Bit): boolean {
  return one.shape.color === other.shape.color && isSameSize(one.shape, other.shape)
}

function isSameSize(one: Shape, other: Shape): boolean {
  const [a, b] = [sizeOf(one), sizeOf(other)]
  return a.every((v, k) => Math.abs(v - b[k]!) < SAME)
}
