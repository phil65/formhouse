/**
 * Looks for homes nobody would move into: `bun scripts/sweep.ts [style ...] [--seeds 12] [--show 3]`. For each style houses on a few
 * plots of different sizes, and for plain shells from tiny to huge with wishes: how many there are, how many have each fault, and the
 * most that is done in one step, in milliseconds of this machine. `test/kinds.test.ts` does a small part of it.
 */
import { parseArgs } from 'node:util'
import type { House } from '../src/index.js'
import { growHouse, SceneryMemory, type Wishes } from '../src/scenery/index.js'
import { withInside } from '../src/scenery/insides/index.js'
import { SHIPPED } from '../src/scenery/styles/index.js'
import { HOMES, shellHouse, wrongHomes, wrongInside } from '../test/homes.js'

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: { seeds: { type: 'string', default: '12' }, show: { type: 'string', default: '3' } },
})

/** The faults of a style, each with the houses that have it. */
class Count {
  houses = 0
  step = 0
  took = 0
  readonly #faults = new Map<string, string[]>()
  constructor(readonly name: string) {}

  look(title: string, outer: House, seed: string, wishes?: Wishes): void {
    this.houses++
    const add = (fault: string) => this.#faults.set(fault, [...(this.#faults.get(fault) ?? []), title])
    try {
      const steps = withInside(outer, seed, wishes)
      let [before, made] = [performance.now(), steps.next()]
      for (;;) {
        const now = performance.now()
        this.step = Math.max(this.step, now - before)
        this.took += now - before
        if (made.done) break
        ;[before, made] = [now, steps.next()]
      }
      const [a, b] = [wrongInside(made.value), wrongHomes(made.value, wishes)]
      const wrong = [
        ...a.map((text) => text.replace(/ to .*| is in .*/, ' to a room')),
        ...b.map((text) => text.replace(/ \(.*/, '')),
      ]
      for (const fault of new Set(wrong)) add(fault)
    } catch (error) {
      add(`throws: ${(error as Error).message}`)
    }
  }
  print(): void {
    const all = [...this.#faults].toSorted((a, b) => b[1].length - a[1].length)
    const bad = new Set(all.flatMap(([, houses]) => houses)).size
    console.log(`${this.name}: ${bad} of ${this.houses} bad, ${Math.round(this.took / this.houses)} ms a house, longest step ${Math.round(this.step)} ms`) // prettier-ignore
    for (const [fault, houses] of all)
      console.log(`  ${houses.length} x ${fault}: ${houses.slice(0, Number(values.show)).join(', ')}`)
  }
}

const SIDES = [0, 0.5, 1]
/** Metres of shells, and what somebody wishes for in them. */
const SHELLS = [[1.8, 2.6], [2, 2], [2.5, 5], [4, 4], [5, 12], [8, 7], [12, 10], [15, 13], [24, 9], [24, 18], [40, 30]] as const // prettier-ignore
const WISHES: Wishes[] = [
  {},
  { bedrooms: 0, baths: 0 },
  { bedrooms: 12, baths: 6, rooms: ['dining', 'study', 'sitting', 'storeroom'] },
  { bedrooms: 3, baths: 2, kitchen: 'back', rooms: ['study', 'children'] },
]

/** Narrow houses in a row, as there are many in old towns. */
const ROWS = [3.3, 4, 4.5, 5].flatMap((wide) => [7, 8, 10].map((deep) => [wide, deep] as const))
const ROW_WISHES: Wishes[] = [{}, { kitchen: 'left' }]

const memory = new SceneryMemory()
for (const from of positionals.length ? positionals : [...HOMES, 'shells', 'rows']) {
  const count = new Count(from)
  if (from === 'shells') {
    for (const [wide, deep] of SHELLS)
      for (const storeys of wide * deep < 20 ? [1, 2] : [1, 2, 4])
        for (const [i, wishes] of WISHES.entries())
          count.look(`${wide} x ${deep} m, ${storeys} storeys, wishes ${i}`, shellHouse(wide, deep, storeys), 'a', wishes) // prettier-ignore
  } else if (from === 'rows') {
    for (const [wide, deep] of ROWS)
      for (const storeys of [1, 2, 3])
        for (const [i, wishes] of ROW_WISHES.entries())
          for (let seed = 1; seed <= Number(values.seeds); seed++)
            count.look(`${wide} x ${deep} m, ${storeys} storeys, wishes ${i}, seed ${seed}`, shellHouse(wide, deep, storeys), `${seed}`, wishes) // prettier-ignore
  } else {
    const { wide: [low, high], deep: most } = SHIPPED[from]?.room ?? { wide: [9, 14] as const, deep: 16 } // prettier-ignore
    for (const share of SIDES)
      for (const deep of [most, most - 2]) {
        const plot = { wide: Math.round(low + (high - low) * share), deep }
        const options = from === 'downtown' ? { storeys: 4 } : undefined
        for (let seed = 1; seed <= Number(values.seeds); seed++) {
          const { house } = await growHouse({ from, seed, options, plot, inside: false }, { memory })
          if (house) count.look(`${plot.wide} x ${deep} seed ${seed}`, house, `${seed}|house-1`)
        }
      }
  }
  count.print()
}
