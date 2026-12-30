/** Doors and drawers of one piece that go through each other when they are open. */
import { expect, test } from 'bun:test'
import type { Joint, Part } from '../src/house/schema.js'
import { designProblems } from '../src/house/workshop.js'

const front = (name: string, x: number, joint: Omit<Joint, 'name'>): Part => ({
  name,
  shape: 'box',
  size: [0.5, 0.02, 1],
  at: [x, -0.26, 0],
  surface: 'wood',
  joint: { name, ...joint },
})
const body: Part = { name: 'body', shape: 'box', size: [1, 0.5, 1], surface: 'wood' }
const said = (...parts: Part[]) => designProblems([body, ...parts]).filter((text) => text.includes('each other'))

test('two doors hinged side by side cross when they turn too far, and it says how far they may', () => {
  const pair = (turn: number) => [
    front('left', -0.25, { at: [-0.01, -0.27, 0], turn }),
    front('right', 0.25, { at: [0.01, -0.27, 0], turn: -turn }),
  ]
  expect(said(...pair(90))).toEqual([])
  const [text] = said(...pair(120))
  expect(text).toMatch(
    /^"left" and "right" go through each other when both are open: with turn \d+ and -\d+ they don't$/,
  )
  // The last one that is tried is half of the way.
  expect(said(...pair(180))[0]).toMatch(/with turn \d+ and -\d+ they don't$/)
  const turn = Number(/turn (\d+)/.exec(text!)![1])
  expect(turn).toBeGreaterThan(80)
  expect(said(...pair(turn))).toEqual([])
})

test('doors that open away from each other, and a drawer behind an open door, are fine', () => {
  const left = front('left', -0.25, { at: [-0.5, -0.27, 0], turn: -100 })
  expect(said(left, front('right', 0.25, { at: [0.5, -0.27, 0], turn: 100 }))).toEqual([])
  const drawer = (turn: number): Part[] => [
    front('left', -0.25, { at: [-0.5, -0.27, 0], turn }),
    { ...front('drawer', -0.24, { by: [0, -0.4, 0] }), size: [0.44, 0.02, 0.2], at: [-0.24, -0.2, 0.2] },
  ]
  expect(said(...drawer(-100))).toEqual([])
  expect(said(...drawer(-60))).toEqual(['"left" and "drawer" go through each other when both are open'])
})
