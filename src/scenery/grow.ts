/** From the file to the place, as plain data. */
import { unshared } from '../house/problem.js'
import { isRecord } from '../house/shapes.js'
import type { Problem } from '../house/problem.js'
import type { House, P2 } from '../house/schema.js'
import { Kept } from '../kept.js'
import { type OptionsSchema, schemaOf, valuesOf } from '../sandbox/options.js'
import { got } from '../sandbox/words.js'
import { type Steps, Turns } from '../steps.js'
import { farFrom, onPlan } from './box.js'
import { placeOf, shapeOf, termsOf } from './check.js'
import { mm } from './dice.js'
import { FACHWERK } from './fachwerk/index.js'
import { STYLES } from './fields.js'
import { wallsOf } from './fit.js'
import { levelled } from './ground.js'
import type { Layout } from './layout.js'
import { factsOf } from './plots.js'
import type { Count, Made, Program, Work } from './program.js'
import { StyleError, type StyleProblem } from './reasons.js'
import type { Grown, GrownHouse, Plot, Scenery } from './schema.js'
import { USUAL } from './schema.js'
import { SHIPPED } from './styles/index.js'
import { treesOf } from './trees.js'

/**
 * What `growScenery` needs again for the next version of a place: the style as it was read, and the houses it made. The
 * same plot with the same seed and options then gets its house without running the style, in a place that is exactly the
 * same as without this. It holds what the latest place has and the one before it, as text: some 25 kB a house.
 */
export class SceneryMemory {
  /** How many houses styles have made so far, and how many were there already. */
  readonly count: Count = { made: 0, kept: 0 }
  readonly #programs = new Kept<Program>()

  /** For `growScenery`. */
  round(): ReturnType<Kept<Program>['round']> {
    return this.#programs.round()
  }

  /** Forgets everything. */
  clear(): void {
    this.#programs.clear()
  }
}

export interface GrowOptions extends Work {
  /** The text of a style that isn't one of `STYLES`, by its name in the scenery; nothing when there is none. */
  styleOf?: (name: string) => string | undefined | Promise<string | undefined>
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

/** The house of a style in the middle of the walls it has, with its front where the plot begins. */
function atFront(plot: Plot, house: House): GrownHouse {
  const { id, rotation, height, half } = plot
  const walls = wallsOf(house)
  const own: P2 = [mm((walls[2] - walls[0]) / 2), mm((walls[3] - walls[1]) / 2)]
  const at = onPlan(plot, [0, own[1] - half[1]]).map(mm) as P2
  return { id, at, rotation, half: own, height, house, walls }
}

/** One that lies in its plot as the program has put it there. */
function inPlot(plot: Plot, { house, plain }: Made): GrownHouse {
  const { id, rotation, height, half } = plot
  const walls = wallsOf(house)
  const own: P2 = [mm((walls[2] - walls[0]) / 2), mm((walls[3] - walls[1]) / 2)]
  const at = onPlan(plot, [walls[0] + own[0] - half[0], walls[1] + own[1] - half[1]]).map(mm) as P2
  return { id, at, rotation, half: own, height, house, walls, ...(plain && { plain }) }
}

function* grownFrom(scenery: Scenery, layout: Layout, houses: GrownHouse[]): Steps<Grown> {
  const { seed, paving, ways, plots, next } = layout
  const ground = yield* levelled(layout)
  return {
    seed,
    style: scenery.style,
    ground,
    square: paving,
    ways,
    plots,
    ...(next && { next: next.id }),
    houses,
    trees: treesOf(layout, scenery.trees ?? USUAL.trees),
  }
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
  const text = own ?? (await styleText(name))
  const turns = new Turns(options.signal)
  function* plotsIn(layout: Layout) {
    for (const plot of layout.used) {
      const wish = scenery!.plots?.[plot.id] as { seed: number } | undefined
      yield { plot, facts: factsOf(plot, layout), seed: `${wish ? `own ${wish.seed}` : layout.seed}|${plot.id}` }
    }
  }
  if (text === undefined) {
    const { layout, ...rest } = placeOf(scenery, FACHWERK)
    if (!layout) return { ...rest, style: [] }
    const set = valuesOf(FACHWERK.options, scenery.options)
    const houses: GrownHouse[] = []
    for (const { plot, facts, seed } of plotsIn(layout)) {
      houses.push(atFront(plot, FACHWERK.house(facts, seed, set)))
      await turns.next()
    }
    return { grown: await turns.run(grownFrom(scenery, layout, houses)), ...rest, style: [] }
  }
  const { memory = new SceneryMemory() } = options
  const round = memory.round()
  let grown: Grown | undefined
  try {
    // Only who has such a style loads the sandbox.
    const { Program } = await import('./program.js')
    const since = performance.now()
    let program = round.get(text)
    if (!program) round.set(text, (program = await Program.read(text, options)))
    await turns.next()
    const { layout, ...rest } = placeOf(scenery, program)
    if (!layout) return { ...rest, style: [] }
    const plots = [...plotsIn(layout)]
    const set = valuesOf(program.options, scenery.options)
    const { made, problems: style } = await program.houses(plots, set, {
      ...options,
      since,
      turns,
      count: memory.count,
    })
    const houses = plots.map(({ plot }, i) => inPlot(plot, made[i]!))
    grown = await turns.run(grownFrom(scenery, layout, houses))
    return { grown, ...rest, style }
  } catch (error) {
    if (error instanceof StyleError) return { problems, style: error.problems }
    throw error
  } finally {
    if (grown) round.done()
    else round.stop()
  }
}

/** The house on a plot, in coordinates of its own: a copy one may change. */
export function houseOf({ houses }: Grown, id: string): House | undefined {
  const found = houses.find((house) => house.id === id)
  return found && structuredClone(found.house)
}

/** The plot at a point of the plan, with or without a house: for a click. */
export const plotAt = ({ plots }: Grown, point: P2): Plot | undefined =>
  plots.find((plot) => farFrom(plot, point) < 0.6)
