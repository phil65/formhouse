import { EditError, type EditResult, type Fields } from '../house/edit.js'
import { unknownId } from '../house/find.js'
import { errorsIn, type FindProp, refuseFilled, type WrittenHouse } from '../house/props.js'
import { withRooms } from '../house/rooms.js'
import type { Control, HouseObject, P3, Recipe } from '../house/schema.js'
import { madeSize } from '../house/stairs.js'
import { AXES } from '../sandbox/options.js'
import { editRunning, propRunner, readOnce } from './edit.js'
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

function measure(house: WrittenHouse, one: HouseObject, of: FindProp): P3 {
  if (one.from === undefined) return madeSize(house, one)
  const prop = of(one)
  if (!prop?.parts) {
    const errors = errorsIn(prop?.faults ?? []).map(({ message }) => `${one.id}: ${one.from} ${message}`)
    throw new EditError(errors.length ? errors : [`${one.id}: cannot measure "${one.from}" without its parts`])
  }
  return madeSize(house, { ...one, parts: prop.parts })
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
  { read = () => undefined, before, ...work }: PropsOptions = {},
): Promise<EditResult & { size: P3; of: FindProp }> {
  refuseFilled(house)
  for (const [axis, n] of Object.entries(wanted)) {
    if (!AXES.some((one) => axis === one))
      throw new EditError([`${id}: use width, depth or height instead of "${axis}"`])
    if (n !== undefined && !(Number.isFinite(n) && n > 0))
      throw new EditError([`${id}: ${axis} must be positive in metres`])
  }
  const run = propRunner(house, readOnce(read), work)
  let of = await run([], before?.of)
  const full = withRooms(house, of)
  const object = full.objects.find((one) => one.id === id)
  if (!object) throw new EditError([unknownId(full, id, 'object')])
  const original = measure(house, object, of)
  const prop = of(object)
  const { recipe } = object
  const controls = recipe?.controls ?? prop?.controls ?? []
  const measures = AXES.flatMap((axis, i) => {
    const control = controls.find((one) => one.kind === 'number' && one.axis === axis)
    const target = wanted[axis]
    return control && target !== undefined ? [{ i, control, target }] : []
  })

  // Returning to a default undoes the setting, unless a look or a room can give it a different value.
  const omitDefaults = (values: Recipe['values']) => {
    if (recipe?.file?.look || prop?.look || !house.objects.includes(object)) return
    for (const { control } of measures) if (control.initial === values[control.name]) delete values[control.name]
  }
  const make = async (changes: Record<string, number>): Promise<Trial> => {
    if (recipe) {
      const { adjusted } = await import('../agent/carpentry.js')
      const made = await adjusted(object, changes, undefined)
      if (!made) throw new EditError([`${id}: its programs build nothing at this size. Try another size`])
      omitDefaults(made.recipe.values)
      return { item: made, natural: madeSize(house, { ...object, ...made }) }
    }
    const options = { ...object.options, ...changes }
    omitDefaults(options)
    const one = { ...object, options }
    of = await run([one], of)
    return { item: { options: Object.keys(options).length ? options : null }, natural: measure(house, one, of) }
  }

  const changed = measures.some(({ i, target }) => target !== original[i])
  const { item, natural } = changed ? await closestSize(measures, make) : { item: {}, natural: original }
  const size = AXES.map((axis, i) => {
    if (wanted[axis] !== undefined) return measures.some((m) => m.i === i) ? natural[i] : wanted[axis]
    return object.size && object.size[i] !== original[i] ? object.size[i] : natural[i]
  }) as P3
  const fields = { ...item, size: size.every((n, i) => n === natural[i]) ? null : size }
  const result = await editRunning(house, { op: 'set', id, item: fields }, run, of)
  return { ...result, size }
}
