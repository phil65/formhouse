/** What the things outside look like: pieces as in a house, run once for all that are alike. */
import { partBoxes, partsSize } from '../../house/catalog.js'
import type { Fault } from '../../house/problem.js'
import type { FindProp, NamedProp } from '../../house/props.js'
import type { Look, P2, Part } from '../../house/schema.js'
import { type PropsOptions, runProps, type Text, USUAL_HIGH } from '../../props/fill.js'
import { onPlan } from '../box.js'
import { mm } from '../dice.js'
import type { Outside, OutsideThing, PlotChange, Scenery } from '../schema.js'
import { footOf } from './foot.js'
import type { Site } from './site.js'
import type { Wanted } from './things.js'

/** What a change may say about a thing; the rest is for houses. */
const FIELDS = ['seed', 'options', 'from', 'look', 'changes']

export interface PieceWork extends PropsOptions {
  textOf: (name: string) => Promise<Text>
  /** Of the whole place. */
  looks: Look[]
  found: Fault[]
}

/** The things with their shapes; one that can't be made is left out, or is as it was before somebody changed it. */
export async function withShapes(
  wanted: readonly Wanted[],
  { changes: all = {}, seed = 1 }: Pick<Scenery, 'changes' | 'seed'>,
  site: Site,
  { looks, found, ...work }: PieceWork,
): Promise<Pick<Outside, 'pieces' | 'things'> & { of?: FindProp }> {
  if (!wanted.length) return { pieces: {}, things: [] }
  const changeOf = ({ id }: Wanted) => (all[id] === 'none' ? undefined : (all[id] as PlotChange | undefined))
  const named = wanted.map(asProp)
  const changed = wanted.map((one, i) => {
    const change = changeOf(one)
    return change && withChange(named[i]!, change)
  })
  // What the place would like is the weakest look, and nothing for another file.
  const looksOf = new Map<unknown, Look[]>()
  for (const [i, one] of wanted.entries()) {
    const usual = one.options ? [{ values: one.options }] : []
    looksOf.set(named[i], [...usual, ...looks])
    const change = changeOf(one)
    if (change)
      looksOf.set(changed[i], [
        ...(change.from === undefined || one.isFitted ? usual : []),
        ...looks,
        ...(change.look === undefined ? [] : [change.look as Look]),
      ])
  }
  const of = await runProps(
    [...named, ...changed.filter((prop) => prop !== undefined)],
    {},
    {
      ...work,
      around: (thing) => ({ high: USUAL_HIGH, looks: looksOf.get(thing) ?? looks, roll: String(seed) }),
    },
  )
  const pieces: Outside['pieces'] = {}
  const known = new Map<string, string>()
  const things = wanted.flatMap((one, i): OutsideThing[] => {
    const { id, from, at, rotation } = one
    const change = changeOf(one)
    const tell = (message: string, item: unknown, key: string) => found.push({ message, item, key })
    if (change) {
      for (const key of Object.keys(change).filter((key) => !FIELDS.includes(key)))
        tell(`changes "${id}": ${key} is for a house, not for this`, change, key)
      const { faults, parts } = of(changed[i]!)!
      for (const { message } of faults) tell(`changes "${id}": ${message}`, all, id)
      if (!faults.length && !parts?.length) tell(`changes "${id}": nothing of it is left; none takes it away`, all, id)
    }
    const made = (change && of(changed[i]!)!.parts?.length ? of(changed[i]!) : of(named[i]!))!
    if (!made.parts?.length) {
      const [why] = made.faults
      tell(
        `outside: "${id}" is not there, its piece "${from}" can't be made: ${why?.message ?? 'it has no parts'}`,
        all,
        id,
      )
      return []
    }
    const { name } = made
    const parts = lettered(made.parts, one.name, change)
    const text = JSON.stringify(parts)
    let piece = known.get(text)
    if (piece === undefined) {
      // A thing that is like no other goes by its own id.
      piece = Object.hasOwn(pieces, from) || change ? id : from
      known.set(text, piece)
      pieces[piece] = { ...(name !== undefined && { name }), parts: structuredClone(parts) }
    }
    const [wide, deep] = partsSize(parts)
    const [west, south, east, north] = footOf(parts)
    const height = one.height ?? mm(site.height(onPlan({ at, rotation }, [(west + east) / 2, (south + north) / 2])))
    const light = one.isDim ? undefined : lightOf(parts)
    return [
      {
        id,
        piece,
        at,
        rotation,
        half: [mm(wide / 2), mm(deep / 2)],
        height,
        ...(light && {
          light: [...(onPlan({ at, rotation }, [light[0], light[1]]).map(mm) as P2), mm(height + light[2])] as const,
        }),
      } as OutsideThing,
    ]
  })
  return { pieces, things, of }
}

const asProp = ({ id, from, seed }: Wanted): NamedProp => ({ id, from, seed, options: {} })

const withChange = (prop: NamedProp, { from, options, seed, changes }: PlotChange): NamedProp => ({
  ...prop,
  ...(from !== undefined && { from }),
  ...(options && { options }),
  ...(seed !== undefined && { seed }),
  ...(changes && { changes }),
})

/** With the name on the boards of a signpost, also of another file that has such, unless somebody wrote there. */
const lettered = (parts: Part[], name: string | undefined, { changes = {} }: PlotChange = {}): Part[] =>
  name === undefined
    ? parts
    : parts.map((part) => {
        const own = changes[part.name ?? '']
        const isFree = typeof own !== 'object' || own === null || !('text' in own)
        return isFree && part.text !== undefined && /^name 1( behind)?$/.test(part.name ?? '')
          ? { ...part, text: name }
          : part
      })

/** The middle of what shines in it. */
function lightOf(parts: readonly Part[]): [number, number, number] | undefined {
  const boxes = parts.filter(({ glow }) => glow).flatMap(partBoxes)
  if (!boxes.length) return undefined
  const middle = (k: number) =>
    (Math.min(...boxes.map(({ min }) => min[k]!)) + Math.max(...boxes.map(({ max }) => max[k]!))) / 2
  return [middle(0), middle(1), middle(2)]
}
