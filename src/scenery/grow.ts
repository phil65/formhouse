/** From the file to the place, as plain data. */
import { heard, mayHear, type OptionValues, schemaOf, taken, valuesOf } from 'madmanscript/options'
import { listed, lookIn, overlaid, rolled, type Setting } from '../house/look.js'
import { type Fault, type Problem, problemsIn, unshared } from '../house/problem.js'
import type { FindProp } from '../house/props.js'
import type { House, Look, P2 } from '../house/schema.js'
import { isRecord } from '../house/shapes.js'
import { Kept } from '../kept.js'
import { reader, type ReadProp, type Text } from '../props/fill.js'
import type { OptionsSchema } from '../sandbox/options.js'
import { ours } from '../sandbox/ours.js'
import { got } from '../sandbox/words.js'
import type { Meta } from '../meta.js'
import { type Steps, Turns } from '../steps.js'
import { farFrom, onPlan } from './box.js'
import { manyFrom, noLandmark, noStyle, placeOf, settingsOf, shapeOf, type Terms, termsOf } from './check.js'
import { outskirtsOf } from './city/outskirts.js'
import { mm } from './dice.js'
import { lastOf, toldOf } from './districts.js'
import { FACHWERK } from './fachwerk/index.js'
import { STYLES } from './fields.js'
import { type Standing, withChanges, withPieces } from './finish.js'
import { wallsOf } from './fit.js'
import { farFromPolys, regionAt, isGraded } from './grades.js'
import { levelled } from './ground.js'
import { looksAt, seedAt } from './household.js'
import { type GroundKind, ICE, waterSurfaces } from './kinds.js'
import type { Layout } from './layout.js'
import { clearFootprintOf, clearOf, plotClearance } from './layouts/plots.js'
import type { Streets } from './layouts/types.js'
import { pavingOf } from './paving.js'
import { frontsOf, pathsOf } from './outside/streets.js'
import { withOutside } from './outside/index.js'
import { factsOf } from './plots.js'
import { ALL } from './limits.js'
import type { Count, Made, Program, Work } from './program.js'
import { Reasons, StyleError, type StyleProblem } from './reasons.js'
import { refusalsIn } from './refusal.js'
import { type Land, landOf } from './said.js'
import type { Grown, GrownHouse, Plot, Scenery, Water, Waters } from './schema.js'
import { STOCK } from './stock.js'
import { SHIPPED } from './styles/index.js'
import type { Room } from './style.js'
import { HOME, type Used, usesAt } from './uses.js'
import { foliageOf, treesOfFile } from './foliage.js'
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
  /** Ways, plots, water and ground alone, without houses, trees and all that stands around them: some milliseconds. */
  only?: 'layout'
}

export interface Growth {
  /** Always the same from the same scenery and the same style. Not there when one of them has errors. */
  grown?: Grown
  /** What is wrong with the scenery, as from `checkScenery`. */
  problems: Problem[]
  /** What is wrong with the style, or with houses it made: those got a plain one. `styleLines` says it in words. */
  style: StyleProblem[]
  /** With `only: 'layout'`: the plots that would get a house, in their order. */
  used?: string[]
}

/** The text of a style that comes along, to read, copy and change it; none for `fachwerk`, which is built in. */
export const styleText = async (name: string): Promise<string | undefined> =>
  Object.hasOwn(SHIPPED, name) ? ours((await SHIPPED[name]!.text()).default) : undefined

/**
 * What a style has to set, as one JSON Schema, and what it says about itself: of one that comes along by its name, of any other by its text. It grows
 * nothing; without a schema `problems` says why, for `styleLines` to put into words.
 */
export async function styleOptions(
  style: string,
  work: Work = {},
): Promise<{ schema?: OptionsSchema; meta?: Meta; problems: StyleProblem[] }> {
  const known = termsOf(style)
  if (known) {
    const { level: _, name: __, ...meta } = STOCK.find((one) => one.level === 'style' && one.name === style)!
    return { schema: schemaOf(known.options), meta, problems: [] }
  }
  if (!/\n|export/.test(style)) {
    const message = `no style that comes along is called ${got(style)}: of any other give the text, not the name`
    return { problems: [{ severity: 'error', message, plots: [] }] }
  }
  try {
    const { Program } = await import('./program.js')
    const { options, meta, aside } = await Program.read(style, work)
    return {
      schema: schemaOf(options),
      ...(meta && { meta }),
      problems: aside,
    }
  } catch (error) {
    if (error instanceof StyleError) return { problems: error.problems }
    throw error
  }
}

/**
 * What a look sets in a style, by its options as `styleOptions` gives them: what a control shows where the scenery itself
 * says nothing. A list is rolled for each house, so all that may come of it is there, also the default where some of it doesn't fit. `look` is one, or the text of its file.
 */
export const lookOptions = ({ properties }: OptionsSchema, look: Look | string): NonNullable<Look['values']> => {
  const { values = {} } = typeof look === 'string' ? lookIn(look).look : look
  // Of weights only what there is: how often doesn't matter to a control.
  return mayHear(
    properties,
    Object.fromEntries(
      Object.entries(values).map(([name, one]) => [
        name,
        Array.isArray(one) ? one : isRecord(one) ? listed<Setting>(one) : one,
      ]),
    ),
  )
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
function asItLies(plot: Plot, { house, plain, heard }: Made & Pick<Standing, 'heard'>): GrownHouse {
  const { id, rotation, height, half } = plot
  const walls = wallsOf(house)
  const own: P2 = [mm((walls[2] - walls[0]) / 2), mm((walls[3] - walls[1]) / 2)]
  const at = onPlan(plot, [walls[0] + own[0] - half[0], walls[1] + own[1] - half[1]]).map(mm) as P2
  const marks = {
    ...(plain && { plain }),
    inPlot: true as const,
    ...(heard && { heard }),
  }
  return { id, at, rotation, half: own, height, house, walls, ...marks }
}

/** The water of a layout as it is told: with what it is made of. */
function waterOf({ water }: Layout, kind: GroundKind, color: string | undefined): Waters | undefined {
  if (!water) return undefined
  const { water: surface, bed } = waterSurfaces(kind, color)
  const waters = water.waters.map((one): Water => {
    const isFrozen = kind === 'snow' && one.kind === 'lake'
    return {
      ...one,
      surface: isFrozen ? ICE : surface,
      ...(isFrozen && { frozen: true }),
    }
  })
  return { waters, bed, bridges: water.bridges, jetties: water.jetties }
}

/** Graded plots whose bounding rectangle touches a way or open place, so terrace and levelling follow the house footprint. */
function footprintsOf(
  scenery: Scenery,
  layout: Layout,
): { footprints: Record<string, P2[][]>; houses: Record<string, House> } | undefined {
  if (!layout.streets || !scenery.changes || !isGraded(layout.ways)) return undefined
  const channels = layout.water?.waters.filter((w) => w.kind === 'canal').map((c) => c.outline) ?? []
  const here: Streets = { ...layout.streets, sites: layout.sites ?? [], ways: layout.ways as Streets['ways'] }
  const isRectClear = clearOf(here, channels)
  const isFootprintClear = clearFootprintOf(here, channels)
  const footprints: Record<string, P2[][]> = {}
  const houses: Record<string, House> = {}
  let any = false
  for (const plot of layout.plots) {
    if (plot.site || plot.free) continue
    const change = scenery.changes[plot.id]
    const house = typeof change === 'object' && change.inPlot && change.house ? change.house : undefined
    const { footprint } = plotClearance(plot, house, { graded: true, isRectClear, isFootprintClear })
    if (footprint?.length && house) {
      footprints[plot.id] = footprint
      houses[plot.id] = house
      any = true
    }
  }
  return any ? { footprints, houses } : undefined
}

function* grownFrom(
  scenery: Scenery,
  layout: Layout,
  { land, tint }: { land: Land; tint: string | undefined },
  houses: GrownHouse[],
): Steps<Grown> {
  const { seed, paving, ways, plots, next, city } = layout
  const water = waterOf(layout, land.kind, tint)
  const { plots: _, ...streets } = layout.streets ?? { ways: [], open: [] }
  const foot = footprintsOf(scenery, layout)
  const footprints = foot?.footprints
  const ground = yield* levelled(footprints ? { ...layout, footprints } : layout)
  const said = treesOfFile(scenery.trees)
  const foliage = foliageOf(said)
  const bare: Grown = {
    seed,
    style: scenery.style,
    ...(scenery.climate && { climate: scenery.climate }),
    ground: { ...land, ...ground },
    ...(water && { water }),
    square: paving,
    ...(layout.streets && {
      layout: {
        ...streets,
        ...(layout.sites && { sites: layout.sites }),
        houses: layout.wanted,
      },
      fronts: frontsOf(layout, footprints, foot?.houses),
      paths: pathsOf(layout),
    }),
    ways,
    ...(layout.streets?.rails?.length ? { rails: layout.streets.rails } : {}),
    ...(city && { city }),
    plots,
    ...(footprints && { footprints }),
    ...(layout.free?.regions.length && { regions: layout.free.regions }),
    ...(next && { next: next.id }),
    houses,
    trees: [],
    ...(foliage && { foliage }),
  }
  yield
  if (ways.some((way) => way.walk !== undefined || way.surface !== undefined || way.kerb !== undefined)) {
    if (water?.jetties.length)
      water.jetties = water.jetties.filter(
        (deck) => scenery.outside !== 'none' && scenery.changes?.[deck.id] !== 'none',
      )
    bare.paving = pavingOf(bare)
    yield
  }
  const edge = outskirtsOf(layout, bare, scenery.city?.outskirts)
  if (!edge)
    return {
      ...bare,
      trees: treesOf(layout, land.kind, said, scenery.climate, bare.paving),
    }
  const { outskirts, raised, groves, isTaken } = edge
  const isPaved = (p: P2) => layout.isPaved(p) || isTaken(p)
  // Once more on hills: also for the houses beyond the last ways.
  const raise = raised.length
    ? yield* levelled({ ...layout, ...(footprints && { footprints }), plots: [...plots, ...raised] })
    : ground
  return {
    ...bare,
    ground: { ...land, ...raise },
    city: { ...city!, outskirts },
    trees: treesOf({ ...layout, isPaved, groves: [...layout.groves, ...groves] }, land.kind, said, scenery.climate),
  }
}

/** A style by its name in the scenery; without a program it is the one that is built in. */
export interface Maker extends Terms {
  style: string
  program?: Program
}

/** The name of a file that makes one house with the functions of an agent, not one for each plot. */
export const isHouseProgram = (name: string): boolean => name.endsWith('.house.ts')
const ONE_HOUSE = 'it is the program of one house: a place takes styles, and that house by `house` in its changes'

/** The one with this name, or nothing. `own`: its text, where somebody has that already. */
export async function makerFrom(
  style: string,
  own: string | undefined,
  options: GrowOptions,
  round: ReturnType<SceneryMemory['round']>,
): Promise<Maker | undefined> {
  if (style === 'fachwerk') return { style, ...FACHWERK }
  if (isHouseProgram(style)) throw new StyleError([{ severity: 'error', message: ONE_HOUSE, plots: [] }])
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
    hears: program.hears,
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
  // Before anything is waited for: who began first is older, however long its style takes to come.
  const { memory = new SceneryMemory() } = options
  const round = memory.round()
  const own = name && !STYLES.includes(name) ? await options.styleOf?.(name) : undefined
  const { problems, scenery } = shapeOf(value, own === undefined ? STYLES : [...STYLES, name])
  if (!scenery) return { problems, style: [] }
  const turns = new Turns(options.signal)
  const { timeout = ALL } = options
  const since = performance.now()
  let grown: Grown | undefined

  const makerOf = async (style: string) => {
    // For a plan the shipped style's table already says how much room and what ground it needs.
    const terms = options.only === 'layout' ? termsOf(style) : undefined
    const maker = terms ? { style, ...terms } : await makerFrom(style, style === name ? own : undefined, options, round)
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
    const other = othersOf(main, makerOf)
    const rooms = new Map<string, Room>()
    for (const style of new Set(manyFrom(scenery))) {
      const maker = await other(style)
      if (typeof maker === 'object') rooms.set(style, maker.room)
    }
    if (scenery.landmark !== undefined) {
      const maker = await other(scenery.landmark)
      if (typeof maker === 'string') {
        found.push(noLandmark(scenery, maker))
        // A copy of our own: the site stays a park.
        delete scenery.landmark
      } else rooms.set(scenery.landmark, maker.room)
    }
    const { layout, ...rest } = placeOf(scenery, main, water, {
      roomOf: (style) => rooms.get(style),
    })
    // A look that can't be read may be the reason: it could have said that there is no water.
    if (!layout)
      return {
        problems: [...rest.problems, ...problemsIn(scenery, found, 'warning')],
        style: [],
      }
    if (options.only === 'layout') {
      const plain = await turns.run(grownFrom({ ...scenery, trees: 0 }, layout, { land, tint }, []))
      const all = [...rest.problems, ...problemsIn(scenery, found, 'warning')]
      return {
        grown: plain,
        problems: all,
        style: [],
        used: layout.used.map(({ id }) => id),
      }
    }
    const reasons = new Reasons()
    const tasks = await tasksOf(scenery, layout, {
      main,
      other,
      textOf,
      looks,
      found,
    })
    const work = { ...options, since, turns, count: memory.count, reasons }
    let all: Standing[] = []
    const made = await madeBy(tasks, work)
    found.push(...refusalsIn(scenery, made))
    for (const one of made) {
      all.push(await withChanges(one, { found, reasons, textOf, turns }, layout.free?.prepared.get(one.plot.id)))
      await turns.next()
    }
    const left = Math.max(0, since + timeout - performance.now())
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
      timeout: timeout / 3,
      signal: options.signal,
      ...(memory.things && { before: { of: memory.things } }),
    })
    grown = outside.grown
    if (round.isLatest()) {
      memory.pieces = pieces.of
      memory.things = outside.of
    }
    return {
      grown,
      problems: [...rest.problems, ...problemsIn(scenery, found, 'warning')],
      style: reasons.list(),
    }
  } catch (error) {
    if (error instanceof StyleError) return { problems, style: error.problems }
    throw error
  } finally {
    if (grown) round.done()
    else round.stop()
  }
}

/** A style by its name, or why there is none: each is read once. */
type Other = (style: string) => Promise<Maker | string>

function othersOf(main: Maker, makerOf: (style: string) => Promise<Maker | undefined>): Other {
  const makers = new Map<string, Maker | string>([[main.style, main]])
  return async (style) => {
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
}

/** Which style makes the house on each plot, with which seed and options. What is wrong with a change is left out. */
async function tasksOf(
  scenery: Scenery,
  layout: Layout,
  {
    main,
    other,
    textOf,
    looks: outer,
    found,
  }: {
    main: Maker
    other: Other
    textOf: (name: string) => Promise<Text>
    /** Of the whole place. */
    looks: Look[]
    found: Fault[]
  },
): Promise<Task[]> {
  const tasks: Task[] = []
  // What is wrong with a way or a block is told once, and not for each house there.
  const known = new Set<string>()
  const tell = (key: string, faults: Fault[]) => {
    if (!known.has(key)) found.push(...faults)
    known.add(key)
  }
  for (const plot of layout.used) {
    const { id } = plot
    const told = toldOf(scenery, plot)
    const seed = seedAt(layout.seed, id, { seed: lastOf(told, 'seed') })
    let maker = main
    // Those of the scenery are for its own style, and those of a way for the one it has there.
    let set: Scenery['options'] = scenery.options
    const looks = [...outer]
    for (const { id: from, change } of told) {
      const wanted = change.from === undefined ? maker : await other(change.from)
      if (typeof wanted === 'string') tell(`${from} from`, [noStyle(from, change, wanted, maker.style, from !== id)])
      else if (wanted !== maker) [maker, set] = [wanted, wanted === main ? scenery.options : {}]
      // Those of a district are for its own style: without that they say nothing.
      const { options: own = {} } = typeof wanted === 'string' && from !== id ? {} : change
      if (Object.keys(own).length)
        tell(`${from} options ${maker.style}`, settingsOf(from, change, maker.style, maker.options))
      const wrong: Fault[] = []
      looks.push(...(await looksAt(change, textOf, `changes "${from}": `, wrong)))
      tell(`${from} look`, wrong)
      set = { ...set, ...taken(maker.options, own) }
    }
    const { options } = maker
    const values = valuesOf(options, {
      ...heard(options, rolled(overlaid(looks), seed).values),
      ...set,
    })
    const change = told.find((one) => one.id === id)?.change
    const wishes = lastOf(told, 'wishes')
    const facts = factsOf(plot, layout)
    const own = lastOf(told, 'use')
    const hears = maker.hears?.includes('use') ?? false
    if (own !== undefined && !hears) {
      const { id: from, change } = told.findLast(({ change }) => change.use !== undefined)!
      const message = `changes "${from}": use: the style "${maker.style}" has no fronts for that: all its houses are homes`
      tell(`${from} use ${maker.style}`, [{ message, item: change, key: 'use' }])
    }
    const said = own ?? (scenery.uses && !plot.site && usesAt(scenery.uses, facts, layout.seed))
    tasks.push({
      plot,
      facts: { ...facts, ...(hears && said && { use: usedOf(said) }) },
      seed,
      change,
      looks,
      maker,
      set: values,
      ...(wishes && { wishes }),
    })
  }
  if (scenery.uses && tasks.length && !tasks.some(({ maker }) => maker.hears?.includes('use'))) {
    const message = `uses: the style "${main.style}" has no fronts for that: all its houses are homes`
    found.push({ message, item: scenery, key: 'uses' })
  }
  return tasks
}

/** As a style hears it: an empty list where all of them are homes. */
export function usedOf(said: Used | readonly Used[]): Used[] {
  const all = [said].flat() as Used[]
  return all.every((one) => one === HOME) ? [] : all
}

/** The house of each, style by style. */
export async function madeBy(tasks: Task[], work: Parameters<Program['houses']>[1]): Promise<Unchanged[]> {
  const made = new Map<Task, Unchanged>()
  const programs = new Map<Program, Task[]>()
  for (const task of tasks) {
    const { change, maker, facts, seed, set } = task
    if (change?.house)
      made.set(task, {
        ...task,
        house: change.house,
        ...(change.inPlot && { inPlot: true }),
      })
    else if (maker.program) programs.set(maker.program, [...(programs.get(maker.program) ?? []), task])
    else {
      made.set(task, { ...task, house: FACHWERK.house(facts, seed, set) })
      await work.turns.next()
    }
  }
  for (const [program, own] of programs) {
    const asked = own.map(({ facts, seed, set, wishes }) => ({
      facts,
      seed,
      set,
      wishes,
    }))
    const houses = await program.houses(asked, work)
    const heard = program.hears.includes('wishes') && { heard: true as const }
    for (const [i, task] of own.entries()) made.set(task, { ...task, ...houses[i]!, inPlot: true, ...heard })
  }
  return tasks.map((task) => made.get(task)!)
}

/** The house on a plot, in coordinates of its own: a copy one may change. */
export function houseOf({ houses }: Grown, id: string): House | undefined {
  const found = houses.find((house) => house.id === id)
  return found && structuredClone(found.house)
}

/** The plot at a point of the plan, with or without a house: for a click. */
export function plotAt({ plots, regions }: Grown, point: P2): Plot | undefined {
  if (!regions) return plots.find((plot) => !plot.free && farFrom(plot, point) < 0.6)
  const inside = regionAt(regions, point)
  if (inside) return plots.find((p) => p.id === inside.id)
  let best: Plot | undefined
  let limit = 0.6
  for (const plot of plots) {
    const distance = plot.free
      ? farFromPolys(regions.find((r) => r.id === plot.id)?.pieces ?? [], point, limit)
      : farFrom(plot, point)
    if (distance < limit) {
      best = plot
      limit = distance
    }
  }
  return best
}
