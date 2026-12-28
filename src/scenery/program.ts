/** A style somebody has written: a program that makes one house a plot. It runs in a sandbox, plot after plot. */
import { checkHouse } from '../house/check.js'
import { isRecord } from '../house/shapes.js'
import type { House } from '../house/schema.js'
import { CodeError, type Signal } from '../sandbox/code.js'
import { type Generator, generatorOf } from '../sandbox/generator.js'
import { chance } from './dice.js'
import { misfit } from './fit.js'
import { plainHouse } from './plain.js'
import { optionsIn, type OptionValues, type StyleOptions } from './options.js'
import { StyleError, type StyleProblem } from './reasons.js'
import { ROOM, type Room, type StylePlot } from './style.js'

/** Milliseconds for all houses of a place, and for one of them. */
const ALL = 15_000
const ONE = 3000
/** Bytes of one house as JSON; one with some 250 things has 20,000 to 30,000. */
const LARGEST = 300_000
/** Of what is wrong with one house, so much is told. */
const TOLD = 3

/** Metres. */
const WIDE = [6, 24] as const
const DEEP = [6, 30] as const

export interface Work {
  /** Milliseconds for the whole; default 15000. */
  timeout?: number
  /** An `AbortSignal`: `growScenery` rejects when it says so. */
  signal?: Signal
}

export interface Made {
  house: House
  /** In the place of one that can't be shown. */
  plain?: true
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
  return { ...ROOM, wide: [from, to], deep: deep as number }
}

/** Notes what is wrong with which plots: the same thing with other numbers in it is the same. */
class Reasons {
  private readonly found = new Map<string, StyleProblem>()

  add(plot: string, severity: StyleProblem['severity'], message: string, line?: number): void {
    const key = [severity, line, message.replace(/\d+(\.\d+)?/g, '0')].join('|')
    const known = this.found.get(key)
    if (!known) this.found.set(key, { ...whole(message, line), severity, plots: [plot] })
    else if (!known.plots.includes(plot)) known.plots.push(plot)
  }

  /** Errors first, and what most houses have. */
  list(): StyleProblem[] {
    return [...this.found.values()].sort(
      (a, b) => a.severity.localeCompare(b.severity) || b.plots.length - a.plots.length,
    )
  }
}

/** As in a file, and to a tenth of a millimetre: that is the same in every engine. */
const plainData = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (_, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 + 0 : v)) ?? 'null')

/** A style that can be read, with how large its plots are and what can be set. */
export class Program {
  private constructor(
    private readonly generator: Generator,
    private readonly work: Work,
    readonly room: Room,
    readonly options: StyleOptions,
    /** When all has to be done, by `performance.now()`. */
    private readonly end: number,
  ) {}

  /** Throws a `StyleError` when it can't run. */
  static async read(text: string, work: Work = {}): Promise<Program> {
    const all = work.timeout ?? ALL
    const end = performance.now() + all
    const timeout = Math.min(ONE, all)
    try {
      const generator = generatorOf(text, { timeout, most: LARGEST })
      work.signal?.throwIfAborted()
      const limits = { timeout, signal: work.signal }
      const found = await generator.constants(['room', 'options'], limits)
      const room = roomIn(found.room)
      const { options, wrong } = optionsIn(found.options)
      if (wrong.length)
        throw new StyleError(wrong.map(({ message, name }) => whole(message, generator.lineOf('options', name))))
      return new Program(generator, work, room, options, end)
    } catch (error) {
      work.signal?.throwIfAborted()
      if (!(error instanceof CodeError)) throw error
      const why = error.kind === 'endless' ? 'it comes to no end before any house is made' : said(error)
      throw new StyleError([whole(why, error.line)])
    }
  }

  /** One house for each plot, with all options `set`, whatever the style does. Throws a `StyleError` when it takes too long. */
  async houses(
    plots: readonly { facts: StylePlot; seed: string }[],
    set: OptionValues,
  ): Promise<{ made: Made[]; problems: StyleProblem[] }> {
    const reasons = new Reasons()
    const made: Made[] = []
    for (const { facts, seed } of plots) {
      const left = this.end - performance.now()
      const house = left > 0 && (await this.house(facts, seed, set, Math.min(ONE, left), reasons))
      if (house === false) {
        const seconds = (this.work.timeout ?? ALL) / 1000
        const slow = `the style takes too long: after ${seconds} s only ${made.length} of ${plots.length} houses were there`
        throw new StyleError([whole(slow), ...reasons.list()])
      }
      made.push(house ? { house } : { house: plainHouse(facts), plain: true })
    }
    return { made, problems: reasons.list() }
  }

  /** Nothing when it can't be shown, `false` when there was no time left for it. */
  private async house(
    plot: StylePlot,
    seed: string,
    set: OptionValues,
    timeout: number,
    reasons: Reasons,
  ): Promise<House | false | undefined> {
    const { signal } = this.work
    let house: House
    try {
      // A style without options has only two arguments.
      const settings = Object.keys(this.options).length ? set : undefined
      const limits = { timeout, signal, ...(settings && { settings }) }
      house = plainData(await this.generator.make(plot, (name) => chance(seed, name), limits)) as House
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof CodeError) {
        if (error.kind === 'endless' && timeout < ONE) return false
        const endless = `one house takes more than ${ONE / 1000} s: a loop without an end, or far too much in it`
        reasons.add(plot.id, 'error', error.kind === 'endless' ? endless : said(error), error.line)
      } else reasons.add(plot.id, 'error', 'what it gives back is no house: a house is plain data')
      return undefined
    }
    // Nobody walks through it: how its things stand doesn't matter.
    const problems = checkHouse(house, { placement: false })
    for (const { severity, message } of problems.slice(0, TOLD)) reasons.add(plot.id, severity, message)
    if (problems.some(({ severity }) => severity === 'error')) return undefined
    const why = misfit(house, plot)
    if (why) reasons.add(plot.id, 'error', why)
    return why ? undefined : house
  }
}
