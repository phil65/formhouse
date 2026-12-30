/**
 * Floor plans in numbers: a line for each style, over sizes of plots and seeds, to work on how houses are divided.
 *
 *   bun scripts/plans.ts adobe timber --seeds 24 --keep out/before.json
 *   bun scripts/plans.ts adobe --seeds 12 --draw out/adobe.svg
 *   bun scripts/plans.ts --three out/three.svg --seeds 10
 *   bun scripts/plans.ts --grow --seeds 11
 *
 * `plans`: how many houses are really different, by what their rooms are and where they lie, mirrored ones counted once.
 * `households`: the same for one shell with one seed after the other. `faults`: what the judge finds wrong in one home, 0 is nothing, and
 * below that what it says most often. `walk`: from the front door to the farthest room.
 * `--draw` puts the first plans of each style on a sheet, every storey side by side; `--wide 0.5` takes plots of one width, `--only 3,8`
 * these seeds.
 * `--three` is about `growPlans`, a trial that the package does not export, and no style: ten usual homes, a row each with the plans to
 * choose from and their sums, north at the top, and how often there were three, two or one. Seed 1 unless `--seeds` or `--only` say more.
 * `--grow` is `growPlan` itself for the same homes and seeds, to run before and after a change to its search: warnings, the best total
 * of the search, the time, and a hash of all it gave back. It needs nothing of the trial, so it runs on a checkout without it.
 */
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { openingRooms } from '../src/house/place.js'
import { bounds, clearArea, wallPoint } from '../src/house/plan.js'
import { findWay, shutRooms } from '../src/house/route.js'
import type { Floor, House, P2, Room, Side } from '../src/house/schema.js'
import { frontDoor } from '../src/house/names.js'
import { judged } from '../src/scenery/homes/judge.js'
import { growHouse, type PlanWishes, SceneryMemory } from '../src/scenery/index.js'
import { withInside } from '../src/scenery/insides/index.js'
import { growPlan } from '../src/scenery/plans/index.js'
import { search, type Sums } from '../src/scenery/plans/search.js'
import { briefOf } from '../src/scenery/plans/wishes.js'
import { SHIPPED } from '../src/scenery/styles/index.js'
import { atOnce } from '../src/steps.js'
import { closed, HOMES, nameOf as kindOf, planOf } from '../test/homes.js'

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    seeds: { type: 'string' },
    wide: { type: 'string' },
    draw: { type: 'string' },
    keep: { type: 'string' },
    only: { type: 'string' },
    three: { type: 'string' },
    grow: { type: 'boolean' },
    walks: { type: 'boolean', default: true },
  },
  allowNegative: true,
})
const listed = (count: number) => values.only?.split(',').map(Number) ?? Array.from({ length: count }, (_, i) => i + 1)
const seeds = listed(Number(values.seeds ?? 24))
/** The usual homes of `--three` and `--grow` have seed 1 unless more are asked for. */
const usualSeeds = listed(Number(values.seeds ?? 1))

/** Rooms that need a window. */
const LIVED = ['living', 'kitchen', 'dining', 'sitting', 'library', 'study', 'workshop', 'bedroom', 'children', 'guestroom'] // prettier-ignore
const isLit = (floor: Floor, room: Room) =>
  floor.walls.some((wall) =>
    wall.openings.some(({ type }, i) => {
      return (
        wall.exterior &&
        (type === 'window' || type === 'glassdoor') &&
        openingRooms(floor, wall, wall.openings[i]!).includes(room)
      )
    }),
  )

const middle = (all: number[], share = 0.5) => all.toSorted((a, b) => a - b)[Math.floor((all.length - 1) * share)] ?? 0
const round = (n: number, by = 1) => Math.round(n * by) / by
const percent = (n: number, of: number) => `${round((100 * n) / (of || 1), 10)}%`

const kept: Record<string, object> = {}
const drawn: { title: string; house: House }[] = []
for (const from of positionals.length ? positionals : values.three || values.grow ? [] : [...HOMES, 'suburb']) {
  const memory = new SceneryMemory()
  const { wide: [low, high] } = SHIPPED[from]?.room ?? { wide: [9, 14] as const } // prettier-ignore
  const share = values.wide === undefined ? undefined : Number(values.wide)
  const wides = share === undefined ? [low, (low + high) / 2, high] : [low + (high - low) * share]
  const options = from === 'downtown' ? { storeys: 4 } : undefined
  const plans = new Map<string, number>()
  const sizes: Record<string, number[]> = {}
  const walks: number[] = []
  let [houses, all, dark, lived, shut, took, most] = [0, 0, 0, 0, 0, 0, 0]
  const said = new Map<string, number>()
  let faults = 0
  const area = { bath: 0, storeroom: 0, hall: 0 }
  const shells: House[] = []
  for (const wide of wides)
    for (const seed of seeds) {
      const { house: outer } = await growHouse({ from, seed, options, plot: { wide }, inside: false }, { memory })
      if (!outer) continue
      if (wide === wides[wides.length >> 1] && seed < 4) shells.push(outer)
      const began = performance.now()
      const house = atOnce(withInside(outer, `s${seed}`))
      const ms = performance.now() - began
      took += ms
      most = Math.max(most, ms)
      houses++
      const { cost, why } = judged(house)
      faults += cost
      // `bath-2 has 14 m2, more than 9 (32)`: the same for all baths, and only what is worse than a trifle.
      for (const one of why.filter((text) => Number(/\(([\d.]+)\)$/.exec(text)![1]) >= 4)) {
        const text = one.replace(/^([a-z]+)[^ ]*/, '$1').replace(/ [\d.]+ m2/, ' .. m2').replace(/ \([\d.]+\)$/, '') // prettier-ignore
        said.set(text, (said.get(text) ?? 0) + 1)
      }
      const plan = planOf(house)
      plans.set(plan, (plans.get(plan) ?? 0) + 1)
      if (drawn.length < 200) drawn.push({ title: `${from} ${round(wide, 10)} m, seed ${seed}`, house })
      for (const floor of house.floors)
        for (const room of closed(floor)) {
          const kind = kindOf(room)
          const size = clearArea(floor, room)
          all += size
          ;(sizes[kind] ??= []).push(size)
          if (kind === 'bath' || kind === 'toilet') area.bath += size
          if (kind === 'storeroom') area.storeroom += size
          if (kind === 'hall' || kind === 'landing') area.hall += size
          if (!LIVED.includes(kind)) continue
          lived++
          if (!isLit(floor, room)) {
            dark++
            if (process.env.DARK) console.log('dark', from, wide, seed, floor.id, room.id)
          }
        }
      if (!values.walks) continue
      const door = frontDoor(house)
      if (!door) continue
      shut += shutRooms(house, door).length
      const ways = house.floors.flatMap((floor) => closed(floor).slice(-1).map(({ id }) => findWay(house, door, id))) // prettier-ignore
      walks.push(Math.max(...ways.map((way) => ('why' in way ? 0 : way.length))))
    }
  const households = shells.map(
    (outer) => new Set(seeds.map((seed) => planOf(atOnce(withInside(outer, `h${seed}`))))).size,
  )
  const baths = sizes.bath ?? []
  const row = {
    houses,
    plans: plans.size,
    households: households.join(' '),
    faults: round(faults / houses, 10),
    baths: `${round(baths.length / houses, 10)} a house, ${round(middle(baths), 10)} m2 (${round(Math.max(0, ...baths), 10)})`,
    'bath area': percent(area.bath, all),
    'store area': percent(area.storeroom, all),
    'hall area': percent(area.hall, all),
    dark: percent(dark, lived),
    walk: values.walks ? `${round(middle(walks))} m (${round(Math.max(0, ...walks))})` : '',
    shut,
    ms: `${round(took / houses)} (${round(most)})`,
  }
  const rooms = Object.fromEntries(
    Object.entries(sizes)
      .sort(([, a], [, b]) => b.length - a.length)
      .map(([kind, list]) => [
        kind,
        `${round(list.length / houses, 100)} x ${[0, 0.5, 1].map((at) => round(middle(list, at))).join('/')}`,
      ]),
  )
  const worst = [...said].toSorted((a, b) => b[1] - a[1]).slice(0, 5).map(([text, count]) => `${count} x ${text}`) // prettier-ignore
  kept[from] = { ...row, rooms, worst }
  console.log(`${from}: ${Object.entries(row).map(([name, value]) => `${name} ${value}`).join(', ')}`) // prettier-ignore
  console.log(`  ${Object.entries(rooms).map(([kind, text]) => `${kind} ${text}`).join(', ')}`) // prettier-ignore
  console.log(`  ${worst.join(', ')}`)
}
if (values.keep) writeFileSync(values.keep, JSON.stringify(kept, null, 1))

// ---------------------------------------------------------------- a sheet of plans

const COLORS: Record<string, string> = {
  living: '#f2c879', sitting: '#f5d9a0', library: '#d9b38c', kitchen: '#ef9f76', dining: '#f3b48b', study: '#c9d18b',
  workshop: '#c3b59b', utility: '#d4d9e2', pantry: '#ecd9c6', dressing: '#d5dcec', bedroom: '#9fb7d9', children: '#b3a7dd', guestroom: '#b5cbe0', bath: '#86cfc9', toilet: '#86cfc9',
  storeroom: '#c4c0b8', hall: '#efece6', landing: '#efece6',
} // prettier-ignore

interface Sheet {
  text: string
  wide: number
  high: number
}

/** One house, its storeys side by side with the street below, 14 px a metre. With `sides`, what lies beyond each wall of the first. */
function drawnHouse({
  title,
  house,
  sides,
}: {
  title: string
  house: House
  sides?: Partial<Record<Side, string>>
}): Sheet {
  const M = 14
  const pad = sides ? 11 : 0
  let x = 6 + pad
  let high = 0
  const out: string[] = []
  for (const floor of house.floors) {
    const rooms = closed(floor)
    if (!rooms.length) continue
    const [w, s, e, n] = bounds(rooms.flatMap(({ outline }) => outline))
    const at = ([a, b]: P2) => `${round(x + (a - w) * M, 10)},${round(20 + pad + (n - b) * M, 10)}`
    if (sides && floor === house.floors[0]) {
      const [cx, cy] = [(w + e) / 2, (s + n) / 2]
      const places: Record<Side, [P2, number, number]> = {
        north: [[cx, n], 0, -4],
        south: [[cx, s], 0, 10],
        west: [[w, cy], -90, -4],
        east: [[e, cy], 90, -4],
      }
      for (const [side, [point, turn, off]] of Object.entries(places)) {
        const text = sides[side as Side]
        if (text) out.push(`<text transform="translate(${at(point)}) rotate(${turn})" y="${off}" font-size="8" fill="#476" text-anchor="middle">${text}</text>`) // prettier-ignore
      }
    }
    for (const room of rooms) {
      const color = COLORS[kindOf(room)] ?? '#ffffff'
      out.push(`<polygon points="${room.outline.map(at).join(' ')}" fill="${color}"/>`)
    }
    for (const wall of floor.walls) {
      const [a, b] = [at(wall.from), at(wall.to)].map((one) => one.split(','))
      out.push(`<line x1="${a![0]}" y1="${a![1]}" x2="${b![0]}" y2="${b![1]}" stroke="#333" stroke-width="${wall.exterior ? 3.5 : 2}"/>`) // prettier-ignore
      for (const { type, at: from, width } of wall.openings) {
        const [c, d] = [from - width / 2, from + width / 2].map((one) => at(wallPoint(wall, one)).split(','))
        const color = type === 'window' ? '#7fc4ff' : type === 'door' ? '#fff' : '#d8ffd0'
        out.push(`<line x1="${c![0]}" y1="${c![1]}" x2="${d![0]}" y2="${d![1]}" stroke="${color}" stroke-width="${type === 'window' ? 2 : 4}"/>`) // prettier-ignore
      }
    }
    const below = house.floors[house.floors.indexOf(floor) - 1]?.id
    for (const one of house.objects)
      if (one.type.endsWith('stairs') && (one.floor === floor.id || one.floor === below)) {
        const [cx, cy] = at(one.position).split(',').map(Number)
        const [wide, deep] = (one.size ?? [2, 2]).map((size) => size * M) as [number, number]
        out.push(`<rect x="${-wide / 2}" y="${-deep / 2}" width="${wide}" height="${deep}" fill="none" stroke="#a55" ${one.floor === floor.id ? '' : 'stroke-dasharray="3 3" '}transform="translate(${cx} ${cy}) rotate(${-one.rotation})"/>`) // prettier-ignore
      }
    for (const room of rooms) {
      const [a, b, c, d] = bounds(room.outline)
      const [cx, cy] = at([(a + c) / 2, (b + d) / 2])
        .split(',')
        .map(Number)
      const size = round(clearArea(floor, room))
      out.push(`<text x="${cx}" y="${cy}" font-size="7.5" text-anchor="middle">${kindOf(room)}</text><text x="${cx}" y="${cy! + 8}" font-size="7" text-anchor="middle">${size}</text>`) // prettier-ignore
    }
    x += (e - w) * M + 14 + pad
    high = Math.max(high, (n - s) * M)
  }
  return { text: `<text x="6" y="12" font-size="9" font-weight="bold">${title}</text>${out.join('')}`, wide: x, high: high + 30 + 2 * pad } // prettier-ignore
}

const page = (wide: number, high: number, text: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${high}" font-family="sans-serif"><rect width="100%" height="100%" fill="#fff"/>${text}</svg>`

if (values.draw) {
  const ACROSS = 1500
  let [x, y, row] = [0, 0, 0]
  const out: string[] = []
  for (const one of drawn.map(drawnHouse)) {
    if (x + one.wide > ACROSS) [x, y, row] = [0, y + row, 0]
    out.push(`<g transform="translate(${round(x)} ${round(y)})">${one.text}</g>`)
    x += one.wide + 10
    row = Math.max(row, one.high)
  }
  writeFileSync(values.draw, page(ACROSS, y + row, out.join('')))
}

// ---------------------------------------------------------------- plans to choose from

const USUAL: [string, PlanWishes][] = [
  ['a couple, 60 m²', { people: 2, area: 60 }],
  ['two bedrooms, 85 m², garden to the east', { bedrooms: 2, area: 85, garden: 'east' }],
  ['three people, 90 m²', { people: 3, area: 90 }],
  ['three bedrooms, 105 m², street to the north', { bedrooms: 3, area: 105, street: 'north' }],
  ['four people and a study, 110 m²', { people: 4, area: 110, rooms: ['study'] }],
  ['three bedrooms, two baths, dining, 120 m²', { bedrooms: 3, baths: 2, area: 120, rooms: ['dining'] }],
  ['four bedrooms, dining, study, 140 m², street to the west', { bedrooms: 4, area: 140, rooms: ['dining', 'study'], street: 'west' }],
  ['a wing, three bedrooms, dining, 125 m²', { shape: 'L', bedrooms: 3, area: 125, rooms: ['dining'] }],
  ['two storeys, four people, 130 m², kitchen at the back', { people: 4, area: 130, storeys: 2, rooms: ['study'], kitchen: 'back' }],
  ['two storeys, five people, 150 m², street to the east', { people: 5, area: 150, storeys: 2, rooms: ['dining'], street: 'east' }],
] // prettier-ignore

/** What lies beyond each wall, as the costs see it: the garden is behind the house unless a wish says where. */
function sidesOf({ street = 'south', garden, sun = 'south' }: PlanWishes): Partial<Record<Side, string>> {
  const compass: Side[] = ['south', 'east', 'north', 'west']
  const back = compass[(compass.indexOf(street) + 2) % 4]!
  const sides: Partial<Record<Side, string>> = {}
  for (const [side, word] of [
    [street, 'street'],
    [garden ?? back, 'garden'],
    [sun, 'sun'],
  ] as const)
    // prettier-ignore
    sides[side] = sides[side] ? `${sides[side]}, ${word}` : word
  return sides
}

const signed = (n: number) => (n > 0 ? '+' : '') + round(n, 10)
/** The sums of the first, and of the others what they have more or less of. */
function sumsSaid(sums: Sums, first: Sums): string {
  const groups = Object.keys(sums) as (keyof Sums)[]
  if (sums === first) return groups.map((group) => `${group} ${round(sums[group], 10)}`).join(', ')
  const changes = groups
    .map((group) => [group, sums[group] - first[group]] as const)
    .filter(([, by]) => Math.abs(by) >= 0.5)
  return `${changes.map(([group, by]) => `${group} ${signed(by)}`).join(', ')} beside the first`
}

if (values.grow) {
  const all = createHash('sha256')
  let [houses, warnings, best, took] = [0, 0, 0, 0]
  for (const seed of usualSeeds)
    for (const [name, wishes] of USUAL) {
      const began = performance.now()
      const grown = growPlan({ ...wishes, seed })
      took += performance.now() - began
      const text = JSON.stringify(grown)
      all.update(text)
      const cost = grown.house ? search(briefOf({ ...wishes, seed }))[0]!.cost : 0
      best += cost
      if (grown.house) houses++
      warnings += grown.problems.length
      const own = createHash('sha256').update(text).digest('hex').slice(0, 8)
      console.log(`${name}, seed ${seed}: ${grown.house ? `best total ${round(cost, 100)}` : 'no house'}, ${grown.problems.length} warnings, ${own}`) // prettier-ignore
    }
  const homes = usualSeeds.length * USUAL.length
  console.log(
    `${homes} homes: ${houses} houses, ${warnings} warnings, best total of the search ${round(best / (houses || 1), 100)} in the mean, ` +
      `${round(took / homes)} ms a home, sha256 ${all.digest('hex')}`,
  )
}

if (values.three) {
  const { growPlans } = await import('../src/scenery/plans/index.js')
  const out: string[] = []
  const counts = [0, 0, 0, 0]
  const found = { light: 0, ways: 0 }
  const warned = { light: 0, ways: 0 }
  let [y, across, lower, nearest, took] = [0, 0, 0, Infinity, 0]
  for (const seed of usualSeeds)
    for (const [name, wishes] of USUAL) {
      const began = performance.now()
      const { plans } = growPlans({ ...wishes, seed })
      took += performance.now() - began
      counts[plans.length]!++
      console.log(`${name}, seed ${seed}: ${plans.length}`)
      out.push(`<text x="6" y="${y + 14}" font-size="11" font-weight="bold">${name}, seed ${seed}</text>`)
      let [x, row] = [0, 0]
      for (const { house, best, cost, sums, problems } of plans) {
        const first = plans[0]!
        if (best !== 'overall') {
          found[best]++
          if (problems.length) warned[best]++
          // By the totals as the search added them up: sums rounded one by one could turn a close comparison.
          if (cost < first.cost) lower++
          nearest = Math.min(nearest, Math.abs(cost - first.cost))
        }
        const title = `${best}: ${sumsSaid(sums, first.sums)}${problems.length ? `, ${problems.length} warnings` : ''}`
        console.log(`  ${title}`)
        for (const { message } of problems) console.log(`    ${message}`)
        const one = drawnHouse({ title, house, sides: sidesOf(wishes) })
        out.push(`<g transform="translate(${round(x)} ${y + 18})">${one.text}</g>`)
        x += Math.max(one.wide, 330) + 24
        row = Math.max(row, one.high)
      }
      across = Math.max(across, x)
      y += row + 30
    }
  const homes = counts.reduce((a, b) => a + b, 0)
  console.log(
    `${homes} homes: three plans ${counts[3]}, two ${counts[2]}, one ${counts[1]}, none ${counts[0]}; ` +
      `one for light ${found.light} (${warned.light} with warnings), for ways ${found.ways} (${warned.ways} with warnings); ` +
      `${lower} of these with a lower total than the first, the nearest two totals ${round(nearest, 100)} apart; ${round(took / homes)} ms a home`,
  )
  writeFileSync(values.three, page(across, y, out.join('')))
}
