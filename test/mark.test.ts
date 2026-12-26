import { expect, test } from 'bun:test'
import { testHouse } from './house'
import {
  describeMark,
  describePatternMark,
  describePieceMark,
  type PieceSpot,
  type MarkedSpot,
} from '../src/house/mark'
import { floorElevation, wallPoint } from '../src/house/plan'

const house = testHouse('de')
const [ground] = house.floors
const up = floorElevation(house, ground!.id)
const grid = (w: number, s: number, e: number, n: number, id: string | null): MarkedSpot[] =>
  Array.from({ length: 100 }, (_, i) => ({
    id,
    at: [w + ((e - w) * (i % 10)) / 9, s + ((n - s) * Math.floor(i / 10)) / 9, up],
  }))

test('a piece of the floor with what stands on it', () => {
  const room = ground!.rooms[0]!
  const sofa = house.objects.find((o) => o.type === 'sofa')!
  const spots = [...grid(1, 1, 3, 2.5, room.id), { id: sofa.id, at: [2, 2, 0.8] } as MarkedSpot]
  const text = describeMark(house, ground!.id, spots, new Set([sofa.id])).join('\n')
  expect(text).toContain(`seen in the view "${ground!.id}"`)
  expect(text).toContain(room.id)
  expect(text).toContain(`things in it: ${sofa.id}`)
  const small = describeMark(house, ground!.id, grid(1, 1, 3, 2.5, room.id), new Set()).join('\n')
  expect(small).toContain('outline [[1, 1], [3, 1], [3, 2.5], [1, 2.5]], 2 x 1.5 m, 3 m²')
  expect(small).not.toContain('things')
})

test('a piece of a wall with a window in it, and not the top of a wall that is cut', () => {
  const wall = ground!.walls.find((w) => w.openings.some((o) => o.type === 'window'))!
  const window = wall.openings.find((o) => o.type === 'window')!
  const spots = Array.from({ length: 60 }, (_, i): MarkedSpot => {
    const along = window.at - 1 + (2 * (i % 10)) / 9
    const high = 1 + Math.floor(i / 10) / 5
    const id = Math.abs(along - window.at) < window.width / 2 ? window.id : wall.id
    return { id, at: [...wallPoint(wall, along, 0.15), up + high] }
  })
  const text = describeMark(house, 'outside', spots, new Set()).join('\n')
  const n = (v: number) => String(Math.round(v * 10) / 10)
  expect(text).toContain(
    `on the wall ${wall.id}: ${n(window.at - 1)} to ${n(window.at + 1)} m along it (as \`at\`), 1 to 2 m`,
  )
  expect(text).toContain(`${window.id} (a part)`)
  const top = spots.map((spot): MarkedSpot => ({ id: wall.id, at: [spot.at[0], spot.at[1], up + 1.2] }))
  expect(describeMark(house, ground!.id, top, new Set())).toHaveLength(1)
})

test('parts of a piece on the bench, and the space beside it', () => {
  const at = (part: string | null, x: number, z: number): PieceSpot => ({ part, at: [x, -0.2, z] })
  const seat = Array.from({ length: 50 }, (_, i) => at('Sitz', i / 100, 0.45))
  const lines = describePieceMark([...seat, at('Bein', 0, 0.2), at('Bein', 0.1, 0.3)], new Set(['Sitz']))
  expect(lines).toEqual([
    'parts in it: Sitz',
    'the surface seen in it: x 0 to 0.49, y -0.2 to -0.2, z 0.45 to 0.45',
    'metres; x right, y back, z up',
  ])
  const above = describePieceMark([...seat, ...seat.map((_, i) => at(null, i / 100, 0.9))], new Set())
  expect(above).toContain('parts in it: Sitz (a piece of it)')
  const nameless = describePieceMark(
    seat.map((spot) => ({ ...spot, part: '' })),
    new Set(),
  )
  expect(nameless[0]).toBe('parts in it: a part without a name')
  expect(nameless.join()).not.toContain('empty space')
  expect(above.join()).toContain('empty space in it, level with the middle of the piece: x 0 to 0.49')
})

test('a place in a pattern is told in its viewBox, on whichever tile it was drawn', () => {
  const box = [-10, 0, 100, 50] as const
  const spots = (x: number, y: number) =>
    [0, 10, 20].map((d) => ({ element: d ? '"Blatt" #7a8f6a' : null, at: [x + d, y + d] as [number, number] }))
  const there = ['in the viewBox: x 20 to 40, y 10 to 30', 'elements in it: "Blatt" #7a8f6a']
  expect(describePatternMark(spots(30, 10), box)).toEqual(there)
  expect(describePatternMark(spots(230, 60), box)).toEqual(there)
  expect(describePatternMark(spots(90, 10), box)[0]).toBe(
    'in the viewBox: x 80 to 100, y 10 to 30 (past the edge of the tile it goes on at the opposite one)',
  )
  const wide = [
    { element: null, at: [0, 5] as [number, number] },
    { element: null, at: [150, 9] as [number, number] },
  ]
  expect(describePatternMark(wide, box)).toEqual(['in the viewBox: x all of it, y 5 to 9'])
})
