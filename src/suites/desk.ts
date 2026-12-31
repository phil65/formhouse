/** Written by `bun scripts/pieces.ts` from suites/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1,
    maximum: 1.8,
    multipleOf: 0.1,
    default: 1.4,
    description: 'Width of the desk in metres',
  },
  middle: {
    type: 'boolean',
    default: false,
    description: 'Stand free facing into the room',
  },
  tidy: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.7,
    description: 'How straight the chair stands',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where } from 'formhouse/suite'

export const meta = {
  about: 'A workspace group: a desk, chair, optional rug and lamp',
  roles: ['desk'],
  tags: [],
} as const

export const options = {
  width: { type: 'number', minimum: 1, maximum: 1.8, multipleOf: 0.1, default: 1.4, description: 'Width of the desk in metres' },
  middle: { type: 'boolean', default: false, description: 'Stand free facing into the room' },
  tidy: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.7, description: 'How straight the chair stands' },
} as const

const cm = (n: number) => Math.round(n * 100) / 100 + 0
const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100

export default function desk(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const turn = (name: string, most = 20) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
  const isFree = set.middle || where.place?.center === true || (!where.place && !where.walls.length)
  const w = step(set.width, 0.1, 1, 1.8)

  const chair = thing('chair', {
    from: 'chair',
    place: { next_to: 'desk', side: 'front', distance: 0.02, facing: 'desk', turn: turn('chair') },
  })
  const lamp = thing('lamp', {
    from: 'tablelamp',
    extra: true,
    options: { height: 0.4 },
    place: { on: 'desk', aside: w / 2 - 0.22 },
  })

  const byPlace = (place: Place, width: number): Things => {
    const clears = place.clear !== undefined ? [place.clear] : place.next_to !== undefined ? [0] : [0.8, 0.7]
    return [
      thing('desk', {
        from: 'desk',
        options: { width },
        place: clears.map((clear) => ({ ...place, clear })),
      }),
      chair,
      lamp,
    ]
  }

  const freeAt = (turned: number): Things => {
    const base: Place = where.place
      ? { ...where.place }
      : { center: true, ...(where.rect && { within: where.rect }) }
    return [
      thing('desk', {
        from: 'desk',
        options: { width: w, depth: 0.8 },
        place: { ...base, clear: base.clear ?? 0.7, ...(base.turn === undefined && { turn: turned }) },
      }),
      chair,
      lamp,
      thing('rug', {
        from: 'rug',
        extra: true,
        options: { width: step(w + 1, 0.1, 2, 3), depth: 2 },
        place: { beneath: 'desk' },
      }),
    ]
  }

  const drop = isFree ? ['lamp', 'rug'] : ['lamp']
  const minSize: [number, number] = isFree ? [cm(w + 1.5), 2.3] : [cm(w + 0.15), 1.55]
  const idealSize: [number, number] = isFree ? [cm(w + 2.0), 2.8] : [cm(w + 0.6), 1.9]

  const arrangements: Things[] = []
  if (isFree) {
    const turns = [0, 90, 180, 270].toSorted((a, b) => dice.between(\`\${b}\`, 0, 1) - dice.between(\`\${a}\`, 0, 1))
    for (const t of turns) arrangements.push(freeAt(t))
  } else if (where.place) {
    arrangements.push(byPlace(where.place, w))
  } else {
    const light = where.walls
      .map((wall) => ({
        ...wall,
        good: Math.min(wall.low, 2) + (wall.windows.length ? 1 : 0) + dice.between(\`\${wall.side} \${wall.length}\`, 0, 1.5),
      }))
      .toSorted((a, b) => b.good - a.good)
    for (const wall of light) arrangements.push(byPlace(wall.place, Math.min(w, step(wall.low, 0.1, 1, 1.8))))
    if (!arrangements.length) arrangements.push(freeAt(0))
  }

  return { minSize, idealSize, drop, arrangements }
}
`

export default text
