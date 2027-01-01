import { type Option as BaseOption, optionsIn as readOptions, type OptionsSchema as Schema } from 'madmanscript/options'
import { got } from './words.js'

export const AXES = ['width', 'depth', 'height'] as const

export function axisFault(axis: unknown, numeric: boolean, other?: string): string | undefined {
  if (axis === undefined) return
  if (!numeric) return 'only a number in metres can have an axis'
  if (!AXES.some((one) => axis === one)) return `axis must be "width", "depth" or "height", got ${got(axis)}`
  if (other !== undefined) return `"${other}" already has axis "${axis}". Give each measure only once`
}

type Numeric = Extract<BaseOption, { type: 'number' | 'integer' }>
export type Option =
  | Exclude<BaseOption, Numeric>
  | (Numeric & {
      /** The outer measure in metres. In piece files the same name implies it. */
      axis?: (typeof AXES)[number]
    })
export type Options = Readonly<Record<string, Option>>

/** The schema keeps the outer measures of numeric options. */
export interface OptionsSchema extends Schema {
  properties: Record<string, Option>
}

export function optionsIn(value: unknown): { options: Options; wrong: { message: string; name?: string }[] } {
  const axes = new Map<unknown, string>()
  return readOptions(value, {
    axis: (axis, { name, option }) => {
      const problem = axisFault(axis, option.type === 'number' || option.type === 'integer', axes.get(axis))
      if (!problem) axes.set(axis, name)
      return problem
    },
  })
}
