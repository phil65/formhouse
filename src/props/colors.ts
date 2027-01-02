import { heard, optionFaults, type OptionValues, taken, textsOf } from 'madmanscript/options'
import { options as timber } from '../patterns/wood.js'
import type { Option, Options } from '../sandbox/options.js'
import { closest } from '../sandbox/values.js'
import { got, joined } from '../sandbox/words.js'

const kind = timber.kind!
export const WOODS = kind.type === 'string' ? textsOf(kind) : []

export const isWood = (name: string, option: Option) => name === 'wood' || option.look === 'wood'

/** Extend a checked declaration for this house alone. The limit on choices in a file does not limit a house. */
export function withColors(options: Options, names: string[] = []): Options {
  const result = { ...options }
  for (const [key, option] of Object.entries(options)) {
    if (option.type !== 'string' || 'enum' in option) continue
    const woods = isWood(key, option) ? WOODS : []
    if (!names.length && !woods.length) continue
    const choices = [...new Set([...textsOf(option), ...names, ...woods])]
    const { format: _, ...rest } = 'format' in option ? option : { ...option, format: undefined }
    result[key] = { ...rest, anyOf: [{ enum: choices }, { format: 'color' }] }
  }
  return result
}

export function colorSettings(
  options: Options,
  names: string[],
  look: OptionValues,
  set: OptionValues,
  wishes: OptionValues = {},
) {
  // A room may pass its wood on as the color of cupboard fronts as well.
  const wood = set.wood
  const also = options.wood && typeof wood === 'string' && WOODS.includes(wood) ? [wood] : []
  const available = withColors(options, [...names, ...also])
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
  const fine = { ...heard(available, look), ...taken(available, wishes), ...taken(available, set) }
  return { fine, wrong: faults(set), lost: faults(wishes) }
}

/** A named material supplies the whole surface, including its own color. */
export function namedSurface(surface: string, names: readonly string[]): string {
  const at = surface.indexOf(':')
  if (at < 0 || surface.startsWith('planks:')) return surface
  const name = surface.slice(at + 1)
  return names.includes(name) || WOODS.includes(name) ? name : surface
}
