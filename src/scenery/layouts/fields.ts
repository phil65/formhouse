/** The recipe and the drawing are two forms of the same field. */
import { MOST_OPTIONS } from 'madmanscript/options'
import { integer, isRecord, isSetting, number, surface, test, type Test } from '../../house/shapes.js'
import { schemaOf, type Field, type Shape } from '../shape.js'
import { SPECIES } from '../species.js'
import { canalCity, quayNames } from './canals.js'
import { gardenNames, gardenSuburb } from './garden-suburb.js'
import { hillTown, hillNames } from './hill-town.js'
import { medina, medinaNames } from './medina.js'
import { oldTown, streetNames } from './old-town.js'

const field = (must: Test, text: string): Field => ({ must, text })
const choice = (...values: string[]) =>
  test({ enum: values }, (v) => (values.includes(v as string) ? undefined : values.join(' or ')))
const list = (one: Test, min: number, max: number) =>
  test(
    {
      type: 'array',
      minItems: min,
      maxItems: max,
      items: one.schema,
    },
    (v) => {
      if (!Array.isArray(v) || v.length < min || v.length > max) return `a list of ${min} to ${max} entries`
      for (const [i, item] of v.entries()) {
        const wrong = one(item)
        if (wrong) return `a list whose entry ${i + 1} is ${wrong}`
      }
    },
  )
const items = (shape: Shape, min: number, max: number, rules = {}) =>
  list(
    test({ ...schemaOf(shape), ...rules }, (v) => (isRecord(v) ? undefined : 'an object')),
    min,
    max,
  )
const name = test({ type: 'string', pattern: '\\S', maxLength: 60 }, (v) =>
  typeof v === 'string' && v.trim() && v.length <= 60 ? undefined : 'a name of up to 60 letters',
)
const id = test({ type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,59}$' }, (v) =>
  typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(v)
    ? undefined
    : 'an id of up to 60 lowercase letters, digits and hyphens',
)
const metres = number(0, 250)
const side = test({ anyOf: [{ const: 'fronts' }, metres.schema] }, (v) =>
  v === 'fronts' || !metres(v) ? undefined : 'metres from 0 to 250 or "fronts"',
)
const pair = list(side, 2, 2)
const walk = test({ anyOf: [side.schema, pair.schema] }, (v) =>
  (Array.isArray(v) ? pair(v) : side(v))
    ? 'metres from 0 to 250, "fronts" or [left, right] with either value on each side'
    : undefined,
)
const streetSurface = test(surface.schema, (v) =>
  surface(v) ? 'asphalt, concrete, sett, paving, gravel, sand, earth or a material such as "stone:#888"' : undefined,
)
const houses = field(integer(0, 200), 'How many plots get a house, in the order the streets fill.')
const point = list(number(-250, 250), 2, 2)
const outline = field(list(point, 3, 100), 'Around the edge, in metres east and north.')
const box = {
  id: field(id, 'Its own id.'),
  at: field(point, 'Its middle.'),
  rotation: field(number(-360, 360, ' degrees'), 'With the front to the south at zero.'),
  half: field(list(number(0.1, 100), 2, 2), 'Half width and half depth.'),
}
const thingOptions = test(
  {
    type: 'object',
    additionalProperties: { type: ['number', 'string', 'boolean'] },
    maxProperties: MOST_OPTIONS,
  },
  (v) =>
    isRecord(v) && Object.keys(v).length <= MOST_OPTIONS && Object.values(v).every(isSetting)
      ? undefined
      : `up to ${MOST_OPTIONS} numbers, texts or booleans`,
)
const bool = test({ type: 'boolean' }, (v) => (typeof v === 'boolean' ? undefined : 'true or false'))
export const PARTS: Record<string, Shape> = {
  canals: {
    fields: {
      id: box.id,
      line: field(list(point, 2, 80), 'The middle of the water, in metres east and north.'),
      wide: field(number(2, 60), 'Metres between the quay walls.'),
      until: field(choice('sea', 'river'), 'Continue straight to this water.'),
    },
    needed: ['id', 'line', 'wide'],
  },
  ways: {
    fields: {
      id: field(id, 'By default the name in lowercase with hyphens.'),
      name: field(name, 'On the sign.'),
      line: field(list(point, 2, 200), 'From one junction or edge to another.'),
      is: field(choice('street', 'lane', 'alley', 'footpath', 'stairs'), 'A lane by default.'),
      levels: field(list(number(0, 60), 2, 200), 'Metres above the plain, one for each point.'),
      walk: field(
        walk,
        'Metres of pavement or fronts up to the houses, on both sides or [left, right] along the line.',
      ),
      kerb: field(
        number(0, 0.2),
        'Height of the pavement in metres, 0.12 by default. Zero continues the road surface.',
      ),
      surface: field(
        streetSurface,
        'Road surface, one of asphalt, concrete, sett, paving, gravel, sand, earth or a material of the road.',
      ),
      wide: field(number(1, 20), 'In metres, by default four.'),
      until: field(id, 'Where it ends, its own id for a dead end.'),
      through: field(
        test({ const: true }, (v) => (v === true ? undefined : 'true or left out')),
        'It comes from the edge.',
      ),
    },
    needed: ['name', 'line'],
  },
  open: {
    fields: {
      id: box.id,
      outline,
      is: field(choice('square', 'green', 'yard'), 'A green stays unpaved.'),
    },
    needed: ['id', 'outline', 'is'],
  },
  sites: {
    fields: { ...box, is: field(name, 'What stands here, such as a church.') },
    needed: [...Object.keys(box), 'is'],
  },
  plots: {
    fields: {
      ...box,
      half: field(list(number(0.1, 200), 2, 2), 'Half width and half depth, up to 100 each unless free.'),
      free: field(bool, 'A finished house in plot coordinates, standing independently of the streets.'),
      way: field(id, 'Where the front is.'),
      height: field(number(-2, 60), 'Metres above the plain.'),
    },
    needed: [...Object.keys(box), 'height'],
  },
  things: {
    fields: {
      id: box.id,
      from: field(name, 'Name of the piece, such as "busstop" or "fountain".'),
      at: box.at,
      rotation: box.rotation,
      name: field(name, 'Label for the piece, such as a transit stop name.'),
      options: field(thingOptions, 'Options passed to the piece.'),
    },
    needed: ['id', 'from', 'at', 'rotation'],
  },
  trees: {
    fields: {
      at: box.at,
      size: field(number(0.4, 2.0), 'Scale relative to natural tree size, from 0.4 to 2.'),
      species: field(choice(...SPECIES), 'Tree species.'),
    },
    needed: ['at'],
  },
  rails: {
    fields: {
      id: box.id,
      line: field(list(point, 2, 120), 'Track centreline, in metres east and north.'),
      kind: field(
        choice('rail', 'tram', 'light_rail', 'subway', 'monorail', 'funicular'),
        'Kind of track, rail by default.',
      ),
      gauge: field(number(0.6, 2.0), 'Track gauge in metres, by default 1.435.'),
      electrified: field(bool, 'True when the track is electrified.'),
      overhead: field(bool, 'Overhead catenary masts and contact wire; defaults to electrified.'),
      levels: field(list(number(0, 60), 2, 120), 'Metres above the plain, one for each point.'),
    },
    needed: ['id', 'line'],
  },
}
const roadRules = {
  dependentRequired: { kerb: ['walk'] },
  allOf: [
    {
      if: { required: ['is'], properties: { is: { enum: ['footpath', 'stairs'] } } },
      then: { properties: { walk: false, kerb: false } },
    },
    { if: { required: ['is'], properties: { is: { const: 'stairs' } } }, then: { properties: { surface: false } } },
  ],
}

export const DRAWING: Shape = {
  fields: {
    houses,
    square: outline,
    frontage: field(choice('garden', 'row'), 'Groups behind grass verges or a continuous row along the street.'),
    canals: field(items(PARTS.canals!, 1, 32), 'Level waterways with stone walls. Ways crossing them get bridges.'),
    ways: field(items(PARTS.ways!, 1, 80, roadRules), 'The streets. Crossings share a point.'),
    open: field(items(PARTS.open!, 1, 40), 'The first is the square inside the ground.'),
    sites: field(items(PARTS.sites!, 0, 40), 'Land set aside for large buildings.'),
    plots: field(items(PARTS.plots!, 0, 1200), 'Left out, plots line the ways.'),
    things: field(items(PARTS.things!, 0, 120), 'Explicit outside pieces, such as transit stops or fountains.'),
    trees: field(items(PARTS.trees!, 0, 300), 'Explicit trees placed by coordinate.'),
    rails: field(items(PARTS.rails!, 0, 60), 'Surface railway, tram and light-rail tracks.'),
  },
  needed: ['ways'],
}
const TOWN_HOUSES = 90
export const LAYOUTS = {
  'garden-suburb': {
    meta: {
      about: 'A garden suburb with tree-lined crescents, closes and short walks across greens',
      roles: ['suburb'],
      tags: ['garden', 'suburb', 'contemporary'],
    },
    make: gardenSuburb,
    names: gardenNames,
    houses: TOWN_HOUSES,
    options: {
      fields: {
        kind: field(choice('garden-suburb'), 'Crescents and closes around a green.'),
        houses: { ...houses, usual: TOWN_HOUSES },
        names: field(list(name, 1, 40), 'First the main road, then the side streets and footpaths.'),
      },
      needed: ['kind'],
    },
  },
  canals: {
    meta: {
      about: 'A merchant city on canals: belts of water or long islands, with quays, arched bridges and a market',
      roles: ['city'],
      tags: ['northern-european', 'early-modern', 'harbour', 'city'],
    },
    make: canalCity,
    names: quayNames,
    houses: TOWN_HOUSES,
    options: {
      fields: {
        kind: field(choice('canals'), 'A market by the water, with quays, alleys and arched bridges.'),
        houses: { ...houses, usual: TOWN_HOUSES },
        names: field(list(name, 1, 40), 'First the two quays of the main canal, then the other ways.'),
      },
      needed: ['kind'],
    },
  },
  'old-town': {
    meta: {
      about: 'A market town: two old roads that cross at a market with a church, and winding lanes around them',
      roles: ['town'],
      tags: ['medieval', 'central-european'],
    },
    make: oldTown,
    names: streetNames,
    houses: TOWN_HOUSES,
    options: {
      fields: {
        kind: field(choice('old-town'), 'Trade roads and lanes around a market.'),
        houses: { ...houses, usual: TOWN_HOUSES },
        names: field(list(name, 1, 40), 'First the two old roads, then the lanes.'),
      },
      needed: ['kind'],
    },
  },
  'hill-town': {
    meta: {
      about: 'A road winding up a terraced hill to a church, with steps between the lanes',
      roles: ['town'],
      tags: ['medieval', 'stone', 'mediterranean'],
    },
    make: hillTown,
    names: hillNames,
    houses: TOWN_HOUSES,
    options: {
      fields: {
        kind: field(choice('hill-town'), 'A winding road and stairs up to the summit.'),
        houses: { ...houses, usual: TOWN_HOUSES },
        names: field(list(name, 1, 40), 'The gate road, then the lanes from the top down, then the stairs.'),
      },
      needed: ['kind'],
    },
  },
  medina: {
    meta: {
      about: 'A dense town of houses wall to wall, with a few streets from its gates and blind alleys between them',
      roles: ['town'],
      tags: ['medieval', 'mediterranean', 'arabic'],
    },
    make: medina,
    names: medinaNames,
    houses: TOWN_HOUSES,
    options: {
      fields: {
        kind: field(choice('medina'), 'Houses first, and lanes in the gaps between them.'),
        houses: { ...houses, usual: TOWN_HOUSES },
        names: field(list(name, 1, 40), 'First the streets from the gates, then the lanes.'),
      },
      needed: ['kind'],
    },
  },
}
const kinds = Object.keys(LAYOUTS)
const known = choice(...kinds)
export const layoutTest = test(
  {
    oneOf: [
      known.schema,
      ...Object.values(LAYOUTS).map(({ options }) => schemaOf(options)),
      {
        ...schemaOf(DRAWING),
        oneOf: [{ required: ['square'] }, { required: ['open'] }],
      },
    ],
  },
  (v) =>
    isRecord(v) || !known(v)
      ? undefined
      : `a kind (${kinds.join(', ')}), a kind with options, or a drawing with ways and a square`,
)
