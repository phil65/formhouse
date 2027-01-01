/** One house from a few lines that name a style: `{ from: 'timber', seed: 7 }`. The same as on a plot of a village, by itself. */
import { heard, optionFaults, schemaOf as optionsSchemaOf, valuesOf } from 'madmanscript/options'
import { checkHouse } from '../house/check.js'
import { closest } from '../house/find.js'
import { overlaid, rolled } from '../house/look.js'
import { frontDoor } from '../house/names.js'
import { findWay, shutRooms } from '../house/route.js'
import { type Fault, type Problem, problemsIn, unshared } from '../house/problem.js'
import type { House, Rect } from '../house/schema.js'
import { isRecord, SHAPES } from '../house/shapes.js'
import { mixed } from '../house/validate.js'
import { reader, type Text } from '../props/fill.js'
import type { Meta } from '../meta.js'
import type { Options, OptionsSchema } from '../sandbox/options.js'
import { Turns } from '../steps.js'
import { fieldFaults, settingFaults, styleIn, termsOf } from './check.js'
import { HOUSE, PLOT, STYLES, WISHES } from './fields.js'
import { cm } from './dice.js'
import { type Standing, withChanges, withPieces } from './finish.js'
import { type GrowOptions, isHouseProgram, madeBy, makerFrom, SceneryMemory, type Task, usedOf } from './grow.js'
import { ALONE, looksAt, seedAt } from './household.js'
import { furnished } from './insides/grow.js'
import { hasInside, withInside } from './insides/index.js'
import { unmet } from './insides/wishes.js'
import { ALL } from './limits.js'
import { refusalFault } from './refusal.js'
import { Reasons, StyleError, type StyleProblem } from './reasons.js'
import { type Plot, type StyledHouse, USUAL } from './schema.js'
import { ROOM, type StylePlot, type StyleRoom } from './style.js'

export interface HouseGrowth {
  /** Always the same from the same lines and the same style: plain data, as if somebody had written it. Not there when the lines or the style have errors. */
  house?: House
  /**
   * Everything that is wrong, with its place in the lines: what the style and its programs did is at `from`. With a house
   * these are remarks, such as a wish it has no place for; an error beside one says why it is a plain house.
   */
  problems: Problem[]
  /** What of it the style or its program did, as `growScenery` tells it: with its line in the style's own text. */
  style: StyleProblem[]
  /** It stands in for one of the style that can't be shown. */
  plain?: true
}

/** Whether a house file names a style instead of having floors and walls, right or wrong. */
export const isStyledHouse = (value: unknown): value is StyledHouse =>
  isRecord(value) && value.from !== undefined && value.floors === undefined

/** What makes the house, as it is called in a sentence. */
const called = (from: string) => `the ${isHouseProgram(from) ? 'program' : 'style'} "${from}"`

/** Everything that can be said without knowing the style. */
function shapeFaults(value: unknown, styles: readonly string[]): Fault[] {
  if (!isRecord(value))
    return [{ message: 'a house from a style has fields: from, seed, options, and more', item: value }]
  const both = Object.keys(SHAPES.house).find((key) => value[key] !== undefined && !Object.hasOwn(HOUSE.fields, key))
  if (both) return [{ message: mixed(both), item: value, key: both }]
  const { options, plot, wishes, from } = value
  const must = styleIn(styles)
  const [like] = typeof from === 'string' ? closest(from, [...styles], 1) : []
  const faults = fieldFaults('', value, {
    ...HOUSE,
    fields: { ...HOUSE.fields, from: { ...HOUSE.fields.from!, must } },
  })
  return [
    ...faults.map((one) =>
      one.key === 'from' && like ? { ...one, message: `${one.message}; did you mean "${like}"?` } : one,
    ),
    ...(isRecord(options) ? settingFaults(options, value) : []),
    ...(isRecord(plot) ? fieldFaults('plot', plot, PLOT) : []),
    ...(isRecord(wishes) ? fieldFaults('wishes', wishes, WISHES) : []),
  ]
}

const settingsFaults = ({ from, options: set = {} }: StyledHouse, options: Options): Fault[] =>
  optionFaults(options, set).map(({ key, message }) => ({
    message: `options: ${called(from)} ${message}`,
    item: set,
    key,
  }))

const idleFaults = (file: StyledHouse): Fault[] =>
  file.inside === false && file.wishes
    ? [
        {
          message: 'wishes are for the rooms inside, and inside is false: leave out one of them',
          item: file,
          key: 'wishes',
        },
      ]
    : []

/**
 * What is wrong with a house that names a style: its errors, or the warnings of one without any, as `checkScenery` has them.
 * `styles`: the names of those the host has besides ours, whose options only `growHouse` hears of.
 */
export function checkStyledHouse(given: unknown, { styles = [] }: { styles?: readonly string[] } = {}): Problem[] {
  const value = unshared(given)
  const faults = shapeFaults(value, [...STYLES, ...styles])
  if (faults.length) return problemsIn(value, faults, 'error')
  const file = value as StyledHouse
  const terms = termsOf(file.from)
  const wrong = terms ? settingsFaults(file, terms.options) : []
  const isIdle = !terms?.hears?.includes('wishes')
  return wrong.length ? problemsIn(file, wrong, 'error') : problemsIn(file, isIdle ? idleFaults(file) : [], 'warning')
}

/** What only a style hears: the program of a house has options for all that. */
const unheard = (file: StyledHouse): Fault[] =>
  (['wishes', 'plot', 'use'] as const).flatMap((key) =>
    file[key] === undefined
      ? []
      : [{ message: `${key}: ${called(file.from)} doesn't hear it: give it an option for that`, item: file, key }],
  )

/** What a house hears that stands by itself: a street before it, and nothing else near. */
function factsOf({ plot = {} }: StyledHouse, room: StyleRoom): StylePlot {
  const { wide = room.wide[1], deep = room.deep } = plot
  return {
    id: ALONE,
    at: 'way',
    number: 1,
    wide,
    deep,
    edges: { front: 'street', right: 'open', back: 'open', left: 'open' },
    free: { left: 20, right: 20, back: 20 },
    slope: { front: 0, right: 0, back: 0, left: 0 },
    central: 1,
    alone: true,
  }
}

/** Only who has such a file loads the sandbox and what it builds with. */
const programOf = async (text: string, work: Parameters<GrowProgram['read']>[1]) =>
  (await import('./house-program.js')).HouseProgram.read(text, work)
type GrowProgram = typeof import('./house-program.js').HouseProgram

/**
 * What the program of a house (`*.house.ts`) has to set, as one JSON Schema, and what it says about itself, as `styleOptions` does for a
 * style. It builds nothing; without a schema `problems` says why.
 */
export async function houseProgramOptions(
  text: string,
  work: { timeout?: number; signal?: GrowOptions['signal'] } = {},
): Promise<{ schema?: OptionsSchema; meta?: Meta; problems: StyleProblem[] }> {
  try {
    const { options, meta, aside } = await programOf(text, work)
    return { schema: optionsSchemaOf(options), ...(meta && { meta }), problems: aside }
  } catch (error) {
    if (error instanceof StyleError) return { problems: error.problems }
    throw error
  }
}

/** What is wrong with a style or with what it made, at the name of it. */
function styleFaults(file: StyledHouse, problems: readonly StyleProblem[], why: string) {
  const at = (line: number | undefined) => `${called(file.from)}${line === undefined ? '' : `, line ${line}`}`
  return problems.map(({ severity, message, line }) => ({
    severity,
    fault: {
      message:
        severity === 'error'
          ? `${at(line)}${why}: ${message}`
          : `${line === undefined ? '' : `${at(line)}: `}${message}`,
      item: file,
      key: 'from',
    } satisfies Fault,
  }))
}

/**
 * A whole house from the few lines that name a style, with rooms, stairs, doors and furniture unless `inside` is false.
 * `styleOf` gives the text of a style file, or of a program of one house (`*.house.ts`), `read` that of looks, pieces and rooms, as for `growScenery`. What comes of it is a
 * house like any other: written in the place of the lines it stays as it is. It rejects only when `signal` stops it or `styleOf` fails.
 */
export async function growHouse(given: unknown, options: GrowOptions = {}): Promise<HouseGrowth> {
  const value = unshared(given)
  const name = isRecord(value) && typeof value.from === 'string' ? value.from : ''
  const isOurs = STYLES.includes(name)
  const isMixed = !isStyledHouse(value)
  const { memory = new SceneryMemory(), signal, timeout = ALL } = options
  // Before anything is waited for, as in `growScenery`.
  const round = memory.round()
  const own = name && !isOurs && !isMixed ? await options.styleOf?.(name) : undefined
  const wrong = shapeFaults(value, own === undefined ? STYLES : [...STYLES, name])
  if (wrong.length) return { problems: problemsIn(value, wrong, 'error'), style: [] }
  const file = value as StyledHouse
  let isDone = false
  try {
    const since = performance.now()
    const turns = new Turns(signal)
    const program = isHouseProgram(name) && own !== undefined ? await programOf(own, { timeout, signal }) : undefined
    const maker = program
      ? { style: name, room: ROOM, options: program.options }
      : (await makerFrom(name, own, options, round))!
    const unfit = settingsFaults(file, maker.options)
    if (unfit.length) return { problems: problemsIn(file, unfit, 'error'), style: [] }

    const hears = maker.hears?.includes('wishes') ?? false
    const found: Fault[] = program ? unheard(file) : hears ? [] : idleFaults(file)
    const reasons = new Reasons()
    const textOf = reader({}, options.read)
    const looks = await looksAt(file, textOf, '', found)
    const seed = seedAt(file.seed ?? USUAL.seed, ALONE, undefined)
    const look = rolled(overlaid(looks), seed)
    const set = valuesOf(maker.options, {
      ...heard(maker.options, look.values),
      ...file.options,
    })
    const hearsUse = maker.hears?.includes('use') ?? false
    if (file.use !== undefined && !hearsUse && !program) {
      const message = `use: the style "${name}" has no fronts for that: all its houses are homes`
      found.push({ message, item: file, key: 'use' })
    }
    const facts: StylePlot = {
      ...factsOf(file, maker.room),
      ...(file.use !== undefined && hearsUse && { use: usedOf(file.use) }),
    }
    const plot: Plot = { id: ALONE, at: [0, 0], rotation: 0, half: [facts.wide / 2, facts.deep / 2], height: 0 }
    // On a plot of a village these lines would be a change to it.
    const task: Task = {
      plot,
      facts,
      seed,
      change: file,
      looks,
      maker,
      set,
      ...(file.wishes && { wishes: file.wishes }),
    }
    const work = { timeout: since + timeout - performance.now(), signal }
    const built =
      program && (await program.build({ seed, set, name, read: options.read, ...(looks.length && { look }) }, work))
    const [made] = built
      ? [{ ...task, house: built }]
      : await madeBy([task], { ...options, since, turns, count: memory.count, reasons })
    if (made!.refused) {
      isDone = true
      return { problems: problemsIn(file, [refusalFault(file, made!.refused)], 'error'), style: [] }
    }
    const changed = await withChanges(named(made!), { found, reasons, textOf, turns })
    const pieces = await withPieces([changed], found, reasons, {
      timeout: Math.max(0, since + timeout - performance.now()),
      signal,
      ...(memory.pieces && { before: { of: memory.pieces } }),
      textOf,
    })
    // What a program has built lies where it lies, and has the rooms it has.
    const outer = built ? pieces.all[0]! : onPlot(pieces.all[0]!)
    const house =
      file.inside === false
        ? outer.house
        : await inside(outer, file, { found, reasons, textOf, turns, options, isWhole: !!built })
    if (file.inside !== false) found.push(...shutFaults(house, file))
    // Of a style nobody asks how its things stand; whoever wrote the program put them there.
    if (built)
      for (const { severity, message } of checkHouse(house)) {
        // What furnishes it may have an id that the program has taken
        if (severity === 'error') throw new StyleError([{ severity, message, plots: [] }])
        reasons.add(ALONE, severity, message)
      }
    signal?.throwIfAborted()
    isDone = true
    if (round.isLatest()) memory.pieces = pieces.of
    const { wide, deep } = maker.room
    const usual = file.plot ? ` (its plots are ${wide[0]} to ${wide[1]} m wide and ${deep} m deep)` : ''
    const style = reasons.list()
    const said = styleFaults(file, style, ` has no house here, a plain one stands in for it${usual}`)
    const of = (kind: Problem['severity']) => said.flatMap(({ severity, fault }) => (severity === kind ? [fault] : []))
    return {
      house,
      problems: [
        ...problemsIn(file, of('error'), 'error'),
        ...problemsIn(file, [...found, ...of('warning')], 'warning'),
      ],
      style,
      ...(outer.plain && { plain: true }),
    }
  } catch (error) {
    if (!(error instanceof StyleError)) throw error
    const said = styleFaults(file, error.problems, isHouseProgram(name) ? '' : " can't be used")
    return { problems: problemsIn(file, said.map(({ fault }) => fault), 'error'), style: error.problems } // prettier-ignore
  } finally {
    if (isDone) round.done()
    else round.stop()
  }
}

/** A room nobody gets into from the front door: something stands before its own, or there is none. What is outside is the style's. */
function shutFaults(house: House, file: StyledHouse): Fault[] {
  const start = frontDoor(house)
  if (!start) return []
  return shutRooms(house, start).map(({ id }) => {
    const way = findWay(house, start, id)
    return { message: `nobody gets into "${id}"${'why' in way ? `: ${way.why}` : ''}`, item: file, key: 'from' }
  })
}

/** A house that lies nowhere on its plot gets all of it as its garden, most of that at the back. */
function onPlot<T extends Standing>(one: T): T {
  if (one.inPlot) return one
  const { scene } = one.house
  const { wide, deep } = one.facts
  const [w, s, e, n] = scene.plot
  const from = (w + e - wide) / 2
  const plot = [Math.min(w, from), s, Math.max(e, from + wide), Math.max(n, s + deep)].map(cm) as Rect
  return { ...one, house: { ...one.house, scene: { ...scene, plot } } }
}

/** Many styles call a house by its plot, which says nothing here. */
function named<T extends { house: House }>(one: T): T {
  const { name } = one.house
  return name.endsWith(` ${ALONE}`) ? { ...one, house: { ...one.house, name: name.slice(0, -ALONE.length - 1) } } : one
}

async function inside(
  { house: outer, seed, looks, heard: isHeard }: Standing,
  { wishes = {}, changes = {} }: StyledHouse,
  {
    found,
    reasons,
    textOf,
    turns,
    options: { timeout = ALL, signal },
    isWhole,
  }: {
    found: Fault[]
    reasons: Reasons
    textOf: (name: string) => Promise<Text>
    turns: Turns
    options: GrowOptions
    isWhole: boolean
  },
): Promise<House> {
  const whole = isWhole ? outer : await turns.run(withInside(outer, seed, wishes))
  const more = 'a larger plot, another seed or other options of the style'
  const left = isHeard || isWhole ? [] : unmet(whole, wishes, hasInside(outer), more)
  for (const { key, message } of left) found.push({ message: `wishes: ${message}`, item: wishes, key })
  const household = { id: ALONE, seed, looks: looks.filter((one) => typeof one !== 'string'), changes, found, reasons }
  return furnished(whole, outer, household, { textOf, timeout, signal })
}
