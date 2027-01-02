import { CATALOG } from '../house/catalog.js'
import { EditError, type EditResult } from '../house/edit.js'
import { type FindProp, refuseFilled, type WrittenHouse } from '../house/props.js'
import { withRooms } from '../house/rooms.js'
import type { Control, HouseObject } from '../house/schema.js'
import { isPlainColor, MATERIAL_NAMES, splitSurface } from '../house/surface.js'
import { joined } from '../sandbox/words.js'
import { adjusting } from './adjust.js'
import { isWood, ready, WOODS } from './colors.js'
import { standardPattern } from './standard.js'
import { checkPattern, type PropsOptions } from './fill.js'

const STYLE_MEANINGS = ['color', 'material', 'era'] as const
type Style = Partial<Record<(typeof STYLE_MEANINGS)[number], string>>

function surfaceOf(house: WrittenHouse, object: HouseObject, { color, material, era }: Style): string {
  const { id, type } = object
  if (era !== undefined) throw new EditError([`${id}: no era, this type takes color or material on its surface`])
  const names = { ...MATERIAL_NAMES, ...house.materials }
  if (material !== undefined && !Object.hasOwn(names, material))
    throw new EditError([`${id}: no ${material}, its material can be ${joined(Object.keys(names))}`])
  const was = object.surface ?? CATALOG[type]!.surface
  const { name, tint } = splitSurface(was)
  const base = material ?? (isPlainColor(was) ? undefined : name)
  const paint = color ?? tint
  const next = base && paint ? `${base}:${paint}` : (base ?? paint!)
  if (next === was) throw new EditError([`${id}: its surface is already ${was}`])
  return next
}

function settings(
  house: WrittenHouse,
  { id, recipe }: HouseObject,
  controls: Control[],
  wanted: Style,
): Record<string, string> {
  const { material } = wanted
  const paint = controls.find((one) => one.means === 'color')
  if (
    material &&
    paint &&
    (!recipe || recipe.file) &&
    (Object.hasOwn(house.materials, material) || ready(paint.name, paint).includes(material))
  ) {
    if (wanted.color) throw new EditError([`${id}: ${paint.name} takes either a color or "${material}". Give only one`])
    const finish = controls.find((one) => one.means === 'material')
    const wood = isWood(paint.name, paint) && finish?.options?.includes('wood')
    wanted = { ...wanted, color: material, material: wood ? 'wood' : undefined }
  }
  const values: [string, string][] = []
  for (const means of STYLE_MEANINGS) {
    const value = wanted[means]
    if (value === undefined) continue
    const control = controls.find((one) => one.means === means)
    if (!control) {
      const names = controls.map((one) => (one.means ? `${one.name} (${one.means})` : one.name))
      const how = names.length
        ? `set an option by name: ${names.join(', ')}`
        : 'choose another piece or change its parts'
      throw new EditError([`${id}: no ${means} option, ${how}`])
    }
    const { name, options = [] } = control
    if (means !== 'color' && !options.includes(value))
      throw new EditError([`${id}: no ${value}, its ${name} can be ${joined(options)}`])
    values.push([name, value])
  }
  return Object.fromEntries(values)
}

function checkStyle(id: string, wanted: Style) {
  if (!wanted || Object.values(wanted).every((v) => v === undefined))
    throw new EditError([`${id}: give a color, material or era`])
  for (const [key, value] of Object.entries(wanted)) {
    if (!STYLE_MEANINGS.some((one) => one === key))
      throw new EditError([`${id}: use color, material or era instead of "${key}"`])
    if (value === undefined) continue
    if (typeof value !== 'string' || !value.trim()) throw new EditError([`${id}: ${key} must be a text`])
    if (key === 'color' && !/^#[0-9a-f]{6}$/i.test(value))
      throw new EditError([`${id}: give color as "#rrggbb", such as "#b3261e"`])
  }
}

/** Change one object through the options of the piece its look chose. Pass the file reader and last result as for resizeObject. */
export async function restyleObject(
  house: WrittenHouse,
  id: string,
  wanted: Style,
  options: PropsOptions = {},
): Promise<EditResult & { of: FindProp }> {
  refuseFilled(house)
  checkStyle(id, wanted)
  const { object, controls, make, edit } = await adjusting(house, id, options)
  const { recipe, from, type } = object
  if (!recipe && from === undefined) {
    if (type !== 'custom') return edit({ surface: surfaceOf(house, object, wanted) })
    throw new EditError([
      `${id}: these parts are written by hand. Set their surfaces or use a piece with marked options`,
    ])
  }
  const changes = settings(house, object, controls, wanted)
  const { item } = await make(changes)
  const result = await edit(item)
  const next = withRooms(result.house, result.of).objects.find((one) => one.id === id)
  const parts = next && (result.of(next)?.parts ?? next.parts)
  if (!parts || JSON.stringify(parts) === JSON.stringify(object.parts))
    throw new EditError([
      `${id}: ${Object.keys(changes).join(', ')} changed no parts. Check its settings and changes by hand`,
    ])
  // A frozen piece has no file left to ask for this drawing on the next fill.
  const paint = controls.find((one) => one.means === 'color')
  const wood = paint && isWood(paint.name, paint) && changes[paint.name]
  if (recipe?.file && wood && WOODS.includes(wood) && !Object.hasOwn(house.materials, wood)) {
    const { text } = (await standardPattern('wood'))!
    const { material, problems } = await checkPattern(text, { ...options, options: { kind: wood }, seed: wood })
    if (!material) throw new EditError(problems.map(({ message }) => message))
    result.house.materials[wood] = material
  }
  return result
}
