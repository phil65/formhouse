/** One cut through several parts: each gets what goes through it, and those it doesn't meet stay as they are. */
import { type Box, partBoxes, turnedPart } from './catalog.js'
import { boxOf } from './carve.js'
import { cutFaces, cutFaults, missOf } from './cuts.js'
import { cutSingles, singles } from './expand.js'
import type { Cut, Part } from './schema.js'
import { isRecord, MOST_CUTS } from './shapes.js'
import { isSolid, skinOf, SOLID } from './solids.js'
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

/** Nothing else stops what the host does in one call. */
class Clock {
  #end = performance.now() + LONGEST
  check(): void {
    if (performance.now() > this.#end)
      throw new Error('it takes too long: cut fewer parts at once, or leave out those the cuts do not meet')
  }
}

function partsIn(given: unknown, clock: Clock): Part[] {
  const list = (Array.isArray(given) ? given.flat(Infinity) : [given]).filter(Boolean) as Part[]
  if (!list.length) throw new Error('give at least one part')
  if (list.length > MOST_PARTS) throw new Error(`${list.length} parts, at most ${MOST_PARTS}`)
  for (const part of list) {
    clock.check()
    if (!isRecord(part) || !('shape' in part)) throw new Error('the first thing is a list of parts')
    const wrong = wrongIn(part)
    if (wrong) throw new Error(wrong)
  }
  return list
}

/** A cut is checked on this one, where only what is wrong with the cut itself counts. */
const ANY: Part = { shape: 'box', size: [1, 1, 1], surface: 'wood' }

/** That a cut misses the part, or takes all of it, says nothing about the cut. */
function isAboutPlace(part: Part, wrong: string): boolean {
  try {
    return cutFaults(part).some(({ kind, message }) => kind && wrong.endsWith(message))
  } catch {
    // Its fields are not even what they should be.
    return false
  }
}

function cutsIn(given: unknown, clock: Clock): Cut[] {
  const list = (Array.isArray(given) ? given : [given]) as Cut[]
  if (!list.length || list.length > MOST_CUTS)
    throw new Error(`the second thing is a list of 1 to ${MOST_CUTS} shapes to take out: [{ shape, size, at }]`)
  for (const [i, cut] of list.entries()) {
    clock.check()
    const probe = { ...ANY, cut: [cut] }
    const wrong = wrongIn(probe)
    if (wrong && !isAboutPlace(probe, wrong)) throw new Error(wrong.replace(/^part \S+?(, cut 1)?: /, `cut ${i + 1}: `))
  }
  return list
}

const NEAR = 1e-6
const meet = (a: Box, b: Box) => a.min.every((low, i) => low < b.max[i]! + NEAR && a.max[i]! > b.min[i]! - NEAR)
const holds = (outer: Box, inner: Box) =>
  inner.min.every((low, i) => low > outer.min[i]! - NEAR && inner.max[i]! < outer.max[i]! + NEAR)

/** Around what is drawn of it: a smooth skin reaches out over the sections it is made of. */
function boxAround(solid: Part | Cut): Box {
  const [min, max] = boxOf(
    skinOf(solid).map((face) => face.map((corner) => ({ ...corner, at: turnedPart(solid as Part, corner.at) }))),
  )
  return { min, max }
}

/** Cubic metres of what is drawn of a part with cuts. */
function volumeLeft(part: Part): number {
  const { positions: all } = cutFaces(part)
  let sum = 0
  for (let i = 0; i < all.length; i += 3) {
    const [[a, b, c], [d, e, f], [g, h, k]] = [all[i]!, all[i + 1]!, all[i + 2]!]
    sum += a * (e * k - f * h) + b * (f * g - d * k) + c * (d * h - e * g)
  }
  return sum / 6
}
/** A share of the part that is no more than what adds up in the last digits. */
const NOTHING = 1e-9

interface Cutter {
  cut: Cut
  /** Which of the cuts that were given it is a copy of. */
  source: number
  box: Box
}

/** What is left of one part without copies, and which cuts have taken something from it. */
function cutOne(part: Part, cutters: Cutter[], clock: Clock): { left: Part | undefined; took: Cutter[] } {
  const own = part.cut ?? []
  // What was a cut of its own is one without a cutter. Of a turned copy it may miss by the last digit: then it goes, too.
  let all: { cut: Cut; cutter?: Cutter }[] = [...own.map((cut) => ({ cut })), ...cutters.map((cutter) => ({ cut: cutter.cut, cutter }))] // prettier-ignore
  const taking = () => all.flatMap(({ cutter }) => cutter ?? [])
  /** Of these cuts only those that take something, or `undefined` when nothing is left of the part. */
  const settle = () => {
    while (all.length) {
      clock.check()
      const next = { ...part, cut: all.map(({ cut }) => cut) }
      const faults = cutFaults(next)
      const missed = new Set(faults.flatMap(({ kind, cut }) => (kind === 'missed' ? [cut!] : [])))
      if (missed.size) {
        all = all.filter((_, i) => !missed.has(i))
        continue
      }
      if (faults.some(({ kind }) => kind === 'gone')) return undefined
      if (faults.length) throw new Error(`${labelOf(part)}: ${faults[0]!.message}`)
      return all.length === own.length && !taking().length ? part : next
    }
    const { cut: _, ...bare } = part
    return own.length ? bare : part
  }
  let left = settle()
  if (left && own.length && taking().length) {
    // Within a hole that is there already it takes nothing.
    const before = volumeLeft(part)
    const kept = all.filter(({ cut, cutter }) => {
      if (!cutter) return true
      clock.check()
      const alone = { ...part, cut: [...own, cut] }
      return cutFaults(alone).length > 0 || before - volumeLeft(alone) > before * NOTHING
    })
    if (kept.length < all.length) {
      all = kept
      left = settle()
    }
  }
  return { left, took: taking() }
}

/**
 * Takes the same shapes out of several parts, `parts` and `cuts` as in a file. Their place is in the frame of the piece. Throws
 * a plain error where something is wrong with them, or where a cut takes nothing from any of the parts.
 */
export function cutAll(givenParts: unknown, givenCuts: unknown): CutAll {
  const clock = new Clock()
  const parts = partsIn(givenParts, clock)
  const cuts = cutsIn(givenCuts, clock)
  const cutters = cuts.flatMap((one, source) =>
    cutSingles(one).map((cut): Cutter => ({ cut, source, box: boxAround(cut) })),
  )
  const used = new Set<number>()
  const whole: string[] = []
  let count = 0
  const out = parts.map((part) => {
    if (!isSolid(part.shape)) {
      const isInTheWay = singles(part).some((one) => {
        clock.check()
        return partBoxes(one).some((box) =>
          cutters.some((by) => (by.cut.keep ? !holds(by.box, box) : meet(by.box, box))),
        )
      })
      if (isInTheWay) whole.push(part.name ?? part.shape)
      count++
      return [part]
    }
    const hasCopies = Boolean(part.mirror || part.repeat)
    let isCut = false
    const all = (hasCopies ? singles(part) : [part]).flatMap((one) => {
      clock.check()
      const own = boxAround(one)
      const near = cutters.filter(({ cut, box }) => cut.keep || meet(own, box))
      const { left, took } = cutOne(one, near, clock)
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
