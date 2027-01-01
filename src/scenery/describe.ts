/** What a place has, in words for an agent that cannot see it: at most some 25 lines. */
import { isAtSquare } from './box.js'
import { bounds, pointInPolygon, sideOf } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import { shoreToShore, keyOf } from './layouts/network.js'
import { isGreen } from './layouts/sites.js'
import { isGraded, squareElevation } from './grades.js'
import { nearestOn } from './ground.js'
import { mm, reach } from './dice.js'
import { KINDS as GROUNDS } from './kinds.js'
import { isParked, STREET_KINDS } from './outside/ids.js'
import type { Block, City, Grown, Lot, Outside, Plot, Tree, Water, Waters, Way } from './schema.js'

import { roadDetails } from './ways.js'

const metres = ([x, y]: P2) => `[${Math.round(x)}, ${Math.round(y)}]`
const some = (count: number, one: string, many = `${one}s`) => `${count || 'no'} ${count === 1 ? one : many}`
const numberOf = ({ id }: Plot) => Number(/\d+$/.exec(id)?.[0] ?? 1)

/** So many kinds of houses are told by name. */
const KINDS = 8
/** So many that are there only once. */
const SPECIAL = 5

/** Of `Casa Bianca 4`, the kind of house: some styles number them. */
const kindOf = (name: string) => name.replace(/\s+\d+$/, '')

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

/** `bench-1 to bench-3`: of things with the same name before their number. */
function idsOf(ids: string[]): string {
  const [first, last] = [ids[0]!, ids.at(-1)!]
  return ids.length === 1 ? first : `${first} to ${last}`
}

/** What is around the houses: things by their kinds, with ids one can change. */
function aroundThem({ things, gardens, fields }: Outside, trees: Tree[], ways: Grown['ways']): string[] {
  const alike = new Map<string, string[]>()
  const isOf = (kind: string, way: string, id: string) =>
    id.startsWith(`${way}-${kind}-`) && /^\d+$/.test(id.slice(way.length + kind.length + 2))
  const isAlong = ({ id }: { id: string }) => STREET_KINDS.some((kind) => ways.some((way) => isOf(kind, way.id, id)))
  for (const { id } of things.filter((thing) => !isAlong(thing) && !isParked(thing.id))) {
    const kind = id.replace(/-\d+$/, '')
    alike.set(kind, [...(alike.get(kind) ?? []), id])
  }
  const named = [...alike.values()].map(idsOf)
  const lined = ways.flatMap(({ id }) => {
    const count = trees.filter(({ way }) => way === id).length
    return count ? [`an avenue of ${some(count, 'tree')} along ${id}`] : []
  })
  const borders = (['hedge', 'fence', 'wall'] as const).flatMap((kind) => {
    const count = gardens.filter(({ border }) => border?.kind === kind).length
    return count ? [some(count, kind)] : []
  })
  const paths = gardens.filter(({ path }) => path).length
  const land = [
    ...(borders.length ? [`${borders.join(', ')} around gardens`] : []),
    ...(paths ? [`${some(paths, 'path')} to a door`] : []),
    ...(fields.length ? [`fields ${idsOf(fields.map(({ id }) => id!))}`] : []),
  ]
  const all = [...named, ...lined, ...land]
  // There are too many of these to tell their ids for each way.
  const streets = STREET_KINDS.flatMap((kind) => {
    const counts = ways.flatMap(({ id }) => {
      const count = things.filter((thing) => isOf(kind, id, thing.id)).length
      return count ? [{ id, count }] : []
    })
    const isEven = counts.length === ways.length && counts.every(({ count }) => count === counts[0]!.count)
    const told = isEven ? `${counts[0]!.count} each` : counts.map(({ id, count }) => `${id} ${count}`).join(', ')
    return counts.length ? [`${kind}: ${told}`] : []
  })
  return [
    ...(all.length ? [`Outside: ${all.join('; ')}.`] : []),
    ...(streets.length
      ? [
          `Along the ways, each with a number such as ${things.find(isAlong)!.id}, a car with that of its place, so some are left out: ${streets.join('; ')}.`,
        ]
      : []),
  ]
}

/** Where the water is, what it is called and what leads over it. */
function waterIn({ waters, bridges, jetties }: Waters, square: number): string[] {
  const place = ({ kind, id, side, line, wide, outline }: Water) => {
    if (side) return `in the ${side}`
    if (line) {
      const over = bridges.filter(({ water }) => water === id)
      if (kind === 'canal') {
        const route = line.map(metres).join(' → ')
        const decks = over.map((deck) => deck.id + ' at ' + metres(deck.at)).join(', ')
        return `${Math.round(wide![0]!)} m wide along ${route}, ${decks || 'no bridges'}`
      }
      const mouth = waters.some(({ kind }) => kind === 'sea') ? 'the sea' : sideOf(line.at(-1)!)
      const wides = wide!.map(Math.round)
      const [least, most] = [Math.min(...wides), Math.max(...wides)]
      return `from ${sideOf(line[0]!)} to ${mouth}, ${least === most ? most : `${least} to ${most}`} m wide, ${over.length ? `with ${over.map((one) => `${one.id} at ${metres(one.at)}`).join(', ')}` : 'without a bridge'}`
    }
    const [west, south, east, north] = bounds(outline)
    return `around ${metres([(west + east) / 2, (south + north) / 2])}, ${Math.round(east - west)} x ${Math.round(north - south)} m`
  }
  const each = waters.map((one) => {
    const called = one.name ? `${one.name}, a ${one.kind} (${one.id})` : `a ${one.kind} (${one.id})`
    return `${called} ${place(one)}${one.frozen ? ', frozen' : ''}`
  })
  const out = jetties.map(({ id, at }) => `${id} at ${metres(at)}`)
  return [
    `Water, ${mm(square - waters[0]!.level)} m below the square: ${each.join('; ')}.${out.length ? ` Out into it: ${out.join(', ')}.` : ''}`,
  ]
}

const atSquare = (list: Plot[]) => ranges(list.filter(isAtSquare), 'square-')

/** What is where in a place of this kind, and what the sides in its ids mean. */
interface Laid {
  sides: string
  lines: string[]
}

function networkIn(
  { open, sites = [], ways: originals }: NonNullable<Grown['layout']>,
  ways: Way[],
  used: Plot[],
): Laid {
  const at = new Map<string, string[]>()
  for (const way of ways)
    for (const p of way.line) {
      const key = keyOf(p)
      if (!at.get(key)?.includes(way.id)) at.set(key, [...(at.get(key) ?? []), way.id])
    }
  const places = open.map(({ id, outline, is }) => {
    if (is === 'green') {
      const [x, y, a, b] = bounds(outline)
      return `${id} (green) around ${metres([(a + x) / 2, (b + y) / 2])}`
    }
    return `${id} from ${metres(outline[0]!)} around ${outline.slice(1).map(metres).join(' ')}`
  })
  const large = sites.map(({ id, is, at }) => {
    const isBuilt = used.some((plot) => plot.id === id)
    return `${is} at ${metres(at)}${isBuilt ? ` with a landmark, ${id}` : isGreen(is) ? `, free for a landmark (${id})` : ''}`
  })
  const routes = ways.map((way) => {
    const { name, id, is, line, levels, until } = way
    const run = line.flatMap((p, i) => {
      const others = at.get(keyOf(p))!.filter((other) => other !== id)
      for (const { id, outline } of open)
        if (pointInPolygon(p, outline) || nearestOn([...outline, outline[0]!], p).far < 0.01) others.push(id)
      if ((i === line.length - 1 || (!i && shoreToShore(way, originals))) && until && !others.includes(until))
        others.push(until === id ? 'dead end' : until)
      if (!others.length && i && i < line.length - 1) return []
      return [`${others.join(' + ')} ${metres(p)}`.trim()]
    })
    if (is === 'footpath') return `${name} (${id}, footpath${roadDetails(way)}) links ${run.join(' → ')}.`
    const houses = used.filter((plot) => plot.way === id)
    const named = houses.filter(
      (plot) => !plot.id.startsWith(id + '-') || !/^[lr]\d+$/.test(plot.id.slice(id.length + 1)),
    )
    const names = [
      sidesOf(
        id,
        houses.filter((plot) => !named.includes(plot)),
      ),
      ...named.map((plot) => plot.id),
    ]
      .filter(Boolean)
      .join(', ')
    const rise = levels ? `, ${levels[0]} to ${levels.at(-1)} m above the plain` : ''
    return `${name} (${id}, ${is}${roadDetails(way)}${rise}) meets in order ${run.join(' → ')}. ${some(houses.length, 'house')}${names ? ', ' + names : ''}.`
  })
  return {
    sides: 'l and r are left and right walking from the first point to the last.',
    lines: [`${[...places, ...large].join('; ')}.`, ...routes],
  }
}

function villageIn(square: P2[], ways: Way[], used: Plot[]): Laid {
  // The first two points are the front of one place, beside each other.
  const across = 2 * reach((square[0]![0] + square[1]![0]) / 2, (square[0]![1] + square[1]![1]) / 2)
  return {
    sides: 'l and r are the sides of a way seen from the square.',
    lines: [
      `Square, ${Math.round(across)} m across: ${atSquare(used) || 'no houses'}.`,
      ...ways.map(({ id, name, line, until }) => {
        const end = line.at(-1)!
        const count = used.filter(({ way, site }) => way === id && !site).length
        return `${name} (${id}) leads ${sideOf(end)} to ${until ? 'the shore at ' : ''}${metres(end)}: ${some(count, 'house')}${count ? `, ${sidesOf(id, used)}` : ''}.`
      }),
      ...used.filter((p) => p.site).map((p) => `Landmark ${p.id} at ${metres(p.at)}, at ${p.way}.`),
    ],
  }
}

/** `block-1-2-s1 to s4, e1`: what of these is in each block. */
const blocksOf = ({ blocks }: City, plots: Plot[]): string[] =>
  blocks.flatMap(({ id }) => {
    const there = plots.filter(({ block }) => block === id)
    const sides = ['s', 'e', 'n', 'w'].map((side) =>
      ranges(
        there.filter((plot) => plot.id.startsWith(`${id}-${side}`)),
        side,
      ),
    )
    return there.length ? [`${id}-${sides.filter(Boolean).join(', ')}`] : []
  })

/** The belt beyond the last ways: all of it comes by itself, so only what may be changed has ids. */
function outskirtsIn({ outskirts }: City, things: Outside['things']): string[] {
  if (!outskirts) return []
  const count = (kind: Lot['kind']) => outskirts.lots.filter((lot) => lot.kind === kind).length
  const parked = things.filter(({ id }) => isParked(id)).map(({ id }) => id)
  const all = [some(count('house'), 'low house'), some(count('shed'), 'shed'), some(count('parking'), 'car park'), some(count('field'), 'field')] // prettier-ignore
  return [
    `Outskirts, ${outskirts.wide} m beyond the last ways: ${all.join(', ')}${parked.length ? `; ${some(parked.length, 'car')}, such as ${parked[0]}` : ''}. They come by themselves; city.outskirts says how wide they are, 0 for none.`,
  ]
}

function cityIn(city: City, ways: Way[], used: Plot[]): Laid {
  const blocks = city.blocks.filter(({ id }) => id !== undefined)
  const middle = blocks.find(({ is }) => is === 'square')!
  const parks = blocks.filter(({ is }) => is === 'park')
  const row = (isAvenue: boolean) =>
    ways
      .filter(({ line: [a, b] }) => (a![0] === b![0]) === isAvenue)
      .map(({ id, name, line, until }) => {
        const at = Math.round(line[0]![isAvenue ? 0 : 1])
        const count = used.filter(({ way }) => way === id).length
        return `${name} (${id}) at ${at}, ${some(count, 'house')}${until ? `, to the shore at ${metres(line.at(-1)!)}` : ''}`
      })
      .join('; ')
  const size = ({ half: [w, d], walk }: Block) => `${Math.round(2 * (w - walk))} x ${Math.round(2 * (d - walk))} m`
  const built = blocks.filter(({ id }) => used.some(({ block }) => block === id))
  return {
    sides:
      'In block-2-1-s3 are its column from the west, its row from the south, its side (s, e, n, w) and a number, from the left as seen from the way.',
    lines: [
      `Square, ${middle.id}, ${size(middle)}: no houses in it.`,
      `Avenues from south to north, from the west: ${row(true)}.`,
      `Streets from west to east, from the south: ${row(false)}.`,
      ...(built.length
        ? [
            `Houses in blocks: ${built.map(({ id, at }) => `${blocksOf(city, used).find((one) => one.startsWith(`${id}-`))} around ${metres(at)}`).join('; ')}.`,
          ]
        : []),
      ...used.filter((p) => p.site).map((p) => `Park landmark ${p.id} at ${metres(p.at)}.`),
      ...(parks.length
        ? [`Parks: ${parks.map((park) => `${park.id}, ${size(park)} around ${metres(park.at)}`).join('; ')}.`]
        : []),
    ],
  }
}

/** Ways, houses and free plots with their ids. */
export function describeScenery({
  seed,
  style,
  ground,
  water,
  square,
  layout,
  ways,
  city,
  plots,
  next,
  houses,
  trees,
  climate,
  foliage,
  outside,
}: Grown): string {
  const top = isGraded(ways) ? squareElevation(ways, square) : 0
  const relief = top
    ? `the square is ${top.toFixed(1)} m above the plain`
    : `the highest point is ${Math.max(...ground.heights).toFixed(1)} m above the square`
  const species = [...new Set(trees.flatMap((tree) => (tree.species ? [tree.species] : [])))]
  const shrubs = trees.filter(({ kind }) => kind === 'shrub').length
  const grows = shrubs ? `${some(trees.length - shrubs, 'tree')}, ${some(shrubs, 'shrub')}` : some(trees.length, 'tree')
  const used = plots.filter(({ id }) => houses.some((house) => house.id === id))
  const free = plots.filter((plot) => !plot.free && !used.includes(plot))
  const last = houses.findLast(({ id }) => !plots.some((plot) => plot.id === id && (plot.site || plot.free)))
  const names = houses.map(({ house }) => kindOf(house.name))
  const kinds = [...new Set(names)].map((name) => ({ name, count: names.filter((one) => one === name).length }))
  // With many kinds the most frequent ones.
  if (kinds.length > KINDS) kinds.sort((a, b) => b.count - a.count)
  const more = kinds.length > KINDS ? ` and ${kinds.length - KINDS} more` : ''
  const single = houses.filter((_, i) => kinds.some(({ name, count }) => name === names[i] && count === 1))
  const special = single.length > SPECIAL ? [] : single
  const plain = plots.filter(({ id }) => houses.some((house) => house.id === id && house.plain))
  // Told with the water.
  const decks = [...(water?.bridges ?? []), ...(water?.jetties ?? [])].map(({ id }) => id)
  const things = outside?.things.filter(({ id }) => !decks.includes(id)) ?? []
  const laid = city ? cityIn(city, ways, used) : layout ? networkIn(layout, ways, used) : villageIn(square, ways, used)
  const freeIds = city ? blocksOf(city, free) : [atSquare(free), ...ways.map(({ id }) => sidesOf(id, free))]
  return [
    `Style ${style}, seed ${seed}: ${some(houses.length, 'house')}, ${some(ways.length, 'way')} and ${grows} on ${ground.size} x ${ground.size} m; ${relief}.`,
    `The ground is ${GROUNDS[ground.kind ?? 'meadow'].about}${ground.color ? `, in ${ground.color}` : ''}.${ground.horizon ? ` There are ${ground.horizon} on the horizon.` : ''}${foliage?.season === 'autumn' && ground.kind !== 'snow' ? ' It is autumn: the trees with leaves are yellow, red and brown.' : ''}`,
    ...(climate ? [`The climate is ${climate}.`] : []),
    ...(species.length ? [`Trees here include ${species.join(', ')}.`] : []),
    ...(foliage?.season === 'spring' && ground.kind !== 'snow' ? ['It is spring.'] : []),
    `Points are [east, north] in metres, [0, 0] is the middle of the square. ${laid.sides}`,
    ...(water ? waterIn(water, top) : []),
    ...laid.lines,
    ...(used.some((p) => p.free)
      ? [
          `Houses on their own ground: ${used
            .filter((p) => p.free)
            .map((p) => p.id)
            .join(', ')}.`,
        ]
      : []),
    ...(city ? outskirtsIn(city, things) : []),
    `Kinds: ${
      kinds
        .slice(0, KINDS)
        .map(({ name, count }) => `${count} x ${name}`)
        .join(', ') || 'none'
    }${more}.`,
    ...special.map(({ id, house, at }) => `The only ${kindOf(house.name).toLowerCase()} is ${id} at ${metres(at)}.`),
    ...(last ? [`The house furthest out is ${last.id} at ${metres(last.at)}.`] : []),
    ...(plain.length
      ? [
          `${plain.length === 1 ? 'A plain house stands' : 'Plain houses stand'} on ${plain.map(({ id }) => id).join(', ')}: the style has none for ${plain.length === 1 ? 'it' : 'them'}.`,
        ]
      : []),
    ...(outside ? aroundThem({ ...outside, things }, trees, ways) : []),
    `Free plots: ${freeIds.filter(Boolean).join('; ') || 'none'}.${next ? ` One more house would stand on ${next}.` : ''}`,
  ].join('\n')
}
