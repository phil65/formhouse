/** What the things outside look like: pieces as in a house, run once for all that are alike. */
import { partBoxes, partsSize } from '../../house/catalog.js'
import { overlaid, rolled } from '../../house/look.js'
import type { Fault } from '../../house/problem.js'
import type { FindProp, NamedProp } from '../../house/props.js'
import type { Changes, Look, P2, Part } from '../../house/schema.js'
import { type PropsOptions, runProps, type Text, USUAL_HIGH } from '../../props/fill.js'
import { onPlan } from '../box.js'
import { mm } from '../dice.js'
import type { Outside, OutsideThing, PlotChange, Scenery } from '../schema.js'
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
  const { values } = rolled(overlaid(looks), String(seed))
  const changeOf = ({ id }: Wanted) => all[id] as PlotChange | undefined
  const named = wanted.map((one) => asProp(one, values))
  const changed = wanted.map((one, i) => {
    const change = changeOf(one)
    return change && withChange(named[i]!, change)
  })
  const own = new Map(changed.flatMap((prop, i) => (prop ? [[prop, changeOf(wanted[i]!)!.look] as const] : [])))
  const of = await runProps(
    [...named, ...own.keys()],
    {},
    {
      ...work,
      around: (thing) => {
        const look = own.get(thing)
        return { high: USUAL_HIGH, looks: look === undefined ? looks : [...looks, look], roll: String(seed) }
      },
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
      for (const { message } of of(changed[i]!)!.faults) tell(`changes "${id}": ${message}`, all, id)
    }
    const made = (change && of(changed[i]!)!.parts ? of(changed[i]!) : of(named[i]!))!
    if (!made.parts?.length) {
      const [why] = made.faults
      tell(
        `outside: "${id}" is not there, its piece "${from}" can't be made: ${why?.message ?? 'it has no parts'}`,
        all,
        id,
      )
      return []
    }
    const { name, parts } = made
    const text = JSON.stringify(parts)
    let piece = known.get(text)
    if (piece === undefined) {
      // A thing that is like no other goes by its own id.
      piece = Object.hasOwn(pieces, from) || change ? id : from
      known.set(text, piece)
      pieces[piece] = { ...(name !== undefined && { name }), parts: structuredClone(parts) }
    }
    const [wide, deep] = partsSize(parts)
    const height = mm(site.height(at))
    const light = lightOf(parts)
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

/** What a look says about a piece counts more than what the place would like. */
function asProp({ id, from, options = {}, seed, name }: Wanted, values: Readonly<Record<string, unknown>>): NamedProp {
  const own = Object.entries(options).filter(([key]) => !Object.hasOwn(values, key))
  const written: Changes = name === undefined ? {} : { 'name 1': { text: name }, 'name 1 behind': { text: name } }
  return { id, from, seed, options: Object.fromEntries(own), ...(name !== undefined && { changes: written }) }
}

const withChange = (prop: NamedProp, { from, options, seed, changes }: PlotChange): NamedProp => ({
  ...prop,
  // Another file has options of its own.
  ...(from !== undefined && { from, options: {} }),
  ...(options && { options: { ...(from === undefined && prop.options), ...options } }),
  ...(seed !== undefined && { seed }),
  ...(changes && { changes: { ...prop.changes, ...changes } }),
})

/** The middle of what shines in it. */
function lightOf(parts: readonly Part[]): [number, number, number] | undefined {
  const boxes = parts.filter(({ glow }) => glow).flatMap(partBoxes)
  if (!boxes.length) return undefined
  const middle = (k: number) =>
    (Math.min(...boxes.map(({ min }) => min[k]!)) + Math.max(...boxes.map(({ max }) => max[k]!))) / 2
  return [middle(0), middle(1), middle(2)]
}
