/** Written by `bun scripts/pieces.ts` from suites/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  seats: {
    type: 'integer',
    minimum: 1,
    maximum: 2,
    default: 1,
    description: 'One armchair or a facing pair',
  },
  tidy: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.7,
    description: 'How straight the chairs stand',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where } from 'formhouse/suite'

export const meta = {
  about: 'A reading corner: one or two armchairs with a small table, lamp and rug',
  roles: ['reading'],
  tags: [],
} as const

export const options = {
  seats: { type: 'integer', minimum: 1, maximum: 2, default: 1, description: 'One armchair or a facing pair' },
  tidy: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.7, description: 'How straight the chairs stand' },
} as const

export default function reading(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const turn = (name: string, most = 20) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))

  if (set.seats === 2) {
    // With only \`within\` (no explicit \`center: true\`), search free floor in the rectangle rather than forcing its exact midpoint.
    const base: Place = where.place ? { ...where.place } : where.rect ? { within: where.rect } : { center: true }
    const turned = where.size[0] >= where.size[1] ? 0 : 90
    const clears = base.clear !== undefined ? [base.clear] : [0.95, 0.75]
    return {
      minSize: [2.9, 2.2] as [number, number],
      idealSize: [3.4, 2.8] as [number, number],
      drop: ['rug', 'lamp'],
      things: [
        thing('table', {
          from: 'coffeetable',
          options: { width: 0.6, height: 0.5, shape: 'round' },
          place: clears.map((clear) => ({ ...base, clear, ...(base.turn === undefined && { turn: turned }) })),
        }),
        (['left', 'right'] as const).map((side) =>
          thing(\`chair-\${side}\`, {
            from: 'armchair',
            place: { next_to: 'table', side, distance: 0.2, facing: 'table', turn: turn(\`reading \${side}\`, 20) },
          }),
        ),
        thing('lamp', {
          from: 'floorlamp',
          extra: true,
          place: [
            { next_to: 'chair-left', side: 'left', distance: 0.1 },
            { next_to: 'chair-right', side: 'right', distance: 0.1 },
            ...where.corners,
          ],
        }),
        thing('rug', {
          from: 'rug',
          extra: true,
          options: { shape: 'round', width: 2.2 },
          place: { beneath: 'table' },
        }),
      ] satisfies Things[],
    }
  }

  const lowWalls = where.walls.toSorted((a, b) => b.low - a.low).map(({ place }) => place)
  const spots: Place[] = where.place
    ? [where.place]
    : where.corners.length || lowWalls.length
      ? [...where.corners, ...lowWalls]
      : [{ center: true, ...(where.rect && { within: where.rect }) }]
  const chairPlaces = spots.map((place) => ({
    ...place,
    ...(place.distance === undefined && place.against !== undefined && { distance: 0.25 }),
    clear: place.clear ?? 0.55,
    ...(place.turn === undefined && { turn: turn('reading', 20) }),
  }))

  return {
    minSize: [1.2, 1.7] as [number, number],
    idealSize: [2.0, 2.2] as [number, number],
    drop: ['rug', 'table', 'lamp'],
    things: [
      thing('chair', {
        from: 'armchair',
        place: chairPlaces,
      }),
      thing('lamp', {
        from: 'floorlamp',
        extra: true,
        place: [
          { next_to: 'chair', side: 'right', distance: 0.05 },
          { next_to: 'chair', side: 'left', distance: 0.05 },
          ...where.corners,
        ],
      }),
      thing('table', {
        from: 'coffeetable',
        extra: true,
        options: { width: 0.45, height: 0.5, shape: 'round' },
        place: [
          { next_to: 'chair', side: 'left', distance: 0.1 },
          { next_to: 'chair', side: 'right', distance: 0.1 },
        ],
      }),
      thing('rug', {
        from: 'rug',
        extra: true,
        options: { shape: 'round', width: 1.6 },
        place: { beneath: 'chair' },
      }),
    ] satisfies Things[],
  }
}
`

export default text
