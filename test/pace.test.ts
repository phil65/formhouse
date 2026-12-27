import { expect, test } from 'bun:test'
import type { WebGLRenderer } from 'three'
import { Pace } from '../src/view/pace'

test('a moving picture is coarser on a slow machine, but nobody touches one that is lent', async () => {
  Object.assign(globalThis, { devicePixelRatio: 2 })
  let ratio = 2
  let drawn = 0
  const renderer = { getPixelRatio: () => ratio, setPixelRatio: (by: number) => void (ratio = by) }
  const pace = new Pace(renderer as WebGLRenderer, () => drawn++)
  let now = 0
  const move = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      pace.begin((now += 60))
      pace.end(true)
    }
  }
  move(20)
  expect(ratio).toBeLessThan(2)
  expect(pace.quick).toBe(false)
  // A film takes the canvas before the picture is sharp again.
  ratio = 1
  await Bun.sleep(300)
  expect([ratio, drawn]).toEqual([1, 0])
  ratio = 1.6
  move(1)
  await Bun.sleep(300)
  expect([ratio, drawn]).toEqual([2, 1])
  pace.dispose()
})
