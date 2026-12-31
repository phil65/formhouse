/** Written by `bun scripts/pieces.ts` from suites/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  seats: {
    type: 'integer',
    minimum: 2,
    maximum: 10,
    default: 6,
    description: 'Chairs around the table, as far as there is room',
  },
  shape: {
    type: 'string',
    enum: ['any', 'oblong', 'round'],
    default: 'any',
    description: 'Of the table',
  },
  tidy: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.7,
    description: 'How straight everything stands',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where } from 'formhouse/suite'

export const meta = {
  about: 'A dining group: a table with chairs around it and a rug',
  roles: ['dining'],
  tags: [],
} as const

export const options = {
  seats: { type: 'integer', minimum: 2, maximum: 10, default: 6, description: 'Chairs around the table, as far as there is room' },
  shape: { type: 'string', enum: ['any', 'oblong', 'round'], default: 'any', description: 'Of the table' },
  tidy: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.7, description: 'How straight everything stands' },
} as const

const cm = (n: number) => Math.round(n * 100) / 100 + 0
const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100

export default function dining(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const turn = (name: string, most = 12) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
  const [wide, deep] = where.size
  const [long, short] = [Math.max(wide, deep), Math.min(wide, deep)]
  const isRound =
    set.shape === 'round' || (set.shape === 'any' && set.seats < 7 && long - short < 1.2 && dice.chance('round', 0.45))

  const oblongWidth = step((Math.ceil((set.seats - 2) / 2) || 1) * 0.62 + 0.45, 0.1, 0.8, 2.8)
  const roundWidth = step(0.5 + set.seats * 0.15, 0.1, 0.8, 1.6)
  const minClear = 0.6
  const coreCount = Math.min(set.seats, 4)

  // Drop order: rug first, then extra chairs from highest number down to coreCount + 1
  const extraChairs = Array.from({ length: Math.max(0, set.seats - coreCount) }, (_, i) => \`chair-\${set.seats - i}\`)
  const drop = ['rug', ...extraChairs]

  const chairs = (count: number, needed: number): Things =>
    Array.from({ length: count }, (_, i) =>
      thing(\`chair-\${i + 1}\`, {
        from: 'chair',
        extra: i >= needed,
        place: { around: 'table', turn: turn(\`seat \${i}\`) },
      }),
    )

  const anchor = (clear: number, turned?: number): Place => {
    const base: Place = where.place
      ? { ...where.place }
      : { center: true, ...(where.rect && { within: where.rect }) }
    return {
      ...base,
      clear: base.clear ?? clear,
      ...(turned !== undefined && base.turn === undefined && { turn: turned }),
    }
  }

  const middle = (clear: number): Things => {
    const width = oblongWidth
    const turned = wide >= deep ? 0 : 90
    return [
      thing('table', {
        from: 'table',
        options: { width, runner: dice.chance('runner', 0.4) },
        place: [anchor(clear, turned), anchor(clear, turned === 0 ? 90 : 0)],
      }),
      chairs(set.seats, coreCount),
      thing('rug', {
        from: 'rug',
        extra: true,
        options: { width: step(width + 1.4, 0.1, 1.8, 4), depth: 2.3 },
        place: { beneath: 'table' },
      }),
    ]
  }

  const round = (clear: number): Things => {
    const width = roundWidth
    const maxSeats = Math.min(set.seats, 2 * Math.floor((width - 0.3) / 0.62) + 2)
    return [
      thing('table', {
        from: 'table',
        options: { shape: 'round', width },
        place: anchor(clear),
      }),
      chairs(Math.max(2, maxSeats), Math.min(coreCount, Math.max(2, maxSeats))),
      thing('rug', {
        from: 'rug',
        extra: true,
        options: { shape: 'round', width: step(width + 1.4, 0.1, 2, 3) },
        place: { beneath: 'table' },
      }),
    ]
  }

  const againstWall = (place: Place, wallLimit: number): Things => {
    const width = step(Math.min(wallLimit, oblongWidth), 0.1, 0.8, 1.6)
    const rows = Math.max(1, Math.floor((width - 0.3) / 0.62))
    const count = Math.min(set.seats, rows + 2)
    const clears = place.clear !== undefined ? [place.clear] : [0.8, 0.6]
    return [
      thing('table', {
        from: 'table',
        options: { width, depth: 0.7 },
        place: clears.map((clear) => ({ ...place, clear })),
      }),
      chairs(count, Math.min(count, 2)),
    ]
  }

  const wantWall = where.place?.against !== undefined
  const oblongMin: [number, number] = [cm(oblongWidth + 2 * minClear + 0.1), cm(0.85 + 2 * minClear + 0.1)]
  const roundMin: [number, number] = [cm(roundWidth + 2 * minClear + 0.1), cm(roundWidth + 2 * minClear + 0.1)]
  const minSize: [number, number] = wantWall
    ? [cm(Math.min(oblongWidth, 1.6) + 0.2), cm(0.7 + 0.6 + 0.15)]
    : set.shape === 'round'
      ? roundMin
      : oblongMin
  const idealSize: [number, number] = wantWall
    ? [cm(Math.min(oblongWidth, 1.6) + 0.6), cm(0.7 + 0.95)]
    : set.shape === 'round'
      ? [cm(roundWidth + 2.2), cm(roundWidth + 2.2)]
      : [cm(oblongWidth + 2.2), cm(0.85 + 2.2)]

  const arrangements: Things[] = []
  if (wantWall) {
    const wall = where.walls.find((w) => w.side === where.place!.against)
    arrangements.push(againstWall(where.place!, wall ? wall.low - 0.1 : 1.6))
  } else {
    const clears = where.place?.clear !== undefined ? [where.place.clear] : [1.0, 0.8, minClear]
    const primary = isRound ? round : middle
    const secondary = isRound ? middle : round
    for (const c of clears) arrangements.push(primary(c))
    if (set.shape === 'any') for (const c of clears) arrangements.push(secondary(c))
    if (!where.place && where.walls.length) {
      for (const wall of where.walls.toSorted((a, b) => b.low - a.low)) {
        arrangements.push(againstWall(wall.place, wall.low * 0.5))
      }
    }
  }

  return { minSize, idealSize, drop, arrangements }
}
`

export default text
