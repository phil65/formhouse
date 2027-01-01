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

const cm = (n: number) => Math.round(n * 100) / 100 + 0

export default function reading(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const turn = (name: string, most = 20) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))

  if (set.seats === 2) {
    // With only \`within\` (no explicit \`center: true\`), search free floor in the rectangle rather than forcing its exact midpoint.
    const base: Place = where.place ? { ...where.place } : where.rect ? { within: where.rect } : { center: true }
    const isWall = base.against !== undefined || base.under !== undefined || base.opposite !== undefined
    const isFree = !isWall && base.next_to === undefined
    const turned = isFree ? (where.size[0] >= where.size[1] ? 0 : 90) : undefined
    const clears = base.clear !== undefined ? [base.clear] : base.next_to !== undefined ? [0] : [0.95, 0.75]
    const minClear = Math.min(...clears)
    const dist = base.distance ?? 0.25
    // Keep wall-anchored table off the wall so the facing armchairs (even angled) clear it parallel to the wall.
    const wallDist = isWall && base.distance === undefined ? { distance: 0.25 } : {}
    const minSize: [number, number] = isWall
      ? [2.9, cm(0.6 + dist + minClear + 0.05)]
      : [2.9, cm(0.6 + 2 * minClear + 0.1)]
    const idealSize: [number, number] = isWall ? [3.4, cm(minSize[1] + 0.5)] : [3.4, cm(minSize[1] + 0.6)]
    return {
      minSize,
      idealSize,
      drop: ['rug', 'lamp'],
      things: [
        thing('table', {
          from: 'coffeetable',
          options: { width: 0.6, topHeight: 0.5, shape: 'round' },
          place: clears.map((clear) => ({
            ...base,
            ...wallDist,
            clear,
            ...(turned !== undefined && base.turn === undefined && { turn: turned }),
          })),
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
          options: { shape: 'round', width: 2.2, depth: 2.2 },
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
  const isWall = where.place
    ? where.place.against !== undefined || where.place.under !== undefined || where.place.opposite !== undefined
    : where.corners.length > 0 || lowWalls.length > 0
  const clear = where.place?.clear ?? (where.place?.next_to !== undefined ? 0 : 0.55)
  const dist = where.place?.distance ?? 0.25
  const chairPlaces = spots.map((place) => ({
    ...place,
    ...(place.distance === undefined && place.against !== undefined && { distance: 0.25 }),
    clear: place.clear ?? (place.next_to !== undefined ? 0 : 0.55),
    ...(place.turn === undefined && { turn: turn('reading', 20) }),
  }))

  // Under \`roomy\`, wall anchors apply \`clear\` only in front; free/centered anchors apply \`clear\` on all four sides.
  const minSize: [number, number] = isWall
    ? [1.2, cm(0.85 + dist + clear + 0.05)]
    : [cm(0.75 + 2 * clear + 0.1), cm(0.85 + 2 * clear + 0.1)]
  const idealSize: [number, number] = isWall ? [2.0, 2.2] : [cm(minSize[0] + 0.5), cm(minSize[1] + 0.5)]

  return {
    minSize,
    idealSize,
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
        options: { width: 0.45, topHeight: 0.5, shape: 'round' },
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
