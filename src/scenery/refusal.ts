/** What a style says when there is no house for what somebody wants: told at the field that says so, not as a fault of the style. */
import type { Fault } from '../house/problem.js'
import { isRecord } from '../house/shapes.js'
import { got } from '../sandbox/words.js'
import { LANDMARK, type Told, toldOf } from './districts.js'
import type { Plot, Scenery, StyledHouse } from './schema.js'

type Group = 'options' | 'wishes' | 'plot'

export interface Refused {
  message: string
  group: Group
  key: string
}

/** Letters of what it says. */
const LONGEST = 400

/** What a program gave back in the place of a house; a text says what is wrong with that, nothing: it is no refusal. */
export function refusedIn(value: unknown): Refused | string | undefined {
  if (!isRecord(value) || value.refuse === undefined) return undefined
  const { refuse, at } = value
  const [, group, key] = (typeof at === 'string' && /^(options|wishes|plot)\.(\w+)$/.exec(at)) || []
  if (typeof refuse !== 'string' || !refuse.trim() || refuse.length > LONGEST || !group || !key)
    return `a refusal must be like { refuse: 'a bungalow has one storey: leave out storeys', at: 'options.storeys' }, got ${got(value)}`
  return { message: refuse, group: group as Group, key }
}

type Lines = Partial<Pick<StyledHouse, Group>>

const saysIt = (lines: Lines, { group, key }: Refused): boolean =>
  isRecord(lines[group]) && lines[group][key as never] !== undefined

/** The fault at the field of these lines, or at what is nearest to it. */
export function refusalFault(lines: Lines, refused: Refused, where = ''): Fault {
  const { group, key, message } = refused
  const own = lines[group]
  const text = `${where}${group}: ${message}`
  return isRecord(own) ? { message: text, item: own, key } : { message: text, item: lines, key: group }
}

/** So many plots are named that all have the same. */
const NAMED = 3

/**
 * The same for the houses of a place, once for all that have it from the same lines: what is said about a plot, its block or
 * its way, or the place itself.
 */
export function refusalsIn(scenery: Scenery, houses: readonly { plot: Plot; refused?: Refused }[]): Fault[] {
  const all = new Map<string, { refused: Refused; teller: Told | undefined; ids: string[] }>()
  for (const { plot, refused } of houses) {
    if (!refused) continue
    const told = toldOf(scenery, plot)
    const teller =
      told.findLast(({ change }) => saysIt(change, refused)) ?? (saysIt(scenery, refused) ? undefined : told.at(-1))
    // The numbers in it may differ from plot to plot.
    const text = JSON.stringify([teller?.id, refused.group, refused.key])
    const same = all.get(text)
    if (same) same.ids.push(plot.id)
    else all.set(text, { refused, teller, ids: [plot.id] })
  }
  return [...all.values()].map(({ refused, teller, ids }) => {
    if (teller?.id === LANDMARK) {
      const message = `landmark: ${refused.message}. A plain house stands at ${ids[0]}`
      return { message, item: scenery, key: 'landmark' }
    }
    const { message, ...own } = refusalFault(teller?.change ?? scenery, refused, teller && `changes "${teller.id}", `)
    if (ids[0] === teller?.id) return { ...own, message: `${message}. A plain house stands there` }
    const more = ids.length > NAMED ? ` and ${ids.length - NAMED} more` : ''
    const at = ids.slice(0, NAMED).join(', ')
    return {
      ...own,
      message: `${message}. ${ids.length > 1 ? 'Plain houses stand' : 'A plain house stands'} at ${at}${more}`,
    }
  })
}
