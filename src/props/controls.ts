import { type OptionValues, textsOf, valuesOf } from 'madmanscript/options'
import type { Control } from '../house/schema.js'
import { AXES, type Option, type Options } from '../sandbox/options.js'
import { isRecord } from '../sandbox/values.js'

/** Fill in implicit measures on a piece file's declarations before checking or showing them. */
export function markAxes(options: unknown): void {
  if (!isRecord(options)) return
  for (const axis of AXES) {
    const one = options[axis]
    if (isRecord(one) && (one.type === 'number' || one.type === 'integer') && one.axis === undefined)
      options[axis] = { ...one, axis }
  }
}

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
): Pick<Control, 'kind' | 'axis' | 'min' | 'max' | 'step' | 'whole' | 'options'> {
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
  return { kind: 'number', min, max, step, ...(option.axis && { axis: option.axis }), ...(whole && { whole }) }
}
