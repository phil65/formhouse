/**
 * Large buildings on one sheet, to look at what `growCorridors` makes: ten seeds of a school with twelve classrooms.
 *
 *   bun scripts/corridors.ts --draw out/school.svg
 *   bun scripts/corridors.ts --seeds 6 --shape comb --rooms classroom=20,gym=2 --draw out/comb.svg
 *
 * A line for each: its size, how many rooms and corridors, and what it has to say. `--walks` goes from the front door into every
 * room and tells the longest way, which takes a second a room.
 */
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { bounds, clearArea, wallPoint } from '../src/house/plan.js'
import { findWay } from '../src/house/route.js'
import type { House, P2 } from '../src/house/schema.js'
import { type CorridorWishes, growCorridors } from '../src/scenery/corridors/index.js'

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    seeds: { type: 'string', default: '10' },
    shape: { type: 'string' },
    rooms: { type: 'string', default: 'classroom=12,gym=1' },
    street: { type: 'string' },
    draw: { type: 'string' },
    walks: { type: 'boolean', default: false },
  },
})
const rooms = Object.fromEntries(values.rooms.split(',').map((one) => [one.split('=')[0]!, Number(one.split('=')[1])]))
const round = (n: number, by = 1) => Math.round(n * by) / by

const COLORS: Record<string, string> = {
  classroom: '#f2c879', library: '#d9b38c', gym: '#9fb7d9', office: '#c9d18b', staff: '#c9d18b', entrance: '#f3b48b',
  toilets: '#86cfc9', store: '#c4c0b8', corridor: '#efece6',
} // prettier-ignore
const kindOf = (id: string) => id.replace(/-\d+$/, '')

/** One building, the street below, 5 px a metre. */
function drawn(title: string, house: House): { text: string; wide: number; high: number } {
  const M = 5
  const floor = house.floors[0]!
  const [w, s, e, n] = bounds(floor.rooms.flatMap(({ outline }) => outline))
  const at = ([a, b]: P2) => `${round(6 + (a - w) * M, 10)},${round(20 + (n - b) * M, 10)}`
  const out: string[] = []
  for (const room of floor.rooms)
    out.push(`<polygon points="${room.outline.map(at).join(' ')}" fill="${COLORS[kindOf(room.id)] ?? '#fff'}"/>`)
  for (const wall of floor.walls) {
    const [a, b] = [at(wall.from), at(wall.to)].map((one) => one.split(','))
    out.push(`<line x1="${a![0]}" y1="${a![1]}" x2="${b![0]}" y2="${b![1]}" stroke="#333" stroke-width="${wall.exterior ? 2.4 : 1.2}"/>`) // prettier-ignore
    for (const { type, at: from, width } of wall.openings) {
      const [c, d] = [from - width / 2, from + width / 2].map((one) => at(wallPoint(wall, one)).split(','))
      const color = type === 'window' ? '#7fc4ff' : type === 'door' ? '#fff' : '#d8ffd0'
      out.push(`<line x1="${c![0]}" y1="${c![1]}" x2="${d![0]}" y2="${d![1]}" stroke="${color}" stroke-width="${type === 'window' ? 1.6 : 2.6}"/>`) // prettier-ignore
    }
  }
  for (const room of floor.rooms) {
    const [a, b, c, d] = bounds(room.outline)
    if (Math.min(c - a, d - b) < 3.5) continue
    const [x, y] = at([(a + c) / 2, (b + d) / 2]).split(',').map(Number) // prettier-ignore
    out.push(`<text x="${x}" y="${y}" font-size="7" text-anchor="middle">${kindOf(room.id)}</text><text x="${x}" y="${y! + 8}" font-size="6.5" text-anchor="middle">${round(clearArea(floor, room))}</text>`) // prettier-ignore
  }
  return { text: `<text x="6" y="12" font-size="9" font-weight="bold">${title}</text>${out.join('')}`, wide: (e - w) * M + 12, high: (n - s) * M + 30 } // prettier-ignore
}

const sheets: ReturnType<typeof drawn>[] = []
for (let seed = 1; seed <= Number(values.seeds); seed++) {
  const began = performance.now()
  const { shape, street } = values
  const wishes = { kind: 'school', rooms, seed, ...(shape && { shape }), ...(street && { street }) } as CorridorWishes
  const { house, problems } = growCorridors(wishes)
  const ms = round(performance.now() - began)
  const said = problems.map(({ message }) => message).join('; ')
  if (!house) {
    console.log(`seed ${seed}: ${said}`)
    continue
  }
  const floor = house.floors[0]!
  const [w, s, e, n] = bounds(floor.rooms.flatMap(({ outline }) => outline))
  const lanes = floor.rooms.filter(({ id }) => kindOf(id) === 'corridor').length
  const title = `seed ${seed}: ${round(e - w)} × ${round(n - s)} m, ${floor.rooms.length - lanes} rooms`
  // One search a room takes a second in a house this large, so only where somebody asks for it.
  const ways = values.walks ? floor.rooms.map(({ id }) => findWay(house, 'front-door', id)) : []
  const lost = ways.filter((way) => 'why' in way).length
  const far = Math.max(0, ...ways.map((way) => ('why' in way ? 0 : way.length)))
  const walk = values.walks ? `, walk ${round(far)} m, ${lost} rooms without a way` : ''
  console.log(`${title}, ${lanes} corridors${walk}, ${ms} ms${said && ', ' + said}`)
  sheets.push(drawn(title, house))
}

if (values.draw) {
  const ACROSS = 1500
  let [x, y, row] = [0, 0, 0]
  const out: string[] = []
  for (const one of sheets) {
    if (x + one.wide > ACROSS) [x, y, row] = [0, y + row, 0]
    out.push(`<g transform="translate(${round(x)} ${round(y)})">${one.text}</g>`)
    x += one.wide + 14
    row = Math.max(row, one.high)
  }
  writeFileSync(
    values.draw,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ACROSS}" height="${y + row}" font-family="sans-serif"><rect width="100%" height="100%" fill="#fff"/>${out.join('')}</svg>`,
  )
}
