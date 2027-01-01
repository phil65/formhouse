/** What comes over the houses of a place once they are made: changes by hand, and the pieces they name. */
import { changedHouse } from '../house/changes.js'
import { checkHouse } from '../house/check.js'
import { lookFaults, looksNamed, wrongInLook } from '../house/files.js'
import { entries } from '../house/find.js'
import { type LookField, lookIn, looksOf } from '../house/look.js'
import type { Fault } from '../house/problem.js'
import { type FindProp, type NamedProp, propFaults } from '../house/props.js'
import type { Changes, House, HouseObject } from '../house/schema.js'
import type { Turns } from '../steps.js'
import { type Around, aroundIn, type PropsOptions, runProps, type Text } from '../props/fill.js'
import { inChanges } from './household.js'
import { forOthers, isWithin } from './insides/changes.js'
import { withInside } from './insides/index.js'
import { misfit, wallless } from './fit.js'
import type { Prepared } from './layouts/free.js'
import { plainHouse } from './plain.js'
import type { Reasons } from './reasons.js'
import type { Refused } from './refusal.js'
import type { Plot, PlotChange, Wishes } from './schema.js'
import type { StylePlot } from './style.js'

export interface Standing {
  plot: Plot
  facts: StylePlot
  seed: string
  change: PlotChange | undefined
  /** Of the place and the plot. */
  looks: LookField[]
  house: House
  /** Of its way or its block, where it has none of its own. */
  wishes?: Wishes
  /** As it was before somebody changed what is in it. */
  made: House
  /** Those that count, by the ids of things in it. */
  changes: Changes
  plain?: true
  /** The style has none for what somebody wants there. */
  refused?: Refused
  /** The style has heard what is wished for its rooms. */
  heard?: true
  /** The house's own coordinates are those of the plot. */
  inPlot?: true
}

/** Why the house can't stand there. */
const wrongWith = (
  { facts, inPlot, plot }: Pick<Standing, 'facts' | 'inPlot' | 'plot'>,
  house: House,
): string | undefined =>
  checkHouse(house, { placement: false }).find(({ severity }) => severity === 'error')?.message ??
  (inPlot && !plot.free ? misfit(house, facts) : wallless(house))

/** The house with what somebody has changed about it; what can't be done or does nothing is told. */
export async function withChanges(
  one: Omit<Standing, 'made' | 'changes'>,
  {
    found,
    reasons,
    textOf,
    turns,
  }: { found: Fault[]; reasons: Reasons; textOf: (name: string) => Promise<Text>; turns: Turns },
  prepared?: Prepared,
): Promise<Standing> {
  const { change = {}, plot } = one
  const { name } = change
  const changes = prepared?.later ?? change.changes ?? {}
  const original = prepared?.house ?? one.house
  const made = name === undefined ? original : { ...original, name }
  const texts = new Map<string, Text>()
  for (const file of looksNamed(made)) texts.set(file, await textOf(file))
  for (const { message } of lookFaults(made, (file) => texts.get(file)!))
    if (change.house) found.push({ message: `changes "${plot.id}": its house: ${message}`, item: change, key: 'house' })
    else reasons.add(plot.id, 'warning', message)
  const ids = Object.keys(changes)
  if (!ids.length) return { ...one, house: made, made, changes }

  const say = (path: string[], message: string) =>
    void found.push({
      message: inChanges(plot.id, `"${path.join('.')}": ${message}`),
      item: change.changes,
      key: path[0]!,
    })
  const written = structuredClone(made)
  const items = new Map(entries(written).map(({ id, item }) => [id, item as { look?: LookField }]))
  const laid: Changes = { ...changes }
  for (const [id, own] of Object.entries(changes)) {
    const item = items.get(id)
    if (!item || own === 'none' || !own.look) continue
    const [below, above] = [item.look, own.look]
    if (typeof above === 'string') for (const message of wrongInLook(above, await textOf(above))) say([id], message)
    // Laid over each other they have to be read.
    if (below === undefined || (typeof below === 'object' && typeof above === 'object')) continue
    const read = async (look: LookField) =>
      typeof look === 'string' ? lookIn((await textOf(look)).text ?? '{}').look : look
    item.look = await read(below)
    laid[id] = { ...own, look: await read(above) }
  }
  const start = forOthers(written, laid)
  const isWrong = (next: House) => wrongWith(one, next)
  // Those for the inside wait until somebody goes in; without any nobody has to know what is there.
  const others = ids.filter((id) => !items.has(id))
  if (others.length) {
    const known = Object.fromEntries(Object.entries(laid).filter(([id]) => items.has(id)))
    const whole = await turns.run(
      withInside(changedHouse(start, known, isWrong).house, one.seed, one.wishes ?? change.wishes),
    )
    for (const id of others) if (isWithin(whole, id, changes)) delete laid[id]
  }
  const { house, faults } = changedHouse(start, laid, isWrong)
  for (const { change: path, message } of faults) say(path, message)
  return { ...one, house, made, changes }
}

/** The piece as it was made in the place of one that can't be, once it is changed. */
function putBack(one: Standing, ids: string[], found: Fault[]): Standing {
  const { made, changes, plot, change } = one
  const own = new Map(made.objects.map((object) => [object.id, object]))
  const objects = one.house.objects.map((object) => (ids.includes(object.id) ? own.get(object.id)! : object))
  const house = { ...one.house, objects }
  // What else has changed may leave no place for it.
  const why = wrongWith(one, house)
  if (why) {
    const message = inChanges(plot.id, `the house is as it was made, without any of them: ${why}`)
    found.push({ message, item: change!, key: 'changes' })
    return { ...one, house: made, changes: {} }
  }
  return { ...one, house, changes: Object.fromEntries(Object.entries(changes).filter(([id]) => !ids.includes(id))) }
}

/**
 * Puts the parts of the pieces the houses name in the place of the names: what has grown is plain data. One that can't be
 * made is left out; when that is so because somebody has changed it, it is there as it was.
 */
export async function withPieces(
  all: readonly Standing[],
  found: Fault[],
  reasons: Reasons,
  options: PropsOptions & { textOf: (name: string) => Promise<Text>; timeout: number },
): Promise<{ all: Standing[]; of?: FindProp }> {
  const since = performance.now()
  const around = new Map<NamedProp, Around>()
  for (const { house, looks, seed } of all) {
    const inHouse = aroundIn(house)
    for (const object of house.objects)
      if (object.from !== undefined)
        around.set(object, { ...inHouse(object), looks: [...looks, ...looksOf(house, object)], roll: seed, seed })
  }
  if (!around.size) return { all: [...all] }
  const of = await runProps([...around.keys()], {}, { ...options, around: (thing) => around.get(thing)! })
  const back: number[] = []
  const next = all.map((one, i): Standing => {
    const { house, plot, facts, inPlot, changes } = one
    const named = house.objects.filter((object) => around.has(object))
    if (!named.length) return one
    const isChanged = ({ id }: HouseObject) => Object.hasOwn(changes, id)
    const tell = (objects: HouseObject[]) => {
      for (const object of objects)
        for (const kind of ['error', 'warning'] as const)
          for (const { message } of propFaults({ ...house, objects: [object] }, of, kind))
            // Whoever has changed it hears of it at the change.
            if (isChanged(object))
              found.push({ message: inChanges(plot.id, message), item: one.change!.changes, key: object.id })
            else reasons.add(plot.id, 'warning', message)
    }
    const failed = named.filter((object) => isChanged(object) && !of(object)!.parts)
    if (failed.length) {
      tell(failed)
      back.push(i)
      return putBack(
        one,
        failed.map(({ id }) => id),
        found,
      )
    }
    const whole = {
      ...house,
      objects: house.objects.flatMap((object) => (around.has(object) ? withParts(object, of) : [object])),
    }
    const why = inPlot && !plot.free ? misfit(whole, facts) : undefined
    const mine = !why ? [] : named.filter(isChanged).map(({ id }) => id)
    if (mine.length) {
      const without = (id: string) => ({ ...whole, objects: whole.objects.filter((object) => object.id !== id) })
      const [odd] = mine.filter((id) => !misfit(without(id), facts))
      for (const id of odd === undefined ? mine : [odd])
        found.push({ message: inChanges(plot.id, `"${id}": ${why}`), item: one.change!.changes, key: id })
      back.push(i)
      return putBack(one, odd === undefined ? mine : [odd], found)
    }
    tell(named)
    if (!why) return { ...one, house: whole }
    reasons.add(plot.id, 'error', why)
    return { ...one, house: plainHouse(facts), plain: true }
  })
  if (back.length) {
    const timeout = Math.max(0, options.timeout - (performance.now() - since))
    const again = await withPieces(
      back.map((i) => next[i]!),
      found,
      reasons,
      { ...options, timeout, before: { of } },
    )
    for (const [j, i] of back.entries()) next[i] = again.all[j]!
  }
  return { all: next, of }
}

/** Without the name of its file, as plain data; nothing when it couldn't be made. */
export function withParts(object: HouseObject, of: FindProp): HouseObject[] {
  const { from: _, options: __, seed: ___, look: ____, changes: _____, ...own } = object
  const { parts, name, as, lift, product, mass } = of(object)!
  if (!parts) return []
  const said = {
    ...(as !== undefined && { as }),
    ...(name !== undefined && { name }),
    ...(product !== undefined && { product: { ...product } }),
    ...(mass !== undefined && { mass }),
    ...(lift !== undefined && own.stands === undefined && { lift }),
  }
  return [{ ...said, ...own, parts: structuredClone(parts) }]
}
