/** The floor plan of one storey as a drawing for a sheet of A4, true to scale, in millimetres. */
import { CATALOG, objectSize } from './catalog.js'
import { typeName } from './names.js'
import { openingArea, openingRooms, outerSide, roomArea } from './place.js'
import { bounds, clearOutline, clearSize, isBox, middleIn, wallLength, wallPoint } from './plan.js'
import type { Floor, House, HouseObject, Opening, P2, Room, Wall } from './schema.js'
import { flightOf, isStairs } from './stairs.js'
import { ENGLISH, type Words } from './words.js'

/** What a sheet has room for, in mm, below the title. */
const SHEET = { landscape: [277, 166], portrait: [190, 250] } as const
const HEAD = 16
const SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 1000]
/** Room for the measures around the plan. */
const RIM = 11

export interface PlanSheet {
  svg: string
  orientation: keyof typeof SHEET
  /** 1 : this */
  scale: number
}

const ROUND = new Set(['roundtable', 'floorlamp', 'plant', 'christmastree', 'spiralstairs'])
const MARKUP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
/** Most control characters may be in no XML; texts from Word have some for a line break. */
const escape = (text: string) => text.replace(/[&<>"\p{Cc}\ufffe\uffff]/gu, (c) => MARKUP[c] ?? ' ')

export function planSheet(house: House, floor: Floor, title: string, words: Words = ENGLISH): PlanSheet | null {
  const ends = [
    ...floor.walls.flatMap((wall) => corners(wall)),
    ...floor.rooms.filter((room) => room.open).flatMap((room) => room.outline),
  ]
  if (!ends.length) return null
  const [w, s, e, n] = bounds(ends)
  const fits = (Object.keys(SHEET) as (keyof typeof SHEET)[]).map((orientation) => {
    const [wide, high] = SHEET[orientation]
    const scale = SCALES.find((k) => ((e - w) * 1000) / k <= wide - RIM && ((n - s) * 1000) / k <= high - RIM)
    return { orientation, scale: scale ?? SCALES.at(-1)! }
  })
  const { orientation, scale } = fits.reduce((a, b) => (b.scale < a.scale ? b : a))
  const [wide, high] = SHEET[orientation]
  const k = 1000 / scale
  const left = RIM + (wide - RIM - (e - w) * k) / 2
  const top = HEAD + (high - RIM - (n - s) * k) / 2
  const at = ([x, y]: P2): P2 => [left + (x - w) * k, top + (n - y) * k]
  const f = (value: number) => String(Math.round(value * 100) / 100)
  const d = (points: P2[], closed = true) =>
    `M${points.map((p) => at(p).map(f).join(' ')).join('L')}${closed ? 'Z' : ''}`
  const number = (value: number, digits: number) =>
    value.toLocaleString(words.language, { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const text = (x: number, y: number, words: string, size: number, more = '') =>
    `<text x="${f(x)}" y="${f(y)}" font-size="${size}"${more}>${escape(words)}</text>`
  const out: string[] = []

  for (const room of floor.rooms) out.push(`<path d="${d(room.outline)}" fill="${room.open ? '#f3f1ec' : '#fff'}"/>`)

  // The stairs from below end here: there is no floor under them.
  const below = house.floors[house.floors.indexOf(floor) - 1]
  for (const object of house.objects) {
    if (below && object.floor === below.id && isStairs(object.type))
      out.push(...furniture(object, at, d, k, words, text))
  }

  // Furniture: its outline from above.
  for (const object of house.objects) {
    const stands = CATALOG[object.type]?.stands
    if (object.floor !== floor.id || stands === 'hung' || stands === 'ceiling') continue
    out.push(...furniture(object, at, d, k, words, text))
  }

  for (const wall of floor.walls) out.push(`<path d="${d(corners(wall))}" fill="#3b3a3c"/>`)
  for (const wall of floor.walls) {
    for (const opening of wall.openings) out.push(drawOpening(floor, wall, opening, d, k))
  }
  for (const room of floor.rooms) {
    if (!room.open) continue
    out.push(`<path d="${d(room.outline)}" fill="none" stroke="#3b3a3c" stroke-width="0.3"/>`)
  }

  for (const room of floor.rooms) {
    const inside = clearOutline(floor, room)
    const [x0, , x1] = bounds(inside)
    const [across, deep] = clearSize(floor, room)
    const lines = [
      `${number(roomArea(house, floor, room), 1)} m²`,
      ...(openingArea(house, floor, room) > 0.05 ? [words.withoutStairs] : []),
      ...(isBox(room.outline) ? [`${number(across, 2)} × ${number(deep, 2)} m`] : []),
    ]
    const [cx, cy] = at(middleIn(inside))
    const size = Math.min(3.4, Math.max(1.9, ((x1 - x0) * k) / Math.max(room.name.length * 0.62, 10)))
    const small = size * 0.82
    const half = (Math.max(room.name.length * size, ...lines.map((line) => line.length * small)) * 0.56) / 2 + 0.8
    const tall = size * 1.2 + lines.length * small * 1.25
    out.push(
      `<rect x="${f(cx - half)}" y="${f(cy - tall / 2)}" width="${f(2 * half)}" height="${f(tall + 0.6)}" rx="0.8" fill="#fff" fill-opacity="0.88"/>`,
      text(cx, cy - tall / 2 + size, room.name, Number(f(size)), ' text-anchor="middle" font-weight="600"'),
      ...lines.map((line, i) =>
        text(cx, cy - tall / 2 + size + (i + 1) * small * 1.25, line, Number(f(small)), ' text-anchor="middle"'),
      ),
    )
  }

  // The whole, outside.
  const line = 'stroke="#777" stroke-width="0.2" fill="none"'
  const [ax, ay] = at([w, s])
  const [bx, by] = at([e, n])
  const under = ay + 5
  const beside = ax - 5
  out.push(
    `<path d="M${f(ax)} ${f(under)}H${f(bx)}M${f(ax)} ${f(under - 1.2)}v2.4M${f(bx)} ${f(under - 1.2)}v2.4M${f(beside)} ${f(ay)}V${f(by)}M${f(beside - 1.2)} ${f(ay)}h2.4M${f(beside - 1.2)} ${f(by)}h2.4" ${line}/>`,
    text((ax + bx) / 2, under + 3.6, `${number(e - w, 2)} m`, 2.8, ' text-anchor="middle"'),
    text(
      beside - 1.4,
      (ay + by) / 2,
      `${number(n - s, 2)} m`,
      2.8,
      ` text-anchor="middle" transform="rotate(-90 ${f(beside - 1.4)} ${f((ay + by) / 2)})"`,
    ),
  )

  // The head: what it is, the scale (also as a bar, should the printer make it smaller), and north.
  const bar = scale <= 100 ? 2 : 5
  const barAt = wide - 14 - bar * k
  out.push(
    text(0, 5.5, title, 5.4, ' font-weight="600"'),
    text(0, 10.5, `${words.scale} 1 : ${scale}`, 3.2, ' fill="#555"'),
    `<path d="M${f(barAt)} 6v1.6h${f(bar * k)}v-1.6" stroke="#3b3a3c" stroke-width="0.35" fill="none"/>`,
    text(barAt + (bar * k) / 2, 4.6, `${bar} m`, 2.8, ' text-anchor="middle"'),
    `<path d="M${wide - 5} 2.4l2 6.4l-2 -1.4l-2 1.4z" fill="#3b3a3c"/>`,
    text(wide - 5, 12.4, 'N', 3, ' text-anchor="middle" font-weight="600"'),
  )
  const height = HEAD + high
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${height}" width="${wide}mm" height="${height}mm" font-family="system-ui, sans-serif" fill="#2b2620">${out.join('')}</svg>`,
    orientation,
    scale,
  }
}

/** A wall from above; it runs on to the middle of the one it meets. */
function corners(wall: Wall): P2[] {
  const h = wall.thickness / 2
  const l = wallLength(wall)
  return [wallPoint(wall, -h, h), wallPoint(wall, -h, -h), wallPoint(wall, l + h, -h), wallPoint(wall, l + h, h)]
}

type Path = (points: P2[], closed?: boolean) => string

function drawOpening(floor: Floor, wall: Wall, opening: Opening, d: Path, k: number): string {
  const h = wall.thickness / 2
  const [a0, a1] = [opening.at - opening.width / 2, opening.at + opening.width / 2]
  const p = (s: number, t: number) => wallPoint(wall, s, t)
  const stroke = (width: number) => `stroke="#3b3a3c" stroke-width="${width}" fill="none"`
  const line = stroke(0.25)
  const gap = `<path d="${d([p(a0, h), p(a0, -h), p(a1, -h), p(a1, h)])}" fill="#fff" stroke="#fff" stroke-width="0.1"/>`
  const jambs = `<path d="${d([p(a0, h), p(a0, -h)], false)}${d([p(a1, h), p(a1, -h)], false)}" ${line}/>`
  if (opening.type === 'passage') return gap + jambs
  if (opening.type === 'garage')
    return `${gap}${jambs}<path d="${d([p(a0, 0), p(a1, 0)], false)}" ${line} stroke-dasharray="1.2 0.8"/>`
  if (opening.type !== 'door') {
    const panes = [h, h * 0.2, -h * 0.2, -h].map((t) => d([p(a0, t), p(a1, t)], false)).join('')
    return `${gap}${jambs}<path d="${panes}" ${line}/>`
  }
  // The leaf, wide open, and the way it goes. Out of the hall into the rooms, from outside into the house.
  const beside = openingRooms(floor, wall, opening)
  const doors = beside.map((room) => (room ? doorsOf(floor, room) : Infinity))
  const outside = outerSide(floor, wall)
  const into = wall.exterior ? -outside : doors[0]! < doors[1]! ? 1 : -1
  // As the 3D model has it: seen from outside, for doors between rooms from the wall's left.
  const right = opening.hinge === 'right'
  const atStart = wall.exterior ? right === (outside === 1) : right
  const [hinge, free] = atStart ? [a0, a1] : [a1, a0]
  const leaf = p(hinge, into * (h + opening.width))
  const arc = Array.from({ length: 13 }, (_, i) => {
    const angle = (i / 12) * (Math.PI / 2)
    return p(hinge + (free - hinge) * Math.cos(angle), into * (h + opening.width * Math.sin(angle)))
  })
  return `${gap}${jambs}<path d="${d([p(hinge, into * h), leaf], false)}" ${stroke(k > 12 ? 0.5 : 0.35)}/><path d="${d(arc, false)}" ${stroke(0.15)}/>`
}

const doorsOf = (floor: Floor, room: Room) =>
  floor.walls
    .flatMap((wall) => wall.openings.map((o) => ({ wall, o })))
    .filter(({ wall, o }) => ['door', 'passage'].includes(o.type) && openingRooms(floor, wall, o).includes(room)).length

function furniture(
  object: HouseObject,
  at: (p: P2) => P2,
  d: Path,
  k: number,
  words: Words,
  text: (x: number, y: number, words: string, size: number, more?: string) => string,
): string[] {
  const [w, depth] = objectSize(object)
  const r = (object.rotation * Math.PI) / 180
  const place = ([x, y]: P2): P2 => [
    object.position[0] + x * Math.cos(r) - y * Math.sin(r),
    object.position[1] + x * Math.sin(r) + y * Math.cos(r),
  ]
  const line = 'stroke="#8d877c" stroke-width="0.2"'
  if (isStairs(object.type)) {
    const flight = flightOf(object)
    const steps = Math.max(3, Math.round(objectSize(object)[2] / 0.18))
    const treads = Array.from({ length: steps }, (_, i) =>
      d(flight.tread((i * flight.length) / steps, ((i + 1) * flight.length) / steps).map(place)),
    )
    const way = Array.from({ length: 25 }, (_, i) => place(flight.middle((flight.length * (i + 0.5)) / 25)))
    const [tip, before] = [at(way.at(-1)!), at(way.at(-3)!)]
    const angle = (Math.atan2(tip[1] - before[1], tip[0] - before[0]) * 180) / Math.PI
    return [
      `<path d="${treads.join('')}" fill="#fff" ${line}/>`,
      `<path d="${d(way, false)}" fill="none" stroke="#3b3a3c" stroke-width="0.25"/>`,
      `<path d="M0 0l-2 -0.8v1.6z" fill="#3b3a3c" transform="translate(${tip.map((n) => n.toFixed(2)).join(' ')}) rotate(${angle.toFixed(1)})"/>`,
    ]
  }
  const flat = CATALOG[object.type]?.flat
  const [x, y] = [w / 2, depth / 2]
  const outline: P2[] = ROUND.has(object.type)
    ? Array.from({ length: 24 }, (_, i) => {
        const angle = (i / 24) * 2 * Math.PI
        return place([x * Math.cos(angle), y * Math.sin(angle)])
      })
    : [place([-x, -y]), place([x, -y]), place([x, y]), place([-x, y])]
  const drawing = `<path d="${d(outline)}" fill="${flat ? 'none' : '#f0ece4'}" ${line}${flat ? ' stroke-dasharray="0.8 0.6"' : ''}/>`
  // A name where there is room for it; upright furniture has it upright.
  const name = object.name ?? typeName(object.as ?? object.type, words)
  const size = 1.9
  const long = name.length * size * 0.56 + 0.8
  const turned = Math.abs(Math.sin(r)) > 0.7
  if (flat || Math.max(w, depth) * k < long || Math.min(w, depth) * k < size * 1.4) return [drawing]
  const upright = turned ? w > depth : depth > w
  const level = (turned ? depth : w) * k >= long
  const [cx, cy] = at(object.position)
  const rotate = level || !upright ? '' : ` transform="rotate(-90 ${cx.toFixed(2)} ${cy.toFixed(2)})"`
  return [drawing, text(cx, cy + size * 0.35, name, size, ` text-anchor="middle" fill="#6d6559"${rotate}`)]
}
