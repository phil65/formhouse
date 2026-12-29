/** From the file to the place, as plain data. */
import { lookIn, overlaid, rolled } from '../house/look.js'
import { type Fault, type Problem, problemsIn, unshared } from '../house/problem.js'
import type { FindProp } from '../house/props.js'
import type { House, Look, P2 } from '../house/schema.js'
import { isRecord } from '../house/shapes.js'
import { Kept } from '../kept.js'
import { reader, type ReadProp, type Text } from '../props/fill.js'
import { heard, mayHear, type OptionsSchema, type OptionValues, schemaOf, taken, valuesOf } from '../sandbox/options.js'
import { got } from '../sandbox/words.js'
import { type Steps, Turns } from '../steps.js'
import { farFrom, onPlan } from './box.js'
import { noStyle, placeOf, settingsOf, shapeOf, type Terms, termsOf } from './check.js'
import { mm } from './dice.js'
import { FACHWERK } from './fachwerk/index.js'
import { STYLES } from './fields.js'
import { type Standing, withChanges, withPieces } from './finish.js'
import { wallsOf } from './fit.js'
import { levelled } from './ground.js'
import { looksAt, seedAt } from './household.js'
import { type GroundKind, ICE, waterSurfaces } from './kinds.js'
import type { Layout } from './layout.js'
import { withOutside } from './outside/index.js'
import { factsOf } from './plots.js'
import type { Count, Made, Program, Work } from './program.js'
import { Reasons, StyleError, type StyleProblem } from './reasons.js'
import { type Land, landOf } from './said.js'
import type { Grown, GrownHouse, Plot, PlotChange, Scenery, Water, Waters } from './schema.js'
import { SHIPPED } from './styles/index.js'
import { treesOf } from './trees.js'

/** Milliseconds for all houses of a place, with their pieces. */
export const ALL = 15_000
/** And for what stands around them. */
const THINGS = 5_000

/**
 * What `growScenery` needs again for the next version of a place: the style as it was read, and the houses it made. The
 * same plot with the same seed and options then gets its house without running the style, in a place that is exactly the
 * same as without this. It holds what the latest place has and the one before it, as text: some 25 kB a house.
 */
export class SceneryMemory {
  /** How many houses styles have made so far, and how many were there already. */
  readonly count: Count = { made: 0, kept: 0 }
  readonly #programs = new Kept<Program>()
  /** The pieces of the latest place, for `growScenery`. */
  pieces: FindProp | undefined
  /** The same for what stands around the houses. */
  things: FindProp | undefined

  /** For `growScenery`. */
  round(): ReturnType<Kept<Program>['round']> {
    return this.#programs.round()
  }

  /** Forgets everything. */
  clear(): void {
    this.#programs.clear()
    this.pieces = undefined
    this.things = undefined
  }
}

export interface GrowOptions extends Work {
  /** The text of a style that isn't one of `STYLES`, by its name in the scenery; nothing when there is none. */
  styleOf?: (name: string) => string | undefined | Promise<string | undefined>
  /**
   * Reads the files of looks and of pieces that the houses name, by their names. Without it those are missing: what they
   * are for is left out, and `problems` or `style` says so.
   */
  read?: ReadProp
  /** For growing versions of the same place one after the other: houses that stay the same aren't made again. */
  memory?: SceneryMemory
}

export interface Growth {
  /** Always the same from the same scenery and the same style. Not there when one of them has errors. */
  grown?: Grown
  /** What is wrong with the scenery, as from `checkScenery`. */
  problems: Problem[]
  /** What is wrong with the style, or with houses it made: those got a plain one. `styleLines` says it in words. */
  style: StyleProblem[]
}

/** The text of a style that comes along, to read, copy and change it; none for `fachwerk`, which is built in. */
export const styleText = async (name: string): Promise<string | undefined> =>
  Object.hasOwn(SHIPPED, name) ? (await SHIPPED[name]!.text()).default : undefined

/**
 * What a style has to set, as one JSON Schema: of one that comes along by its name, of any other by its text. It grows
 * nothing; without a schema `problems` says why, for `styleLines` to put into words.
 */
export async function styleOptions(
  style: string,
  work: Work = {},
): Promise<{ schema?: OptionsSchema; problems: StyleProblem[] }> {
  const known = termsOf(style)
  if (known) return { schema: schemaOf(known.options), problems: [] }
  if (!/\n|export/.test(style)) {
    const message = `no style that comes along is called ${got(style)}: of any other give the text, not the name`
    return { problems: [{ severity: 'error', message, plots: [] }] }
  }
  try {
    const { Program } = await import('./program.js')
    return { schema: schemaOf((await Program.read(style, work)).options), problems: [] }
  } catch (error) {
    if (error instanceof StyleError) return { problems: error.problems }
    throw error
  }
}

/**
 * What a look sets in a style, by its options as `styleOptions` gives them: what a control shows where the scenery itself
 * says nothing. A list is rolled for each house, so all that may come of it is there, also the default where some of it doesn't fit. `look` is one, or the text of its file.
 */
export const lookOptions = ({ properties }: OptionsSchema, look: Look | string): NonNullable<Look['values']> =>
  mayHear(properties, (typeof look === 'string' ? lookIn(look).look : look).values ?? {})

/** The house of a style in the middle of the walls it has, with its front where the plot begins. */
function atFront(plot: Plot, house: House): GrownHouse {
  const { id, rotation, height, half } = plot
  const walls = wallsOf(house)
  const own: P2 = [mm((walls[2] - walls[0]) / 2), mm((walls[3] - walls[1]) / 2)]
  const at = onPlan(plot, [0, own[1] - half[1]]).map(mm) as P2
  return { id, at, rotation, half: own, height, house, walls }
}

/** One that lies in its plot as the program has put it there. */
function asItLies(plot: Plot, { house, plain }: Made): GrownHouse {
  const { id, rotation, height, half } = plot
  const walls = wallsOf(house)
  const own: P2 = [mm((walls[2] - walls[0]) / 2), mm((walls[3] - walls[1]) / 2)]
  const at = onPlan(plot, [walls[0] + own[0] - half[0], walls[1] + own[1] - half[1]]).map(mm) as P2
  return { id, at, rotation, half: own, height, house, walls, ...(plain && { plain }), inPlot: true }
}

/** The water of a layout as it is told: with what it is made of. */
function waterOf({ water }: Layout, kind: GroundKind, color: string | undefined): Waters | undefined {
  if (!water) return undefined
  const { water: surface, bed } = waterSurfaces(kind, color)
  const waters = water.waters.map((one): Water => {
    const isFrozen = kind === 'snow' && one.kind === 'lake'
    return { ...one, surface: isFrozen ? ICE : surface, ...(isFrozen && { frozen: true }) }
  })
  return { waters, bed, bridges: water.bridges, jetties: water.jetties }
}

function* grownFrom(
  scenery: Scenery,
  layout: Layout,
  { land, tint }: { land: Land; tint: string | undefined },
  houses: GrownHouse[],
): Steps<Grown> {
  const { seed, paving, ways, plots, next } = layout
  const water = waterOf(layout, land.kind, tint)
  const ground = yield* levelled(layout)
  return {
    seed,
    style: scenery.style,
    ground: { ...land, ...ground },
    ...(water && { water }),
    square: paving,
    ways,
    plots,
    ...(next && { next: next.id }),
    houses,
    trees: treesOf(layout, land.kind, scenery.trees),
  }
}

/** A style by its name in the scenery; without a program it is the one that is built in. */
export interface Maker extends Terms {
  style: string
  program?: Program
}

/** The one with this name, or nothing. `own`: its text, where somebody has that already. */
export async function makerFrom(
  style: string,
  own: string | undefined,
  options: GrowOptions,
  round: ReturnType<SceneryMemory['round']>,
): Promise<Maker | undefined> {
  if (style === 'fachwerk') return { style, ...FACHWERK }
  const text = own ?? (await styleText(style)) ?? (await options.styleOf?.(style))
  if (text === undefined) return undefined
  // Only who has such a style loads the sandbox.
  const { Program } = await import('./program.js')
  let program = round.get(text)
  if (!program) round.set(text, (program = await Program.read(text, options)))
  return {
    style,
    room: program.room,
    options: program.options,
    ground: program.ground,
    water: program.water,
    outside: program.outside,
    program,
  }
}

/** One plot, with all that decides about its house. */
type Unchanged = Omit<Standing, 'made' | 'changes'>
export interface Task extends Omit<Unchanged, 'house'> {
  maker: Maker
  set: OptionValues
}

/**
 * What grows from a scenery. It rejects only when `signal` stops it or `styleOf` fails. It never works for long at a time:
 * between two houses a page can draw and hear its user.
 */
export async function growScenery(given: unknown, options: GrowOptions = {}): Promise<Growth> {
  const value = unshared(given)
  const name = isRecord(value) && typeof value.style === 'string' ? value.style : ''
  const own = name && !STYLES.includes(name) ? await options.styleOf?.(name) : undefined
  const { problems, scenery } = shapeOf(value, own === undefined ? STYLES : [...STYLES, name])
  if (!scenery) return { problems, style: [] }
  const { memory = new SceneryMemory() } = options
  const turns = new Turns(options.signal)
  const round = memory.round()
  const since = performance.now()
  let grown: Grown | undefined

  const makerOf = async (style: string) => {
    const maker = await makerFrom(style, style === name ? own : undefined, options, round)
    await turns.next()
    return maker
  }

  try {
    const main = (await makerOf(name))!
    const found: Fault[] = []
    const textOf = reader({}, options.read)
    // The look may say what the place lies on, and which water it has.
    const looks = await looksAt(scenery, textOf, '', found)
    const { land, water, tint } = landOf(scenery, main, looks)
    const { layout, ...rest } = placeOf(scenery, main, water)
    // A look that can't be read may be the reason: it could have said that there is no water.
    if (!layout) return { problems: [...rest.problems, ...problemsIn(scenery, found, 'warning')], style: [] }
    const reasons = new Reasons()
    const tasks = await tasksOf(scenery, layout, { main, makerOf, textOf, looks, found })
    const work = { ...options, since, turns, count: memory.count, reasons }
    let all: Standing[] = []
    for (const one of await madeBy(tasks, work)) {
      all.push(await withChanges(one, { found, reasons, textOf, turns }))
      await turns.next()
    }
    const left = Math.max(0, since + (options.timeout ?? ALL) - performance.now())
    const pieces = await withPieces(all, found, reasons, {
      timeout: left,
      signal: options.signal,
      ...(memory.pieces && { before: { of: memory.pieces } }),
      textOf,
    })
    all = pieces.all
    const houses = all.map((one) => (one.inPlot ? asItLies(one.plot, one) : atFront(one.plot, one.house)))
    const bare = await turns.run(grownFrom(scenery, layout, { land, tint }, houses))
    const outside = await withOutside(bare, layout, scenery, {
      textOf,
      looks,
      found,
      turns,
      proposed: main.outside,
      // It has some time of its own: slow houses leave no village without lamps.
      timeout: THINGS,
      signal: options.signal,
      ...(memory.things && { before: { of: memory.things } }),
    })
    grown = outside.grown
    memory.pieces = pieces.of
    memory.things = outside.of
    return { grown, problems: [...rest.problems, ...problemsIn(scenery, found, 'warning')], style: reasons.list() }
  } catch (error) {
    if (error instanceof StyleError) return { problems, style: error.problems }
    throw error
  } finally {
    if (grown) round.done()
    else round.stop()
  }
}

/** Which style makes the house on each plot, with which seed and options. What is wrong with a change is left out. */
async function tasksOf(
  scenery: Scenery,
  layout: Layout,
  {
    main,
    makerOf,
    textOf,
    looks: outer,
    found,
  }: {
    main: Maker
    makerOf: (style: string) => Promise<Maker | undefined>
    textOf: (name: string) => Promise<Text>
    /** Of the whole place. */
    looks: Look[]
    found: Fault[]
  },
): Promise<Task[]> {
  const makers = new Map<string, Maker | string>([[main.style, main]])
  async function other(style: string): Promise<Maker | string> {
    const known = makers.get(style)
    if (known) return known
    let maker: Maker | string
    try {
      maker = (await makerOf(style)) ?? `there is no style "${style}"`
    } catch (error) {
      if (!(error instanceof StyleError)) throw error
      const [{ line, message }] = error.problems as [StyleProblem]
      maker = `the style "${style}" can't be used: ${line === undefined ? '' : `line ${line}: `}${message}`
    }
    makers.set(style, maker)
    return maker
  }
  const tasks: Task[] = []
  for (const plot of layout.used) {
    const { id } = plot
    const change = scenery.changes?.[id] as PlotChange | undefined
    const seed = seedAt(layout.seed, id, change)
    let maker = main
    if (change?.from !== undefined) {
      const wanted = await other(change.from)
      if (typeof wanted === 'string') found.push(noStyle(id, change, wanted, main.style))
      else maker = wanted
    }
    if (change) found.push(...settingsOf(id, change, maker.style, maker.options))
    const looks = change ? [...outer, ...(await looksAt(change, textOf, `changes "${id}": `, found))] : outer
    const { options } = maker
    const set = valuesOf(options, {
      ...heard(options, rolled(overlaid(looks), seed).values),
      // Those of the scenery are for its own style.
      ...(maker === main && scenery.options),
      ...taken(options, change?.options ?? {}),
    })
    tasks.push({ plot, facts: factsOf(plot, layout), seed, change, looks, maker, set })
  }
  return tasks
}

/** The house of each, style by style. */
export async function madeBy(tasks: Task[], work: Parameters<Program['houses']>[1]): Promise<Unchanged[]> {
  const made = new Map<Task, Unchanged>()
  const programs = new Map<Program, Task[]>()
  for (const task of tasks) {
    const { change, maker, facts, seed, set } = task
    if (change?.house) made.set(task, { ...task, house: change.house, ...(change.inPlot && { inPlot: true }) })
    else if (maker.program) programs.set(maker.program, [...(programs.get(maker.program) ?? []), task])
    else {
      made.set(task, { ...task, house: FACHWERK.house(facts, seed, set) })
      await work.turns.next()
    }
  }
  for (const [program, own] of programs) {
    const houses = await program.houses(own, work)
    for (const [i, task] of own.entries()) made.set(task, { ...task, ...houses[i]!, inPlot: true })
  }
  return tasks.map((task) => made.get(task)!)
}

/** The house on a plot, in coordinates of its own: a copy one may change. */
export function houseOf({ houses }: Grown, id: string): House | undefined {
  const found = houses.find((house) => house.id === id)
  return found && structuredClone(found.house)
}

/** The plot at a point of the plan, with or without a house: for a click. */
export const plotAt = ({ plots }: Grown, point: P2): Plot | undefined =>
  plots.find((plot) => farFrom(plot, point) < 0.6)
