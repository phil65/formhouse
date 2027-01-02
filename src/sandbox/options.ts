import {
  MOST_OPTIONS,
  type Option as BaseOption,
  type OptionFields,
  optionsIn as readOptions,
  type OptionsSchema as Schema,
} from 'madmanscript/options'
import { isRecord } from './values.js'
import { got } from './words.js'

export const AXES = ['width', 'depth', 'height'] as const

export function axisFault(axis: unknown, numeric: boolean, other?: string): string | undefined {
  if (axis === undefined) return
  if (!numeric) return 'only a number in metres can have an axis'
  if (!AXES.some((one) => axis === one)) return `axis must be "width", "depth" or "height", got ${got(axis)}`
  if (other !== undefined) return `"${other}" already has axis "${axis}". Give each measure only once`
}

export const MEANINGS = ['color', 'material', 'era', 'piece'] as const

export function meansFault(means: unknown, kind: string, other?: string): string | undefined {
  if (means === undefined) return
  if (!MEANINGS.some((one) => means === one))
    return `means must be "color", "material", "era" or "piece", got ${got(means)}`
  if (means === 'color' && kind !== 'color') return 'only a color can have means "color"'
  if (means !== 'color' && kind !== 'choice') return `only a list of texts can have means "${means}"`
  if (other !== undefined && means !== 'piece')
    return `"${other}" already means "${means}". Give each meaning only once`
}

export function usualEra(name: string, choices: unknown): boolean {
  return (
    name === 'era' &&
    Array.isArray(choices) &&
    choices.length === 3 &&
    ['modern', 'classic', 'rustic'].every((one) => choices.includes(one))
  )
}

type Numeric = Extract<BaseOption, { type: 'number' | 'integer' }>
type Measured =
  | Exclude<BaseOption, Numeric>
  | (Numeric & {
      /** The outer measure in metres. In piece files the same name implies it. */
      axis?: (typeof AXES)[number]
    })
export type Option = Measured & { means?: (typeof MEANINGS)[number] }
export type Options = Readonly<Record<string, Option>>

/** The schema keeps outer measures and what the options mean. */
export interface OptionsSchema extends Schema {
  properties: Record<string, Option>
}

export function optionsIn(
  value: unknown,
  piece = false,
): { options: Options; wrong: { message: string; name?: string }[] } {
  const axes = new Map<unknown, string>()
  const meanings = new Map<unknown, string>()
  const fields: OptionFields = {
    means: (means, { name, option }) => {
      const kind = option.type !== 'string' ? option.type : 'enum' in option ? 'choice' : 'color'
      const problem = meansFault(means, kind, meanings.get(means))
      if (!problem) meanings.set(means, name)
      return problem
    },
    axis: (axis, { name, option }) => {
      const problem = axisFault(axis, option.type === 'number' || option.type === 'integer', axes.get(axis))
      if (!problem) axes.set(axis, name)
      return problem
    },
  }
  // Check larger pieces in two batches, sharing the axis and meaning checks across both.
  if (!piece || !isRecord(value) || Object.keys(value).length <= MOST_OPTIONS) return readOptions(value, fields)
  const entries = Object.entries(value)
  if (entries.length > 18)
    return { options: {}, wrong: [{ message: `options has ${entries.length}, but a piece takes at most 18` }] }
  const first = readOptions(Object.fromEntries(entries.slice(0, MOST_OPTIONS)), fields)
  const last = readOptions(Object.fromEntries(entries.slice(MOST_OPTIONS)), fields)
  const wrong = [...first.wrong, ...last.wrong]
  return { options: wrong.length ? {} : { ...first.options, ...last.options }, wrong }
}
