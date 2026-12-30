/** One cut through several parts: each gets what goes through it, and those it doesn't meet stay as they are. */
import { type Box, partBoxes } from './catalog.js'
import { cutFaults, missOf } from './cuts.js'
import { cutSingles, singles } from './expand.js'
import type { Cut, Part } from './schema.js'
import { isRecord, LONGEST_PART, MOST_CUTS } from './shapes.js'
import { isSolid, SOLID } from './solids.js'
import { validateObject } from './validate.js'

/** Parts that go in, with their copies, and that come out. */
const MOST_PARTS = 2000
/** Milliseconds: a round part takes some 100 at its first cut, and nothing else stops this halfway. */
const LONGEST = 3000

export interface CutAll {
  /**
   * For each part that was given what has become of it: itself, itself with cuts, one part for each copy where it had `mirror`
   * or `repeat`, or nothing where all of it was taken away.
   */
  parts: Part[][]
  /** Parts that can't be cut and are in the way of one, by name. */
  whole: string[]
}

const labelOf = (part: Part) => `part "${part.name ?? part.shape}"`
const wrongIn = (part: Part): string | undefined =>
  validateObject({ type: 'custom', parts: [part] })[0]?.replace(/^object "piece"(, |: )/, '')

function partsIn(given: unknown): Part[] {
  const list = (Array.isArray(given) ? given.flat(Infinity) : [given]).filter(Boolean) as Part[]
  if (!list.length) throw new Error('give at least one part')
  if (list.length > MOST_PARTS) throw new Error(`${list.length} parts, at most ${MOST_PARTS}`)
  for (const part of list) {
    if (!isRecord(part) || !('shape' in part)) throw new Error('the first thing is a list of parts')
    const wrong = wrongIn(part)
    if (wrong) throw new Error(wrong)
  }
  return list
}

/** So large that every cut there may be takes something from it: what is wrong then is wrong with the cut. */
const ALL: Part = { shape: 'box', size: [LONGEST_PART, LONGEST_PART, LONGEST_PART], at: [0, 0, -LONGEST_PART / 2], surface: 'wood' } // prettier-ignore

function cutsIn(given: unknown): Cut[] {
  const list = (Array.isArray(given) ? given : [given]) as Cut[]
  if (!list.length || list.length > MOST_CUTS)
    throw new Error(`the second thing is a list of 1 to ${MOST_CUTS} shapes to take out: [{ shape, size, at }]`)
  for (const [i, cut] of list.entries()) {
    const wrong = wrongIn({ ...ALL, cut: [cut] })
    if (wrong) throw new Error(wrong.replace(/^part \S+?(, cut 1)?: /, `cut ${i + 1}: `))
  }
  return list
}

const NEAR = 1e-6
const meet = (a: Box, b: Box) => a.min.every((low, i) => low < b.max[i]! + NEAR && a.max[i]! > b.min[i]! - NEAR)
const holds = (outer: Box, inner: Box) =>
  inner.min.every((low, i) => low > outer.min[i]! - NEAR && inner.max[i]! < outer.max[i]! + NEAR)

interface Cutter {
  cut: Cut
  /** Which of the cuts that were given it is a copy of. */
  source: number
  box: Box
}

/** What is left of one part without copies, and which cuts have taken something from it. */
function cutOne(part: Part, cutters: Cutter[]): { left: Part | undefined; took: Cutter[] } {
  const own = part.cut ?? []
  let took = cutters
  while (took.length) {
    const next = { ...part, cut: [...own, ...took.map(({ cut }) => cut)] }
    const faults = cutFaults(next)
    const missed = new Set(faults.flatMap(({ kind, cut = -1 }) => (kind === 'missed' ? [cut - own.length] : [])))
    if (missed.size) {
      took = took.filter((_, i) => !missed.has(i))
      continue
    }
    if (faults.some(({ kind }) => kind === 'gone')) return { left: undefined, took }
    if (faults.length) throw new Error(`${labelOf(part)}: ${faults[0]!.message}`)
    return { left: next, took }
  }
  return { left: part, took }
}

/**
 * Takes the same shapes out of several parts, `parts` and `cuts` as in a file. Their place is in the frame of the piece. Throws
 * a plain error where something is wrong with them, or where a cut takes nothing from any of the parts.
 */
export function cutAll(givenParts: unknown, givenCuts: unknown): CutAll {
  const parts = partsIn(givenParts)
  const cuts = cutsIn(givenCuts)
  const end = performance.now() + LONGEST
  const cutters = cuts.flatMap((one, source) =>
    cutSingles(one).map((cut): Cutter => ({ cut, source, box: partBoxes({ ...cut, surface: '' })[0]! })),
  )
  const used = new Set<number>()
  const whole: string[] = []
  let count = 0
  const out = parts.map((part) => {
    if (!isSolid(part.shape)) {
      const boxes = partBoxes(part)
      if (boxes.some((box) => cutters.some((one) => (one.cut.keep ? !holds(one.box, box) : meet(one.box, box)))))
        whole.push(part.name ?? part.shape)
      count++
      return [part]
    }
    const hasCopies = Boolean(part.mirror || part.repeat)
    let isCut = false
    const all = (hasCopies ? singles(part) : [part]).flatMap((one) => {
      if (performance.now() > end)
        throw new Error('it takes too long: cut fewer parts at once, or leave out those the cuts do not meet')
      const boxes = partBoxes(one)
      const near = cutters.filter(({ cut, box }) => cut.keep || boxes.some((own) => meet(own, box)))
      const { left, took } = cutOne(one, near)
      for (const { source } of took) used.add(source)
      isCut ||= took.length > 0
      return left ? [left] : []
    })
    const now = isCut ? all : [part]
    count += now.length
    if (count > MOST_PARTS)
      throw new Error(
        `more than ${MOST_PARTS} parts come of it: a part with mirror or repeat that is cut becomes one part for each copy. Take fewer copies`,
      )
    return isCut && hasCopies && part.name !== undefined && now.length > 1
      ? now.map((one, i) => ({ ...one, name: `${part.name} ${i + 1}` }))
      : now
  })
  const missed = cuts.findIndex((_, i) => !used.has(i))
  if (missed >= 0) throw new Error(`cut ${missed + 1} ${missedAll(parts, cutters.find(({ source }) => source === missed)!)}`) // prettier-ignore
  if (!out.flat().length) throw new Error('the cuts take all of these parts away: make them smaller')
  return { parts: out, whole }
}

/** Why none of them has lost anything, told of the nearest one. */
function missedAll(parts: Part[], { cut }: Cutter): string {
  const solid = parts.filter(({ shape }) => isSolid(shape))
  if (!solid.length) return `takes nothing away: what can be cut is ${SOLID.join(', ')}, and none of these parts is one`
  const all = solid.flatMap((part) =>
    (part.mirror || part.repeat ? singles(part) : [part]).map((one) => ({ part, ...missOf(one, cut) })),
  )
  const near = all.reduce((least, one) => (one.gap < least.gap ? one : least))
  return `takes nothing from any of them. The nearest is ${labelOf(near.part)}: ${near.message}`
}
