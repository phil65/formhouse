/** What a place has, in words for an agent that cannot see it: at most some 25 lines. */
import { sideOf } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import type { Grown, Plot } from './schema.js'

const metres = ([x, y]: P2) => `[${Math.round(x)}, ${Math.round(y)}]`
const some = (count: number, one: string, many = `${one}s`) => `${count || 'no'} ${count === 1 ? one : many}`
const numberOf = ({ id }: Plot) => Number(/\d+$/.exec(id)![0])

/** `l1 to l4, l6`, as short as it goes. */
function ranges(plots: Plot[], prefix: string): string {
  const runs: [number, number][] = []
  for (const n of plots.map(numberOf).sort((a, b) => a - b)) {
    const last = runs.at(-1)
    if (last && last[1] === n - 1) last[1] = n
    else runs.push([n, n])
  }
  return runs.map(([a, b]) => (a === b ? `${prefix}${a}` : `${prefix}${a} to ${prefix}${b}`)).join(', ')
}

function sidesOf(way: string, plots: Plot[]): string {
  const sides = (['l', 'r'] as const).map((side) => {
    const there = plots.filter((plot) => plot.way === way && plot.id.startsWith(`${way}-${side}`))
    return ranges(there, `${way}-${side}`)
  })
  return sides.filter(Boolean).join(', ')
}

/** Ways, houses and free plots with their ids. */
export function describeSetting({ seed, style, ground, ways, plots, houses, trees }: Grown): string {
  const high = Math.max(...ground.heights)
  const used = plots.filter(({ id }) => houses.some((house) => house.id === id))
  const free = plots.filter((plot) => !used.includes(plot))
  const names = houses.map(({ house }) => house.name)
  const kinds = [...new Set(names)].map((name) => ({ name, count: names.filter((one) => one === name).length }))
  const special = houses.filter(({ house }) => kinds.some(({ name, count }) => name === house.name && count === 1))
  // Skipped ones lie before the last house: they are empty on purpose.
  const next = plots.slice(plots.findIndex(({ id }) => id === houses.at(-1)?.id) + 1)[0]?.id
  const atSquare = (list: Plot[]) =>
    ranges(
      list.filter(({ way }) => !way),
      'square-',
    )
  const freeIds = [atSquare(free), ...ways.map(({ id }) => sidesOf(id, free))].filter(Boolean).join('; ')
  return [
    `Style ${style}, seed ${seed}: ${some(houses.length, 'house')}, ${some(ways.length, 'way')} and ${some(trees.length, 'tree')} on ${ground.size} x ${ground.size} m; the highest point is ${high.toFixed(1)} m above the square.`,
    'Points are [east, north] in metres, [0, 0] is the middle of the square. l and r are the sides of a way seen from the square.',
    `Square, 37 m across: ${atSquare(used) || 'no houses'}.`,
    ...ways.map(({ id, name, line }) => {
      const end = line.at(-1)!
      const count = used.filter(({ way }) => way === id).length
      return `${name} (${id}) leads ${sideOf(end)} to ${metres(end)}: ${some(count, 'house')}${count ? `, ${sidesOf(id, used)}` : ''}.`
    }),
    `Kinds: ${kinds.map(({ name, count }) => `${count} x ${name}`).join(', ') || 'none'}.`,
    ...special.map(({ id, house, at }) => `The only ${house.name.toLowerCase()} is ${id} at ${metres(at)}.`),
    ...(houses.length ? [`The house furthest out is ${houses.at(-1)!.id} at ${metres(houses.at(-1)!.at)}.`] : []),
    `Free plots: ${freeIds || 'none'}.${next ? ` One more house would stand on ${next}.` : ''}`,
  ].join('\n')
}
