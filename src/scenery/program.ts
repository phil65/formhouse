/** A style somebody has written: a program that makes one house a plot. It runs in a sandbox, plot after plot. */
import { CodeError, type Generator, generatorOf, type Signal } from 'madmanscript'
import { chance, type OptionValues } from 'madmanscript/options'
import { isOurs } from '../sandbox/ours.js'
import { checkHouse } from '../house/check.js'
import { isRecord } from '../house/shapes.js'
import type { House } from '../house/schema.js'
import { Kept } from '../kept.js'
import { type Meta, metaIn } from '../meta.js'
import { type Options, optionsIn } from '../sandbox/options.js'
import { got, joined } from '../sandbox/words.js'
import type { Turns } from '../steps.js'
import { misfit } from './fit.js'
import { type Refused, refusedIn } from './refusal.js'
import { type GroundKind, proposalFault } from './kinds.js'
import { ALL } from './limits.js'
import { type OutsideSaid, outsideProposalFault } from './outside/words.js'
import { plainHouse } from './plain.js'
import { Reasons, StyleError, type StyleProblem } from './reasons.js'
import { type WaterSaid, waterProposalFault } from './water/words.js'
import type { Wishes } from './schema.js'
import { DEEP, HEARD, type Heard, ROOM, type Room, type StylePlot, WIDE } from './style.js'

/** Milliseconds for one house of a place. */
const ONE = 10_000
/** Bytes of one house as JSON; one with some 250 things has 20,000 to 30,000. */
const LARGEST = 300_000
/** Of what is wrong with one house, so much is told. */
const TOLD = 3

export interface Work {
  /** Milliseconds for all houses; default 60000. What stands around them has a third of it, on top. */
  timeout?: number
  /** An `AbortSignal`: `growScenery` rejects when it says so. */
  signal?: Signal
}

export interface Made {
  house: House
  /** In the place of one that can't be shown. */
  plain?: true
  /** The style has none for what somebody wants there. */
  refused?: Refused
}

/** One plot, and what the program hears of it; wishes only when it says that it hears them. */
export interface Asked {
  facts: StylePlot
  seed: string
  set: OptionValues
  wishes?: Wishes
}

/** How many houses were made, and how many were there already. */
export interface Count {
  made: number
  kept: number
}

type Said = [severity: StyleProblem['severity'], message: string, line?: number]
/** What came of the program for one plot. */
interface Answer {
  /** As JSON, so that nobody who gets the house changes it; nothing when it can't be shown. */
  house?: string
  refused?: Refused
  said: Said[]
  /** The time was over: another try may go better. */
  late?: true
}

const whole = (message: string, line?: number): StyleProblem => ({
  severity: 'error',
  message,
  ...(line !== undefined && { line }),
  plots: [],
})

/** The first line says it; the others show the code around it. */
const said = ({ message }: CodeError) => message.split('\n')[0]!

const isIn = (n: unknown, [low, high]: readonly [number, number]) => typeof n === 'number' && n >= low && n <= high

function roomIn(value: unknown): Room {
  if (value === undefined) return ROOM
  const { wide = ROOM.wide, deep = ROOM.deep } = isRecord(value) ? value : { wide: value }
  const [from, to, more] = Array.isArray(wide) ? wide : []
  if (!isIn(from, WIDE) || !isIn(to, [from, WIDE[1]]) || more !== undefined || !isIn(deep, DEEP)) {
    const says = `room must be like { wide: [11, 16], deep: 18 }: wide from ${WIDE.join(' to ')} m, deep from ${DEEP.join(' to ')} m`
    throw new StyleError([whole(says)])
  }
  const row = isRecord(value) ? value.row : undefined
  if (
    row !== undefined &&
    (!Array.isArray(row) || row.length !== 2 || !isIn(row[0], WIDE) || !isIn(row[1], [row[0], WIDE[1]]))
  )
    throw new StyleError([whole('room.row must give the narrowest and widest frontage, such as [7, 9]')])
  return { ...ROOM, wide: [from, to], deep: deep as number, ...(row && { row: row as [number, number] }) }
}

const heardFault = (value: unknown): string | undefined =>
  value === undefined || (Array.isArray(value) && value.every((one) => HEARD.includes(one)))
    ? undefined
    : `hears must be a list of ${joined(HEARD.map((one) => `"${one}"`))}, got ${got(value)}`

/** As in a file, and to a tenth of a millimetre: that is the same in every engine. */
export const plainText = (value: unknown): string =>
  JSON.stringify(value, (_, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 + 0 : v)) ?? 'null'

/**
 * A style that can be read, with how large its plots are and what can be set. Each house comes from a run of its own that knows
 * nothing of the others, so one that was made before is as good as a new one.
 */
export class Program {
  readonly #answers = new Kept<Answer>()

  private constructor(
    private readonly generator: Generator,
    readonly room: Room,
    readonly options: Options,
    readonly ground: GroundKind | undefined,
    readonly water: WaterSaid | undefined,
    readonly outside: OutsideSaid | undefined,
    readonly hears: readonly Heard[],
    readonly meta: Meta | undefined,
    /** What is wrong with that: warnings, for a style works without it. */
    readonly aside: StyleProblem[],
  ) {}

  /** Throws a `StyleError` when it can't run. */
  static async read(text: string, work: Work = {}): Promise<Program> {
    const timeout = Math.min(ONE, work.timeout ?? ALL)
    try {
      const generator = generatorOf(text, { trusted: isOurs(text), timeout, most: LARGEST })
      work.signal?.throwIfAborted()
      const limits = { timeout, signal: work.signal }
      const names = ['room', 'options', 'ground', 'water', 'outside', 'hears', 'meta']
      const found = await generator.constants(names, limits)
      const room = roomIn(found.room)
      const { options, wrong } = optionsIn(found.options)
      if (wrong.length)
        throw new StyleError(wrong.map(({ message, name }) => whole(message, generator.lineOf('options', name))))
      for (const [name, fault] of [
        ['ground', proposalFault(found.ground)],
        ['water', waterProposalFault(found.water)],
        ['outside', outsideProposalFault(found.outside)],
        ['hears', heardFault(found.hears)],
      ] as const)
        if (fault) throw new StyleError([whole(fault, generator.lineOf(name))])
      const { ground, water, outside, hears } = found as {
        ground?: GroundKind
        water?: WaterSaid
        outside?: OutsideSaid
        hears?: Heard[]
      }
      const about = metaIn(found.meta, 'style')
      const aside = about.wrong.map(({ message, field }): StyleProblem => {
        return { ...whole(message, generator.lineOf('meta', field)), severity: 'warning' }
      })
      return new Program(generator, room, options, ground, water, outside, hears ?? [], about.meta, aside)
    } catch (error) {
      work.signal?.throwIfAborted()
      if (!(error instanceof CodeError)) throw error
      const why = error.kind === 'endless' ? 'it comes to no end before any house is made' : said(error)
      throw new StyleError([whole(why, error.line)])
    }
  }

  /**
   * One house for each plot, with all options `set` there, whatever the style does; what is wrong is noted in `reasons`.
   * Throws a `StyleError` when it takes too long: the time began with `since`.
   */
  async houses(
    plots: readonly Asked[],
    {
      timeout = ALL,
      signal,
      since,
      turns,
      count,
      reasons,
    }: Work & { since: number; turns: Turns; count: Count; reasons: Reasons },
  ): Promise<Made[]> {
    const made: Made[] = []
    const round = this.#answers.round()
    try {
      for (const { wishes, ...one } of plots) {
        const asked = this.hears.includes('wishes') ? { ...one, wishes: wishes ?? {} } : one
        const { facts } = asked
        const key = JSON.stringify(asked)
        let answer = round.get(key)
        if (answer) count.kept++
        else {
          const left = since + timeout - performance.now()
          answer = left > 0 ? await this.#answer(asked, { timeout: Math.min(ONE, left), signal }) : undefined
          if (!answer) {
            const slow = `the style takes too long: after ${timeout / 1000} s only ${made.length} of ${plots.length} houses were there`
            throw new StyleError([whole(slow), ...reasons.list()])
          }
          count.made++
          if (!answer.late) round.set(key, answer)
        }
        for (const [severity, message, line] of answer.said) reasons.add(facts.id, severity, message, line)
        const { house, refused } = answer
        made.push(
          house ? { house: JSON.parse(house) } : { house: plainHouse(facts), plain: true, ...(refused && { refused }) },
        )
        await turns.next()
      }
    } catch (error) {
      round.stop()
      throw error
    }
    round.done()
    return made
  }

  /** Nothing when there was no time left for it. */
  async #answer(
    { facts: plot, seed, set, wishes }: Asked,
    { timeout, signal }: { timeout: number; signal: Signal | undefined },
  ): Promise<Answer | undefined> {
    const error = (message: string, line?: number): Answer => ({ said: [['error', message, line]] })
    let text: string
    try {
      // A style without options has only two arguments.
      const settings = Object.keys(this.options).length ? set : undefined
      const limits = { timeout, signal, ...(settings && { settings }), ...(wishes && { more: wishes }) }
      text = plainText(await this.generator.make(plot, (name) => chance(seed, name), limits))
    } catch (wrong) {
      signal?.throwIfAborted()
      if (!(wrong instanceof CodeError)) return error('what it gives back is no house: a house is plain data')
      if (wrong.kind !== 'endless') return error(said(wrong), wrong.line)
      if (timeout < ONE) return undefined
      const endless = `one house takes more than ${ONE / 1000} s: a loop without an end, or far too much in it`
      return { ...error(endless, wrong.line), late: true }
    }
    const value: unknown = JSON.parse(text)
    const refused = refusedIn(value)
    if (typeof refused === 'string') return error(refused)
    if (refused) return { refused, said: [] }
    const house = value as House
    // Nobody walks through it: how its things stand doesn't matter.
    const problems = checkHouse(house, { placement: false })
    const told = problems.slice(0, TOLD).map(({ severity, message }): Said => [severity, message])
    if (problems.some(({ severity }) => severity === 'error')) return { said: told }
    const why = misfit(house, plot)
    return why ? { said: [...told, ['error', why]] } : { house: text, said: told }
  }
}
