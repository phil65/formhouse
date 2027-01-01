/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.7,
    description: 'Spacing between work groups',
  },
  meeting: {
    type: 'boolean',
    default: true,
    description: 'Reserve a table for visitors',
  },
  plants: {
    type: 'boolean',
    default: true,
    description: 'Greenery between teams and in corners',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where } from 'formhouse/room'

export const meta = {
  about: 'An office with screens at right angles to the light, desks in pairs and a place to meet',
  roles: ['office'],
  tags: ['contemporary', 'city'],
} as const

export const options = {
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.7, description: 'Spacing between work groups' },
  meeting: { type: 'boolean', default: true, description: 'Reserve a table for visitors' },
  plants: { type: 'boolean', default: true, description: 'Greenery between teams and in corners' },
} as const

export default function office(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area } = where
  const walls = zones.flatMap(zone => zone.walls).slice(0, 18)
  const light = (side: string) => walls.filter(w => w.side === side).reduce((n, w) => n + w.windows.length, 0)
  const north = light('north') + light('south')
  const east = light('east') + light('west')
  const turn = north === east ? dice.pick('axis', [0, 90]) : north > east ? 90 : 0
  const sides = turn ? ['east', 'west'] : ['north', 'south']
  const small = area < 24
  const width = small ? 1 : 1.4
  const station = (id: string, place: Place | Place[], extra = true): Things => [
    thing(id, { from: 'desk', options: { width, depth: 0.7, drawers: 0, laid: false }, place, extra }),
    thing(id + '-screen', {
      from: 'monitor', options: { awake: dice.chance(id, 0.8) }, place: { on: id }, extra,
    }),
    thing(id + '-chair', {
      from: 'taskchair', access: 'seat', extra,
      place: [0, -0.22, 0.22].map(aside => ({
        next_to: id, side: 'front', distance: 0.05, aside, turn: 180 + dice.whole(id + ' chair', -6, 6),
      })),
    }),
  ]
  const work = walls.toSorted((a, b) => Number(sides.includes(b.side)) - Number(sides.includes(a.side)) || b.free - a.free)
    .flatMap(w => [0.1, 0.9, 0.5].map(along => ({ ...w.place, along, clear: 0.72 })))
  const cells = roomGrid(zones.map(z => z.rect), {
    width: 2.6 - set.full * 0.55, depth: 3.8 - set.full * 0.65, turn, limit: 11,
  })
  const meet = set.meeting && (small ? area > 14 && Math.min(...zones[0]!.size) > 2.8 : cells.length > 1)
  const table: Place[] = meet && !small ? [cells.pop()!.place] : [
    { center: true }, ...walls.map(w => ({ ...w.place, distance: 0.7 })),
  ]
  const teams = small ? [] : cells.map(({ place, column }, i) => {
    const id = i ? 'desk-' + (i + 1) : 'desk'
    const [x,y,e,n] = place.within!
    const dx = turn ? 0.37 : 0, dy = turn ? 0 : -0.37
    return [
      station(id, [{ ...place, within: [x+dx,y+dy,e+dx,n+dy] }, ...(i === 0 ? work : [])], i > 0),
      station(id + '-other', { next_to: id, side: 'behind', turn: 180, distance: 0.04 }),
      column % 2 === 0 && i < 6 && (turn ? n-y : e-x) > 2 && thing('divider-' + i, {
        from: 'shelf', options: { height: 1.2, width: 1.4, back: false, boards: 3 }, extra: true,
        place: {
          within: turn ? [x,y+0.97,e,n+0.97] : [x+0.97,y,e+0.97,n],
          center: true, turn: turn + 90,
        },
      }),
    ]
  })
  return {
    things: [
      small && [station('desk', work, false), station('second', work)],
      !small && teams,
      meet && [
        thing('meeting', { from: 'table', options: { width: small ? 0.8 : 1.5, depth: small ? 0.8 : 0.85, shape: small ? 'round' : 'oblong' }, extra: true, place: table }),
        Array.from({ length: small ? 2 : 4 }, (_, i) => thing('visitor-' + i, {
          from: 'chair', access: 'seat', extra: true, place: { around: 'meeting' },
        })),
      ],
      thing('files', { from: 'shelf', options: { height: 1.5 }, extra: true, place: walls.map(w => w.place) }),
      set.plants && zones.map((zone, i) => thing('plant-' + i, { from: 'plant', extra: true, place: zone.corners })),
    ],
    look: { values: {
      wood: dice.pick('top', ['#c5a17c','#e4cca4','#996a48']),
      fabric: dice.pick('chairs', ['#3d515a','#9a5142','#536d5b']),
      accent: dice.pick('desktop', ['#245588','#256674','#6a4879']),
    } },
  }
}
`

export default text
