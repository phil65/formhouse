/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  age: {
    type: 'string',
    enum: ['primary', 'secondary'],
    default: 'secondary',
    description: 'Desk height and usual way of sitting',
  },
  seating: {
    type: 'string',
    enum: ['auto', 'rows', 'groups', 'horseshoe'],
    default: 'auto',
    description: 'Rows, working groups or an open circle for discussion',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.7,
    description: 'How close the rows stand',
  },
}

const text: string = `import type { Dice, OptionsOf, Rect, Where, ZoneWall } from 'formhouse/room'

export const meta = {
  about: 'A classroom with a board, a teacher facing the entrance and desks in rows or study groups',
  roles: ['classroom'],
  tags: ['contemporary', 'city'],
} as const

export const options = {
  age: { type: 'string', enum: ['primary', 'secondary'], default: 'secondary', description: 'Desk height and usual way of sitting' },
  seating: { type: 'string', enum: ['auto', 'rows', 'groups', 'horseshoe'], default: 'auto', description: 'Rows, working groups or an open circle for discussion' },
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.7, description: 'How close the rows stand' },
} as const

export default function classroom(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area } = where
  const walls = zones.flatMap(zone => zone.walls).slice(0, 20)
  const junior = set.age === 'primary'
  const groups = set.seating === 'groups' || (set.seating === 'auto' && junior && area > 24)
  const horseshoe = set.seating === 'horseshoe' ||
    (set.seating === 'auto' && !junior && area > 28 && area < 55 && dice.chance('discussion', 0.4))
  const compact = area < 16
  const hand = dice.chance('hand', 0.5) ? 0.14 : 0.86
  const edges = { west: 0, south: 1, east: 2, north: 3 }
  const plan = ({ side, place, free }: ZoneWall) => {
    const turn = { north: 0, west: 90, south: 180, east: 270 }[side]
    // Keep a teaching strip along the board, including across a split in a long wall.
    const edge = edges[side]
    const across = (edge + 1) % 2
    const front = zones.filter(z => Math.abs(z.rect[edge]! - place.within![edge]!) < 0.01)
    const left = Math.min(place.within![across]!, ...front.map(z => z.rect[across]!))
    const right = Math.max(place.within![across+2]!, ...front.map(z => z.rect[across+2]!))
    const rects = zones.map(zone => {
      const rect: Rect = [...zone.rect]
      if (rect[edge] === place.within![edge]) rect[edge]! += (edge < 2 ? 1 : -1) * (compact ? 1.25 : 1.51)
      return rect
    }).filter(([x,y,e,n]) => Math.min(e-x,n-y) > (groups ? 0.94 : 0.76))
    // A horseshoe runs around the whole space, even where one wall belongs to two zones.
    const back = (edge + 2) % 4
    const outer = (i: number) => {
      const values = rects.map(rect => rect[i]!)
      return i < 2 ? Math.min(...values) : Math.max(...values)
    }
    const cells = roomGrid(rects, {
      width: 1.52 - set.full * 0.34, depth: (groups ? 2.78 : 1.78) - set.full * 0.35,
      turn, forward: groups ? 0.46 : 0, limit: groups ? 36 : 72,
    })
    return [
      thing('board', { from: 'whiteboard', options: { width: Math.max(1, Math.min(area > 35 ? 3 : 1.8, free - 0.1)) }, place }),
      thing('teacher', {
        from: 'desk', options: { width: area > 30 ? 1.4 : 0.9, depth: 0.5, drawers: 0 },
        access: 'counter', place: [
          ...[hand, 1 - hand, 0.5, undefined].map(along => ({ ...place, along, distance: compact ? 0.65 : 0.8 })),
          ...walls.map(w => ({ ...w.place, distance: 0.68 })),
        ],
      }),
      cells.map(({ place }, i) => {
        const cell = place.within!
        if (horseshoe && Math.abs(cell[back]! - outer(back)) > 0.01) {
          const low = (edge + 1) % 2
          if (Math.abs(cell[low]! - outer(low)) < 0.01) place.turn = low ? 0 : 270
          else if (Math.abs(cell[low+2]! - outer(low+2)) < 0.01) place.turn = low ? 180 : 90
          else return false
        }
        // In the other arm of an L, turn towards its open end.
        if (!horseshoe && cell[across]! >= right - 0.01) place.turn = across ? 180 : 90
        if (!horseshoe && cell[across+2]! <= left + 0.01) place.turn = across ? 0 : 270
        const id = 'desk-' + (i + 1)
        const options = { junior, book: dice.chance(id, 0.68) }
        return [
          thing(id, { from: 'schooldesk', options, access: 'seat', extra: true, place }),
          groups && thing(id + '-partner', {
            from: 'schooldesk', options, access: 'seat', extra: true,
            place: { next_to: id, side: 'behind', turn: 180, distance: 0.03 },
          }),
        ]
      }),
      thing('books', { from: 'shelf', options: { height: 1, width: 1.2 }, extra: true, place: [{ opposite: 'board' }, ...walls.map(w => w.place)] }),
    ]
  }
  const score = (wall: ZoneWall) => {
    const [x,y,e,n] = wall.place.within!
    const distance = Math.max(0, ...where.doors.map(({ at: [a,b] }) => ({ north: n-b, west: a-x, south: b-y, east: e-a })[wall.side]))
    // An end wall hidden around a return is a poor place for a single board.
    const edge = edges[wall.side]
    const facing = zones.filter(z => z.rect[edge] === wall.place.within![edge])
    const span = facing.reduce((sum,z) => sum + z.size[(edge+1)%2]!, 0)
    return Math.min(3, wall.free) + Math.min(span, 8) * 0.26 + Math.min(distance, 6) * 0.4 - (wall.doors.length ? 2 : 0)
  }
  return {
    arrangements: walls.toSorted((a, b) => score(b) - score(a)).slice(0, 6).map(plan),
    look: { values: { wood: '#d3ac74', accent: dice.pick('chairs', ['#256475', '#bb5336', '#628057', '#3e5b91']) } },
  }
}
`

export default text
