/**
 * One house as a program (`*.house.ts`): `export const options` and `export default function (options, dice)`, which builds with the
 * functions an agent has (`growPlan`, `addRoom`, `split`, `add`, `set` …) from a small empty house. The same options and seed always give
 * the same house.
 */
import { CodeError, type Functions, type Generator } from 'madmanscript'
import { chance, type OptionValues } from 'madmanscript/options'
import { runTool } from '../agent/script.js'
import { NO_VIEW } from '../agent/no-view.js'
import { HOUSE_TIMEOUT } from '../agent/program.js'
import { blankHouse } from '../house/blank.js'
import type { House, Look } from '../house/schema.js'
import { HouseStore } from '../house/store.js'
import { MATERIAL_NAMES } from '../house/surface.js'
import type { Meta } from '../meta.js'
import type { ReadProp } from '../props/fill.js'
import { firstOf, readProgram } from '../sandbox/load.js'
import type { Options } from '../sandbox/options.js'
import { aboutStyle, plainText, readError, type Work } from './program.js'
import { StyleError, type StyleProblem, whole } from './reasons.js'

/** What of the tool's functions is there: nobody looks on, so there is nothing to look at or to show. */
export const HOUSE_FUNCTIONS = [
  'house',
  'add',
  'set',
  'remove',
  'edit',
  'growPlan',
  'planRooms',
  'planLayout',
  'checkLayout',
  'scorePlan',
  'drawPlan',
  'mark',
  'back',
  'freeFloor',
  'emptySpot',
  'shell',
  'growRooms',
  'addRoom',
  'split',
  'join',
  'addStorey',
  'moveWall',
  'check',
  'problems',
  'pattern',
  'prop',
  'suiteInfo',
  'addSuite',
  'power',
  'arc',
  'arcPoints',
  'offset',
  'cutAll',
  'quantities',
] as const

/** Bytes of its options and what it says about itself; the house doesn't go this way. */
const LARGEST = 100_000

/** `tiny-home.house.ts` is a "Tiny home" until it says otherwise. */
function nameOf(file: string): string {
  const words = file
    .replace(/^.*\//, '')
    .replace(/\.house\.ts$/, '')
    .replaceAll(/[-_]+/g, ' ')
    .trim()
  return words ? words[0]!.toUpperCase() + words.slice(1) : 'House'
}

interface Asked {
  seed: string
  set: OptionValues
  name: string
  /** What all in it hears, from outside. */
  look?: Look
  read?: ReadProp
}

export class HouseProgram {
  private constructor(
    private readonly generator: Generator,
    readonly options: Options,
    readonly meta: Meta | undefined,
    /** What is wrong with that: warnings, for it works without. */
    readonly aside: StyleProblem[],
  ) {}

  /** Throws a `StyleError` when it can't run. */
  static async read(text: string, { timeout = HOUSE_TIMEOUT, signal }: Work = {}): Promise<HouseProgram> {
    const limits = { timeout: Math.min(timeout, HOUSE_TIMEOUT), signal }
    try {
      const settings = { timeout: limits.timeout, most: LARGEST, during: HOUSE_FUNCTIONS }
      const { generator, found, readOptions } = await readProgram(text, settings, limits)
      const { options, wrong } = readOptions()
      if (wrong.length) throw new StyleError(wrong.map(({ message, line }) => whole(message, line)))
      const { meta, aside } = aboutStyle(generator, found.meta)
      return new HouseProgram(generator, options, meta, aside)
    } catch (error) {
      throw readError(error, limits, 'it comes to no end before it builds anything')
    }
  }

  /** The house it builds, as somebody would have written it: rooms and pieces still name what furnishes them. */
  async build(
    { seed, set, name, look, read = () => undefined }: Asked,
    { timeout = HOUSE_TIMEOUT, signal }: Work = {},
  ): Promise<House> {
    const blank = blankHouse(nameOf(name), { floor: 'Ground floor', room: 'Room' })
    // Its pieces are as large while it runs as they are in the end
    const store = new HouseStore({ original: look ? { ...blank, look } : blank })
    const until = performance.now() + timeout
    const late = () => new StyleError([whole(`it isn't done after ${Math.round(timeout / 1000)} s`)])
    const run = async (functions: Functions) => {
      signal?.throwIfAborted()
      const left = Math.min(HOUSE_TIMEOUT, until - performance.now())
      if (left <= 0) throw late()
      await this.generator.make(set, (roll) => chance(seed, roll), { timeout: left, signal, functions })
      return { value: undefined, logs: [] }
    }
    // The pieces that come along need nobody to read them
    const options = { materials: MATERIAL_NAMES, foreign: true, props: read }
    try {
      await runTool(store, NO_VIEW, options, { run, timeout, signal }).handler({})
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof StyleError || !(error instanceof Error)) throw error
      if (!(error instanceof CodeError))
        throw new StyleError([whole(firstOf(error).replace(/^Nothing was changed: /, ''))])
      throw error.kind === 'endless' ? late() : new StyleError([whole(firstOf(error), error.line)])
    }
    signal?.throwIfAborted()
    if (performance.now() > until) throw late()
    const { look: own, ...house } = store.house
    // To a tenth of a millimetre it is the same in every engine
    const same = JSON.stringify(own) === JSON.stringify(look)
    return JSON.parse(plainText(same || !own ? house : { ...house, look: own }))
  }
}
