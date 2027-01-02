import { heard, optionFaults, type OptionValues, schemaOf, taken, textsOf } from 'madmanscript/options'
import { isPieceChoice, MOST_CHOICES, MOST_OFTEN, type PieceChoice, pieceChoiceFault } from '../house/look.js'
import type { PropFault } from '../house/props.js'
import type { Look, OptionValue } from '../house/schema.js'
import { MATERIAL_NAME } from '../house/shapes.js'
import { options as timber } from '../patterns/wood.js'
import type { Option, Options, OptionSchema, OptionsSchema, PieceOptionSchema } from '../sandbox/options.js'
import { closest } from '../sandbox/values.js'
import { got, joined } from '../sandbox/words.js'

const kind = timber.kind!
export const WOODS = kind.type === 'string' ? textsOf(kind) : []

/** Of the surfaces that come along. */
export const METALS = ['brass', 'copper', 'chrome', 'gold', 'iron']

export const isWood = (name: string, option: { look?: string }) => name === 'wood' || option.look === 'wood'

/** What an option of this name takes without a material of the house. */
export const ready = (name: string, option: { look?: string }): readonly string[] =>
  isWood(name, option) ? WOODS : name === 'metal' || option.look === 'metal' ? METALS : []

/** Extend a checked declaration for this house alone. The limit on choices in a file does not limit a house. */
export function withColors(options: Options, names: string[] = []): Options {
  const result = { ...options }
  for (const [key, option] of Object.entries(options)) {
    if (option.type !== 'string' || 'enum' in option) continue
    const own = ready(key, option)
    if (!names.length && !own.length) continue
    const choices = [...new Set([...textsOf(option), ...names, ...own])]
    const { format: _, ...rest } = 'format' in option ? option : { ...option, format: undefined }
    result[key] = { ...rest, anyOf: [{ enum: choices }, { format: 'color' }] }
  }
  return result
}

/** JSON Schema of options that opens `means: 'piece'` choices, and with `names` colors to these materials and the woods. */
export function optionSchema(options: Options, names?: string[]): OptionsSchema<OptionSchema> {
  const schema = schemaOf(names ? withColors(options, names) : options) as unknown as OptionsSchema<OptionSchema>
  for (const [key, option] of Object.entries(schema.properties)) {
    if (option.means !== 'piece' || !('enum' in option)) continue
    const { type: _, enum: choices, ...rest } = option
    const open: PieceOptionSchema = {
      ...rest,
      means: 'piece',
      anyOf: [
        { type: 'string', enum: [...choices] },
        { type: 'string', pattern: '\\S' },
        { type: 'array', items: { type: 'string', pattern: '\\S' }, minItems: 1, maxItems: MOST_CHOICES },
        {
          type: 'object',
          minProperties: 1,
          maxProperties: MOST_CHOICES,
          additionalProperties: { type: 'number', minimum: 0, maximum: MOST_OFTEN },
        },
      ],
    }
    schema.properties[key] = open
  }
  return schema
}

/** Like `madmanscript/options`'s `taken`, also accepting any piece name, list or weights for `means: 'piece'` options. */
export function takenOptions(
  options: Readonly<Record<string, OptionSchema>>,
  values: Record<string, OptionValue>,
): Record<string, OptionValue> {
  const plainOptions: Record<string, Option> = {}
  const plainValues: OptionValues = {}
  const pieces: Record<string, OptionValue> = {}
  for (const [key, option] of Object.entries(options)) {
    if (option.means === 'piece') {
      if (Object.hasOwn(values, key) && isPieceChoice(values[key])) pieces[key] = values[key]!
    } else {
      plainOptions[key] = option as Option
      if (Object.hasOwn(values, key)) plainValues[key] = values[key] as OptionValues[string]
    }
  }
  return { ...taken(plainOptions, plainValues), ...pieces }
}

export function colorSettings(
  options: Options,
  names: string[],
  look: OptionValues,
  set: Record<string, OptionValue>,
  wishes: Record<string, OptionValue> = {},
  preview = false,
  rawLook: NonNullable<Look['values']> = {},
) {
  // A room may pass its wood on as the color of cupboard fronts as well.
  const wood = set.wood
  const also =
    options.wood?.type === 'string' && !('enum' in options.wood) && typeof wood === 'string' && WOODS.includes(wood)
      ? [wood]
      : []
  const available = withColors(options, [...names, ...also])
  const pieceKeys = new Set(Object.entries(options).flatMap(([k, o]) => (o.means === 'piece' ? [k] : [])))
  const plain = (values: Record<string, OptionValue>): OptionValues =>
    Object.fromEntries(Object.entries(values).filter(([k]) => !pieceKeys.has(k))) as OptionValues
  const faults = (values: OptionValues) =>
    optionFaults(available, values).map((fault) => {
      const { key } = fault
      const option = available[key]
      const value = values[key]
      if (option?.type !== 'string' || !('anyOf' in option) || typeof value !== 'string') return fault
      const choices = textsOf(option)
      const near = closest(value.slice(0, 80), choices)
      const first = [...new Set([...near, ...choices])]
      return {
        key,
        message: `takes ${joined([...first.map(got), 'a color as #rrggbb'])} for ${key}, got ${got(value)}`,
      }
    })
  const plainSet = plain(set)
  const plainWishes = plain(wishes)
  const fine: Record<string, OptionValue> = {
    ...heard(available, look),
    ...taken(available, plainWishes),
    ...taken(available, plainSet),
  }
  const pieceWrong: { key: string; message: string }[] = []
  const pieceLost: { key: string; message: string }[] = []
  const pieceLook: Record<string, PieceChoice> = {}
  for (const key of pieceKeys) {
    delete fine[key]
    const option = options[key]!
    const lookKey = Object.hasOwn(rawLook, key)
      ? key
      : option.look && Object.hasOwn(rawLook, option.look)
        ? option.look
        : undefined
    if (lookKey !== undefined && isPieceChoice(rawLook[lookKey])) {
      fine[key] = rawLook[lookKey]!
      pieceLook[key] = rawLook[lookKey]!
    }
    if (Object.hasOwn(wishes, key) && wishes[key] !== undefined) {
      const bad = pieceChoiceFault(wishes[key])
      if (bad) pieceLost.push({ key, message: `${key} ${bad}` })
      else fine[key] = wishes[key]!
    }
    if (Object.hasOwn(set, key) && set[key] !== undefined) {
      const bad = pieceChoiceFault(set[key])
      if (bad) pieceWrong.push({ key, message: `${key} ${bad}` })
      else fine[key] = set[key]!
    }
  }
  const missing: PropFault[] = []
  if (preview) {
    for (const [key, option] of Object.entries(options)) {
      if (option.type !== 'string' || 'enum' in option) continue
      const value =
        set[key] ?? (fine[key] === undefined ? (look[key] ?? (option.look && look[option.look])) : undefined)
      if (typeof value !== 'string' || !MATERIAL_NAME.test(value) || fine[key] === value) continue
      const color = option.default.startsWith('#') ? option.default : '#b98d63'
      fine[key] = color
      missing.push({
        severity: 'warning',
        option: key,
        message: `no material "${value}" here for ${key}. Showing ${color} until you supply it in materials`,
      })
    }
  }
  const wrong = [...faults(plainSet), ...pieceWrong].filter(({ key }) => !missing.some((one) => one.option === key))
  return { fine, wrong, lost: [...faults(plainWishes), ...pieceLost], missing, pieceLook }
}

/** A named material supplies the whole surface, including its own color. */
export function namedSurface(surface: string, names: readonly string[]): string {
  const at = surface.indexOf(':')
  if (at < 0 || surface.startsWith('planks:')) return surface
  const name = surface.slice(at + 1)
  return names.includes(name) || WOODS.includes(name) || METALS.includes(name) ? name : surface
}
