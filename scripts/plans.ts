/**
 * Floor plans in numbers: a line for each style, over sizes of plots and seeds, to work on how houses are divided.
 *
 *   bun scripts/plans.ts adobe timber --seeds 24 --keep out/before.json
 *   bun scripts/plans.ts adobe --seeds 12 --draw out/adobe.svg
 *
 * `plans`: how many houses are really different, by what their rooms are and where they lie, mirrored ones counted once.
 * `households`: the same for one shell with one seed after the other. `faults`: what the judge finds wrong in one home, 0 is nothing, and
 * below that what it says most often. `walk`: from the front door to the farthest room.
 * `--draw` puts the first plans of each style on a sheet, every storey side by side; `--wide 0.5` takes plots of one width, `--only 3,8`
 * these seeds.
 */
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { openingRooms } from '../src/house/place.js'
import { bounds, clearArea, wallPoint } from '../src/house/plan.js'
import { findWay, shutRooms } from '../src/house/route.js'
import type { Floor, House, P2, Room } from '../src/house/schema.js'
import { frontDoor } from '../src/house/names.js'
import { judged } from '../src/scenery/homes/judge.js'
import { growHouse, SceneryMemory } from '../src/scenery/index.js'
import { withInside } from '../src/scenery/insides/index.js'
import { SHIPPED } from '../src/scenery/styles/index.js'
import { atOnce } from '../src/steps.js'
import { closed, HOMES, nameOf as kindOf, planOf } from '../test/homes.js'

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    seeds: { type: 'string', default: '24' },
    wide: { type: 'string' },
    draw: { type: 'string' },
    keep: { type: 'string' },
    only: { type: 'string' },
    walks: { type: 'boolean', default: true },
  },
  allowNegative: true,
})
const seeds = values.only?.split(',').map(Number) ?? Array.from({ length: Number(values.seeds) }, (_, i) => i + 1)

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
for (const from of positionals.length ? positionals : [...HOMES, 'suburb']) {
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

/** One house, its storeys side by side with the street below, 12 px a metre. */
function drawnHouse({ title, house }: { title: string; house: House }): { text: string; wide: number; high: number } {
  const M = 14
  let x = 6
  let high = 0
  const out: string[] = []
  for (const floor of house.floors) {
    const rooms = closed(floor)
    if (!rooms.length) continue
    const [w, s, e, n] = bounds(rooms.flatMap(({ outline }) => outline))
    const at = ([a, b]: P2) => `${round(x + (a - w) * M, 10)},${round(20 + (n - b) * M, 10)}`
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
    x += (e - w) * M + 14
    high = Math.max(high, (n - s) * M)
  }
  return { text: `<text x="6" y="12" font-size="9" font-weight="bold">${title}</text>${out.join('')}`, wide: x, high: high + 30 } // prettier-ignore
}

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
  writeFileSync(
    values.draw,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ACROSS}" height="${y + row}" font-family="sans-serif"><rect width="100%" height="100%" fill="#fff"/>${out.join('')}</svg>`,
  )
}
