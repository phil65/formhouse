/** What is taken out of a part (`cut`): what is left of it, and what is wrong with cuts that take nothing or everything. */
import { type Box, partBoxes } from './catalog.js'
import {
  areaOf,
  carve,
  type Corner,
  cross,
  dot,
  type Face,
  type Faces,
  minus,
  MOST_PIECES,
  planeOf,
  TooManyPieces,
  trianglesOf,
  volumeOf,
} from './carve.js'
import { cutCopiesOf, cutSingles, placed, type Pose, seenFrom, shifted } from './expand.js'
import type { Cut, P3, Part } from './schema.js'
import { MOST_CUTS } from './shapes.js'
import { isSolid, skinOf, SOLID } from './solids.js'

export interface CutFault {
  message: string
  /** Which cut it is about, else the part. */
  cut?: number
  key?: keyof Part | keyof Cut
  /** `missed`: this cut takes nothing away; `gone`: they take all of it. */
  kind?: 'missed' | 'gone'
}

/** What a cut can't do without. */
const NEEDED: Record<Cut['shape'], (keyof Part & keyof Cut)[]> = {
  box: ['size'],
  cylinder: ['size'],
  cone: ['size'],
  sphere: ['size'],
  turned: ['size', 'profile'],
  outline: ['outline', 'thick'],
  body: ['sections'],
  hull: ['points'],
}
/** Flat faces of a part and all its cuts together: a ball has 384. */
const MOST_FACES = 6000
/** Cubic metres that are nothing. */
const NOTHING = 1e-12
/** Metres: a part that is thinner all over is gone. */
const THINNEST = 1e-5
/** No skin is left that is thinner than this: files are rounded to half of it, and a flush cut has to stay flush. */
export const SKIN = 2e-4

const number = (n: number) => String(Math.round(n * 1e4) / 1e4 + 0)

/** What is wrong with the cuts of a part whose fields are fine. */
export function cutFaults(part: Part): CutFault[] {
  const { cut: cuts, shape } = part
  if (!cuts?.length) return []
  if (!isSolid(shape)) {
    const message = `cut is for shapes with an inside, ${SOLID.join(', ')}, not "${shape}": leave out there what would be taken away`
    return [{ message, key: 'cut' }]
  }
  const missing = cuts.flatMap((one, cut) =>
    NEEDED[one.shape]
      .filter((key) => one[key] === undefined)
      .map((key): CutFault => ({ message: `shape "${one.shape}" needs ${key}`, cut, key })),
  )
  if (missing.length || !NEEDED[shape].every((key) => part[key] !== undefined)) return missing
  const total = cuts.reduce((sum, one) => sum + cutCopiesOf(one), 0)
  if (total > MOST_CUTS) {
    const message = `the cuts and their copies make ${total} cuts together, at most ${MOST_CUTS}: take fewer copies or make two parts of it`
    return [{ message, key: 'cut' }]
  }
  return resultOf(part).faults.map((fault) => fault(part))
}

/** The triangles of a part with its cuts, around its own origin: neither turned nor moved. */
export const cutFaces = (part: Part): Faces => resultOf(part).faces

interface Result {
  faces: Faces
  /** In words only for the part that is asked about: another one of the same shape is somewhere else. */
  faults: ((part: Part) => CutFault)[]
}
/** The last ones made: the check of a house makes what is then drawn, and a row of the same is cut once. */
const made = new Map<string, Result>()
const MOST_MADE = 200

function resultOf(part: Part): Result {
  const cuts = part.cut!.flatMap((one, source) =>
    cutSingles(one).map((cut) => ({ cut, source, pose: seenFrom(part, cut) })),
  )
  const own = ({ shape, size, round, bevel, top, profile, outline, holes, thick, ...more }: Part | Cut) => {
    const { smooth, flat, sections, square, sharp, half, hollow, points } = more
    return [shape, size, round, bevel, top, profile, outline, holes, thick, smooth, flat, sections, square, sharp, half, hollow, points] // prettier-ignore
  }
  const key = JSON.stringify([own(part), cuts.map(({ cut, source, pose }) => [own(cut), cut.keep, source, pose])])
  let known = made.get(key)
  if (known) made.delete(key)
  else known = cutOut(part, cuts)
  if (made.size === MOST_MADE) made.delete(made.keys().next().value!)
  made.set(key, known)
  return known
}

function cutOut(part: Part, cuts: { cut: Cut; source: number; pose: Pose }[]): Result {
  const none: Faces = { positions: [], normals: [], isClosed: true }
  const wrong = (...faults: Result['faults']): Result => ({ faces: none, faults })
  const whole = skinOf(part)
  const sides = flatSides(whole)
  const cutters = cuts.map(({ cut, pose }) => {
    const { turn } = pose
    const moved = skinOf(cut).map((face) =>
      face.map(({ at, normal }): Corner => ({ at: placed(pose, at), normal: placed({ turn, at: [0, 0, 0] }, normal) })),
    )
    return { faces: flush(moved, sides), keep: cut.keep ?? false }
  })
  const seenEmpty = new Set<number>()
  const empty = cutters.flatMap(({ faces }, i): Result['faults'] => {
    if (volumeOf(faces) > NOTHING) return []
    const { cut, source } = cuts[i]!
    if (seenEmpty.has(source)) return []
    seenEmpty.add(source)
    return [() => ({ message: emptyIn(cut), cut: source, key: 'shape' })]
  })
  if (empty.length) return wrong(...empty)
  const count = cutters.reduce((sum, { faces }) => sum + faces.length, whole.length)
  if (count > MOST_FACES) {
    const message = `the part and its cuts have ${count} faces together, at most ${MOST_FACES}: a ball has 384, a smooth outline eight for each corner. Take fewer or simpler ones, or make two parts of it`
    return wrong(() => ({ message, key: 'cut' }))
  }
  const carved = carveOf(whole, cutters)
  if (!carved) {
    const message = `its cuts go through each other so often that more than ${MOST_PIECES} pieces come of it: take fewer teeth, slots or cuts, or make several parts of it with some of the cuts each`
    return wrong(() => ({ message, key: 'cut' }))
  }
  const { faces, takes } = carved
  const seenMissed = new Set<number>()
  const missed = takes.flatMap((some, i): Result['faults'] => {
    if (some) return []
    const { source } = cuts[i]!
    if (seenMissed.has(source)) return []
    seenMissed.add(source)
    // Re-expand the current part's cut so `missOf` reports coordinates in the asked part's frame.
    return [
      (there) => {
        const expanded = there.cut!.flatMap(cutSingles)
        return { message: missOf(there, expanded[i]!).message, cut: source, key: 'at', kind: 'missed' }
      },
    ]
  })
  if (missed.length) return wrong(...missed)
  const left = trianglesOf(faces)
  // What is about as thin as corners can lie apart has partly fallen together by now.
  if (!(thicknessOf(left) > THINNEST))
    return wrong((there) => ({ message: goneFrom(there.cut!), key: 'cut', kind: 'gone' }))
  return { faces: left, faults: [] }
}

function carveOf(...given: Parameters<typeof carve>): ReturnType<typeof carve> | undefined {
  try {
    return carve(...given)
  } catch (error) {
    if (error instanceof TooManyPieces) return undefined
    throw error
  }
}

/** Metres from one side to the other, on the whole: what is within the triangles, spread over half of them. */
function thicknessOf({ positions }: Faces): number {
  let [inside, area] = [0, 0]
  for (let i = 0; i < positions.length; i += 3) {
    const [a, b, c] = positions.slice(i, i + 3) as [P3, P3, P3]
    inside += dot(a, cross(b, c)) / 6
    area += Math.hypot(...cross(minus(b, a), minus(c, a))) / 2
  }
  return area && (2 * inside) / area
}

/** Whether the light falls on it as on a plane. */
function isFlat(face: Face): boolean {
  const { way } = planeOf(face)
  return face.every(({ normal }) => dot(normal, way) > 1 - 1e-6)
}

interface Side {
  way: P3
  off: number
}
/** What is flat, however narrow, and what one sees from afar; not the small facets of what is round. */
function flatSides(faces: Face[]): Side[] {
  const sizes = faces.map((face) => Math.hypot(...areaOf(face)))
  const all = sizes.reduce((sum, size) => sum + size, 0)
  return faces.flatMap((face, i) => (sizes[i]! > all / 40 || isFlat(face) ? [planeOf(face)] : []))
}

/** A cut that nearly ends at a side of the part ends there: it is stretched as much as that takes. */
function flush(faces: Face[], sides: Side[]): Face[] {
  let out = faces
  for (const { way, off } of sides) {
    const isNear = (face: Face) => {
      const far = face.map(({ at }) => dot(way, at) - off)
      return Math.min(...far) > -SKIN && Math.max(...far) < SKIN && Math.max(...far) - Math.min(...far) < 1e-6
    }
    const near = out.find(isNear)
    if (!near) continue
    const by = off - dot(way, near[0]!.at)
    if (Math.abs(by) < 1e-9) continue
    const from = off - by
    const all = out.flat().map(({ at }) => dot(way, at) - from)
    const [low, high] = [Math.min(...all), Math.max(...all)]
    // The other end of it stays where it is.
    const end = high > -low ? high : low
    out = out.map((face) =>
      face.map(({ at, normal }) => {
        const share = by * (1 - (dot(way, at) - from) / end)
        return { at: at.map((v, k) => v + way[k]! * share) as P3, normal }
      }),
    )
  }
  return out
}

/** The part somewhere else, with its cuts and its copies. */
export const movedTo = (part: Part, at: P3): Part =>
  part.cut || part.repeat ? shifted(part, at.map((v, i) => v - (part.at?.[i] ?? 0)) as P3) : { ...part, at }

/** Finer than the numbers of a file: a cut that is flush with its part has to stay so. */
export const exact = (n: number): number => Math.round(n * 1e7) / 1e7 + 0

function emptyIn({ shape }: Cut): string {
  if (shape === 'outline') return 'takes nothing away: its outline has no area'
  if (shape === 'hull') return 'takes nothing away: its points all lie in one plane'
  return 'takes nothing away: it has no inside'
}
function goneFrom(cuts: Cut[]): string {
  const isKept = cuts.some(({ keep }) => keep)
  return `its cuts take all of it away${isKept ? ' (of one with keep: true only what lies in it stays)' : ''}: make them smaller, or leave the part out`
}

const SIDES = [
  ['left of', 'right of'],
  ['in front of', 'behind'],
  ['below', 'above'],
] as const

/** Why a cut takes nothing away, and how far the two are from each other. */
export function missOf(part: Part, cut: Cut): { gap: number; message: string } {
  const nothing = 'takes nothing away'
  if (cut.keep)
    return { gap: 0, message: `${nothing}: with keep: true only what lies in it stays, and all of the part does` }
  const [there] = partBoxes({ ...part, mirror: undefined, repeat: undefined }) as [Box]
  const [own] = partBoxes(cut) as [Box]
  const gaps = SIDES.flatMap(([before, after], i) => [
    { gap: there.min[i]! - own.max[i]!, side: before },
    { gap: own.min[i]! - there.max[i]!, side: after },
  ])
  const { gap, side } = gaps.reduce((most, one) => (one.gap > most.gap ? one : most))
  const where = gap > -SKIN ? `is ${number(Math.max(0, gap))} m ${side}` : 'passes beside'
  const reach = ['x', 'y', 'z'].map((name, i) => `${name} ${number(there.min[i]!)} to ${number(there.max[i]!)}`)
  const message = `${nothing}: it ${where} the part, which is at ${reach.join(', ')}. The place of a cut is in the frame of the piece, not of the part, and \`at\` is the middle of its lower face`
  return { gap, message }
}
