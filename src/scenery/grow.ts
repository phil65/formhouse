/** From the file to the place, as plain data. */
import { unshared } from '../house/problem.js'
import { isRecord } from '../house/shapes.js'
import type { Problem } from '../house/problem.js'
import type { House, P2 } from '../house/schema.js'
import { farFrom, onPlan } from './box.js'
import { placeOf, shapeOf, termsOf } from './check.js'
import { mm } from './dice.js'
import { FACHWERK } from './fachwerk/index.js'
import { STYLES } from './fields.js'
import { wallsOf } from './fit.js'
import { levelled } from './ground.js'
import type { Layout } from './layout.js'
import { type OptionsSchema, schemaOf, valuesOf } from './options.js'
import { factsOf } from './plots.js'
import type { Made, Work } from './program.js'
import { got, StyleError, type StyleProblem } from './reasons.js'
import type { Grown, GrownHouse, Plot, Scenery } from './schema.js'
import { USUAL } from './schema.js'
import { SHIPPED } from './styles/index.js'
import { treesOf } from './trees.js'

export interface GrowOptions extends Work {
  /** The text of a style that isn't one of `STYLES`, by its name in the scenery; nothing when there is none. */
  styleOf?: (name: string) => string | undefined | Promise<string | undefined>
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

function grownFrom(scenery: Scenery, layout: Layout, houses: GrownHouse[]): Grown {
  const { seed, paving, ways, plots, next } = layout
  return {
    seed,
    style: scenery.style,
    ground: levelled(layout),
    square: paving,
    ways,
    plots,
    ...(next && { next: next.id }),
    houses,
    trees: treesOf(layout, scenery.trees ?? USUAL.trees),
  }
}

/** What grows from a scenery. It rejects only when `signal` stops it or `styleOf` fails. */
export async function growScenery(given: unknown, options: GrowOptions = {}): Promise<Growth> {
  const value = unshared(given)
  const name = isRecord(value) && typeof value.style === 'string' ? value.style : ''
  const own = name && !STYLES.includes(name) ? await options.styleOf?.(name) : undefined
  const { problems, scenery } = shapeOf(value, own === undefined ? STYLES : [...STYLES, name])
  if (!scenery) return { problems, style: [] }
  const text = own ?? (await styleText(name))
  const plotsIn = (layout: Layout) =>
    layout.used.map((plot) => {
      const wish = scenery.plots?.[plot.id] as { seed: number } | undefined
      return { plot, facts: factsOf(plot, layout), seed: `${wish ? `own ${wish.seed}` : layout.seed}|${plot.id}` }
    })
  if (text === undefined) {
    const { layout, ...rest } = placeOf(scenery, FACHWERK)
    if (!layout) return { ...rest, style: [] }
    const set = valuesOf(FACHWERK.options, scenery.options)
    const houses = plotsIn(layout).map(({ plot, facts, seed }) => atFront(plot, FACHWERK.house(facts, seed, set)))
    return { grown: grownFrom(scenery, layout, houses), ...rest, style: [] }
  }
  try {
    // Only who has such a style loads the sandbox.
    const { Program } = await import('./program.js')
    const program = await Program.read(text, options)
    const { layout, ...rest } = placeOf(scenery, program)
    if (!layout) return { ...rest, style: [] }
    const plots = plotsIn(layout)
    const { made, problems: style } = await program.houses(plots, valuesOf(program.options, scenery.options))
    const houses = plots.map(({ plot }, i) => inPlot(plot, made[i]!))
    return { grown: grownFrom(scenery, layout, houses), ...rest, style }
  } catch (error) {
    if (error instanceof StyleError) return { problems, style: error.problems }
    throw error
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
