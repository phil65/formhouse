/** What of a thing can be given another color by hand, and how. */
import { CATALOG } from './catalog.js'
import { find } from './find.js'
import { readObject } from './keep.js'
import { roomAt } from './plan.js'
import type { House, HouseObject, P2, Part, Recipe, Surface, Wall } from './schema.js'
import { isPlainColor, MATERIAL_NAMES, splitSurface } from './surface.js'

type Field = 'surface' | 'accent' | 'shutters' | 'trim' | 'floor' | 'walls'
/** Which materials make sense there. */
export type Family = 'thing' | 'facade' | 'walls' | 'floor' | 'roof' | 'ground' | 'trim'

export interface Slot {
  name: 'color' | 'second' | 'part' | 'facade' | 'walls' | 'floor' | 'frame' | 'shutters' | 'trim' | 'door' | 'roof'
  /** The room of the walls, or the name of the part. */
  of?: string
  value: Surface
  family: Family
  field: Field
  /** The thing itself, then those that look the same. */
  ids: string[]
  /** Those usually change together. */
  together: boolean
  /** Only of a designed piece: the parts, by their place in the list. */
  parts?: number[]
}

/** '' = only a color. */
export const MATERIALS: Record<Family, string[]> = {
  thing: [
    '',
    'wood',
    'fabric',
    'velvet',
    'knit',
    'leather',
    'wicker',
    'marble',
    'brass',
    'checked',
    'stripes',
    'floral',
  ],
  facade: ['plaster', 'brick', 'stone', 'planks'],
  walls: ['', 'brick', 'stone', 'planks', 'tiles', 'stripes', 'floral'],
  floor: ['parquet', 'planks', 'tiles', 'marble', 'stone', 'cork', 'concrete', 'fabric'],
  roof: ['rooftiles', 'metal', 'concrete', 'gravel'],
  ground: ['paving', 'gravel', 'planks', 'grass', 'stone', 'concrete'],
  trim: ['', 'wood', 'metal'],
}

/** Their own color is what one wants of them; the others keep the color that was there. */
const NATURAL =
  /^(wood|planks|parquet|leather|wicker|marble|brass|brick|stone|cork|concrete|gravel|grass|paving|rooftiles|metal)$/

const known = (name: string) => Object.hasOwn(MATERIAL_NAMES, name)

/** The material of a surface as in `MATERIALS`; a photo of the house's own is none of them. */
export function materialOf(surface: Surface): string {
  return isPlainColor(surface) ? '' : splitSurface(surface).name
}

export function withColor(surface: Surface, color: string, family: Family): Surface {
  const material = materialOf(surface)
  // A photo has no other color: the first of the usual materials takes its place.
  const base = material === '' || known(material) ? material : MATERIALS[family][0]!
  return base ? `${base}:${color}` : color
}

export function withMaterial(surface: Surface, material: string): Surface {
  const color = isPlainColor(surface) ? surface : splitSurface(surface).tint
  const before = materialOf(surface)
  if (!material) return color ?? '#efe9dd'
  return color && !NATURAL.test(material) && !NATURAL.test(before) ? `${material}:${color}` : material
}

/** What can be colored of the thing with this id; [] when nothing. */
export function slotsOf(house: House, id: string): Slot[] {
  const found = find(house, id)
  switch (found?.kind) {
    case 'house':
      return found.item.trim && found.item.trim !== 'none'
        ? [{ name: 'trim', value: found.item.trim, family: 'trim', field: 'trim', ids: ['house'], together: false }]
        : []
    case 'object':
      return objectSlots(house, found.item)
    case 'wall':
      return wallSlots(house, found.item, found.floor)
    case 'room':
      return [
        { name: 'floor', value: found.item.floor, family: 'floor', field: 'floor', ids: [id], together: false },
        { name: 'walls', value: found.item.walls, family: 'walls', field: 'walls', ids: [id], together: false },
        ...(found.item.trim && found.item.trim !== 'none'
          ? [
              {
                name: 'trim' as const,
                value: found.item.trim,
                family: 'trim' as const,
                field: 'trim' as const,
                ids: [id],
                together: false,
              },
            ]
          : []),
      ]
    case 'opening': {
      const { type } = found.item
      const all = house.floors.flatMap((f) => f.walls.flatMap((w) => w.openings.map((o) => ({ o, w }))))
      const alike = (field: 'surface' | 'shutters' | 'trim') => [
        id,
        ...all
          .filter(({ o, w }) => o.id !== id && o.type === type && w.exterior === found.wall.exterior)
          .filter(({ o }) => o[field] === found.item[field])
          .map(({ o }) => o.id),
      ]
      const trim =
        found.item.trim && found.item.trim !== 'none'
          ? [
              {
                name: 'trim' as const,
                value: found.item.trim,
                family: 'trim' as const,
                field: 'trim' as const,
                ids: alike('trim'),
                together: true,
              },
            ]
          : []
      if (type === 'passage') return trim
      const door = type === 'door' || type === 'garage'
      const own: Slot = {
        name: door ? 'door' : 'frame',
        value: found.item.surface ?? (type === 'door' ? 'wood' : '#f4f1ea'),
        family: 'trim',
        field: 'surface',
        ids: alike('surface'),
        together: !door,
      }
      if (!found.item.shutters) return [...trim, own]
      const { shutters } = found.item
      return [
        ...trim,
        {
          name: 'shutters',
          value: shutters,
          family: 'trim',
          field: 'shutters',
          ids: alike('shutters'),
          together: true,
        },
        own,
      ]
    }
    case 'roof':
      return [{ name: 'roof', value: found.item.surface, family: 'roof', field: 'surface', ids: [id], together: false }]
    case 'roofItem':
      if (found.item.type !== 'chimney') return []
      return [
        {
          name: 'color',
          value: found.item.surface ?? 'brick',
          family: 'facade',
          field: 'surface',
          ids: [id],
          together: false,
        },
      ]
    case 'zone':
      return [
        { name: 'floor', value: found.item.surface, family: 'ground', field: 'surface', ids: [id], together: false },
      ]
    default:
      return []
  }
}

function objectSlots(house: House, object: HouseObject): Slot[] {
  // Its colors are among the controls of its file.
  if (object.from !== undefined) return []
  if (object.parts?.length) return partSlots(object)
  const entry = CATALOG[object.type]
  const slots: Slot[] = []
  for (const [field, name] of [
    ['surface', 'color'],
    ['accent', 'second'],
  ] as const) {
    const value = object[field] ?? entry?.[field]
    // "multi" (lights of many colors) and the like are no color.
    if (!value || !(isPlainColor(value) || known(materialOf(value)) || house.materials[materialOf(value)])) continue
    const alike = house.objects.filter(
      (o) => o.id !== object.id && o.type === object.type && (o[field] ?? entry?.[field]) === value && !o.parts,
    )
    const ids = [object.id, ...alike.map((o) => o.id)]
    slots.push({ name, value, family: 'thing', field, ids, together: false })
  }
  return slots
}

/** The colors of a designed piece, the most used first. */
export function partSlots(object: HouseObject): Slot[] {
  const colors = new Map<Surface, number[]>()
  for (const [i, { surface }] of (object.parts ?? []).entries()) {
    if (surface) colors.set(surface, [...(colors.get(surface) ?? []), i])
  }
  return [...colors]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 5)
    .map(([value, parts]) => {
      const names = parts.map((i) => object.parts![i]!.name).filter((name) => name !== undefined)
      return {
        name: 'part',
        ...(names.length && { of: `${names[0]!}${names.length > 1 ? ' …' : ''}` }),
        value,
        family: 'thing',
        field: 'surface',
        ids: [object.id],
        together: false,
        parts,
      }
    })
}

function wallSlots(house: House, wall: Wall, floor: House['floors'][number]): Slot[] {
  const slots: Slot[] = []
  if (wall.exterior) {
    const value = wall.surface ?? 'plaster'
    const alike = house.floors.flatMap((f) =>
      f.walls.filter((w) => w.id !== wall.id && w.exterior && (w.surface ?? 'plaster') === value),
    )
    const ids = [wall.id, ...alike.map((w) => w.id)]
    slots.push({ name: 'facade', value, family: 'facade', field: 'surface', ids, together: true })
  }
  // The rooms on both sides, looked for along the wall.
  const [dx, dy] = [wall.to[0] - wall.from[0], wall.to[1] - wall.from[1]]
  const length = Math.hypot(dx, dy) || 1
  const off = wall.thickness / 2 + 0.1
  const rooms = new Set(
    [0.2, 0.5, 0.8].flatMap((t) =>
      [off, -off].map((by) => {
        const point: P2 = [wall.from[0] + dx * t - (dy / length) * by, wall.from[1] + dy * t + (dx / length) * by]
        return roomAt(floor, point)
      }),
    ),
  )
  for (const room of rooms) {
    if (room)
      slots.push({
        name: 'walls',
        of: room.name,
        value: room.walls,
        family: 'walls',
        field: 'walls',
        ids: [room.id],
        together: false,
      })
  }
  return slots
}

/** What a slot looks like now; undefined when it is gone. `id`: the thing the slots were asked for. */
export function valueOf(house: House, id: string, slot: Slot): Surface | undefined {
  if (slot.parts) return house.objects.find((o) => o.id === id)?.parts?.[slot.parts[0]!]?.surface
  return slotsOf(house, id).find((s) => s.name === slot.name && s.ids[0] === slot.ids[0])?.value
}

/** The ops that give a slot this surface; `all`: also what looked the same. */
export function paintOps(house: House, slot: Slot, surface: Surface, all: boolean): object[] {
  if (slot.parts) {
    const object = house.objects.find((o) => o.id === slot.ids[0])
    return object ? [{ op: 'set', id: object.id, item: recolored(object, slot.parts, surface) }] : []
  }
  const ids = all ? slot.ids : slot.ids.slice(0, 1)
  return ids.filter((id) => find(house, id)).map((id) => ({ op: 'set', id, item: { [slot.field]: surface } }))
}

const MARK = '// painted by hand '
/** What stands behind the mark; in older files without the last two. */
interface Painted {
  from: string
  to: string
  of?: string
  count?: number
  names: string[] | null
}

/**
 * Another surface for some parts. A piece that was made by programs gets one more, so that its sliders go on
 * working and leave the color.
 */
export function recolored(object: HouseObject, which: number[], surface: Surface): { parts: Part[]; recipe?: Recipe } {
  const old = object.parts ?? []
  const parts = old.map((part, i) => (which.includes(i) ? { ...part, surface } : part))
  const { recipe } = object
  const first = old[which[0]!]
  if (!recipe || !first?.surface) return { parts }
  const steps = [...recipe.steps]
  // All that have this color, however many there will be; else those by name.
  let names: string[] | null = old.every((part, i) => part.surface !== first.surface || which.includes(i))
    ? null
    : which.flatMap((i) => old[i]!.name ?? [])
  let from = first.surface
  // Choosing goes on: the last choice for the same parts counts. Others may have had the color it gave them.
  const [head = ''] = steps.at(-1)?.split('\n', 1) ?? []
  const made = head.startsWith(MARK) ? (readObject(head.slice(MARK.length)) as Painted | undefined) : undefined
  if (made && made.to === from && made.of === first.name && made.count === which.length) {
    ;({ from, names } = made)
    steps.pop()
  }
  const [is, to] = [JSON.stringify(from), JSON.stringify(surface)]
  steps.push(
    `${MARK}${JSON.stringify({ from, to: surface, of: first.name, count: which.length, names })}\n` +
      `for (const p of parts()) if (p.surface === ${is}${names ? ` && ${JSON.stringify(names)}.includes(p.name)` : ''}) part(p.name, {surface: ${to}})`,
  )
  return { parts, recipe: { ...recipe, steps } }
}
