/** What is in a park of a city besides its trees: a path from one way to the other, and benches at it. */
import { parkPath, PATH } from '../city/park.js'
import { cm, facing, point } from '../dice.js'
import type { Garden } from '../schema.js'
import { parkBench } from './ids.js'
import type { Site } from './site.js'
import type { Wanted } from './things.js'

/** From the middle of the path to that of a bench. */
const BENCH = PATH / 2 + 0.55

export function* parksOf(site: Site): Generator<{ garden: Garden; benches: Wanted[] }> {
  const { city, seed } = site.layout
  for (const block of city?.blocks ?? []) {
    const { id, is } = block
    if (is !== 'park' || !id) continue
    const line = parkPath(block, seed)
    site.takeLine(line, PATH)
    const benches: Wanted[] = []
    for (const [n, i] of [3, 6, 8, 11].entries()) {
      const [a, b] = [line[i - 1]!, line[i + 1]!]
      const ahead = cm((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI)
      const off = n % 2 ? 90 : -90
      const spot = point(ahead + off, BENCH, line[i]!)
      if (!site.isFree(spot, 0.4)) continue
      site.take(spot, 0.8)
      const bench = { from: 'bench', at: spot, rotation: facing(ahead + off + 180), seed: `${seed}` }
      benches.push({ id: parkBench(id, n + 1), ...bench, options: { frame: 'wood' } })
    }
    yield { garden: { id, path: { line, wide: PATH } }, benches }
  }
}
