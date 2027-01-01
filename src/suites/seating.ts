/** Written by `bun scripts/pieces.ts` from suites/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  seats: {
    type: 'integer',
    minimum: 2,
    maximum: 8,
    default: 4,
    description: 'Around the low table, as far as there is room',
  },
  shape: {
    type: 'string',
    enum: ['any', 'oblong', 'round'],
    default: 'any',
    description: 'Of the low table',
  },
  free: {
    type: 'boolean',
    default: false,
    description: 'Stand free in the middle of a large space',
  },
  tidy: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.7,
    description: 'How straight everything stands',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.6,
    description: 'How much else there is: side table, lamps',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Side, Things, Where, ZoneWall } from 'formhouse/suite'

export const meta = {
  about: 'A seating group: a sofa, low table, armchairs, rug and lamps',
  roles: ['seating'],
  tags: [],
} as const

export const options = {
  seats: { type: 'integer', minimum: 2, maximum: 8, default: 4, description: 'Around the low table, as far as there is room' },
  shape: { type: 'string', enum: ['any', 'oblong', 'round'], default: 'any', description: 'Of the low table' },
  free: { type: 'boolean', default: false, description: 'Stand free in the middle of a large space' },
  tidy: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.7, description: 'How straight everything stands' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.6, description: 'How much else there is: side table, lamps' },
} as const

const SIDES = ['north', 'west', 'south', 'east'] as const
const cm = (n: number) => Math.round(n * 100) / 100 + 0
const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100
const seenFrom = (side: Side, [w, d]: readonly [number, number]) =>
  (side === 'north' || side === 'south' ? [w, d] : [d, w]) as [number, number]

export default function seating(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const turn = (name: string, most = 8) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))
  const isRound =
    set.shape === 'round' ||
    (set.shape === 'any' && Math.min(where.size[0], where.size[1]) >= 2.8 && dice.chance('round', 0.3))
  const first = dice.pick('first', ['left', 'right'] as const)
  const second = first === 'left' ? 'right' : 'left'
  const wantFree = set.free || where.place?.center === true || (!where.place && !where.walls.length)
  const wantSofa = set.seats > 5 ? 2.6 : set.seats >= 4 ? 2.1 : set.seats >= 3 ? 1.8 : 1.5
  const wantTable = step(set.shape === 'round' ? 0.8 : wantSofa * 0.55, 0.05, 0.6, 1.3)
  const tableDepth = set.shape === 'round' ? wantTable : 0.62

  const drop = ['tablelamp', 'sidetable', 'floorlamp', 'rug', 'chair-across', \`chair-\${second}\`, \`chair-\${first}\`]

  const extras = (sofa: number, room: number, wide: number): Things => {
    const left = Math.max(0, set.seats - Math.floor(sofa / 0.65))
    const table = step(isRound ? 0.8 : sofa * 0.55, 0.05, 0.6, 1.3)
    const beside = wide > table + 2.5
    const facing = room > 3.6
    const spots = {
      left: { next_to: 'coffeetable', side: 'left', distance: 0.42, facing: 'coffeetable' },
      right: { next_to: 'coffeetable', side: 'right', distance: 0.42, facing: 'coffeetable' },
      across: { next_to: 'coffeetable', side: 'front', distance: 0.5, facing: 'coffeetable' },
    } as const
    const order = [...(beside ? ([first, second] as const) : []), ...(facing ? (['across'] as const) : [])]
    return [
      thing('coffeetable', {
        from: 'coffeetable',
        options: { width: table, shape: isRound ? 'round' : 'oblong' },
        place: [0.42, 0.34].map((distance) => ({ next_to: 'sofa', side: 'front', distance, turn: turn('table', 4) })),
      }),
      order.slice(0, left).map((name) =>
        thing(\`chair-\${name}\`, {
          from: 'armchair',
          extra: true,
          place: [spots[name], spots[second], spots.across].map((place) => ({ ...place, turn: turn(name, 14) })),
        }),
      ),
      thing('rug', {
        from: 'rug',
        extra: true,
        options: {
          width: step(Math.min(sofa + 0.4, wide - 0.3), 0.1, 1.2, 3.4),
          depth: step(Math.min(2.3, room - 0.8), 0.1, 1, 2.3),
        },
        place: { beneath: 'coffeetable' },
      }),
      has('sidetable', 0.6) && [
        thing('sidetable', {
          from: 'coffeetable',
          extra: true,
          options: { width: 0.4, topHeight: 0.5, shape: 'round', laid: false },
          place: [
            { next_to: 'sofa', side: second, distance: 0.06 },
            { next_to: 'sofa', side: first, distance: 0.06 },
          ],
        }),
        thing('tablelamp', { from: 'tablelamp', extra: true, place: { on: 'sidetable' } }),
      ],
      thing('floorlamp', {
        from: 'floorlamp',
        extra: true,
        place: [
          { next_to: 'sofa', side: first, distance: 0.1 },
          { next_to: 'sofa', side: second, distance: 0.1 },
          ...where.corners,
        ],
      }),
    ]
  }

  const byPlace = (anchor: Place, wide: number, room: number, limit = wide): Things => {
    const width = step(Math.min(limit, wide * 0.65, set.seats > 5 ? 2.8 : 2.3), 0.1, 1.3, 3)
    const clears = anchor.clear !== undefined ? [anchor.clear] : anchor.next_to !== undefined ? [0] : [1.05, 0.8, 0.6]
    return [
      thing('sofa', {
        from: 'sofa',
        options: { width },
        place: clears.map((clear) => ({ ...anchor, clear })),
      }),
      extras(width, room, wide),
    ]
  }

  const byWall = ({ side, place, low }: ZoneWall): Things | undefined => {
    const [wide, room] = seenFrom(side, where.size)
    if (low < 1.35 || room < 1.9) return undefined
    return byPlace(place, wide, room, low - 0.1)
  }

  const freeOf = (side: Side, base?: Place): Things => {
    const [wide, room] = seenFrom(side, where.size)
    const width = step(Math.min(wide * 0.55, wantSofa), 0.1, 1.5, 2.6)
    const back = { north: 0, east: 270, south: 180, west: 90 }[side]
    const anchor: Place = base
      ? { ...base, ...(base.turn === undefined && { turn: back }) }
      : { center: true, ...(where.rect && { within: where.rect }), turn: back }
    const tableW = isRound ? 0.8 : step(width * 0.55, 0.05, 0.7, 1.2)
    return [
      thing('coffeetable', {
        from: 'coffeetable',
        options: { width: tableW, shape: isRound ? 'round' : 'oblong' },
        place: anchor,
      }),
      thing('sofa', {
        from: 'sofa',
        options: { width },
        place: { next_to: 'coffeetable', side: 'behind', distance: 0.42 },
      }),
      set.seats > 4
        ? thing('sofa-2', {
            from: 'sofa',
            options: { width },
            place: { next_to: 'coffeetable', side: 'front', distance: 0.42, facing: 'coffeetable' },
          })
        : ([first, second] as const).map((name) =>
            thing(\`chair-\${name}\`, {
              from: 'armchair',
              extra: true,
              place: {
                next_to: 'coffeetable',
                side: 'front',
                distance: 0.5,
                aside: name === 'left' ? -0.55 : 0.55,
                facing: 'coffeetable',
                turn: turn(name, 12),
              },
            }),
          ),
      thing('rug', {
        from: 'rug',
        extra: true,
        options: { width: step(Math.min(width + 0.4, wide - 0.3), 0.1, 1.2, 3.4), depth: step(Math.min(2.4, room - 0.8), 0.1, 1.2, 2.4) },
        place: { beneath: 'coffeetable' },
      }),
      thing('floorlamp', {
        from: 'floorlamp',
        extra: true,
        place: [
          { next_to: 'sofa', side: first, distance: 0.1 },
          { next_to: 'sofa', side: second, distance: 0.1 },
          ...where.corners,
        ],
      }),
    ]
  }

  // Exact minimum floor sizes matching actual core furniture + clearance
  const wallMin: [number, number] = [cm(Math.max(1.5, Math.min(wantSofa, 1.6) + 0.2)), cm(0.96 + 0.34 + tableDepth + 0.6)]
  // Free-standing centres the coffee table, so each side of the centre needs half table + 0.42 m gap + 0.94 m sofa depth.
  const freeMin: [number, number] = [cm(Math.max(1.8, Math.min(wantSofa, 2.1) + 0.4)), cm(tableDepth + 2 * (0.42 + 0.94) + 0.2)]
  const minSize: [number, number] = wantFree ? freeMin : wallMin
  const idealSize: [number, number] = wantFree
    ? [cm(Math.max(freeMin[0] + 1.4, 3.6)), cm(Math.max(freeMin[1] + 0.9, 4.3))]
    : [cm(Math.max(wantSofa + 1.6, 3.4)), cm(Math.max(wallMin[1] + 1.1, 3.4))]

  const arrangements: Things[] = []
  if (where.place) {
    if (wantFree) {
      const sides = where.size[0] >= where.size[1] ? (['north', 'south', 'west', 'east'] as const) : (['west', 'east', 'north', 'south'] as const)
      for (const side of sides) arrangements.push(freeOf(side, where.place))
    } else {
      const side = where.place.against
      const wall = side ? where.walls.find((w) => w.side === side) : undefined
      const [wide, room] = side ? seenFrom(side, where.size) : where.size
      const limit = wall ? wall.low - 0.1 : wide - 0.1
      arrangements.push(byPlace(where.place, wide, room, limit))
    }
  } else if (wantFree) {
    for (const side of SIDES) arrangements.push(freeOf(side))
  } else {
    const liked = where.walls
      .map((wall) => ({
        good: Math.min(wall.low, 3) - (wall.doors.length ? 0.8 : 0) + dice.between(wall.side, 0, 2.2),
        things: byWall(wall),
      }))
      .filter((entry) => entry.things)
      .toSorted((a, b) => b.good - a.good)
    for (const entry of liked) arrangements.push(entry.things)
    if (Math.min(...where.size) >= 3.6 && Math.max(...where.size) >= 4.3) {
      for (const side of SIDES) arrangements.push(freeOf(side))
    }
    if (!arrangements.length) arrangements.push(freeOf('north'))
  }

  return { minSize, idealSize, drop, arrangements }
}
`

export default text
