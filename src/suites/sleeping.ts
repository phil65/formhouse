/** Written by `bun scripts/pieces.ts` from suites/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  beds: {
    type: 'string',
    enum: ['any', 'double', 'single', 'two'],
    default: 'any',
    description: 'One double, one single, or two single beds',
  },
  width: {
    type: 'number',
    minimum: 0.9,
    maximum: 2,
    multipleOf: 0.1,
    default: 1.6,
    description: 'Mattress width of a double bed in metres',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where, ZoneWall } from 'formhouse/suite'

export const meta = {
  about: 'A sleeping group: one or two beds with nightstands, lamps and a rug',
  roles: ['sleeping'],
  tags: [],
} as const

export const options = {
  beds: { type: 'string', enum: ['any', 'double', 'single', 'two'], default: 'any', description: 'One double, one single, or two single beds' },
  width: { type: 'number', minimum: 0.9, maximum: 2, multipleOf: 0.1, default: 1.6, description: 'Mattress width of a double bed in metres' },
} as const

const cm = (n: number) => Math.round(n * 100) / 100 + 0
const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100

export default function sleeping(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const lamp = { height: 0.4 }
  const bedWidth = set.beds === 'single' ? Math.min(set.width, 1.2) : Math.max(set.width, 1.4)
  const along = dice.whole('end', 0, 1)

  const doubleOf = (place: Place, width: number, length?: number, free?: number): Things => {
    const clears = place.clear !== undefined ? [place.clear] : place.next_to !== undefined ? [0] : [0.8, 0.6]
    const lowHead = free !== undefined && free < width + 0.2
    const edge = length !== undefined && length < width + 1.25 && place.along === undefined ? { along } : {}
    const candidates =
      place.along !== undefined
        ? clears.map((clear) => ({ ...place, clear }))
        : [
            ...clears.map((clear) => ({ ...place, clear, ...edge })),
            ...(edge.along === undefined ? [{ ...place, clear: clears.at(-1)!, along: 0 }, { ...place, clear: clears.at(-1)!, along: 1 }] : []),
          ]
    return [
      thing('bed', {
        from: 'bed',
        options: { width: cm(width + 0.14), ...(lowHead && { head: 0.75 }) },
        place: candidates,
      }),
      thing('nightstand-left', {
        from: 'nightstand',
        place: (['left', 'right'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.05 })),
      }),
      thing('lamp-left', { from: 'tablelamp', extra: true, options: lamp, place: { on: 'nightstand-left', aside: 0.05 } }),
      thing('rug', {
        from: 'rug',
        extra: true,
        options: { width: step(width + 1.3, 0.1, 2, 3), depth: 1.5 },
        place: { beneath: 'bed' },
      }),
      thing('nightstand-right', {
        from: 'nightstand',
        extra: true,
        place: (['right', 'left'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.05 })),
      }),
      thing('lamp-right', { from: 'tablelamp', extra: true, options: lamp, place: { on: 'nightstand-right', aside: 0.05 } }),
    ]
  }

  const singleOf = (place: Place, width: number, end?: number): Things => {
    const base = end !== undefined && place.along === undefined ? { ...place, along: end } : place
    const clears = place.clear !== undefined ? [place.clear] : [0.5, 0]
    return [
      thing('bed', {
        from: 'bed',
        options: { width: cm(width + 0.14) },
        place: clears.map((clear) => (clear ? { ...base, clear } : base)),
      }),
      thing('nightstand', {
        from: 'nightstand',
        place: (['left', 'right'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.05 })),
      }),
      thing('lamp', { from: 'tablelamp', extra: true, options: lamp, place: { on: 'nightstand' } }),
      thing('rug', {
        from: 'rug',
        extra: true,
        options: { shape: 'round', width: 1.2, depth: 1.2 },
        place: (['left', 'right'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.2 })),
      }),
    ]
  }

  const twoOf = (place: Place): Things => [
    thing('bed', {
      from: 'bed',
      options: { width: 1.04 },
      place: { ...place, ...(place.along === undefined && { along: 0.12 }), clear: place.clear ?? 0.6 },
    }),
    thing('nightstand', {
      from: 'nightstand',
      place: (['left', 'right'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.08 })),
    }),
    thing('lamp', { from: 'tablelamp', extra: true, options: lamp, place: { on: 'nightstand' } }),
    thing('bed-2', {
      from: 'bed',
      options: { width: 1.04 },
      place: (['left', 'right'] as const).map((side) => ({ next_to: 'nightstand', side, distance: 0.08 })),
    }),
  ]

  const mode = set.beds === 'any' ? (where.size[0] * where.size[1] > 9 ? 'double' : 'single') : set.beds
  const singleW = set.beds === 'single' ? step(set.width, 0.1, 0.9, 1.2) : 0.9

  const drop =
    mode === 'two'
      ? ['lamp']
      : mode === 'single'
        ? ['rug', 'lamp']
        : ['lamp-right', 'nightstand-right', 'rug', 'lamp-left']

  // Exact minimum floor sizes matching actual bed + frame (~0.14 m) + core nightstand (0.5 m) + front clearance
  const minSize: [number, number] =
    mode === 'two'
      ? [2.85, 2.8]
      : mode === 'single'
        ? [cm(singleW + 0.8), 2.7]
        : [cm(bedWidth + 0.8), 2.8]
  const idealSize: [number, number] =
    mode === 'two'
      ? [3.4, 3.2]
      : mode === 'single'
        ? [cm(singleW + 1.3), 3.0]
        : [cm(bedWidth + 1.4), 3.2]

  const liked: ZoneWall[] = where.walls
    .map((wall) => ({
      wall,
      good: Math.min(wall.low, 4) - (wall.doors.length ? 1.5 : 0) - wall.windows.length * 0.4 + dice.between(wall.side, 0, 1.6),
    }))
    .toSorted((a, b) => b.good - a.good)
    .map(({ wall }) => wall)

  const arrangements: Things[] = []
  if (where.place) {
    if (mode === 'two') {
      arrangements.push(twoOf(where.place))
    } else if (mode === 'single') {
      if (where.place.along === undefined && where.place.against !== undefined) {
        arrangements.push(singleOf(where.place, singleW, along))
        arrangements.push(singleOf(where.place, singleW, 1 - along))
      } else {
        arrangements.push(singleOf(where.place, singleW))
      }
    } else {
      const wall = where.place.against ? where.walls.find((w) => w.side === where.place!.against) : undefined
      arrangements.push(doubleOf(where.place, bedWidth, wall?.length, wall?.free))
      if (where.place.along === undefined && where.place.against !== undefined) {
        arrangements.push(doubleOf({ ...where.place, along }, bedWidth, wall?.length, wall?.free))
        arrangements.push(doubleOf({ ...where.place, along: 1 - along }, bedWidth, wall?.length, wall?.free))
      }
      if (set.beds === 'any') arrangements.push(singleOf(where.place, 0.9, along))
    }
  } else if (liked.length) {
    if (mode === 'two') {
      for (const wall of liked) if (wall.low >= 2.6) arrangements.push(twoOf(wall.place))
      if (!arrangements.length) arrangements.push(twoOf(liked[0]!.place))
    } else if (mode === 'single') {
      for (const end of [along, 1 - along]) for (const wall of liked) arrangements.push(singleOf(wall.place, singleW, end))
    } else {
      const widths = set.beds === 'any' && bedWidth > 1.4 ? [bedWidth, 1.4] : [bedWidth]
      for (const w of widths)
        for (const wall of liked) if (wall.low >= w + 0.7) arrangements.push(doubleOf(wall.place, w, wall.length, wall.free))
      if (set.beds === 'any')
        for (const end of [along, 1 - along])
          for (const wall of liked.slice(0, 2)) arrangements.push(singleOf(wall.place, 0.9, end))
      if (!arrangements.length) arrangements.push(doubleOf(liked[0]!.place, bedWidth, liked[0]!.length, liked[0]!.free))
    }
  } else {
    const center: Place = { center: true, ...(where.rect && { within: where.rect }) }
    arrangements.push(mode === 'two' ? twoOf(center) : mode === 'single' ? singleOf(center, singleW) : doubleOf(center, bedWidth))
  }

  return { minSize, idealSize, drop, arrangements: arrangements.slice(0, 24) }
}
`

export default text
