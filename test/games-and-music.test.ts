import { expect, test } from 'bun:test'
import { checkProp, type OptionValues, standardPiece } from '../src/index'

async function partsOf(name: string, options: OptionValues = {}) {
  const { text } = (await standardPiece(name))!
  const { parts, problems } = await checkProp(text, { seed: 1, options })
  expect(problems).toEqual([])
  return parts!
}

test('the grand spans A to C with no black key after B or E', async () => {
  const parts = await partsOf('grand')
  const white = parts.find((p) => p.name === 'white')!
  const row = white.repeat
  if (!row || Array.isArray(row)) throw new Error('Expected a row of white keys')
  expect(row.count).toBe(52)
  const gaps = parts
    .filter((p) => p.name?.startsWith('black '))
    .map((p) => Math.floor((p.at![0] - white.at![0]) / row.step![0]))
  expect(gaps).toEqual([0, ...Array.from({ length: 7 }, (_, i) => [2, 3, 5, 6, 7].map((n) => n + 7 * i)).flat()])
  expect(parts.filter((p) => p.joint).map((p) => p.joint!.name)).toEqual(['lid', 'key cover', 'key cover'])
})

test('the light square is on the right, with the queens on their own colors', async () => {
  const parts = await partsOf('chess')
  expect(parts.find((p) => p.name === 'rank 0 tile 1')!.surface).toBe('wood:#e6dac4')
  const names = parts.map((p) => p.name)
  expect(names).toContain('white queen d1 base')
  expect(names).toContain('black queen d8 base')
  for (const position of ['start', 'opening', 'ending']) {
    const bases = (await partsOf('chess', { position })).filter((p) => p.name?.endsWith(' base'))
    expect(new Set(bases.map((p) => p.at!.join(','))).size).toBe(position === 'ending' ? 12 : 32)
  }
})

test.each(['pool', 'snooker'])('%s has six open pockets and a full rack', async (game) => {
  const parts = await partsOf('billiards', { game })
  const balls = parts.filter((p) => p.shape === 'sphere')
  expect(balls).toHaveLength(game === 'pool' ? 16 : 22)
  for (const ball of balls)
    for (const other of balls) {
      if (ball === other) continue
      const [x, y] = ball.at!
      expect(Math.hypot(x - other.at![0], y - other.at![1])).toBeGreaterThanOrEqual(ball.size![0] - 0.0002)
    }
  for (const name of ['cloth', 'slate', 'long cushion', 'short cushion', 'side', 'end']) {
    const boards = parts.filter((p) => p.name?.split(/ \d/)[0] === name)
    expect(boards.length).toBeGreaterThan(0)
    for (const board of boards) expect(board.cut?.length).toBeGreaterThan(0)
  }
  if (game === 'pool') {
    expect(parts.filter((p) => p.name?.endsWith(' stripe'))).toHaveLength(7)
    expect(balls.find((p) => p.name === 'ball 8')!.at![1]).toBe(0)
  } else {
    expect(balls.filter((p) => p.name?.startsWith('red '))).toHaveLength(15)
    expect(balls.find((p) => p.name === 'blue')!.at!.slice(0, 2)).toEqual([0, 0])
  }
})
