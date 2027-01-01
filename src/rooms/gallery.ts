/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.7,
    description: 'Spacing of exhibits',
  },
  museum: {
    type: 'boolean',
    default: false,
    description: 'Protect the exhibits with glass cases',
  },
  partitions: {
    type: 'boolean',
    default: true,
    description: 'Freestanding walls to walk around',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Where } from 'formhouse/room'

export const meta = {
  about: 'An exhibition of prints and sculpture with benches, partition walls and optional museum cases',
  roles: ['gallery'],
  tags: ['contemporary', 'city'],
} as const

export const options = {
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.7, description: 'Spacing of exhibits' },
  museum: { type: 'boolean', default: false, description: 'Protect the exhibits with glass cases' },
  partitions: { type: 'boolean', default: true, description: 'Freestanding walls to walk around' },
} as const

export default function gallery(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area } = where
  const walls = zones.flatMap(z => z.walls).toSorted((a,b) => b.free - a.free)
  const sides = walls.slice(0, 20).map(w => w.place)
  const turn = dice.chance('axis', 0.5) ? 0 : 90
  const cells = roomGrid(zones.map(z => z.rect), {
    width: 3.6 - set.full, depth: 3.35 - set.full, turn, limit: 32,
  })
  const sculpture = (id: string, place: Place | Place[], extra: boolean) => thing(id, {
    from: 'plinth', extra, place,
    options: {
      case: set.museum, baseHeight: dice.pick(id + ' height', [0.78,0.9,1.05]),
      form: dice.pick(id, ['balance','loop','spires','twist']), accent: dice.pick(id + ' glaze', ['#cf883c','#286668','#a93c21']),
    },
  })
  const bench = (id: string, place: Place | Place[]) => thing(id, {
    from: 'bench', options: { back: false, width: area < 18 ? 1 : 1.6 }, access: 'seat', extra: true, place,
  })
  const subjects = ['hills','still','fields','city','portrait','sea']
  const first = dice.whole('first', 0, subjects.length-1)
  const prints = walls.flatMap(w => {
    const n = Math.max(1, Math.floor(w.length / (2.5 - set.full)))
    return Array.from({ length: Math.min(8, n) }, (_, i) => ({ ...w.place, along: (i+0.5)/n }))
  }).slice(0, 40)
  return {
    things: [
      thing('picture', { from: 'picture', options: { width: Math.min(1.7, Math.max(0.6, (walls[0]?.free ?? 1) - 0.2)) }, place: sides }),
      sculpture('sculpture', [...cells.map(c => c.place), ...sides], false),
      cells.slice(1).map(({ place, row, column }, i) => {
        if (i % 4 === 0 && (i || cells.length < 3)) return bench('bench-' + i, place)
        if (set.partitions && (column + row) % 2 === 1)
          return thing('panel-' + i, { from: 'artwall', extra: true, place })
        return sculpture('work-' + i, place, true)
      }),
      cells.length < 6 && bench('seat', sides),
      prints.map((place,i) => thing('print-' + i, {
        from: 'picture', extra: true, place,
        options: {
          motif: subjects[(first+i)%subjects.length]!, width: dice.pick('width ' + i, [0.8,1,1.3]),
          night: dice.chance('night ' + i, 0.3),
        },
      })),
    ],
    look: { values: { wood: dice.pick('frames', ['#423830','#97583a','#bc935e']) } },
  }
}
`

export default text
