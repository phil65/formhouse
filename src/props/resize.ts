import { EditError, type EditResult, type Fields } from '../house/edit.js'
import { type FindProp, refuseFilled, type WrittenHouse } from '../house/props.js'
import type { Control, P3 } from '../house/schema.js'
import { madeSize } from '../house/stairs.js'
import { AXES } from '../sandbox/options.js'
import { adjusting } from './adjust.js'
import type { PropsOptions } from './fill.js'

/** Nearest slider setting, counting from its lower end. Keep both ends and the default reachable. */
function setting({ min = 0, max = Infinity, step, initial }: Control, wanted: number): number {
  if (wanted <= min || wanted >= max) return Math.max(min, Math.min(max, wanted))
  if (!step || wanted === initial) return wanted
  const steps = Math.round((wanted - min) / step + 1e-10)
  return Math.min(max, Number((min + steps * step).toPrecision(13)))
}

interface Trial {
  item: Fields
  natural: P3
}

/** An edge may stick out beyond the measure. Try its offset once. A whole extra seat can overshoot. */
async function closestSize(
  measures: { i: number; control: Control; target: number }[],
  make: (values: Record<string, number>) => Promise<Trial>,
): Promise<Trial> {
  const values = Object.fromEntries(measures.map(({ control, target }) => [control.name, setting(control, target)]))
  const first = await make(values)
  const next = { ...values }
  for (const { control, target, i } of measures) {
    const over = first.natural[i]! - values[control.name]!
    if (over) next[control.name] = setting(control, target - over)
  }
  if (Object.keys(next).every((name) => next[name] === values[name])) return first
  const again = await make(next)
  const miss = ({ natural }: Trial) => measures.reduce((sum, { target, i }) => sum + Math.abs(natural[i]! - target), 0)
  return miss(again) < miss(first) ? again : first
}

/**
 * Change the outer measures of one object in metres. A marked option stops at its limits. Other directions stretch.
 * Pass the host's file reader as `read` and the last result as `before`. The result gives the actual [width, depth,
 * height] and a written house for `store.commit(result.house, label, merge, house)`.
 */
export async function resizeObject(
  house: WrittenHouse,
  id: string,
  wanted: { width?: number; depth?: number; height?: number },
  options: PropsOptions = {},
): Promise<EditResult & { size: P3; of: FindProp }> {
  refuseFilled(house)
  for (const [axis, n] of Object.entries(wanted)) {
    if (!AXES.some((one) => axis === one))
      throw new EditError([`${id}: use width, depth or height instead of "${axis}"`])
    if (n !== undefined && !(Number.isFinite(n) && n > 0))
      throw new EditError([`${id}: ${axis} must be positive in metres`])
  }
  const { object, controls, make, edit } = await adjusting(house, id, options)
  const original = madeSize(house, object)
  const measures = AXES.flatMap((axis, i) => {
    const control = controls.find((one) => one.kind === 'number' && one.axis === axis)
    const target = wanted[axis]
    return control && target !== undefined ? [{ i, control, target }] : []
  })

  const trial = async (changes: Record<string, number>): Promise<Trial> => {
    const { item, made } = await make(changes)
    return { item, natural: madeSize(house, made) }
  }
  const changed = measures.some(({ i, target }) => target !== original[i])
  const { item, natural } = changed ? await closestSize(measures, trial) : { item: {}, natural: original }
  const size = AXES.map((axis, i) => {
    if (wanted[axis] !== undefined) return measures.some((m) => m.i === i) ? natural[i] : wanted[axis]
    return object.size && object.size[i] !== original[i] ? object.size[i] : natural[i]
  }) as P3
  const fields = { ...item, size: size.every((n, i) => n === natural[i]) ? null : size }
  const result = await edit(fields)
  return { ...result, size }
}
