import { storeyAbove } from './building.js'
import { CATALOG } from './catalog.js'
import { isPattern, patternProblem } from './pattern.js'
import { closest, entries } from './find.js'
import { canMirror } from './stairs.js'
import { CSS_COLORS, FINISHES, SURFACE_FIELDS, TEXTURES } from './surface.js'
import { area, wallLength } from './plan.js'
import type { Fault } from './problem.js'
import { isOutlet, isPlug } from './lines.js'
import {
  FUSES,
  type House,
  type HouseObject,
  LINE_STATES,
  LINE_TYPES,
  LONGEST_REMARK,
  type Opening,
  type P2,
  type Rect,
  type Part,
  WIRES,
} from './schema.js'

/** Words the tools use as addresses, so nothing in the house may have them as id. */
const RESERVED = ['house', 'scene', 'outside', 'objects', 'roofs', 'zones', 'floors', 'lines', 'circuits']
const MAX_MESSAGES = 12
/** Watts of one thing: more than any house gets. */
export const MAX_POWER = 100_000

/** Says what a value must be, or nothing when it is fine. */
type Test = (value: unknown) => string | undefined
type Shape = Record<string, Test | { optional: Test }>

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const show = (v: unknown) => {
  if (v === undefined) return 'nothing'
  const text = asJson(v) ?? `a ${typeof v}`
  return text.length > 50 ? `${text.slice(0, 47)}...` : text
}
/** Nothing for what no file can hold: functions, symbols, objects that contain themselves. */
function asJson(v: unknown): string | undefined {
  try {
    return JSON.stringify(v)
  } catch {
    return undefined
  }
}
const round = (n: number) => Math.round(n * 100) / 100

const number =
  (min: number, max: number, unit = ' (metres)'): Test =>
  (v) =>
    typeof v === 'number' && v >= min && v <= max ? undefined : `a number from ${min} to ${max}${unit}`
const integer =
  (min: number, max: number): Test =>
  (v) =>
    Number.isInteger(v) && (v as number) >= min && (v as number) <= max
      ? undefined
      : `a whole number from ${min} to ${max}`
const oneOf =
  (...values: (string | number)[]): Test =>
  (v) =>
    values.includes(v as string) ? undefined : `one of ${values.map((x) => JSON.stringify(x)).join(', ')}`
const numbers =
  (names: string, min: number, max: number): Test =>
  (v) => {
    const count = names.split(',').length
    const ok = Array.isArray(v) && v.length === count && v.every((n) => !number(min, max)(n))
    return ok ? undefined : `[${names}], ${count} numbers from ${min} to ${max} (metres)`
  }
const boolean: Test = (v) => (typeof v === 'boolean' ? undefined : 'true or false')
const text: Test = (v) => (typeof v === 'string' && v.trim() ? undefined : 'a text')
const remark = {
  optional: ((v) =>
    text(v) ?? (String(v).length > LONGEST_REMARK ? `at most ${LONGEST_REMARK} characters` : undefined)) as Test,
}
const array: Test = (v) => (Array.isArray(v) ? undefined : 'an array')
const record: Test = (v) => (isRecord(v) ? undefined : 'an object')
const id: Test = (v) => {
  if (typeof v !== 'string' || !/^[a-z0-9][\w.-]*$/i.test(v)) return 'an id of letters, digits and "-"'
  return RESERVED.includes(v) ? `another word, "${v}" is reserved` : undefined
}
const point = numbers('east, north', -1000, 1000)
const outline: Test = (v) =>
  Array.isArray(v) && v.length >= 3 && v.every((p) => !point(p)) ? undefined : 'at least 3 points [east, north]'
const rect: Test = (v) => {
  const wrong = numbers('west, south, east, north', -1000, 1000)(v)
  if (wrong) return wrong
  const [w, s, e, n] = v as Rect
  return w < e && s < n ? undefined : '[west, south, east, north] with west < east and south < north'
}

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const COLOR_FUNCTION = /^(rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\([^()]+\)$/i
const surface: Test = (v) => {
  const wanted = 'a color ("#a33", "tomato"), a material ("brick") or a tinted one ("brick:#c8a27a")'
  if (typeof v !== 'string') return wanted
  if (COLOR_FUNCTION.test(v)) return undefined
  const [name = '', tint, ...rest] = v.split(':')
  if (rest.length) return wanted
  const color = (s: string) => HEX.test(s) || COLOR_FUNCTION.test(s) || /^[a-z]+$/i.test(s)
  if (name.startsWith('#')) return tint === undefined && HEX.test(name) ? undefined : wanted
  return /^[\p{L}\d][\p{L}\d _.-]*$/u.test(name) && (tint === undefined || color(tint)) ? undefined : wanted
}
const rotate: Test = (v) =>
  number(-3600, 3600)(v) && numbers('x, y, z', -3600, 3600)(v) ? 'degrees around z, or [x, y, z] degrees' : undefined
const profile: Test = (v) =>
  Array.isArray(v) && v.length >= 2 && v.length <= 400 && v.every((p) => !numbers('width, height', 0, 1)(p))
    ? undefined
    : '[[width, height], ...] from the bottom up, both as a share from 0 to 1 of the size'
const listOf =
  (test: Test, min: number, max: number, what: string): Test =>
  (v) =>
    Array.isArray(v) && v.length >= min && v.length <= max && v.every((item) => !test(item)) ? undefined : what
const flatPoint = numbers('x, z', -50, 50)
const thick: Test = (v) =>
  number(0.001, 5)(v) && numbers('width, height', 0.001, 5)(v)
    ? 'metres, or [width, height] of a flat strip'
    : undefined
const section: Test = (v) =>
  numbers('z, width, depth', -50, 50)(v) && numbers('z, width, depth, x, y', -50, 50)(v) ? 'wrong' : undefined
const recipe: Test = (v) =>
  isRecord(v) &&
  Array.isArray(v.steps) &&
  v.steps.every((step) => typeof step === 'string') &&
  Array.isArray(v.controls) &&
  v.controls.every((control) => isRecord(control) && typeof control.name === 'string') &&
  isRecord(v.values)
    ? undefined
    : 'the programs of a designed piece'
const optional = (test: Test) => ({ optional: test })

const SHAPES = {
  house: {
    version: oneOf(1),
    name: text,
    scene: record,
    materials: record,
    floors: array,
    roofs: array,
    building: optional((v) =>
      isRecord(v) &&
      !integer(0, 30)(v.storey) &&
      !integer(1, 40)(v.storeys) &&
      (v.rect === undefined || !rect(v.rect)) &&
      (v.surface === undefined || !surface(v.surface)) &&
      Object.keys(v).every((key) => ['storey', 'storeys', 'rect', 'surface'].includes(key))
        ? undefined
        : '{storey: 0 (ground floor) to 30, storeys: 1 to 40, rect: [west, south, east, north], surface}',
    ),
    objects: array,
    lines: optional(array),
    circuits: optional(array),
    underlays: optional(array),
  },
  underlay: {
    id,
    surface: text,
    floor: optional(text),
    position: point,
    rotation: optional(number(-3600, 3600, ' (degrees)')),
    size: optional(numbers('width, height', 0.1, 2000)),
    opacity: optional(number(0.05, 1, '')),
    hidden: optional(boolean),
  },
  circuit: { id, name: text, fuse: oneOf(...FUSES), wire: oneOf(...WIRES), phases: optional(oneOf(1, 3)) },
  scene: {
    time: oneOf('day', 'evening', 'night'),
    sun: optional((v) =>
      isRecord(v) && !integer(1, 12)(v.month) && !number(0, 24)(v.hour) && Object.keys(v).length === 2
        ? undefined
        : '{month: 1 to 12, hour: 0 to 24}',
    ),
    season: oneOf('summer', 'autumn', 'winter'),
    snowfall: boolean,
    ground: surface,
    plot: rect,
    zones: array,
  },
  zone: { id, name: text, note: remark, outline, surface, elevation: optional(number(0, 5)) },
  material: { image: text, size: numbers('width, height', 0.01, 100), roughness: optional(number(0, 1, '')) },
  floor: { id, name: text, height: number(0.5, 10), elevation: optional(number(-6, 60)), walls: array, rooms: array },
  wall: {
    id,
    from: point,
    to: point,
    thickness: number(0.02, 1.5),
    exterior: boolean,
    surface: optional(surface),
    openings: array,
  },
  opening: {
    id,
    type: oneOf('window', 'door', 'glassdoor', 'passage', 'garage'),
    at: number(0, 200),
    width: number(0.2, 12),
    height: number(0.2, 8),
    sill: number(0, 8),
    surface: optional(surface),
    hinge: optional(oneOf('left', 'right')),
    panes: optional(integer(1, 12)),
    shutters: optional(surface),
    open: optional(boolean),
  },
  room: { id, name: text, note: remark, outline, floor: surface, walls: surface, open: optional(boolean) },
  roof: {
    id,
    type: oneOf('gable', 'hip', 'shed', 'flat'),
    rect,
    eaves: number(0, 60),
    pitch: number(0, 75, ' (degrees)'),
    ridge: optional(oneOf('x', 'y')),
    fall: optional(oneOf('north', 'east', 'south', 'west')),
    thickness: optional(number(0.02, 1)),
    overhang: number(0, 3),
    surface,
    lights: optional(surface),
    items: array,
  },
  roofItem: {
    id,
    type: oneOf('chimney', 'skylight', 'solar'),
    position: point,
    size: numbers('along the ridge, up the slope', 0.1, 30),
    surface: optional(surface),
  },
  object: {
    id,
    type: text,
    name: optional(text),
    note: remark,
    floor: optional(text),
    position: point,
    rotation: number(-3600, 3600, ' (degrees)'),
    size: optional(numbers('width, depth, height', 0.005, 100)),
    lift: optional(number(-3, 60)),
    surface: optional(surface),
    accent: optional(surface),
    on: optional(boolean),
    power: optional(number(-MAX_POWER, MAX_POWER, ' (watts, negative = it feeds in)')),
    outlet: optional(text),
    circuit: optional(text),
    turn: optional(number(-360, 360, ' (degrees)')),
    parts: optional(array),
    recipe: optional(recipe),
  },
  line: {
    id,
    type: oneOf(...LINE_TYPES),
    name: optional(text),
    note: remark,
    floor: text,
    path: listOf(
      numbers('east, north, height above the floor', -1000, 1000),
      2,
      300,
      '2 to 300 points [east, north, height above the floor]',
    ),
    state: oneOf(...LINE_STATES),
  },
  part: {
    name: optional(text),
    shape: oneOf('box', 'cylinder', 'sphere', 'cone', 'cushion', 'turned', 'tube', 'outline', 'body', 'text', 'piece'),
    size: optional(numbers('x, y, z', 0.001, 50)),
    at: optional(numbers('x, y, z', -50, 50)),
    rotate: optional(rotate),
    round: optional(number(0, 5)),
    top: optional(number(0, 10, ' (1 = as wide as below)')),
    profile: optional(profile),
    path: optional(listOf(numbers('x, y, z', -50, 50), 2, 400, '2 to 400 points [x, y, z]')),
    thick: optional(thick),
    closed: optional(boolean),
    sharp: optional(boolean),
    outline: optional(listOf(flatPoint, 3, 200, '3 to 200 corners [x, z] seen from the front')),
    holes: optional(
      listOf(listOf(flatPoint, 3, 200, 'corners'), 1, 60, 'a list of holes, each at least 3 corners [x, z]'),
    ),
    smooth: optional(boolean),
    flat: optional(boolean),
    sections: optional(
      listOf(
        section,
        2,
        60,
        'at least 2 cross-sections [z, width, depth] or [z, width, depth, x, y] from the bottom up',
      ),
    ),
    square: optional(number(0, 1, '')),
    hollow: optional(number(0.001, 1)),
    text: optional(text),
    font: optional(oneOf('plain', 'serif', 'hand')),
    piece: optional(text),
    accent: optional(surface),
    mirror: optional(oneOf('x', 'y', 'xy')),
    surface: optional(surface),
    glow: optional(boolean),
  },
} satisfies Record<string, Shape>

/** What a shape can't do without. */
const NEEDED: Record<Part['shape'], (keyof Part)[]> = {
  box: ['size', 'surface'],
  cylinder: ['size', 'surface'],
  sphere: ['size', 'surface'],
  cone: ['size', 'surface'],
  cushion: ['size', 'surface'],
  turned: ['size', 'surface', 'profile'],
  tube: ['path', 'thick', 'surface'],
  outline: ['outline', 'thick', 'surface'],
  body: ['sections', 'surface'],
  text: ['size', 'surface', 'text'],
  piece: ['piece'],
}

/** What people write for our field names. */
const ALIASES: Record<string, string> = { color: 'surface', colour: 'surface', material: 'surface', label: 'name' }

/** Problems of a house file, for a person or a model to fix; empty = valid. At most a dozen. */
export function validateHouse(value: unknown): string[] {
  const problems = houseFaults(value).map(({ message }) => message)
  if (problems.length <= MAX_MESSAGES) return problems
  return [...problems.slice(0, MAX_MESSAGES - 1), `... and ${problems.length - MAX_MESSAGES + 1} more problems`]
}

/** Notes a problem of `item`, or of a field of it; `where` is how a person calls that. */
type Say = (where: string, message: string, item: unknown, key?: string | number) => void

/** All the problems, with where they are. */
export function houseFaults(value: unknown): Fault[] {
  const problems: Fault[] = []
  const say: Say = (where, message, item, key) => problems.push({ message: `${where}: ${message}`, item, key })

  /** Checks the fields of one thing, `around[key]`; true when its lists may be walked. */
  function check(
    item: unknown,
    where: string,
    kind: keyof typeof SHAPES,
    around?: unknown,
    key?: string | number,
  ): item is Record<string, unknown> {
    if (!isRecord(item)) {
      say(where, `must be an object, got ${show(item)}`, around, key)
      return false
    }
    const shape: Shape = SHAPES[kind]
    for (const [field, rule] of Object.entries(shape)) {
      const isOptional = typeof rule !== 'function'
      if (isOptional && item[field] === undefined) continue
      const expected = (isOptional ? rule.optional : rule)(item[field])
      if (expected) say(where, `${field} must be ${expected}, got ${show(item[field])}`, item, field)
    }
    for (const field of Object.keys(item)) {
      if (Object.hasOwn(shape, field)) continue
      const near = ALIASES[field] && ALIASES[field] in shape ? [ALIASES[field]] : closest(field, Object.keys(shape), 1)
      say(
        where,
        `unknown field "${field}"${near.length ? `, did you mean "${near[0]}"?` : `; fields: ${Object.keys(shape).join(', ')}`}`,
        item,
        field,
      )
    }
    return true
  }
  function each(
    list: unknown,
    parent: string,
    kind: keyof typeof SHAPES,
    then?: (item: Record<string, unknown>, where: string) => void,
  ) {
    if (!Array.isArray(list)) return
    list.forEach((item, i) => {
      const called = isRecord(item) ? (kind === 'part' ? item.name : item.id) : undefined
      const name = typeof called === 'string' ? `"${called}"` : i + 1
      const where = `${parent}${kind === 'roofItem' ? 'item' : kind} ${name}`
      if (check(item, where, kind, list, i)) then?.(item, where)
    })
  }

  if (!check(value, 'house', 'house')) return problems
  if (isRecord(value.scene) && check(value.scene, 'scene', 'scene')) each(value.scene.zones, '', 'zone')
  if (isRecord(value.materials)) {
    for (const [name, item] of Object.entries(value.materials)) {
      check(item, `material "${name}"`, 'material', value.materials, name)
      const image = isRecord(item) && typeof item.image === 'string' ? item.image : ''
      const problem = isPattern(image) ? patternProblem(image) : undefined
      if (problem) say(`material "${name}"`, problem, item, 'image')
      if (surface(name) || name.includes(':'))
        say(`material "${name}"`, 'its name must be letters, digits and "-"', item)
    }
  }
  each(value.floors, '', 'floor', (floor, where) => {
    each(floor.walls, `${where}, `, 'wall', (wall, at) => each(wall.openings, `${at}, `, 'opening'))
    each(floor.rooms, `${where}, `, 'room')
  })
  each(value.roofs, '', 'roof', (roof, where) => each(roof.items, `${where}, `, 'roofItem'))
  each(value.objects, '', 'object', (object, where) => each(object.parts, `${where}, `, 'part'))
  each(value.lines, '', 'line')
  each(value.circuits, '', 'circuit')
  each(value.underlays, '', 'underlay')

  // How things fit together is only worth a look when every field is what it should be.
  if (!problems.length) checkRelations(value as unknown as House, say)
  return problems
}

/** Problems of a piece of furniture on its own, without a place. */
export function validateObject(piece: Record<string, unknown>): string[] {
  const house: House = {
    version: 1,
    name: 'any',
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [-9, -9, 9, 9], zones: [] },
    materials: {},
    floors: [{ id: 'floor', name: 'any', height: 3, walls: [], rooms: [] }],
    roofs: [],
    objects: [{ ...piece, id: 'piece', position: [0, 0], rotation: 0 } as unknown as HouseObject],
  }
  return validateHouse(house)
}

const isPlain = (name: string) =>
  CSS_COLORS.has(name.toLowerCase()) || Object.hasOwn(TEXTURES, name) || Object.hasOwn(FINISHES, name)

function checkRelations(house: House, say: Say) {
  if (!house.floors.length) say('house', 'floors must have at least one floor', house, 'floors')

  const { building } = house
  if (building && storeyAbove(house) > building.storeys)
    say(
      'building',
      `has ${building.storeys} storeys, too few for a flat on storey ${building.storey}`,
      building,
      'storeys',
    )

  const seen = new Map<string, string>()
  for (const { kind, id, item } of entries(house)) {
    const other = seen.get(id)
    if (other)
      say(`${kind} "${id}"`, `the id is already in use (${other}); ids are unique in the whole house`, item, 'id')
    seen.set(id, kind)
  }

  const ccw = (where: string, item: { outline: P2[] }) => {
    const size = area(item.outline)
    if (Math.abs(size) < 0.01) say(where, 'outline has no area', item, 'outline')
    else if (size < 0)
      say(where, 'outline must run counter-clockwise; reverse the order of its points', item, 'outline')
  }
  for (const zone of house.scene.zones) ccw(`zone "${zone.id}"`, zone)

  for (const floor of house.floors) {
    for (const room of floor.rooms) ccw(`room "${room.id}"`, room)
    for (const wall of floor.walls) {
      const length = wallLength(wall)
      if (length < 0.05) say(`wall "${wall.id}"`, 'from and to are the same point', wall, 'to')
      wall.openings.forEach((opening, i) => {
        const where = `opening "${opening.id}"`
        const half = opening.width / 2
        if (opening.width > length + 0.001) {
          say(
            where,
            `is ${opening.width} m wide, but wall "${wall.id}" is only ${round(length)} m long`,
            opening,
            'width',
          )
        } else if (opening.at - half < -0.001 || opening.at + half > length + 0.001) {
          say(
            where,
            `sticks out of wall "${wall.id}" (${round(length)} m long): at must be from ${round(half)} to ${round(length - half)}, got ${opening.at}`,
            opening,
            'at',
          )
        }
        if (opening.sill + opening.height > floor.height + 0.001) {
          say(
            where,
            `sill + height is ${round(opening.sill + opening.height)}, but the wall is ${floor.height} m high`,
            opening,
            'height',
          )
        }
        for (const other of wall.openings.slice(i + 1)) {
          if (openingsOverlap(opening, other)) {
            say(
              where,
              `overlaps "${other.id}" in wall "${wall.id}": centres ${round(Math.abs(opening.at - other.at))} m apart, need ${round(half + other.width / 2)}`,
              opening,
              'at',
            )
          }
        }
      })
    }
  }

  for (const roof of house.roofs) {
    const [w, s, e, n] = roof.rect
    for (const item of roof.items) {
      const [x, y] = item.position
      if (x < w || x > e || y < s || y > n) {
        say(
          `roof item "${item.id}"`,
          `position must be on roof "${roof.id}": x ${w} to ${e}, y ${s} to ${n}`,
          item,
          'position',
        )
      }
    }
  }

  for (const object of house.objects) {
    const where = `object "${object.id}"`
    if (!Object.hasOwn(CATALOG, object.type)) {
      const near = closest(object.type, Object.keys(CATALOG))
      const hint = near.length ? `did you mean ${near.map((t) => `"${t}"`).join(', ')}?` : 'use "custom" with parts'
      say(where, `there is no type "${object.type}"; ${hint}`, object, 'type')
    }
    if (object.type === 'custom' && !object.parts?.length) say(where, 'type "custom" needs parts', object, 'parts')
    for (const [i, part] of (object.parts ?? []).entries()) {
      const at = `${where}, part ${part.name ? `"${part.name}"` : i + 1}`
      for (const field of NEEDED[part.shape]) {
        if (part[field] === undefined) say(at, `shape "${part.shape}" needs ${field}`, part, field)
      }
      if (part.piece !== undefined && (part.piece === 'custom' || !Object.hasOwn(CATALOG, part.piece))) {
        const near = closest(part.piece, Object.keys(CATALOG))
        say(
          at,
          `piece must be a type from the catalog${near.length ? `, such as ${near.join(', ')}` : ''}`,
          part,
          'piece',
        )
      }
      if (part.sections?.some(([z], n, all) => n > 0 && z! <= all[n - 1]![0]!)) {
        say(
          at,
          'sections must go upwards: every z higher than the one before; turn the part with rotate',
          part,
          'sections',
        )
      }
    }
    if (object.turn !== undefined && !canMirror(object.type))
      say(where, 'only stairs that wind have a turn', object, 'turn')
    if (object.type !== 'custom' && (object.parts || object.recipe))
      say(where, 'parts are only for type "custom"', object, object.parts ? 'parts' : 'recipe')
    if (object.floor !== undefined && !house.floors.some((f) => f.id === object.floor)) {
      const ids = house.floors.map((f) => `"${f.id}"`).join(', ')
      say(where, `floor must be one of ${ids}, or left out for outside; got "${object.floor}"`, object, 'floor')
    }
  }

  const plugs = house.objects.filter((o) => isPlug(o.type)).map((o) => o.id)
  const circuits = (house.circuits ?? []).map((one) => one.id)
  for (const object of house.objects) {
    const where = `object "${object.id}"`
    const { outlet, circuit } = object
    const known = (ids: string[]) => (ids.length ? ids.slice(0, 8).join(', ') : 'none yet')
    if (outlet !== undefined && !plugs.includes(outlet))
      say(
        where,
        `outlet must be the id of a socket or a lampoutlet (${known(plugs)}), got "${outlet}"`,
        object,
        'outlet',
      )
    if (outlet !== undefined && isOutlet(object.type))
      say(where, 'an outlet is not plugged into another one', object, 'outlet')
    if (object.power !== undefined && isOutlet(object.type))
      say(where, 'power belongs to what is plugged in, not to the outlet', object, 'power')
    if (circuit === undefined) continue
    if (object.type === 'fusebox') say(where, 'the fuse box has no circuit: all of them begin there', object, 'circuit')
    else if (outlet !== undefined)
      say(where, 'has an outlet, or a circuit when it is wired to it directly, not both', object, 'circuit')
    else if (!circuits.includes(circuit))
      say(where, `circuit must be the id of a circuit (${known(circuits)}), got "${circuit}"`, object, 'circuit')
  }

  const floors = house.floors.map((f) => f.id)
  const known = floors.map((one) => `"${one}"`).join(', ')
  for (const line of house.lines ?? []) {
    if (!floors.includes(line.floor))
      say(`line "${line.id}"`, `floor must be one of ${known}, got "${line.floor}"`, line, 'floor')
  }
  for (const underlay of house.underlays ?? []) {
    const { floor, surface: picture } = underlay
    const where = `underlay "${underlay.id}"`
    if (floor !== undefined && !floors.includes(floor))
      say(where, `floor must be one of ${known}, or left out for the ground; got "${floor}"`, underlay, 'floor')
    // One that the house doesn't have (yet) shows as grey.
    if (!Object.hasOwn(house.materials, picture) && (/[#(:]/.test(picture) || isPlain(picture)))
      say(
        where,
        `surface must be the name of a photo material of the house, not a color; got ${show(picture)}`,
        underlay,
        'surface',
      )
  }
}

export function openingsOverlap(a: Opening, b: Opening): boolean {
  return (
    Math.abs(a.at - b.at) < (a.width + b.width) / 2 - 0.001 &&
    a.sill < b.sill + b.height - 0.001 &&
    b.sill < a.sill + a.height - 0.001
  )
}

/**
 * Surfaces that are neither a color nor one of the `known` materials nor a photo material of the
 * house. `ids` limits it to some things. Only a warning: the renderer has a fallback.
 */
export const surfaceWarnings = (house: House, known: Iterable<string>, ids?: Iterable<string>): string[] =>
  surfaceFaults(house, known, ids).map(({ message }) => message)

/** Of the same mistake in several places of a thing only the first one. */
export function surfaceFaults(house: House, known: Iterable<string>, ids?: Iterable<string>): Fault[] {
  const names = new Set([...known, ...Object.keys(house.materials), 'multi'])
  const only = ids && new Set(ids)
  const out = new Map<string, Fault>()
  const say = (message: string, item: unknown, key: string) => {
    if (!out.has(message)) out.set(message, { message, item, key })
  }
  const check = (id: string, item: object, key: string) => {
    const value = (item as Record<string, unknown>)[key]
    if (typeof value !== 'string' || !value) return

    if (value.startsWith('#') || value.includes('(')) return
    const [name = '', tint] = value.split(':')
    const isColor = tint === undefined && CSS_COLORS.has(name.toLowerCase())
    if (!isColor && !names.has(name)) {
      const near = closest(name, [...names, ...CSS_COLORS])
      const hint = near.length ? near.join(', ') : [...names].join(', ')
      say(`${id}: there is no material or color "${name}"; try ${hint}`, item, key)
    } else if (tint && !tint.startsWith('#') && !tint.includes('(') && !CSS_COLORS.has(tint.toLowerCase())) {
      say(`${id}: "${tint}" is not a color`, item, key)
    }
  }
  for (const { kind, id, item } of entries(house)) {
    if (kind === 'house' || kind === 'floor' || (only && !only.has(id))) continue
    for (const field of SURFACE_FIELDS) {
      if (field === 'floor' && kind !== 'room') continue
      check(id, item, field)
    }
    if (kind === 'object') for (const part of item.parts ?? []) check(id, part, 'surface')
  }
  return [...out.values()]
}
