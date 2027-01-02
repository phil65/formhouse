import { expect, test } from 'bun:test'
import { bench, checkProp, type OptionValues, standardPiece } from '../src/index'
import { leavesOfThing, openAt } from '../src/house/leaf'
import { depth } from '../src/house/motion'

async function fitted(options: OptionValues) {
  const { text } = (await standardPiece('kitchenrun'))!
  const { problems, parts, size } = await checkProp(text, { options })
  expect({ options, problems }).toEqual({ options, problems: [] })
  return { parts: parts!, size: size! }
}

test.each([1.8, 2.5, 3.3, 4.1, 5.5])('all three legs fill their lengths at a width of %s', async (width) => {
  const left = 2.1
  const right = 2.8
  const { parts, size } = await fitted({ width, left, right, equipment: 'complete' })
  expect(size.slice(0, 2)).toEqual([width, 3.5])
  const feet = parts.filter(({ name }) => name?.endsWith(' plinth'))
  for (const [prefix, length] of [
    ['left ', left],
    ['return ', right],
    ['', width],
  ] as const) {
    const row = feet.filter(
      ({ name }) => (name!.startsWith('left ') ? 'left ' : name!.startsWith('return ') ? 'return ' : '') === prefix,
    )
    const spans = row
      .map(({ at, size, name }) => {
        const centre = prefix ? 1.75 - at![1] : at![0] + width / 2
        const w = size![0]
        if (!name!.includes('corner')) expect([0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]).toContain(w)
        return [centre - w / 2, centre + w / 2] as const
      })
      .sort(([a], [b]) => a - b)
    let edge = prefix ? 0.01 : 0.7
    for (const [a, b] of spans) {
      expect(a).toBeCloseTo(edge, 4)
      edge = b
    }
    expect(edge).toBeCloseTo(length + (prefix ? 0.7 : -0.7), 4)
  }
})

test('the corner sliders, handles and fronts clear each other all the way out', async () => {
  const { parts } = await fitted({
    width: 3.6,
    left: 2.4,
    right: 2.7,
    fronts: 'country',
    equipment: 'complete',
    hob: 'left',
    sink: 'main',
    tall: 'right',
  })
  const house = bench({ type: 'custom', parts })
  house.objects[0]!.open = true
  const leaves = leavesOfThing(house, house.objects[0]!)
  expect(leaves.filter(({ name }) => name?.endsWith('corner door'))).toHaveLength(4)
  expect(parts.some(({ name }) => name === 'left hood')).toBe(true)
  expect(parts.some(({ name }) => name?.startsWith('return high oven'))).toBe(true)
  for (const share of [0.25, 0.5, 0.75, 1]) {
    const open = leaves.map((leaf) => openAt(leaf, share))
    const hits = open.flatMap((first, i) =>
      open
        .slice(i + 1)
        .flatMap((second, j) =>
          first.some((a) => second.some((b) => depth(a, b) > 0.001))
            ? [[leaves[i]!.name, leaves[i + j + 1]!.name]]
            : [],
        ),
    )
    expect({ share, hits }).toEqual({ share, hits: [] })
  }
})

test('the window has a bowl beneath it and cupboards beside it', async () => {
  const { parts } = await fitted({ width: 4.2, window: 2.1, windowWidth: 1.2 })
  expect(Math.abs(parts.find(({ name }) => name === 'sink')!.at![0])).toBeLessThan(0.6)
  const wall = parts.filter(({ name }) => name?.startsWith('wall ') && name.endsWith(' back'))
  expect(wall.length).toBeGreaterThan(0)
  for (const p of wall) expect(Math.abs(p.at![0]) - p.size![0] / 2).toBeGreaterThanOrEqual(0.6)
})

test('a matching island and both returns keep named places on the counter', async () => {
  const { parts } = await fitted({
    width: 5.5,
    left: 3.6,
    right: 3.6,
    shape: 'paired',
    fronts: 'country',
    equipment: 'complete',
    sink: 'island',
  })
  expect(parts.length).toBeLessThan(1200)
  for (const name of ['worktop', 'return', 'left return', 'island top'])
    expect(parts.find((p) => p.name === name)?.rest).toBe(true)
  expect(parts.find((p) => p.name === 'island top')?.cut).toHaveLength(1)
})
