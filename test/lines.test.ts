import { describe, expect, test } from 'bun:test'
import { GERMAN } from '../src/de'
import example from './house.json'
import { systemPrompt } from '../src/agent/prompt'
import { differences } from '../src/agent/script'
import { describeHouse } from '../src/agent/text'
import { applyOps, EditError } from '../src/house/edit'
import {
  anchorOf,
  fromCorner,
  hang,
  lineLength,
  measuresAt,
  movePiece,
  nearestOn,
  onFloor,
  route,
  routeStops,
  type WallSpot,
  settleSpot,
  spotOn,
  tidyPath,
} from '../src/house/lines'
import { names } from '../src/house/names'
import { floorElevation } from '../src/house/plan'
import type { Floor, House, Line, P2, P3 } from '../src/house/schema'
import { validateHouse } from '../src/house/validate'

// Living room, inside: x 0.15 to 4.94, y 0.15 to 7.85, 2.6 high; the door in its east wall from y 1.55 to 2.45.
const house = example as unknown as House
const run = (...ops: unknown[]) => applyOps(house, ops)
const upright = (path: P3[]) =>
  path.slice(1).every((p, i) => p.filter((n, k) => Math.abs(n - path[i]![k]!) > 0.002).length === 1)
const line = (path: P3[], rest: Partial<Line> = {}): Line => ({
  id: 'cable',
  type: 'power',
  floor: 'ground',
  path,
  state: 'guessed',
  ...rest,
})

describe('the way of a line', () => {
  test('on one wall: straight at the same height, else with a corner', () => {
    expect(route(house, 'ground', [1, 7.85, 0.3], [1.5, 7.85, 0.3])).toEqual([
      [1, 7.85, 0.3],
      [1.5, 7.85, 0.3],
    ])
    const up = route(house, 'ground', [4.94, 3, 0.3], [4.94, 4, 1.05])
    expect(up).toEqual([
      [4.94, 3, 0.3],
      [4.94, 4, 0.3],
      [4.94, 4, 1.05],
    ])
  })

  test('where a thinner wall goes on in the same line the cable stays on both, and a tap finds them', () => {
    const floors = structuredClone(house.floors)
    const south = floors[0]!.walls.find((wall) => wall.id === 'g-south')!
    // 30 cm thick up to x 3.5, 12 cm after that.
    const thin = { ...south, id: 'thin', from: [3.5, 0] as [number, number], thickness: 0.12, openings: [] }
    Object.assign(south, { to: [3.5, 0], openings: [] })
    floors[0]!.walls.push(thin)
    const split: House = { ...house, floors, objects: [], lines: [] }
    const { house: next, warnings } = applyOps(split, [
      { op: 'add', to: 'objects', item: { id: 'a', type: 'socket', floor: 'ground', position: [1, 0.17] } },
      {
        op: 'add',
        to: 'objects',
        item: { id: 'b', type: 'socket', place: { room: 'living', against: 'south', along: 1 } },
      },
      { op: 'add', to: 'lines', item: { id: 'l', type: 'power', stops: ['a', 'b'] } },
    ])
    expect(warnings).toEqual([])
    const [a, b] = next.objects.map((o) => anchorOf(next, o)) as [P3, P3]
    expect([a[1], b[1]]).toEqual([0.15, 0.06])
    expect(next.lines![0]!.path).toEqual([a, [3.5, 0.15, 0.3], [3.5, 0.06, 0.3], b])
    const tap = (x: number, way: P3) =>
      spotOn(split, 'ground', [x, 5, 1.6 + floorElevation(house, 'ground')], way)?.point
    expect(tap(2, [0, -1, 0])).toEqual([2, 0.15, 1.6])
    expect(tap(4, [0, -1, 0])).toEqual([4, 0.06, 1.6])
    // At the side of the thicker one.
    expect(tap(4, [-0.102, -1, 0])?.slice(1)).toEqual([0.15, 1.6])
  })

  test('over a door, not through it', () => {
    const path = route(house, 'ground', [4.94, 1, 0.3], [4.94, 3, 0.3])
    expect(path.map((p) => p[2])).toEqual([0.3, 2.3, 2.3, 0.3])
    expect(path.every((p) => p[0] === 4.94)).toBe(true)
  })

  test('around the corner of a room, the shorter way', () => {
    const path = route(house, 'ground', [4.94, 7, 0.3], [4.5, 7.85, 0.3])
    expect(path).toEqual([
      [4.94, 7, 0.3],
      [4.94, 7.85, 0.3],
      [4.5, 7.85, 0.3],
    ])
  })

  test('from right beside a corner that juts into the room', () => {
    const l: P2[] = [
      [0, 0],
      [9, 0],
      [9, 4],
      [4, 4],
      [4, 9],
      [0, 9],
    ]
    const ground: Floor = {
      ...house.floors[0]!,
      walls: l.map((from, i) => ({
        id: `w${i}`,
        from,
        to: l[(i + 1) % l.length]!,
        thickness: 0.3,
        exterior: true,
        openings: [],
      })),
      rooms: [{ id: 'l', name: 'L', outline: l, floor: 'parquet', walls: '#ffffff' }],
    }
    // One sees the walls of that corner up to x and y 3.85, and they are 4 at their middle.
    const only = { ...house, floors: [ground] }
    for (const x of [4.15, 4.1, 4]) {
      const path = route(only, 'ground', [x, 3.85, 0.3], [3.85, 6, 0.3])
      expect(path).toEqual([
        [x, 3.85, 0.3],
        [3.85, 3.85, 0.3],
        [3.85, 6, 0.3],
      ])
      expect(route(only, 'ground', [3.85, 6, 0.3], [x, 3.85, 0.3])).toEqual(path.toReversed())
    }
    // Without a wall on the other side of the corner there is still nothing to lay a cable on.
    const open = { ...only, floors: [{ ...ground, walls: ground.walls.filter((wall) => wall.id !== 'w3') }] }
    expect(lineLength(route(open, 'ground', [4.4, 3.85, 0.3], [0.15, 6, 0.3]))).toBeGreaterThan(18)
  })

  test('from a lamp to the switch: along the ceiling, down the wall', () => {
    const path = route(house, 'ground', [2.5, 4, 2.6], [4.94, 2.6, 1.05])
    expect(path).toEqual([
      [2.5, 4, 2.6],
      [2.5, 2.6, 2.6],
      [4.94, 2.6, 2.6],
      [4.94, 2.6, 1.05],
    ])
    expect(route(house, 'ground', [4.94, 2.6, 1.05], [2.5, 4, 2.6])).toEqual(path.toReversed())
  })

  test('from under a window: beside it up to the ceiling, not through it', () => {
    // The window is over x 1.6 to 3.4 of the south wall, 0.85 to 2.25 high.
    const socket: P3 = [2, 0.15, 0.3]
    const beside = (x: number, top = 2.6): P3[] => [socket, [x, 0.15, 0.3], [x, 0.15, top]]
    // To the lamp the west side of the window is shorter, to the kitchen the east side.
    for (const [goal, way] of [
      [
        [2.5, 4, 2.6],
        [...beside(1.45), [1.45, 4, 2.6], [2.5, 4, 2.6]],
      ],
      [
        [9.85, 1, 1.5],
        [...beside(3.55), [3.55, 1, 2.6], [9.85, 1, 2.6], [9.85, 1, 1.5]],
      ],
    ] as [P3, P3[]][]) {
      expect(route(house, 'ground', socket, goal)).toEqual(way)
      expect(route(house, 'ground', goal, socket)).toEqual(way.toReversed())
    }
    // Right under the ceiling of the floor above it is no other way.
    const upstairs = routeStops(house, 'ground', [socket, [2.5, 4, 5.35]])
    expect(upstairs.slice(0, 3)).toEqual(beside(1.45, 5.35))
    // The other way round, too, and up to a point right above the window.
    for (const stops of [
      [[2, 0.15, 3.15], socket],
      [socket, [2, 0.15, 2.6]],
      [[2, 0.15, 2.6], socket],
    ] as P3[][]) {
      const path = routeStops(house, 'ground', stops)
      expect([path[0], path.at(-1)]).toEqual([stops[0], stops[1]])
      expect(path).toContainEqual([1.45, 0.15, 0.3])
      expect(path).toContainEqual([1.45, 0.15, 2.6])
      expect(path.length).toBeLessThanOrEqual(5)
    }
    // Through the floor nothing is in the way.
    expect(route(house, 'ground', socket, [9.85, 1, 1.5], { over: 'floor' })[1]).toEqual([2, 0.15, 0])
  })

  test('into another room: through the wall, over the ceiling or through the floor', () => {
    expect(route(house, 'ground', [4.94, 5, 0.3], [5.06, 5, 0.3])).toEqual([
      [4.94, 5, 0.3],
      [5.06, 5, 0.3],
    ])
    const far: [P3, P3] = [
      [0.15, 7, 0.3],
      [9.85, 1, 0.3],
    ]
    for (const [over, z] of [
      ['ceiling', 2.6],
      ['floor', 0],
    ] as const) {
      const path = route(house, 'ground', ...far, { over })
      expect(upright(path)).toBe(true)
      expect(path.slice(1, -1).every((p) => p[2] === z)).toBe(true)
    }
  })

  test('as somebody has measured it, no zone is made up', () => {
    const [a, b]: [P3, P3] = [
      [4.94, 3, 0.8],
      [4.94, 5, 0.8],
    ]
    expect(route(house, 'ground', a, b, { zones: false })).toEqual([a, b])
    expect(route(house, 'ground', a, b).length).toBeGreaterThan(2)
  })

  test('is at right angles from everywhere to everywhere', () => {
    const points: P3[] = [
      [0.15, 1, 0.3],
      [4.94, 6, 1.05],
      [2, 7.85, 2.3],
      [3, 3, 2.6],
      [2, 2, 0],
      [5.06, 6, 0.3],
      [9, 4.44, 1.15],
      [8.5, 6, 2.6],
      [12, 1.15, 0.3],
    ]
    for (const a of points)
      for (const b of points) {
        if (a === b) continue
        const path = route(house, 'ground', a, b)
        expect({ a, b, path, ok: upright(path) }).toEqual({ a, b, path, ok: true })
        expect([path[0], path.at(-1)]).toEqual([a, b])
      }
  })
})

test('tidy: nothing twice, no point in the middle', () => {
  const path: P3[] = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 0, 0],
    [3, 0, 0],
    [3, 0, 2],
  ]
  expect(tidyPath(path)).toEqual([
    [0, 0, 0],
    [3, 0, 0],
    [3, 0, 2],
  ])
  expect(lineLength(path)).toBe(5)
})

describe('what a tap means', () => {
  const ground = floorElevation(house, 'ground')
  const look = (from: P3, to: P3, high: boolean | 'only' = false) =>
    spotOn(house, 'ground', from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]], high)

  test('through the wall in front to the one behind', () => {
    // From the south, high up: the south wall is only seen from outside.
    const spot = look([2.5, -8, 8 + ground], [2.5, 7.85, 1 + ground])!
    expect(spot.on).toBe('wall')
    expect(spot.point).toEqual([2.5, 7.85, 1])
  })

  test('floor or ceiling, and from straight above the walls by their edges', () => {
    expect(look([2.5, 3, 30], [2.5, 3.01, ground])!.on).toBe('floor')
    const high = look([2.5, 3, 30], [2.5, 3, ground], true)!
    expect(high).toEqual({ on: 'ceiling', point: [2.5, 3, 2.6] })
    expect(look([4.85, 3, 30], [4.85, 3, ground])).toEqual({ on: 'wall', point: [4.94, 3, 0.3] })
    expect(look([4.85, 3, 30], [4.85, 3, ground], true)).toEqual({ on: 'wall', point: [4.94, 3, 2.3] })
    // Inside the room one sees the ceiling itself.
    expect(look([2.5, 3, 1.6 + ground], [2.5, 4, 2.6 + ground])!.on).toBe('ceiling')
    expect(look([-20, -20, 9], [-20, -20, 0])).toBeUndefined()
    // Something for the ceiling hangs there, also where one sees a wall behind it.
    const [eye, lamp]: [P3, P3] = [
      [2.5, -5, 6 + ground],
      [2.5, 7, 2.6 + ground],
    ]
    expect(look(eye, lamp, true)!.on).toBe('wall')
    expect(look(eye, lamp, 'only')).toEqual({ on: 'ceiling', point: [2.5, 7, 2.6] })
  })

  test('snaps to the zones, to the point before, and to whole centimetres from the corner', () => {
    const wall = (y: number, z: number): WallSpot => ({ on: 'wall', point: [4.94, y, z] })
    expect(settleSpot(house, 'ground', wall(4, 0.37), undefined, true)).toEqual([4.94, 4, 0.3])
    expect(settleSpot(house, 'ground', wall(4, 0.37))).toEqual([4.94, 4, 0.37])
    // 15 cm beside the door
    expect(settleSpot(house, 'ground', wall(2.55, 1.0), undefined, true)).toEqual([4.94, 2.6, 1.05])
    expect(settleSpot(house, 'ground', wall(3.04, 0.8), [4.94, 3, 0.83])).toEqual([4.94, 3, 0.83])
    expect(settleSpot(house, 'ground', wall(4.1234, 0.5))).toEqual([4.94, 4.12, 0.5])
  })
})

describe('measuring', () => {
  test('height and the nearer corner, as one stands before the wall', () => {
    // Looking east at the hall wall: north is on the left.
    expect(measuresAt(house, 'ground', [4.94, 6.85, 0.3])).toEqual({
      height: 0.3,
      corner: { distance: expect.closeTo(1), side: 'left' },
    })
    expect(measuresAt(house, 'ground', [4.94, 1.15, 0.3]).corner).toEqual({
      distance: expect.closeTo(1),
      side: 'right',
    })
    expect(measuresAt(house, 'ground', [2.5, 4, 2.6])).toEqual({ height: 2.6 })
    expect(fromCorner(house, 'ground', [4.94, 6.85, 0.3], 0.5)).toEqual([4.94, 7.35, 0.3])
  })

  test('a piece moves, the pieces beside it get longer', () => {
    const l = line([
      [4.94, 3, 0.3],
      [4.94, 5, 0.3],
      [4.94, 5, 1.05],
    ])
    expect(nearestOn(l.path, [4.94, 4, 0.35])).toEqual({ piece: 0, at: [4.94, 4, 0.3] })
    expect(movePiece(house, l, 0, [0, 0, 0.1])).toEqual([
      [4.94, 3, 0.4],
      [4.94, 5, 0.4],
      [4.94, 5, 1.05],
    ])
    expect(movePiece(house, l, 1, [0, 0.5, 0])).toEqual([
      [4.94, 3, 0.3],
      [4.94, 5.5, 0.3],
      [4.94, 5.5, 1.05],
    ])
    // Not along itself, and around a corner only up and down.
    expect(movePiece(house, l, 0, [0, 0.5, 0])).toBeUndefined()
    const around = line([
      [4.94, 7, 0.3],
      [4.94, 7.85, 0.3],
      [4, 7.85, 0.3],
    ])
    expect(movePiece(house, around, 0, [0, 0, 0.2])!.every((p) => p[2] === 0.5)).toBe(true)
  })

  test('an end at a socket stays there', () => {
    const { house: h } = run({
      op: 'add',
      to: 'objects',
      item: { id: 's', type: 'socket', floor: 'ground', position: [4.924, 3], rotation: 270 },
    })
    const end = anchorOf(h, h.objects.at(-1)!)
    expect(end).toEqual([4.94, 3, 0.3])
    expect(movePiece(h, line([end, [4.94, 5, 0.3]]), 0, [0, 0, 0.2])).toEqual([end, [4.94, 3, 0.5], [4.94, 5, 0.5]])
  })
})

test('on the floor above it is measured and moved as there', () => {
  const by = floorElevation(house, 'upper') - floorElevation(house, 'ground')
  const { house: h } = run({
    op: 'add',
    to: 'objects',
    item: { id: 'up', type: 'socket', place: { room: 'child', against: 'north' } },
  })
  const [x, y, z] = anchorOf(
    h,
    h.objects.find((o) => o.id === 'up')!,
  )
  const end: P3 = [x, y, z + by]
  const { height, corner } = measuresAt(h, 'ground', end)
  expect(height).toBeCloseTo(z)
  expect(corner).toEqual(measuresAt(h, 'upper', [x, y, z]).corner)
  expect(fromCorner(h, 'ground', end, 0.5)![2]).toBeCloseTo(z + by)
  // The end at the socket up there stays, too.
  const moved = movePiece(h, line([[x, y, 1], end]), 0, [0.2, 0, 0])!
  expect(moved.at(-1)![0]).toBeCloseTo(x)
  expect(moved).toHaveLength(3)
})

test('hangs on the wall it was tapped on, whole between corners, floor and ceiling', () => {
  const thing = (type: string) => ({
    id: 'x',
    type,
    floor: 'ground',
    position: [1, 1] as [number, number],
    rotation: 0,
  })
  // Eight centimetres from the corner with the thinner wall in the east.
  const socket = hang(house, thing('socket'), [4.86, 7.85, 1])!
  expect(anchorOf(house, { ...thing('socket'), ...socket })).toEqual([4.86, 7.85, 1])
  expect(hang(house, thing('fusebox'), [2, 7.85, 0.1])!.lift).toBe(0)
  expect(hang(house, thing('fusebox'), [2, 7.85, 2.55])!.lift).toBeCloseTo(2)
  expect(hang(house, thing('socket'), [2, 5, 1])).toBeUndefined()
})

describe('in the house', () => {
  const outlets = [
    { op: 'add', to: 'objects', item: { id: 's1', type: 'socket', place: { room: 'living', against: 'north' } } },
    { op: 'add', to: 'objects', item: { id: 'box', type: 'fusebox', place: { room: 'hall', against: 'north' } } },
    { op: 'add', to: 'objects', item: { id: 'up', type: 'socket', place: { room: 'child', against: 'north' } } },
  ]

  test('is laid through stops, also to another floor', () => {
    const { house: h, summary } = run(
      ...outlets,
      { op: 'add', to: 'lines', item: { type: 'power', stops: ['box', 's1'], state: 'planned', name: 'Sicherung 3' } },
      { op: 'add', item: { type: 'power', stops: ['box', 'up'] } },
      {
        op: 'add',
        to: 'upper',
        item: {
          type: 'cold',
          stops: [
            [7.06, 1, 0],
            [7.06, 1, 1],
          ],
        },
      },
    )
    expect(validateHouse(h)).toEqual([])
    const [a, b, c] = h.lines!
    expect(a).toMatchObject({ id: 'sicherung-3', floor: 'ground', state: 'planned' })
    expect(a!.path.at(-1)).toEqual(
      anchorOf(
        h,
        h.objects.find((o) => o.id === 's1')!,
      ),
    )
    expect(b!.state).toBe('guessed')
    expect(upright(b!.path)).toBe(true)
    expect([onFloor(h, b!, 'upper'), onFloor(h, a!, 'upper')]).toEqual([true, false])
    expect(c!.floor).toBe('upper')
    expect(summary).toHaveLength(6)
    expect(names(h, GERMAN).get(b!.id)).toBe('Stromleitung')
    expect(describeHouse(h)).toContain('sicherung-3 "Sicherung 3" power, planned')
    expect(systemPrompt(h)).toContain('Cables and pipes')
    expect(differences(house, h).join()).toContain('sicherung-3')
  })

  test('stops are numbers a file can hold', () => {
    for (const stop of [NaN, Infinity])
      expect(
        () =>
        run({ op: 'add', to: 'lines', item: { type: 'power', stops: [[1, stop, 1], [3, 3, 1]] } }), // prettier-ignore
      ).toThrow('stops must be at least 2 ids of things or points')
  })

  test('changes, goes, and goes with its floor', () => {
    const { house: h } = run({
      op: 'add',
      to: 'lines',
      item: {
        type: 'network',
        stops: [
          [1, 7.85, 0.3],
          [3, 7.85, 0.3],
        ],
      },
    })
    const { id } = h.lines![0]!
    const next = applyOps(h, [
      {
        op: 'set',
        id,
        item: {
          state: 'measured',
          stops: [
            [1, 7.85, 0.3],
            [3, 7.85, 1],
          ],
        },
      },
    ])
    expect(next.house.lines![0]).toMatchObject({ state: 'measured' })
    expect(next.house.lines![0]!.path).toHaveLength(3)
    expect(applyOps(h, [{ op: 'remove', id }]).house).not.toHaveProperty('lines')
    expect(house).not.toHaveProperty('lines')
    const above = run({
      op: 'add',
      to: 'upper',
      item: {
        type: 'cold',
        path: [
          [1, 1, 0],
          [1, 1, 1],
        ],
      },
    }).house
    expect(applyOps(above, [{ op: 'remove', id: 'upper' }]).house).not.toHaveProperty('lines')
  })

  test('says what is wrong', () => {
    const wrong = (item: object) => {
      try {
        run({ op: 'add', to: 'lines', item })
      } catch (error) {
        return (error as EditError).problems.join()
      }
      return ''
    }
    expect(wrong({ type: 'power', stops: ['nothing', 'sofa'] })).toContain('No object "nothing"')
    expect(wrong({ type: 'power', stops: ['sofa'] })).toContain('at least 2')
    expect(wrong({ type: 'gas', stops: ['sofa', 'armchair'] })).toContain('type must be')
    expect(
      wrong({
        type: 'power',
        floor: 'attic',
        path: [
          [0, 0, 0],
          [1, 0, 0],
        ],
      }),
    ).toContain('floor must be')
    expect(wrong({ type: 'power', path: [[0, 0, 0]] })).toContain('path must be')
  })

  test('stops outside count from the ground', () => {
    const path = routeStops(house, 'ground', [
      [4.94, 3, 0.3],
      [4.94, 4, 0.3],
    ])
    expect(path).toHaveLength(2)
  })
})

test('a line follows a thing that is carried by the table it stands on', () => {
  const { house } = applyOps(example as unknown as House, [
    { op: 'add', to: 'objects', item: { id: 'outlet', type: 'socket', place: { room: 'living', against: 'south' } } },
    { op: 'add', to: 'objects', item: { id: 'telly', type: 'tv', on: 'dining-table' } },
    { op: 'add', to: 'lines', item: { id: 'cable', type: 'power', stops: ['outlet', 'telly'] } },
  ])
  const end = (of: House) => of.lines!.find((line) => line.id === 'cable')!.path.at(-1)
  expect(end(house)).toEqual([3.9, 6.6, 0.75])
  const moved = applyOps(house, [{ op: 'set', id: 'dining-table', position: [3.4, 6.6] }])
  expect(end(moved.house)).toEqual([3.4, 6.6, 0.75])
  expect(moved.changed).toContain('cable')
  expect(end(applyOps(house, [{ op: 'remove', id: 'dining-table' }]).house)).toEqual([3.9, 6.6, 0])
})

test('a line follows the socket it ends at', () => {
  const { house: h } = run(
    {
      op: 'add',
      to: 'objects',
      item: { id: 's', type: 'socket', floor: 'ground', position: [4.92, 3.5], rotation: 270 },
    },
    { op: 'add', to: 'lines', item: { id: 'c', type: 'power', stops: ['s', [4.94, 6, 0.3]], state: 'planned' } },
  )
  const next = applyOps(h, [{ op: 'set', id: 's', item: { lift: 0.96, position: [4.92, 3] } }])
  expect(next.changed).toEqual(['s', 'c'])
  expect(next.house.lines![0]!.path).toEqual([
    [4.94, 3, 1],
    [4.94, 3, 0.3],
    [4.94, 6, 0.3],
  ])
  // Moved again: not back to where it was and then on.
  const again = applyOps(next.house, [{ op: 'set', id: 's', item: { position: [4.92, 4] } }]).house
  expect(again.lines![0]!.path).toEqual([
    [4.94, 4, 1],
    [4.94, 4, 0.3],
    [4.94, 6, 0.3],
  ])
  // Also one that only leads through it.
  const through = run(
    {
      op: 'add',
      to: 'objects',
      item: { id: 's', type: 'socket', floor: 'ground', position: [4.92, 5], rotation: 270 },
    },
    { op: 'add', to: 'lines', item: { type: 'power', stops: [[4.94, 4, 0.3], 's', [4.94, 6, 0.3]] } },
  )
  expect(through.house.lines![0]!.path).toHaveLength(2)
  const higher = applyOps(through.house, [{ op: 'set', id: 's', item: { lift: 0.96 } }]).house.lines![0]!
  expect(higher.path).toContainEqual([4.94, 5, 1])
  expect(upright(higher.path)).toBe(true)
  // Something else about it leaves the line alone.
  expect(applyOps(h, [{ op: 'set', id: 's', item: { surface: '#fff' } }]).changed).toEqual(['s'])
})

test('a line to another floor ends at its socket also after a floor got higher', () => {
  const { house: h } = run(
    { op: 'add', to: 'objects', item: { id: 'below', type: 'socket', place: { room: 'living', against: 'west' } } },
    { op: 'add', to: 'objects', item: { id: 'above', type: 'socket', place: { room: 'child', against: 'west' } } },
    { op: 'add', to: 'objects', item: { id: 'outlet', type: 'lampoutlet', place: { room: 'living' } } },
    { op: 'add', to: 'lines', item: { id: 'up', type: 'power', stops: ['below', 'above'], state: 'measured' } },
    { op: 'add', to: 'lines', item: { id: 'down', type: 'power', floor: 'upper', stops: ['above', 'below'] } },
    { op: 'add', to: 'lines', item: { id: 'lamp', type: 'power', stops: ['below', 'outlet'] } },
    {
      op: 'add',
      to: 'lines',
      item: {
        id: 'flat',
        type: 'power',
        path: [
          [1, 7.85, 0.3],
          [2, 7.85, 0.3],
        ],
      },
    },
  )
  const ends = { up: ['below', 'above'], down: ['above', 'below'], lamp: ['below', 'outlet'] }
  const fits = (now: House) => {
    for (const [id, things] of Object.entries(ends)) {
      const { path, floor } = now.lines!.find((one) => one.id === id)!
      expect(upright(path)).toBe(true)
      for (const [i, thing] of things.entries()) {
        const object = now.objects.find((o) => o.id === thing)!
        const height = anchorOf(now, object)[2] + floorElevation(now, object.floor!)
        expect(path.at(-i)![2] + floorElevation(now, floor)).toBeCloseTo(height)
      }
    }
  }
  fits(h)
  const raise = (from: House, op: object) => applyOps(from, [{ op: 'set', ...op }])
  const higher = raise(h, { id: 'ground', height: 2.9 })
  fits(higher.house)
  expect(higher.changed).toEqual(expect.arrayContaining(['up', 'down', 'lamp']))
  expect(higher.changed).not.toContain('flat')
  // It follows the socket after that, and goes back with the floor.
  const [lifted] = raise(higher.house, { id: 'above', lift: 0.6 }).house.lines!
  expect(measuresAt(higher.house, 'ground', lifted!.path.at(-1)!).height).toBeCloseTo(0.6 + 0.04, 1)
  expect(raise(higher.house, { id: 'ground', height: 2.6 }).house.lines).toEqual(h.lines!)
  // Another height above the ground, and one below what was drawn: nothing gets above the ceiling.
  fits(raise(h, { id: 'upper', elevation: 3.4 }).house)
  const low = raise(h, { id: 'ground', height: 2.28 }).house
  fits(low)
  const lamp = low.lines!.find(({ id }) => id === 'lamp')!
  expect(Math.max(...lamp.path.map((p) => p[2]))).toBeCloseTo(2.28)
  expect(() => raise(h, { id: 'ground', height: 'high' })).toThrow(EditError)
})

describe('a cable whose socket moves far', () => {
  const box = {
    op: 'add',
    to: 'objects',
    item: { id: 'box', type: 'fusebox', place: { room: 'hall', against: 'south' } },
  }
  const socket = (id: string, room: string, against: string, along: number) => ({
    op: 'add',
    to: 'objects',
    item: { id, type: 'socket', place: { room, against, along } },
  })
  const cable = (id: string, stops: unknown[], rest = {}) => ({
    op: 'add',
    to: 'lines',
    item: { id, type: 'power', stops, ...rest },
  })
  const move = (from: House, id: string, place: object) => applyOps(from, [{ op: 'set', id, item: { place } }]).house
  const pathOf = (of: House, id = 'c') => of.lines!.find((one) => one.id === id)!.path

  test('it is laid again as if it had always gone there', () => {
    for (const over of ['ceiling', 'floor'] as const) {
      const { house: h } = run(box, socket('s', 'living', 'north', 0.15), cable('c', ['box', 's'], { over }))
      const moved = move(h, 's', { room: 'hall', against: 'south', along: 0.9 })
      expect(pathOf(moved)).toEqual(routeStops(moved, 'ground', ['box', 's'], { over }))
      expect(lineLength(pathOf(moved))).toBeLessThan(5)
      // And back.
      expect(pathOf(move(moved, 's', { room: 'living', against: 'north', along: 0.15 }))[0]).toEqual(pathOf(h)[0]!)
      const other = move(h, 'box', { room: 'kitchen', against: 'east' })
      expect(pathOf(other)).toEqual(routeStops(other, 'ground', ['box', 's'], { over }))
    }
  })

  test('it still goes through what it went through', () => {
    const { house: h } = run(
      box,
      socket('a', 'living', 'west', 0.2),
      socket('b', 'living', 'west', 0.8),
      cable('c', ['box', 'a', 'b']),
    )
    const moved = move(h, 'b', { room: 'living', against: 'south', along: 0.9 })
    expect(pathOf(moved)).toEqual(routeStops(moved, 'ground', ['box', 'a', 'b']))
    const first = move(h, 'a', { room: 'living', against: 'north', along: 0.5 })
    expect(pathOf(first)).toEqual(routeStops(first, 'ground', ['box', 'a', 'b']))
    // Where another cable ends it only goes by.
    const { house: two } = applyOps(h, [
      { op: 'remove', id: 'c' },
      cable('to-a', ['box', 'a']),
      cable('to-b', ['box', 'b']),
    ])
    const own = move(two, 'b', { room: 'living', against: 'south', along: 0.9 })
    expect(pathOf(own, 'to-b')).toEqual(routeStops(own, 'ground', ['box', 'b']))
    expect(pathOf(own, 'to-a')).toEqual(pathOf(two, 'to-a'))
  })

  test('lamps on its way stay on it', () => {
    const lamp = (id: string, position: number[]) => ({
      op: 'add',
      to: 'objects',
      item: { id, type: 'pendant', floor: 'ground', position },
    })
    const north = { ...box, item: { id: 'box', type: 'fusebox', place: { room: 'living', against: 'north' } } }
    const start = run(north).house
    const [x] = anchorOf(
      start,
      start.objects.find((o) => o.id === 'box')!,
    )
    const { house: h } = applyOps(start, [lamp('p1', [x, 5]), lamp('p2', [x, 2]), cable('c', ['box', 'p1', 'p2'])])
    const moved = applyOps(h, [{ op: 'set', id: 'p2', item: { position: [1.2, 6] } }]).house
    expect(pathOf(moved)).toContainEqual([x, 5, 2.6])
    expect(pathOf(moved).at(-1)).toEqual([1.2, 6, 2.6])
  })

  test('cables that share a wall: each keeps its own stops', () => {
    const west = [socket('a', 'living', 'west', 0.45), socket('b', 'living', 'west', 0.95)]
    const start = [
      { ...box, item: { id: 'box', type: 'fusebox', place: { room: 'living', against: 'west', along: 0.1 } } },
    ]
    const south = { room: 'living', against: 'south', along: 0.5 }
    // A network cable goes past the socket of the power cable.
    const two = run(
      ...start,
      ...west,
      cable('power', ['box', 'a']),
      cable('net', ['box', 'b'], { type: 'network' }),
    ).house
    const net = move(two, 'b', south)
    expect(pathOf(net, 'net')).toEqual(routeStops(net, 'ground', ['box', 'b']))
    // Another cable goes on from a socket on the way: that one stays a stop.
    const branch = run(
      ...start,
      ...west,
      socket('c', 'living', 'south', 0.8),
      cable('c1', ['box', 'a', 'b']),
      cable('c2', ['a', 'c']),
    ).house
    const kept = move(branch, 'b', south)
    expect(pathOf(kept, 'c1')).toEqual(routeStops(kept, 'ground', ['box', 'a', 'b']))
    // The socket a cable only goes past does not take it along.
    const past = run(...start, ...west, cable('to-a', ['box', 'a']), cable('to-b', ['box', 'b'])).house
    const away = applyOps(past, [{ op: 'set', id: 'a', item: { place: { room: 'living', against: 'north' } } }])
    expect(pathOf(away.house, 'to-b')).toEqual(pathOf(past, 'to-b'))
    expect(away.changed).toEqual(['a', 'to-a'])
  })

  test('what is measured or drawn otherwise keeps its way', () => {
    const { house: h } = run(box, socket('s', 'living', 'north', 0.15), cable('c', ['box', 's'], { state: 'measured' }))
    const drawn = applyOps(h, [
      {
        op: 'set',
        id: 'c',
        item: { state: 'planned', path: pathOf(h).map(([x, y, z]) => [x, y, z === 2.6 ? 2.5 : z]) },
      },
    ]).house
    for (const from of [h, drawn]) {
      const kept = pathOf(from).slice(0, 3)
      expect(pathOf(move(from, 's', { room: 'living', against: 'north', along: 0.5 })).slice(0, 3)).toEqual(kept)
    }
  })
})
