import type { Control } from '../house/schema.js'
import { type Option, type Options, type OptionValues, textsOf, valuesOf } from '../sandbox/options.js'

/** What a host that knows no schema makes sliders and switches of. */
export function controlsOf(options: Options, set: OptionValues): Control[] {
  const all = valuesOf(options, set)
  return Object.entries(options).map(([name, option]) => ({
    name,
    ...kindOf(option, all[name]!),
    value: all[name]!,
    initial: option.default,
  }))
}

function kindOf(
  option: Option,
  value: number | string | boolean,
): Pick<Control, 'kind' | 'min' | 'max' | 'step' | 'whole' | 'options'> {
  if (option.type === 'boolean') return { kind: 'switch' }
  if (option.type === 'string') {
    const texts = textsOf(option)
    if (!texts.length) return { kind: 'color' }
    // Where a color will do as well, one that is there already is one more to choose.
    const colors = 'anyOf' in option ? [option.default, String(value)] : []
    return { kind: 'choice', options: [...new Set([...texts, ...colors])] }
  }
  const { minimum: min, maximum: max, type } = option
  const whole = type === 'integer'
  const step = option.multipleOf ?? (whole ? 1 : max - min > 0.3 ? 0.01 : 0.005)
  return { kind: 'number', min, max, step, ...(whole && { whole }) }
}
