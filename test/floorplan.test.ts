import { expect, test } from 'bun:test'
import { describeHouse } from '../src/agent/text'
import { GERMAN } from '../src/de'
import { blankFlat } from '../src/house/blank'
import { planSheet } from '../src/house/floorplan'
import { middleOf, roomArea } from '../src/house/place'
import { area, clearArea, clearOutline, clearSize, middleIn } from '../src/house/plan'
import type { House, P2 } from '../src/house/schema'
import { testHouse } from './house'

const house = testHouse('de')

test('rooms are measured from wall to wall', () => {
  const [floor] = house.floors
  const living = floor!.rooms.find((room) => room.id === 'living')!
  const xs = clearOutline(floor!, living).map((p) => p[0])
  // As the ruler measures it.
  expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(4.79, 2)
  for (const f of house.floors) {
    for (const room of f.rooms) {
      expect(clearArea(f, room)).toBeLessThan(area(room.outline))
      expect(clearArea(f, room)).toBeGreaterThan(area(room.outline) * 0.75)
    }
  }
  // An L keeps its shape.
  const wall = (from: P2, to: P2) => ({ id: `${from}`, from, to, thickness: 0.2, exterior: true, openings: [] })
  const outline: P2[] = [
    [0, 0],
    [4, 0],
    [4, 2],
    [2, 2],
    [2, 4],
    [0, 4],
  ]
  const walls = outline.map((p, i) => wall(p, outline[(i + 1) % 6]!))
  const room = { id: 'l', name: 'L', outline, floor: 'parquet', walls: '#fff' }
  const plan = { id: 'f', name: 'F', height: 2.5, walls, rooms: [room] }
  expect(clearOutline(plan, room)[3]!.map((n) => Math.round(n * 10) / 10)).toEqual([1.9, 1.9])
  expect(clearArea(plan, room)).toBeCloseTo(3.8 * 1.8 + 1.8 * 2, 5)
})

test('a floor plan fits on a sheet, with rooms, measures and scale', () => {
  for (const one of [house, blankFlat('W', 2, { floor: 'W', room: 'Zimmer', stairwell: 'T', balcony: 'Balkon' })]) {
    for (const floor of one.floors) {
      const { svg, orientation, scale } = planSheet(one, floor, 'Haus <1> & "Co"', GERMAN)!
      expect(svg).toContain('Haus &lt;1&gt; &amp; &quot;Co&quot;')
      expect(svg).toContain(`Maßstab 1 : ${scale}`)
      expect(scale).toBeLessThanOrEqual(100)
      expect(svg).not.toContain('NaN')
      // The page reads it as XML, where an attribute given twice spoils everything.
      for (const [tag] of svg.matchAll(/<[a-z][^>]*>/g)) {
        const names = [...tag.matchAll(/ ([a-z-]+)="/gi)].map((m) => m[1])
        expect(names).toEqual([...new Set(names)])
      }
      for (const room of floor.rooms) expect(svg).toContain(`>${room.name}</text>`)
      const [wide, high] = orientation === 'landscape' ? [277, 182] : [190, 266]
      expect(svg).toContain(`width="${wide}mm" height="${high}mm"`)
      for (const [, x, y] of svg.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
        expect(Number(x)).toBeGreaterThanOrEqual(-1)
        expect(Number(x)).toBeLessThanOrEqual(wide! + 1)
        expect(Number(y)).toBeLessThanOrEqual(high! + 1)
      }
    }
  }
  expect(planSheet(house, house.floors[0]!, 'x', GERMAN)!.svg).toContain('4,79 × 7,7')
  expect(planSheet(house, { ...house.floors[0]!, walls: [], rooms: [] }, 'x')).toBeNull()
})

test('the middle of a room around another one is in it, and so is its name on the plan', () => {
  const hall: P2[] = [
    [0, 0],
    [8, 0],
    [8, 2],
    [2, 2],
    [2, 8],
    [0, 8],
  ]
  const living: P2[] = [
    [2, 2],
    [8, 2],
    [8, 8],
    [2, 8],
  ]
  const rooms = Object.entries({ hall, living }).map(([id, outline]) => ({
    id,
    name: id,
    outline,
    floor: 'parquet',
    walls: '#ffffff',
  }))
  const wall = (from: P2, to: P2) => ({ id: `${from}`, from, to, thickness: 0.2, exterior: true, openings: [] })
  const floor = { id: 'f', name: 'F', height: 2.5, walls: [wall([0, 0], [8, 0]), wall([8, 8], [0, 8])], rooms }
  const flat: House = { ...house, floors: [floor], roofs: [], objects: [] }
  const middles = rooms.map(({ id }) => middleOf(flat, id)!)
  expect(middles).toEqual([
    [4, 1],
    [5, 5],
  ])
  const { svg, scale } = planSheet(flat, floor, 'x')!
  const at = (text: string) => {
    const [, x, y] = svg.match(new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"[^>]*>${text}<`))!
    return [Number(x), Number(y)] as P2
  }
  // The measure below the plan is written at its middle.
  const [middle] = at('8.20 m')
  expect(((at('hall')[0] - middle) * scale) / 1000 + 4).toBeCloseTo(4, 1)
  expect(((at('living')[1] - at('hall')[1]) * scale) / 1000).toBeCloseTo(-4, 0)
})

test('the middle of an even L is in it, whichever corner is missing', () => {
  const l: P2[] = [
    [4, 0],
    [8, 0],
    [8, 8],
    [0, 8],
    [0, 4],
    [4, 4],
  ]
  for (const [x, y] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as P2[]) {
    const [mx, my] = middleIn(l.map(([a, b]): P2 => [(a - 4) * x, (b - 4) * y]))
    expect(Math.max(Math.abs(mx), Math.abs(my))).toBeGreaterThan(1)
  }
  // A narrow room keeps its middle.
  expect(
    middleIn([
      [0, 0],
      [0.5, 0],
      [0.5, 4],
      [0, 4],
    ]),
  ).toEqual([0.25, 2])
})

test('what no XML may have in a name is not on the plan', () => {
  const [ground] = house.floors
  const rooms = ground!.rooms.map((room, i) => ({ ...room, name: i ? `${i}\u0000\uffff` : 'Wohn\u000bzimmer & Bar' }))
  const { svg } = planSheet(house, { ...ground!, rooms }, 'Haus\u000cam See')!
  expect(svg).toContain('>Wohn zimmer &amp; Bar</text>')
  expect(svg).toContain('>Haus am See</text>')
  // What is left may be in XML.
  expect(svg).not.toMatch(/[^\t\n\r\u0020-\ufffd]/)
})

test('the plan of the upper floor has the stairs, and the landing is measured without them', () => {
  const [ground, upper] = house.floors as [House['floors'][0], House['floors'][0]]
  const landing = upper.rooms.find((room) => room.id === 'landing')!
  const flat = { ...house, objects: house.objects.filter((o) => o.id !== 'stairs') }
  // By hand: 1.88 x 7.70, and stairs of 0.95 x 3.20.
  expect(roomArea(flat, upper, landing)).toBeCloseTo(14.48, 2)
  expect(roomArea(house, upper, landing)).toBeCloseTo(14.48 - 3.04, 2)
  // Only the room they come up in, and not the one they begin in.
  for (const floor of house.floors) {
    for (const room of floor.rooms) {
      if (room !== landing) expect(roomArea(house, floor, room)).toBeCloseTo(clearArea(floor, room), 6)
    }
  }
  const sheet = (one: House, floor: House['floors'][0]) => planSheet(one, floor, 'x')!.svg
  const steps = (svg: string) => /<path d="((?:M[^MZ]*Z){10,})"/.exec(svg)?.[1]
  expect(sheet(house, upper)).toContain('>11.4 m²</text>')
  expect(sheet(house, upper)).toContain('>without the stairs</text>')
  expect(sheet(flat, upper)).toContain('>14.5 m²</text>')
  expect(sheet(house, ground)).not.toContain('without the stairs')
  expect(steps(sheet(house, ground))).toBeDefined()
  expect(steps(sheet(house, upper))).toBeDefined()
  expect(steps(sheet(flat, upper))).toBeUndefined()
  expect(describeHouse(house, 'landing')).toContain('11.44 m2 without the opening of the stairs from below (3.04 m2)')
})

test('a room beside walls of different thickness is measured with the step between them', () => {
  const wall = (id: string, from: P2, to: P2, thickness: number) => ({
    id,
    from,
    to,
    thickness,
    exterior: thickness > 0.2,
    openings: [],
  })
  const walls = [
    wall('s', [0, 0], [10, 0], 0.3),
    wall('e', [10, 0], [10, 4], 0.3),
    wall('n-inner', [10, 4], [3, 4], 0.12),
    wall('n-outer', [3, 4], [0, 4], 0.3),
    wall('w', [0, 4], [0, 0], 0.3),
  ]
  const outline: P2[] = [
    [0, 0],
    [10, 0],
    [10, 4],
    [0, 4],
  ]
  const room = { id: 'r', name: 'R', outline, floor: 'parquet', walls: '#fff' }
  const plan = { id: 'f', name: 'F', height: 2.5, walls, rooms: [room] }
  const byHand = 2.85 * 3.7 + 6.85 * 3.79
  expect(clearArea(plan, room)).toBeCloseTo(byHand, 6)
  // Also with a corner of the outline where the walls meet, which is the same room.
  const withCorner = { ...room, outline: [...outline.slice(0, 3), [3, 4] as P2, outline[3]!] }
  expect(clearArea(plan, withCorner)).toBeCloseTo(byHand, 6)
  expect(clearOutline(plan, withCorner).map((p) => p.map((v) => Math.round(v * 100) / 100))).toEqual([
    [0.15, 0.15],
    [9.85, 0.15],
    [9.85, 3.94],
    [3, 3.94],
    [3, 3.85],
    [0.15, 3.85],
  ])
  // What is that wide and deep fits everywhere.
  expect(clearSize(plan, room).map((v) => Math.round(v * 100) / 100)).toEqual([9.7, 3.7])
  // A wall that ends at the face of the next one instead of its middle makes no step.
  const short = { ...plan, walls: [wall('s', [0.15, 0], [9.85, 0], 0.3), ...walls.slice(1)] }
  expect(clearArea(short, room)).toBeCloseTo(byHand, 6)
})
