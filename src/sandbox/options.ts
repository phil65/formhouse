/**
 * The options of a program: what it may declare as `export const options`, and what may be set. A host makes a slider, a
 * list or a switch of each.
 */
import { closest } from '../house/find.js'
import { boolean, integer, isRecord, number, test, type Test } from '../house/shapes.js'
import { got, joined } from './words.js'

interface About {
  title?: string
  /** One line for whoever sets it. */
  description?: string
}
/** One thing that can be set, as a small part of JSON Schema. It always has a default. */
export type Option = About &
  (
    | {
        type: 'number' | 'integer'
        minimum: number
        maximum: number
        /** Every value is a multiple of it, the two ends as well. */
        multipleOf?: number
        default: number
      }
    | { type: 'string'; enum: readonly string[]; default: string }
    /** `#rrggbb` */
    | { type: 'string'; format: 'color'; default: string }
    | { type: 'boolean'; default: boolean }
  )
/** What a program has to set, by name. */
export type Options = Readonly<Record<string, Option>>
export type OptionValues = Record<string, number | string | boolean>

/** What the third argument of a program is, with its options written `as const`: `OptionsOf<typeof options>`. */
export type OptionsOf<Own extends Options> = {
  [Name in keyof Own]: Own[Name] extends { type: 'boolean' }
    ? boolean
    : Own[Name] extends { type: 'string' }
      ? Own[Name] extends { enum: readonly (infer Value)[] }
        ? Value
        : string
      : number
}

/** The options of a program as a JSON Schema. */
export interface OptionsSchema {
  type: 'object'
  properties: Record<string, Option>
  additionalProperties: false
}
export const schemaOf = (options: Options): OptionsSchema => ({
  type: 'object',
  properties: structuredClone(options) as Record<string, Option>,
  additionalProperties: false,
})

export const MOST_OPTIONS = 12
/** Texts one can choose from. */
const MOST_CHOICES = 24
/** Letters of a name, a choice, and of what is said about an option. */
const LONGEST = { name: 40, choice: 60, about: 200 }

const LIKE = "{ type: 'integer', minimum: 1, maximum: 4, default: 2 }"
const ABOUT = ['type', 'default', 'title', 'description']
const FIELDS: Record<string, string[]> = {
  number: ['minimum', 'maximum', 'multipleOf'],
  integer: ['minimum', 'maximum', 'multipleOf'],
  string: ['enum', 'format'],
  boolean: [],
}
/** What others call these fields. */
const MEANT: Record<string, string> = {
  min: 'minimum',
  exclusiveMinimum: 'minimum',
  max: 'maximum',
  exclusiveMaximum: 'maximum',
  step: 'multipleOf',
  values: 'enum',
  choices: 'enum',
  options: 'enum',
  label: 'title',
  name: 'title',
}

/** Dividing leaves noise in the last digits, the more the larger the result is. */
export const isMultiple = (n: number, of: number) => {
  const times = Math.abs(n / of)
  return Math.abs(times - Math.round(times)) <= 1e-12 * Math.max(1, times)
}
const isColor = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

/** What a value of an option must be. */
function mustOf(option: Option): Test {
  if (option.type === 'boolean') return boolean
  if (option.type === 'string') {
    if ('format' in option) return test({}, (v) => (isColor(v) ? undefined : 'a color as #rrggbb, like #c8a27a'))
    return test({}, (v) =>
      option.enum.includes(v as string) ? undefined : joined(option.enum.map((one) => JSON.stringify(one))),
    )
  }
  const { minimum, maximum, multipleOf } = option
  const inside = option.type === 'integer' ? integer(minimum, maximum) : number(minimum, maximum, '')
  if (multipleOf === undefined) return inside
  return test({}, (v) =>
    !inside(v) && isMultiple(v as number, multipleOf) ? undefined : `${inside(NaN)} in steps of ${multipleOf}`,
  )
}

function wrongNumbers({ type, minimum, maximum, multipleOf }: Record<string, unknown>): string | undefined {
  const whole = type === 'integer'
  const is = (v: unknown): v is number => (whole ? Number.isSafeInteger(v) : Number.isFinite(v))
  const kind = whole ? 'a whole number' : 'a number'
  if (!is(minimum) || !is(maximum) || minimum >= maximum)
    return `needs a minimum and a larger maximum, each ${kind}: a slider goes from one to the other`
  if (multipleOf === undefined) return undefined
  if (!is(multipleOf) || multipleOf <= 0) return `multipleOf must be ${kind} above 0, got ${got(multipleOf)}`
  return isMultiple(minimum, multipleOf) && isMultiple(maximum, multipleOf)
    ? undefined
    : `minimum and maximum must be multiples of ${multipleOf} too, for every value is one`
}

function wrongTexts({ enum: choices, format }: Record<string, unknown>): string | undefined {
  if ((choices === undefined) === (format === undefined))
    return "needs either an enum, the texts one can choose from, or format: 'color'"
  if (format !== undefined) return format === 'color' ? undefined : `format can only be 'color', got ${got(format)}`
  const isText = (v: unknown) => typeof v === 'string' && v.trim() && v.length <= LONGEST.choice
  const fine =
    Array.isArray(choices) &&
    choices.length >= 2 &&
    choices.length <= MOST_CHOICES &&
    choices.every(isText) &&
    new Set(choices).size === choices.length
  return fine ? undefined : `enum must be 2 to ${MOST_CHOICES} different texts of up to ${LONGEST.choice} letters`
}

/** The first thing that is wrong with an option as it is declared. */
function wrongOption(option: unknown): string | undefined {
  if (!isRecord(option)) return `must be like ${LIKE}, got ${got(option)}`
  const { type } = option
  const own = typeof type === 'string' && Object.hasOwn(FIELDS, type) ? FIELDS[type]! : undefined
  if (!own) return `type must be "number", "integer", "string" or "boolean", got ${got(type)}`
  const known = [...ABOUT, ...own]
  const key = Object.keys(option).find((name) => !known.includes(name))
  if (key !== undefined) {
    const like = Object.hasOwn(MEANT, key) ? MEANT[key]! : key.length <= LONGEST.name ? closest(key, known, 1)[0] : ''
    const instead = like && known.includes(like) ? `did you mean "${like}"?` : `there are ${known.join(', ')}`
    return `no field of ${type === 'integer' ? 'an' : 'a'} ${type} is called ${got(key)}; ${instead}`
  }
  const wrong = type === 'string' ? wrongTexts(option) : type === 'boolean' ? undefined : wrongNumbers(option)
  if (wrong) return wrong
  const must = mustOf(option as unknown as Option)(option.default)
  if (must) return `default must be ${must}, got ${got(option.default)}: it is what counts where nobody says anything`
  const about = ['title', 'description'].find((name) => {
    const text = option[name]
    return text !== undefined && (typeof text !== 'string' || !text.trim() || text.length > LONGEST.about)
  })
  return about && `${about} must be a text of up to ${LONGEST.about} letters`
}

/** What a program exports as `options`, or what is wrong with it: of one option by its name, or of all. */
export function optionsIn(value: unknown): { options: Options; wrong: { message: string; name?: string }[] } {
  const none = (message: string) => ({ options: {}, wrong: [{ message }] })
  if (value === undefined) return { options: {}, wrong: [] }
  if (!isRecord(value)) return none(`options must be like { floors: ${LIKE} }, got ${got(value)}`)
  if (value.type === 'object' && isRecord(value.properties))
    return none(`options has only the options by their names, no type and properties around them: { floors: ${LIKE} }`)
  const names = Object.keys(value)
  if (names.length > MOST_OPTIONS)
    return none(`options has ${names.length}, but at most ${MOST_OPTIONS} are of use: keep those that change most`)
  const wrong = names.flatMap((name) => {
    const isName = /^[a-z]\w*$/i.test(name) && name.length <= LONGEST.name
    const message = isName
      ? wrongOption(value[name])
      : `an option's name must be a word like floors or roofColor, of up to ${LONGEST.name} letters`
    return message ? [{ message: `option ${got(name)}: ${message}`, name }] : []
  })
  return { options: wrong.length ? {} : (value as Options), wrong }
}

/** What is wrong with what is set for a program that has these, each to be said behind what the program is called. */
export function optionFaults(options: Options, set: object): { key: string; message: string }[] {
  const names = Object.keys(options)
  return Object.entries(set).flatMap(([key, value]) => {
    if (value === undefined) return []
    const fault = (message: string) => [{ key, message }]
    if (!Object.hasOwn(options, key)) {
      const [like] = key.length <= LONGEST.name ? closest(key, names, 1) : []
      const none = `has no option ${got(key)}`
      if (like) return fault(`${none}; did you mean "${like}"?`)
      return fault(`${none}: leave it out${names.length ? `. It has ${names.join(', ')}` : ', it has none at all'}`)
    }
    const option = options[key]!
    const must = mustOf(option)(value)
    if (!must) return []
    return fault(`takes ${must} for ${key}, got ${got(value)}; without it, it is ${got(option.default)}`)
  })
}

/** Of values that weren't meant for this program alone, those it has an option for that takes them. */
export const taken = (options: Options, values: OptionValues): OptionValues =>
  Object.fromEntries(Object.entries(values).filter(([key, value]) => !optionFaults(options, { [key]: value }).length))

/** Every option of a program, as it is set or else its default. */
export const valuesOf = (options: Options, set: OptionValues = {}): OptionValues =>
  Object.fromEntries(
    // What every object has, such as "constructor", is not set.
    Object.entries(options).map(([name, option]) => [
      name,
      (Object.hasOwn(set, name) ? set[name] : undefined) ?? option.default,
    ]),
  )
