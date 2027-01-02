import { EditError, type Fields } from '../house/edit.js'
import { unknownId } from '../house/find.js'
import { errorsIn, type FindProp, type WrittenHouse } from '../house/props.js'
import { withRooms } from '../house/rooms.js'
import type { HouseObject, Recipe } from '../house/schema.js'
import { editRunning, propRunner, readOnce } from './edit.js'
import type { PropsOptions } from './fill.js'

function madeObject(object: HouseObject, of: FindProp): HouseObject {
  if (object.from === undefined) return object
  const prop = of(object)
  if (prop?.parts) return { ...object, parts: prop.parts }
  const errors = errorsIn(prop?.faults ?? []).map(({ message }) => `${object.id}: ${object.from} ${message}`)
  throw new EditError(errors.length ? errors : [`${object.id}: cannot change "${object.from}" without its parts`])
}

/** Try settings on one piece and keep the chosen ones as a single edit, also for a piece its room made. */
export async function adjusting(
  house: WrittenHouse,
  id: string,
  { read = () => undefined, before, ...work }: PropsOptions,
) {
  const run = propRunner(house, readOnce(read), work)
  let of = await run([], before?.of)
  const full = withRooms(house, of)
  const object = full.objects.find((one) => one.id === id)
  if (!object) throw new EditError([unknownId(full, id, 'object')])
  const prop = of(object)
  const { recipe } = object
  const controls = recipe?.controls ?? prop?.controls ?? []

  const make = async (changes: Recipe['values']): Promise<{ item: Fields; made: HouseObject }> => {
    // Returning to a default undoes the setting, unless a look or a room can give it a different value.
    const omitDefaults = (values: Recipe['values']) => {
      if (recipe?.file?.look || prop?.look || !house.objects.includes(object)) return
      for (const { name, initial } of controls)
        if (Object.hasOwn(changes, name) && initial === values[name]) delete values[name]
    }
    if (recipe) {
      const { adjusted } = await import('../agent/carpentry.js')
      const names = Object.values(changes).filter(
        (value): value is string => typeof value === 'string' && Object.hasOwn(house.materials, value),
      )
      const file = recipe.file
      const next =
        file && names.length
          ? { ...recipe, file: { ...file, materials: [...new Set([...(file.materials ?? []), ...names])] } }
          : recipe
      const item = await adjusted({ ...object, recipe: next }, changes, undefined)
      if (!item) throw new EditError([`${id}: its programs build nothing with these options. Try another setting`])
      omitDefaults(item.recipe.values)
      return { item, made: { ...object, ...item } }
    }
    const options = { ...object.options, ...changes }
    omitDefaults(options)
    const one = { ...object, options }
    of = await run([one], of)
    return { item: { options: Object.keys(options).length ? options : null }, made: madeObject(one, of) }
  }

  const edit = (item: Fields) => editRunning(house, { op: 'set', id, item }, run, of)
  return { object: madeObject(object, of), controls, make, edit }
}
