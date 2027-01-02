import { expect, test } from 'bun:test'
import { jointsOf } from '../src/house/joints'
import { bench, checkHouse, checkProp, standardPiece } from '../src/index'

test('each cinema pan and its pad fold up together without moving a shared arm or blocking a neighbour', async () => {
  const { text } = (await standardPiece('cinema'))!
  for (const spacing of [0.56, 0.84]) {
    const { parts } = await checkProp(text, { options: { seats: 3, spacing } })
    const house = bench({ type: 'custom', parts })
    const row = house.objects[0]!
    row.open = ['seat 1', 'seat 3']
    expect(checkHouse(house)).toEqual([])
    const joints = jointsOf(row)
    expect(joints.map(({ name }) => name)).toEqual(['seat 1', 'seat 2', 'seat 3'])
    for (const { name, axis, turn } of joints) {
      expect(axis).toBe('x')
      expect(turn).toBeLessThanOrEqual(-70)
      expect(parts!.filter((p) => p.joint?.name === name).map((p) => p.name)).toEqual([name + ' pan', name + ' pad'])
    }
  }
})
