import { expect, test } from 'bun:test'
import { readFilm, remarkText } from '../src/agent/films'
import { rehearse } from '../src/house/film'
import { checkFilm, inTheWay, type Remark } from '../src/house/film-check'
import type { P3 } from '../src/house/schema'
import { type CameraSample, checkWay, type Meanwhile } from '../src/house/way-check'
import { testHouse } from './house'

const house = testHouse('en')
/** Straight from a point to another, looking there. */
const line = (a: P3, b: P3, seconds: number, { start = 0, step = 0.05 } = {}): CameraSample[] => {
  const count = Math.round(seconds / step)
  const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const look = { yaw: Math.atan2(x, y), pitch: Math.atan2(z, Math.hypot(x, y)) }
  return Array.from({ length: count + 1 }, (_, i) => {
    const k = i / count
    return { time: start + k * seconds, at: [a[0] + x * k, a[1] + y * k, a[2] + z * k], ...look }
  })
}
/** As it arrives from a browser's page. */
const check = (samples: CameraSample[], meanwhile?: Meanwhile) =>
  checkWay(house, ...(JSON.parse(JSON.stringify([samples, meanwhile ?? {}])) as [CameraSample[], Meanwhile]))
const told = (remarks: Remark[]) => remarks.map(({ kind, id }) => `${kind} ${id}`.trim())

const throughWall = line([9, 2.6, 1.6], [6, 2.6, 1.6], 4)
// In at the front door, with a terrace's breadth before and behind it.
const inside = line([6, -2, 1.7], [6, 2, 1.7], 4)
const down = line([3, 3, 12], [3, 3, 4.6], 6)

test('a way through a wall is told, at its second and place', () => {
  const [found, ...more] = check(throughWall)
  expect(more).toEqual([])
  expect(found).toMatchObject({ kind: 'wall', id: 'g-hall-east', shot: 0 })
  expect(found!.from).toBeGreaterThan(2)
  expect(found!.at[0]).toBeCloseTo(7, 0)
  expect(told(check(throughWall, { away: [{ id: 'g-hall-east', until: 5 }] }))).toEqual([])
  expect(told(check(throughWall, { away: [{ id: 'ground' }] }))).toEqual([])
  expect(told(check(throughWall, { away: [{ id: 'g-hall-east', from: 3.5 }] }))).toEqual(['wall g-hall-east'])
})

test('a shut door is told, an open one is not', () => {
  const [found, ...more] = check(inside)
  expect(more).toEqual([])
  expect(found).toMatchObject({ kind: 'door', id: 'front-door', amount: 0 })
  expect(inTheWay(found!)).toBe(true)
  expect(remarkText(house, found!, [])).toContain(
    'goes through the door front-door, which is shut then; open it before',
  )
  const door = (...keys: [number, number][]) =>
    check(inside, { doors: keys.map(([time, open]) => ({ id: 'front-door', time, open })) })
  expect(door([0, 1])).toEqual([])
  expect(door([0, 0], [1, 1])).toEqual([])
  // Too late, and not far enough.
  expect(told(door([3, 0], [4, 1]))).toEqual(['door front-door'])
  expect(told(door([3, 1]))).toEqual(['door front-door'])
  const [little] = door([0, 0], [1, 0.1])
  expect(remarkText(house, little!, [])).toContain('only 10 % open')
})

test('a door between rooms stands ajar, unless it is shut', () => {
  const way = line([8, 1.6, 1.6], [6, 1.6, 1.6], 3)
  expect(check(way)).toEqual([])
  expect(told(check(way, { doors: [{ id: 'kitchen-door', time: 0, open: 0 }] }))).toEqual(['door kitchen-door'])
})

test('beneath a garage door that is not all the way up', () => {
  const door = (open: number, high: number) =>
    told(check(line([11.8, -1, high], [11.8, 3, high], 4), { doors: [{ id: 'garage-door', time: 0, open }] })).filter(
      (one) => one.startsWith('door'),
    )
  expect([door(0.5, 1.7), door(0.5, 0.7), door(1, 1.7)]).toEqual([['door garage-door'], [], []])
})

test('a roof is in the way, unless it is away', () => {
  expect(told(check(down))).toEqual(['roof main-roof'])
  expect(check(down, { away: [{ id: 'main-roof', from: 1, until: 6 }] })).toEqual([])
  expect(check(down, { away: [{ id: 'house' }] })).toEqual([])
})

test('too fast, a jerk and a turn, whatever lies between two samples', () => {
  const kinds = (samples: CameraSample[]) => [...new Set(check(samples).map(({ kind }) => kind))]
  for (const step of [1 / 60, 0.05, 0.1]) {
    const dash = line([6, 1, 1.6], [6, 7, 1.6], 1.5, { step })
    expect(kinds(dash)).toContain('fast')
    expect(kinds(line([6, 1.2, 1.6], [6, 6, 1.6], 4, { step }))).toEqual([])
    // It stops from one picture to the next.
    const stop = [...line([6, 1.2, 1.6], [6, 5, 1.6], 2, { step }), { ...dash[0]!, at: [6, 5, 1.6] as P3, time: 4 }]
    expect(kinds(stop)).toEqual(['jerk'])
    // Soft at both ends.
    const soft = line([6, 1.2, 1.6], [6, 5, 1.6], 4, { step }).map(({ time, ...one }): CameraSample => {
      const k = (1 - Math.cos((time / 4) * Math.PI)) / 2
      return { ...one, time, at: [6, 1.2 + 3.8 * k, 1.6] }
    })
    expect(kinds(soft)).toEqual([])
    const spin = line([6, 1.2, 1.6], [6, 1.3, 1.6], 1, { step }).map((one, i) => ({ ...one, yaw: 3 + i * step * 3 }))
    expect(kinds(spin)).toEqual(['turn'])
  }
})

test('nothing is gone through at a cut', () => {
  const [room, kitchen] = [line([6, 1.2, 1.6], [6, 3, 1.6], 2), line([8, 5, 1.6], [8.5, 5, 1.6], 2, { start: 2 })]
  expect(check([...room, { ...kitchen[0]!, cut: true }, ...kitchen.slice(1)])).toEqual([])
  expect(told(check([...room, ...line([8, 5, 1.6], [8.5, 5, 1.6], 2, { start: 2.05 })]))).toContain('wall g-hall-east')
  // `shot` counts them, and a shot of one sample is looked at, too.
  const wall = throughWall.map((one, i) => ({ ...one, cut: !i }))
  expect(check([...room, ...wall])).toMatchObject([{ kind: 'wall', shot: 1 }])
  expect(told(check([{ time: 0, at: [6, 1, -3], yaw: 0, pitch: 0 }]))).toEqual(['ground'])
  expect(check([])).toEqual([])
})

test('samples that are none are refused', () => {
  const [a, b] = line([6, 1, 1.6], [6, 2, 1.6], 1)
  expect(() => check([b!, a!])).toThrow('sample 2 is at 0 s')
  expect(() => check([a!, { ...b!, yaw: Number.NaN }])).toThrow('sample 2 needs numbers')
})

test("a film's way tells the same as the film", () => {
  const film = rehearse(
    house,
    readFilm(
      house,
      [
        [
          { at: [9, 2.6, 1.6], look: 'west' },
          { at: [6, 2.6, 1.6], seconds: 4 },
        ],
        [
          { at: [8.4, -2, 1.6], look: 'north' },
          { at: [8.4, 2, 1.6], seconds: 4 },
        ],
        [
          { at: [3, 3, 12], look: [3, 5, 0] },
          { at: [3, 3, 4.6], seconds: 2 },
          { at: [3, 5, 1.6], seconds: 3 },
        ],
        {
          keys: [
            { at: [6, -3, 1.7], look: 'north' },
            { at: [6, 1.6, 1.7], seconds: 5 },
            { at: [8, 1.6, 1.6], seconds: 2 },
          ],
        },
      ],
      { things: [{ what: 'main-roof', shot: 3, seconds: 0.5, to: { opacity: 0 } }] },
    ),
  )
  const samples = film.shots.flatMap(({ from, seconds }, shot) =>
    Array.from({ length: Math.round(seconds / 0.05) + 1 }, (_, i): CameraSample => {
      return { time: from + i * 0.05, ...film.eyeAt(shot, from + i * 0.05), cut: i === 0 }
    }),
  )
  const doors = ['front-door', 'kitchen-door'].flatMap((id) =>
    Array.from({ length: Math.ceil(film.seconds * 10) }, (_, i) => {
      const now = film.between(id, 'open', i / 10)
      return { id, time: i / 10, open: now ? (now.a ?? 0) * (1 - now.k) + (now.b ?? 0) * now.k : 0 }
    }),
  )
  const away = [{ id: 'main-roof', from: film.shots[2]!.from + 0.4 }]
  const plain = (remarks: Remark[]) =>
    remarks
      .filter(({ kind }) => !['hidden', 'unseen', 'light'].includes(kind))
      .map(({ kind, id, shot, from, to }) => [kind, id, shot, from.toFixed(2), to.toFixed(2)])
  const remarks = plain(checkFilm(film))
  expect(plain(check(samples, { doors, away }))).toEqual(remarks)
  expect(remarks.map(([kind]) => kind)).toEqual(expect.arrayContaining(['wall', 'window', 'ceiling']))
  expect(remarks.map(([kind]) => kind)).not.toContain('door')
})

test('what hangs on a door is in the way, unless somebody moves that door or it is told itself', () => {
  // Along the wall outside, through the wreath and not through the doorway.
  const along = line([4.5, -0.33, 1.8], [7.5, -0.33, 1.8], 3)
  expect(told(check(along))).toEqual(['thing wreath'])
  expect(told(check(along, { doors: [{ id: 'front-door', time: 0, open: 1 }] }))).toEqual([])
  // One word for a shut door and its wreath.
  expect(told(check(line([6, -2, 1.8], [6, 2, 1.8], 4)))).toEqual(['door front-door'])
})
