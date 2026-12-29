/** What a scenery may say about water: a sea on one side, a river, a lake. */
import { isRecord, test, type Test } from '../../house/shapes.js'
import { got, joined } from '../../sandbox/words.js'
import { type GroundKind, KINDS } from '../kinds.js'

export const SIDES = ['north', 'east', 'south', 'west'] as const
export type Side = (typeof SIDES)[number]
export const WATERS = ['sea', 'river', 'lake'] as const
export type WaterKind = (typeof WATERS)[number]

/** All the water of a place. */
export interface WaterWords {
  /** The side it is on; true: where it takes the fewest plots. */
  sea?: true | Side
  /** Its name, or true. */
  river?: true | string
  /** The same. */
  lake?: true | string
}
/** As written: one of them by its name, some with more, or none. */
export type WaterSaid = WaterKind | 'none' | WaterWords

/** Letters in the name of a river or a lake. */
const LONGEST = 60

const named = (like: string): Test =>
  test({ anyOf: [{ const: true }, { type: 'string', pattern: '\\S', maxLength: LONGEST }] }, (v) =>
    v === true || (typeof v === 'string' && v.trim() && v.length <= LONGEST)
      ? undefined
      : `true or a name like "${like}" of up to ${LONGEST} letters; leave it out for none`,
  )

export const WATER_WORDS: Record<WaterKind, { must: Test; text: string }> = {
  sea: {
    must: test({ enum: [true, ...SIDES] }, (v) =>
      v === true || SIDES.includes(v as Side)
        ? undefined
        : `true, ${joined(SIDES.map((side) => `"${side}"`))}; leave it out for none`,
    ),
    text: 'A sea on this side of the place; true: where it takes the fewest plots.',
  },
  river: {
    must: named('Mill Brook'),
    text: 'A river that winds past the square, with a bridge where a way crosses it; true or its name.',
  },
  lake: { must: named('Swan Lake'), text: 'A lake between two ways; true or its name.' },
}

const isWord = (v: unknown): v is WaterKind | 'none' => v === 'none' || WATERS.includes(v as WaterKind)

/** What is wrong with it as a whole; its fields are looked at one by one. */
export const waterFault = (v: unknown): string | undefined =>
  isWord(v) || (isRecord(v) && Object.values(v).some((one) => one !== undefined))
    ? undefined
    : 'sea, river, lake or none, or what there is such as { sea: south, river: Mill Brook }'

/** Of what a style proposes, with its fields. */
export function waterProposalFault(v: unknown): string | undefined {
  if (v === undefined) return undefined
  const whole = waterFault(v)
  if (whole) return `water must be ${whole}, got ${got(v)}`
  if (!isRecord(v)) return undefined
  const other = Object.keys(v).find((key) => !WATERS.includes(key as WaterKind))
  if (other !== undefined) return `water: no field is called "${other}"; there are ${WATERS.join(', ')}`
  const wrong = WATERS.find((kind) => v[kind] !== undefined && WATER_WORDS[kind].must(v[kind]))
  return wrong && `water: ${wrong} must be ${WATER_WORDS[wrong].must(v[wrong])}, got ${got(v[wrong])}`
}

export interface Wished extends WaterWords {
  /** The file says so: what has no room is an error, and not just left out. */
  isAsked: boolean
}

/** What there is to be: whoever says something first says it all. Without a word a beach has a sea. */
export function waterFrom(said: readonly unknown[], kind: GroundKind): Wished | undefined {
  const found = said.findIndex((one) => one !== undefined && !waterProposalFault(one))
  const word = found < 0 ? (KINDS[kind].sea ? 'sea' : 'none') : (said[found] as WaterSaid)
  if (word === 'none') return undefined
  return { ...(typeof word === 'string' ? { [word]: true } : word), isAsked: found === 0 }
}
