/** The fields of everything in a house file and what may be in them, as a check with words and as a JSON Schema. */
import { AXES, MEANINGS } from '../sandbox/options.js'
import {
  boolean,
  boundedFlat,
  type FlatLimit,
  FlatLimitError,
  integer,
  isRecord,
  type JsonSchema,
  number,
  test,
  type Test,
} from '../sandbox/values.js'
import { SPECIES } from '../scenery/species.js'
import { CATALOG } from './catalog.js'
import { MOST_COPIES } from './expand.js'
import { changesFault, isPieceChoice, isPieceChoices, lookFault, MOST_LAID, MOST_OFTEN } from './look.js'
import { HEAVIEST, MASS_SCHEMA, massFault, MATERIAL_SCHEMA, materialFault } from './material.js'
import { PRODUCT_SCHEMA, productFault } from './product.js'
import { SOLID } from './solids.js'
import { FUSES, LINE_STATES, LINE_TYPES, LONGEST_REMARK, type Rect, WIRES } from './schema.js'

export {
  boolean,
  boundedFlat,
  type FlatLimit,
  FlatLimitError,
  integer,
  isRecord,
  type JsonSchema,
  number,
  test,
  type Test,
}
export type Shape = Record<string, Test | { optional: Test }>

/** Words the tools use as addresses, so nothing in the house may have them as id. */
export const RESERVED = ['house', 'scene', 'outside', 'objects', 'roofs', 'zones', 'floors', 'lines', 'circuits']
/** Watts of one thing: more than any house gets. */
export const MAX_POWER = 100_000
/** Metres of a part, and from the middle of its thing: a roof over a stadium. As far as a camera sees at least. */
export const LONGEST_PART = 400

const oneOf = (...values: (string | number)[]): Test =>
  test({ enum: values }, (v) =>
    values.includes(v as string) ? undefined : `one of ${values.map((x) => JSON.stringify(x)).join(', ')}`,
  )
const numbers = (names: string, min: number, max: number): Test => {
  const one = number(min, max)
  const count = names.split(',').length
  const schema = { type: 'array', items: one.schema, minItems: count, maxItems: count, description: `[${names}]` }
  return test(schema, (v) =>
    Array.isArray(v) && v.length === count && v.every((n) => !one(n))
      ? undefined
      : `[${names}], ${count} numbers from ${min} to ${max} (metres)`,
  )
}
/** One of two forms. */
const either = (a: Test, b: Test, what: string): Test =>
  test({ anyOf: [a.schema, b.schema] }, (v) => (a(v) && b(v) ? what : undefined))
const listOf = (item: Test, min: number, max: number, what: string): Test =>
  test({ type: 'array', items: item.schema, minItems: min, maxItems: max }, (v) =>
    Array.isArray(v) && v.length >= min && v.length <= max && v.findIndex((one) => item(one)) < 0 ? undefined : what,
  )

/** Checked by who reads it. */
const anything = test({}, () => undefined)
/** So many shots a film has at most. */
export const MOST_SHOTS = 24
const isSpot = (v: unknown) =>
  Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every((one) => typeof one === 'number')
const LIST_OF_SHOTS = 'a list of shots as film() takes them, at least one: each a list of keys or an object'
/** Shots, each with its keys, or the keys of a single one, also as an id or a place. What is in them says who reads them, for it needs the house. */
const shots = test(
  {
    type: 'array',
    items: {
      anyOf: [{ type: 'object' }, { type: 'array', minItems: 1 }, { type: 'string', pattern: '\\S' }],
    },
    minItems: 1,
    maxItems: 40,
  },
  (v) => {
    const isMeant = (one: unknown) =>
      Array.isArray(one) ? one.length > 0 : isRecord(one) || (typeof one === 'string' && !!one.trim())
    if (!Array.isArray(v) || !v.length || v.length > 40 || !v.every(isMeant)) return LIST_OF_SHOTS
    const isShot = (one: unknown) => (Array.isArray(one) && !isSpot(one)) || (isRecord(one) && one.keys !== undefined)
    return v.length > MOST_SHOTS && v.some(isShot) ? `at most ${MOST_SHOTS} shots` : undefined
  },
)
const text = test({ type: 'string', pattern: '\\S' }, (v) => (typeof v === 'string' && v.trim() ? undefined : 'a text'))
const remark = {
  optional: test(
    { ...text.schema, maxLength: LONGEST_REMARK },
    (v) => text(v) ?? (String(v).length > LONGEST_REMARK ? `at most ${LONGEST_REMARK} characters` : undefined),
  ),
}
/** Things of a kind; what is in the list is checked one by one. */
const many = (kind: string): Test =>
  test({ type: 'array', items: { $ref: `#/$defs/${kind}` } }, (v) => (Array.isArray(v) ? undefined : 'an array'))
const record = (schema: JsonSchema): Test => test(schema, (v) => (isRecord(v) ? undefined : 'an object'))
/** A type of the catalog, but `validate.ts` says that better. */
const type = (types: string[]): Test => test({ enum: types }, text)

const ID = /^[a-z0-9][\w.-]*$/i
const id = test({ type: 'string', pattern: '^[a-zA-Z0-9][\\w.\\-]*$', not: { enum: RESERVED } }, (v) => {
  if (typeof v !== 'string' || !ID.test(v)) return 'an id of letters, digits and "-"'
  return RESERVED.includes(v) ? `another word, "${v}" is reserved` : undefined
})
const point = numbers('east, north', -1000, 1000)
const outline = test({ type: 'array', items: point.schema, minItems: 3 }, (v) =>
  Array.isArray(v) && v.length >= 3 && v.every((p) => !point(p)) ? undefined : 'at least 3 points [east, north]',
)
const corners = numbers('west, south, east, north', -1000, 1000)
const rect = test(corners.schema, (v) => {
  const wrong = corners(v)
  if (wrong) return wrong
  const [w, s, e, n] = v as Rect
  return w < e && s < n ? undefined : '[west, south, east, north] with west < east and south < north'
})

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const COLOR_FUNCTION = /^(rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\([^()]+\)$/i
export const MATERIAL_NAME = /^[\p{L}\d][\p{L}\d _.-]*$/u
const SURFACE = 'a color ("#a33", "tomato"), a material ("brick") or a tinted one ("brick:#c8a27a")'
export const surface = test({ type: 'string', description: `A${SURFACE.slice(1)}` }, (v) => {
  if (typeof v !== 'string') return SURFACE
  if (COLOR_FUNCTION.test(v)) return undefined
  const [name = '', tint, ...rest] = v.split(':')
  if (rest.length) return SURFACE
  const color = (s: string) => HEX.test(s) || COLOR_FUNCTION.test(s) || MATERIAL_NAME.test(s)
  if (name.startsWith('#')) return tint === undefined && HEX.test(name) ? undefined : SURFACE
  return MATERIAL_NAME.test(name) && (tint === undefined || color(tint)) ? undefined : SURFACE
})
/** More are hardly one part any more. */
export const MOST_CUTS = 60
const cuts = test({ ...many('cut').schema, maxItems: MOST_CUTS }, (v) =>
  Array.isArray(v) && v.length <= MOST_CUTS ? undefined : `a list of at most ${MOST_CUTS} shapes to take out of it`,
)
const rotate = either(number(-3600, 3600), numbers('x, y, z', -3600, 3600), 'degrees around z, or [x, y, z] degrees')
const profile = listOf(
  numbers('width, height', 0, 1),
  2,
  400,
  '[[width, height], ...] from the bottom up, both as a share from 0 to 1 of the size',
)
const flatPoint = numbers('x, z', -LONGEST_PART, LONGEST_PART)
const thick = either(
  number(0.001, LONGEST_PART),
  numbers('width, height', 0.001, LONGEST_PART),
  'metres, or [width, height] of a flat strip',
)
const section = either(
  numbers('z, width, depth', -LONGEST_PART, LONGEST_PART),
  numbers('z, width, depth, x, y', -LONGEST_PART, LONGEST_PART),
  'wrong',
)
const settings = (fields: JsonSchema): JsonSchema => ({
  type: 'object',
  properties: fields,
  required: Object.keys(fields),
})
/** Lists in lists: deeper than this nothing is that a program made, and a few thousand can't even be written down. */
const DEEPEST_VALUE = 500
function isTooDeep(value: unknown): boolean {
  let level = new Set([value])
  for (let depth = 0; level.size; depth++) {
    if (depth > DEEPEST_VALUE) return true
    const within = [...level].flatMap((one) =>
      typeof one === 'object' && one ? (Object.values(one) as unknown[]) : [],
    )
    level = new Set(within.filter((one) => typeof one === 'object' && one !== null))
  }
  return false
}
const controlsSchema = {
  type: 'array',
  items: {
    type: 'object',
    properties: { name: { type: 'string' }, axis: { enum: AXES }, means: { enum: MEANINGS } },
    required: ['name'],
  },
}
const isControls = (v: unknown) =>
  Array.isArray(v) &&
  v.length <= 100 &&
  v.every((one) => {
    if (!isRecord(one) || typeof one.name !== 'string') return false
    if (!(one.means === 'piece' ? isPieceChoice(one.value) : isSetting(one.value))) return false
    if (one.kind === 'number') return Number.isFinite(one.min) && Number.isFinite(one.max)
    if (one.kind === 'choice')
      return Array.isArray(one.options) && one.options.every((text) => typeof text === 'string')
    return one.kind === 'color' || one.kind === 'switch'
  })
const sources = test({ type: 'object', additionalProperties: { type: 'string' } }, (v) =>
  isRecord(v) && Object.values(v).every((one) => typeof one === 'string')
    ? undefined
    : 'programs by their names, such as {"stadium.build.ts": "export default function …"}',
)
/** What else is wrong in it is a warning of `recipeFaults`: files have always opened with it. */
const recipe = test(
  settings({
    steps: { type: 'array', items: { type: 'string' } },
    controls: controlsSchema,
    values: { type: 'object' },
  }),
  (v) =>
    isRecord(v) &&
    Array.isArray(v.steps) &&
    v.steps.every((step) => typeof step === 'string') &&
    Array.isArray(v.controls) &&
    v.controls.every((control) => isRecord(control) && typeof control.name === 'string') &&
    isRecord(v.values) &&
    !file(v.file)
      ? isTooDeep(v)
        ? `at most ${DEEPEST_VALUE} lists in each other`
        : undefined
      : 'the programs of a designed piece',
)
const seed = either(integer(0, Number.MAX_SAFE_INTEGER), text, 'a whole number from 0, or a text')
const look = test({ anyOf: [{ type: 'string' }, { type: 'object' }] }, lookFault)
const changes = test(
  { type: 'object', additionalProperties: { anyOf: [{ const: 'none' }, { type: 'object' }] } },
  changesFault,
)
const product = test(PRODUCT_SCHEMA, productFault)
const file = test({}, (v) =>
  v === undefined ||
  (isRecord(v) &&
    !seed(v.seed) &&
    (v.materials === undefined ||
      (Array.isArray(v.materials) && v.materials.every((name) => typeof name === 'string'))) &&
    Number.isFinite(v.high) &&
    (v.look === undefined || !lookFault(v.look, MOST_LAID)) &&
    (v.changes === undefined || !changesFault(v.changes)) &&
    (v.files === undefined || (isRecord(v.files) && Object.values(v.files).every((one) => typeof one === 'string'))))
    ? undefined
    : 'wrong',
)
const SETTINGS = ['number', 'string', 'boolean']
/** No file can hold a number that isn't finite: it would be null in it, and the house couldn't be read. */
export const isSetting = (v: unknown): boolean => SETTINGS.includes(typeof v) && (typeof v !== 'number' || isFinite(v))
const options = test(
  { type: 'object', additionalProperties: { anyOf: SETTINGS.map((one) => ({ type: one })) } },
  (v) =>
    isRecord(v) && Object.values(v).every(isSetting)
      ? undefined
      : 'numbers, texts, true or false by the names of its options, such as {"width": 0.9}',
)
const objectOptions = test(
  {
    type: 'object',
    additionalProperties: {
      anyOf: [
        ...SETTINGS.map((one) => ({ type: one })),
        { type: 'array', items: { type: 'string', pattern: '\\S' }, minItems: 1, maxItems: 24 },
        { type: 'object', additionalProperties: { type: 'number', minimum: 0, maximum: MOST_OFTEN } },
      ],
    },
  },
  (v) =>
    isRecord(v) && Object.values(v).every((one) => isSetting(one) || isPieceChoices(one))
      ? undefined
      : 'numbers, texts, true or false by the names of its options, such as {"width": 0.9}',
)
/** Of a small object that has no shape of its own: all its fields, and which of them it needs. */
const small = (fields: Record<string, Test>, required: string[], what: string): Test =>
  test(
    {
      type: 'object',
      properties: Object.fromEntries(Object.entries(fields).map(([name, { schema }]) => [name, schema])),
      required,
      additionalProperties: false,
    },
    (v) =>
      isRecord(v) &&
      Object.keys(v).every((key) => Object.hasOwn(fields, key)) &&
      Object.entries(fields).every(
        ([name, one]) => (v[name] === undefined && !required.includes(name)) || !one(v[name]),
      )
        ? undefined
        : what,
  )
const optional = (one: Test) => ({ optional: one })

const JOINT =
  '{name: "left door", at: [x, y, z] on the hinge, axis: "x"|"y"|"z" (default z), turn: degrees up to 180} or {name, by: [x, y, z] in metres}'
const REPEAT =
  '{count, step: [x, y, z]}, {count, to: [x, y, z]}, {count, around: "x"|"y"|"z", center: [x, y, z], angle} or {count or every, path: [[x, y, z], ...], closed, bend}, or a list of up to 4 of them'
const spot = numbers('x, y, z', -LONGEST_PART, LONGEST_PART)
/** That a hinge has `at` and `turn`, and a slide only `by`, is told by `validate.ts`. */
const joint = small(
  { name: text, at: spot, axis: oneOf('x', 'y', 'z'), turn: number(-180, 180, ' (degrees)'), by: spot },
  ['name'],
  JOINT,
)

const cloud = listOf(spot, 4, 200, '4 to 200 points [x, y, z]')
const line = listOf(spot, 2, 400, '2 to 400 points [x, y, z]')
/** What goes together is told by `validate.ts`. */
const repeats = small(
  {
    count: integer(1, MOST_COPIES),
    step: spot,
    to: spot,
    around: either(oneOf('x', 'y', 'z'), numbers('x, y, z', -1000, 1000), '"x", "y", "z" or a way [x, y, z]'),
    center: spot,
    angle: number(-36_000, 36_000, ' (degrees)'),
    upright: spot,
    path: line,
    every: number(0.001, LONGEST_PART),
    closed: boolean,
    sharp: boolean,
    bend: number(0, LONGEST_PART),
  },
  [],
  REPEAT,
)
const repeat = either(repeats, listOf(repeats, 1, 4, REPEAT), REPEAT)

const PART_SHAPES = [
  'box',
  'cylinder',
  'sphere',
  'cone',
  'cushion',
  'turned',
  'tube',
  'outline',
  'body',
  'sheet',
  'ring',
  'wheel',
  'roof',
  'hull',
  'text',
  'piece',
] as const

const extent = numbers('x, y, z', 0.001, LONGEST_PART)
const orFlat = numbers('x, y, z', 0, LONGEST_PART)
const PART = {
  name: optional(text),
  shape: oneOf(...PART_SHAPES),
  // 0 only for the depth of a text, which validate.ts sees to.
  size: optional(test(orFlat.schema, (v) => (orFlat(v) ? extent(v) : undefined))),
  at: optional(numbers('x, y, z', -LONGEST_PART, LONGEST_PART)),
  rotate: optional(rotate),
  round: optional(number(0, 5)),
  bevel: optional(number(0, 5)),
  top: optional(number(0, 10, ' (1 = as wide as below)')),
  profile: optional(profile),
  path: optional(listOf(numbers('x, y, z', -LONGEST_PART, LONGEST_PART), 2, 400, '2 to 400 points [x, y, z]')),
  thick: optional(thick),
  widths: optional(
    listOf(number(0.001, LONGEST_PART), 2, 400, 'a list of widths in metres, one for every point of path'),
  ),
  bend: optional(number(0, LONGEST_PART)),
  closed: optional(boolean),
  sharp: optional(boolean),
  foot: optional(boolean),
  outline: optional(listOf(flatPoint, 3, 200, '3 to 200 corners [x, z] seen from the front')),
  holes: optional(
    listOf(listOf(flatPoint, 3, 200, 'corners'), 1, 60, 'a list of holes, each at least 3 corners [x, z]'),
  ),
  smooth: optional(boolean),
  flat: optional(boolean),
  sections: optional(
    listOf(section, 2, 60, 'at least 2 cross-sections [z, width, depth] or [z, width, depth, x, y] from the bottom up'),
  ),
  square: optional(number(0, 1, '')),
  hollow: optional(number(0.001, 1)),
  half: optional(boolean),
  lines: optional(
    listOf(listOf(spot, 2, 100, 'points'), 2, 40, 'at least 2 lines, each of at least 2 points [x, y, z]'),
  ),
  points: optional(cloud),
  sag: optional(number(-LONGEST_PART, LONGEST_PART)),
  folds: optional(number(0, 60, '')),
  from: optional(number(-3600, 3600, ' (degrees)')),
  to: optional(number(-3600, 3600, ' (degrees)')),
  spokes: optional(integer(0, 60)),
  form: optional(oneOf('gable', 'hip', 'tent', 'shed', 'gambrel', 'mansard', 'barrel')),
  ridge: optional(oneOf('x', 'y')),
  text: optional(text),
  font: optional(oneOf('plain', 'serif', 'hand')),
  piece: optional(type(Object.keys(CATALOG).filter((one) => one !== 'custom'))),
  accent: optional(surface),
  mirror: optional(oneOf('x', 'y', 'xy')),
  repeat: optional(repeat),
  surface: optional(surface),
  material: optional(test(MATERIAL_SCHEMA, materialFault)),
  mass: optional(number(0, HEAVIEST, ' (kilograms)')),
  glow: optional(
    either(boolean, number(0.1, 3, ''), 'true, or how strongly it lights what is around it, from 0.1 to 3'),
  ),
  rest: optional(boolean),
  joint: optional(joint),
  cut: optional(cuts),
} satisfies Shape

export const SHAPES = {
  house: {
    version: oneOf(1),
    name: text,
    scene: record({ $ref: '#/$defs/scene' }),
    materials: record({
      type: 'object',
      additionalProperties: { anyOf: [{ $ref: '#/$defs/material' }, { $ref: '#/$defs/patternMaterial' }] },
    }),
    floors: many('floor'),
    roofs: many('roof'),
    building: optional(
      small(
        { storey: integer(0, 30), storeys: integer(1, 40), rect, surface },
        ['storey', 'storeys'],
        '{storey: 0 (ground floor) to 30, storeys: 1 to 40, rect: [west, south, east, north], surface}',
      ),
    ),
    objects: many('object'),
    lines: optional(many('line')),
    circuits: optional(many('circuit')),
    underlays: optional(many('underlay')),
    films: optional(many('film')),
    builds: optional(many('build')),
    sources: optional(sources),
    look: optional(look),
    trim: optional(surface),
  },
  build: {
    id,
    from: text,
    position: optional(point),
    rotation: optional(number(-3600, 3600, ' (degrees)')),
    floor: optional(text),
    seed: optional(seed),
    options: optional(options),
    controls: test(controlsSchema, (v) =>
      isControls(v) ? undefined : 'a list of what can be set, as rebuild() writes it',
    ),
    things: listOf(text, 0, 1000, 'the names of what the program made'),
    changes: optional(changes),
  },
  film: {
    id,
    name: text,
    shots,
    things: optional(listOf(anything, 0, 80, 'a list of what changes, as film() takes it')),
    in: optional(number(0, 10, ' (seconds)')),
    out: optional(number(0, 10, ' (seconds)')),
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
    sun: optional(
      small({ month: integer(1, 12), hour: number(0, 24) }, ['month', 'hour'], '{month: 1 to 12, hour: 0 to 24}'),
    ),
    season: oneOf('summer', 'autumn', 'winter'),
    snowfall: boolean,
    ground: surface,
    plot: rect,
    zones: many('zone'),
  },
  zone: { id, name: text, note: remark, outline, surface, elevation: optional(number(0, 5)) },
  patternMaterial: { from: text, options: optional(options), seed: optional(seed) },
  material: {
    image: text,
    size: numbers('width, height', 0.01, 100),
    roughness: optional(number(0, 1, '')),
    grain: optional(boolean),
    relief: optional(
      small(
        { image: text, depth: number(0.00001, 1) },
        ['image', 'depth'],
        '{image: inline SVG, depth: metres up to 1}',
      ),
    ),
  },
  floor: {
    id,
    name: text,
    height: number(0.5, 10),
    elevation: optional(number(-6, 60)),
    walls: many('wall'),
    rooms: many('room'),
  },
  wall: {
    id,
    from: point,
    to: point,
    thickness: number(0.02, 1.5),
    exterior: boolean,
    surface: optional(surface),
    openings: many('opening'),
  },
  opening: {
    id,
    type: oneOf('window', 'door', 'glassdoor', 'passage', 'garage'),
    at: number(0, 200),
    width: number(0.2, 12),
    height: number(0.2, 8),
    sill: number(0, 8),
    arch: optional(number(0.01, 8)),
    round: optional(number(0.01, 6)),
    surface: optional(surface),
    hinge: optional(oneOf('left', 'right')),
    panes: optional(integer(1, 12)),
    shutters: optional(surface),
    trim: optional(surface),
    open: optional(boolean),
  },
  room: {
    id,
    name: text,
    note: remark,
    outline,
    floor: surface,
    walls: surface,
    trim: optional(surface),
    open: optional(boolean),
    look: optional(look),
    use: optional(text),
    from: optional(text),
    options: optional(objectOptions),
    seed: optional(seed),
    changes: optional(changes),
  },
  roof: {
    id,
    type: oneOf('gable', 'hip', 'shed', 'flat', 'mansard', 'gambrel', 'barrel'),
    rect,
    eaves: number(0, 60),
    pitch: number(0, 75, ' (degrees)'),
    steep: optional(number(45, 85, ' (degrees)')),
    kink: optional(number(0.3, 20)),
    ridge: optional(oneOf('x', 'y')),
    fall: optional(oneOf('north', 'east', 'south', 'west')),
    thickness: optional(number(0.02, 1)),
    overhang: number(0, 3),
    surface,
    lights: optional(surface),
    items: many('roofItem'),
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
    type: type(Object.keys(CATALOG)),
    species: optional(oneOf(...SPECIES)),
    as: optional(type(Object.keys(CATALOG).filter((one) => one !== 'custom'))),
    solid: optional(boolean),
    group: optional(text),
    name: optional(text),
    note: remark,
    product: optional(product),
    mass: optional(test(MASS_SCHEMA, massFault)),
    floor: optional(text),
    position: point,
    rotation: number(-3600, 3600, ' (degrees)'),
    size: optional(numbers('width, depth, height', 0.005, LONGEST_PART)),
    lift: optional(number(-3, 60)),
    stands: optional(text),
    surface: optional(surface),
    accent: optional(surface),
    on: optional(boolean),
    open: optional(either(boolean, listOf(text, 0, 100, 'names'), 'true, false or names such as ["left door"]')),
    power: optional(number(-MAX_POWER, MAX_POWER, ' (watts, negative = it feeds in)')),
    outlet: optional(text),
    circuit: optional(text),
    turn: optional(number(-360, 360, ' (degrees)')),
    parts: optional(many('part')),
    recipe: optional(recipe),
    from: optional(text),
    options: optional(objectOptions),
    seed: optional(seed),
    look: optional(look),
    changes: optional(changes),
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
  part: PART,
  // As the fields of a part.
  cut: {
    shape: oneOf(...SOLID),
    keep: optional(boolean),
    size: optional(extent),
    at: PART.at,
    rotate: PART.rotate,
    round: PART.round,
    bevel: PART.bevel,
    top: PART.top,
    profile: PART.profile,
    outline: PART.outline,
    holes: PART.holes,
    thick: optional(number(0.001, LONGEST_PART)),
    smooth: PART.smooth,
    flat: PART.flat,
    sections: PART.sections,
    square: PART.square,
    sharp: PART.sharp,
    half: PART.half,
    hollow: PART.hollow,
    points: PART.points,
    mirror: PART.mirror,
    repeat: PART.repeat,
  },
} satisfies Record<string, Shape>

export type ShapeName = keyof typeof SHAPES
