import { heard, optionFaults, type OptionValues, taken, textsOf } from 'madmanscript/options'
import type { PropFault } from '../house/props.js'
import { MATERIAL_NAME } from '../house/shapes.js'
import { options as timber } from '../patterns/wood.js'
import type { Options } from '../sandbox/options.js'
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

export function colorSettings(
  options: Options,
  names: string[],
  look: OptionValues,
  set: OptionValues,
  wishes: OptionValues = {},
  preview = false,
) {
  // A room may pass its wood on as the color of cupboard fronts as well.
  const wood = set.wood
  const also =
    options.wood?.type === 'string' && !('enum' in options.wood) && typeof wood === 'string' && WOODS.includes(wood)
      ? [wood]
      : []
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
  const wrong = faults(set).filter(({ key }) => !missing.some((one) => one.option === key))
  return { fine, wrong, lost: faults(wishes), missing }
}

/** A named material supplies the whole surface, including its own color. */
export function namedSurface(surface: string, names: readonly string[]): string {
  const at = surface.indexOf(':')
  if (at < 0 || surface.startsWith('planks:')) return surface
  const name = surface.slice(at + 1)
  return names.includes(name) || WOODS.includes(name) || METALS.includes(name) ? name : surface
}
