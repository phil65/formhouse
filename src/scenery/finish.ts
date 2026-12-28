/** What comes over the houses of a place once they are made: changes by hand, and the pieces they name. */
import { changedHouse } from '../house/changes.js'
import { checkHouse } from '../house/check.js'
import { type LookField, looksOf } from '../house/look.js'
import type { Fault } from '../house/problem.js'
import { type FindProp, type NamedProp, propFaults } from '../house/props.js'
import type { House, HouseObject } from '../house/schema.js'
import { type Around, aroundIn, type PropsOptions, runProps, type Text } from '../props/fill.js'
import { misfit, wallless } from './fit.js'
import { plainHouse } from './plain.js'
import type { Reasons } from './reasons.js'
import type { Plot, PlotChange } from './schema.js'
import type { StylePlot } from './style.js'

export interface Standing {
  plot: Plot
  facts: StylePlot
  seed: string
  change: PlotChange | undefined
  /** Of the place and the plot. */
  looks: LookField[]
  house: House
  plain?: true
  /** The house's own coordinates are those of the plot. */
  inPlot?: true
}

/** Why the house can't stand there. */
const wrongWith = ({ facts, inPlot }: Standing, house: House): string | undefined =>
  checkHouse(house, { placement: false }).find(({ severity }) => severity === 'error')?.message ??
  (inPlot ? misfit(house, facts) : wallless(house))

/** The house with what somebody has changed about it; `found` gets what can't be done or does nothing. */
export function withChanges(one: Standing, found: Fault[]): House {
  const { change = {}, plot } = one
  const { name, changes } = change
  const named = name === undefined ? one.house : { ...one.house, name }
  if (!changes) return named
  const { house, faults } = changedHouse(named, changes, (next) => wrongWith(one, next))
  for (const { change: path, message } of faults)
    found.push({ message: `changes "${plot.id}", "${path.join('.')}": ${message}`, item: changes, key: path[0]! })
  return house
}

/**
 * Puts the parts of the pieces the houses name in the place of the names: what has grown is plain data. One that can't be
 * made is left out.
 */
export async function withPieces(
  all: readonly Standing[],
  found: Fault[],
  reasons: Reasons,
  options: PropsOptions & { textOf: (name: string) => Promise<Text> },
): Promise<{ all: Standing[]; of?: FindProp }> {
  const around = new Map<NamedProp, Around>()
  for (const { house, looks, seed } of all) {
    const inHouse = aroundIn(house)
    for (const object of house.objects)
      if (object.from !== undefined)
        around.set(object, { ...inHouse(object), looks: [...looks, ...looksOf(house, object)], roll: seed, seed })
  }
  if (!around.size) return { all: [...all] }
  const of = await runProps([...around.keys()], {}, { ...options, around: (thing) => around.get(thing)! })
  const next = all.map((one): Standing => {
    const { house, plot, change, facts, inPlot } = one
    if (!house.objects.some((object) => around.has(object))) return one
    const objects = house.objects.flatMap((object): HouseObject[] => {
      if (!around.has(object)) return [object]
      const faults = (['error', 'warning'] as const).flatMap((kind) =>
        propFaults({ ...house, objects: [object] }, of, kind),
      )
      const changes = change?.changes
      for (const { message } of faults)
        // Whoever has changed it hears of it at the change.
        if (changes && Object.hasOwn(changes, object.id))
          found.push({ message: `changes "${plot.id}": ${message}`, item: changes, key: object.id })
        else reasons.add(plot.id, 'warning', message)
      const { from: _, options: __, seed: ___, look: ____, changes: _____, ...own } = object
      const { parts, name, lift } = of(object)!
      if (!parts) return []
      return [
        {
          ...(name !== undefined && { name }),
          ...(lift !== undefined && { lift }),
          ...own,
          parts: structuredClone(parts),
        },
      ]
    })
    const whole = { ...house, objects }
    const why = inPlot ? misfit(whole, facts) : undefined
    if (!why) return { ...one, house: whole }
    reasons.add(plot.id, 'error', why)
    return { ...one, house: plainHouse(facts), plain: true }
  })
  return { all: next, of }
}
