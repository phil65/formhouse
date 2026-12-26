import { expect, test } from 'bun:test'
import { report, tryOut, withTrack } from '../src/agent/moves'
import { objectSize } from '../src/house/catalog'
import { climbOf } from '../src/house/climb'
import { floorAt, floorsOf, legsOf, placed, type Station } from '../src/house/motion'
import type { House, HouseObject, P2 } from '../src/house/schema'
import { testHouse } from './house'

const house = testHouse('en')
const ALONE = { without: ['sled', 'living-lamp', 'coffee-table', 'armchair', 'cat'] }
const go = (on: House, id: string, stations: unknown[], options: unknown = {}) => {
  const tried = tryOut(on, withTrack(on, undefined, id, stations, 0, options))
  return { ...tried, ...report(on, tried, 0), last: tried.motion.tracks[0]!.stations.at(-1)! }
}
const LOW = 0.15

/** Two empty floors of 8 by 8 metres with one staircase in the middle, and a box on one of them. */
function twoFloors(
  type: string,
  size: [number, number, number],
  floor = 'low',
  more: Partial<HouseObject> = {},
): House {
  const square: P2[] = [
    [0, 0],
    [8, 0],
    [8, 8],
    [0, 8],
  ]
  const floors = ['low', 'high'].map((id) => ({
    ...house.floors[0]!,
    id,
    height: 2.6,
    walls: [],
    rooms: [{ ...house.floors[0]!.rooms[0]!, id: `${id}-room`, outline: square }],
  }))
  const objects = [
    { id: 'st', type, floor: 'low', position: [4, 4], rotation: 0, size, ...more },
    { id: 'box', type: 'wardrobe', floor, position: [1.5, 1], rotation: 0, size: [0.8, 0.5, 1.2] },
  ] as HouseObject[]
  return { ...house, floors, roofs: [], objects, scene: { ...house.scene, zones: [] } }
}

test('up the stairs and down again: right above the steps, leaning with them, over to the other floor', () => {
  const up = go(house, 'chair-1', [{ at: [5.55, 2.6] }, { stairs: 'stairs' }, { at: [6.4, 6.5] }], ALONE)
  expect([up.text, up.last.floor]).toEqual(['chair-1 gets through.', 'upper'])
  expect(up.last.z).toBeCloseTo(3, 5)
  expect([floorAt(up.motion, 0), floorAt(up.motion, 99), floorsOf(up.motion)]).toEqual([
    'ground',
    'upper',
    ['ground', 'upper'],
  ])
  const path = up.motion.tracks[0]!.stations[1]!.path!
  const middle = path[Math.round(path.length * 0.6)]!
  expect(middle.lean).toBeCloseTo((Math.atan2(2.85, 3.2) * 180) / Math.PI, 0)
  expect(middle.z).toBeGreaterThan(1)
  const down = go(house, 'craft-chair', ['landing', { stairs: 'stairs' }, { at: [6, 2] }])
  expect([down.fits, down.last.floor]).toEqual([true, 'ground'])
  expect(down.last.z).toBeCloseTo(LOW, 5)
})

test.each([
  ['stairs', [1, 3, 2.85], {}],
  ['cornerstairs', [2.2, 2.2, 2.85], {}],
  ['cornerstairs', [2.2, 2.2, 2.85], { turn: -90 }],
  ['windingstairs', [2.2, 2.2, 2.85], {}],
  ['spiralstairs', [2, 2, 2.85], {}],
  ['spiralstairs', [2, 2, 2.85], { turn: 330 }],
] as const)('%s %p %p: never through the steps, and calmly', (type, size, more) => {
  for (const floor of ['low', 'high']) {
    const on = twoFloors(type, [...size], floor, more)
    const climb = climbOf(on, on.objects[0]!)!
    // The line goes on the way it began and ended.
    for (const s of [0, climb.length]) {
      const [a, b] = [climb.point(s - 0.05), climb.point(s + 0.05)]
      expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(0.1, 2)
    }
    const { problems, motion, last } = go(on, 'box', [{}, { stairs: 'st' }, { at: [7, 1] }])
    // It may not fit through the opening, but the steps themselves it never touches.
    expect(problems.filter((one) => one.what === 'st' && one.kind === 'thing')).toEqual([])
    expect(last.floor).toBe(floor === 'low' ? 'high' : 'low')
    for (const [i, leg] of legsOf(motion.tracks[0]!).entries()) {
      for (const [k, { pose }] of leg.entries()) {
        const before = leg[k - 1]?.pose
        // Not onto the first step in one go, but nearly.
        if (before && i === 0) expect(Math.abs(pose.z - before.z)).toBeLessThan(0.35)
        if (before) expect(Math.abs(pose.turn - before.turn)).toBeLessThan(i ? 200 : 100)
      }
    }
  }
})

test('the edge of the opening in the ceiling is in the way of what is too high', () => {
  const tall = go(house, 'sofa', [{ at: [6, 2.6], upright: true }, { stairs: 'stairs' }], ALONE)
  expect(tall.problems.map((one) => [one.kind, one.what])).toContainEqual(['well', 'stairs'])
  expect(tall.text).toMatch(/\d+ cm over the edge of the opening in the ceiling that .* goes up/)
})

test('on a short landing it stops with its front at the wall, and is raised or turned from there', () => {
  const { motion, fits } = go(
    house,
    'sofa',
    [{ at: [6, 2.6] }, { stairs: 'stairs' }, { upright: true }, { at: [6.3, 6.5] }],
    ALONE,
  )
  expect(fits).toBe(true)
  const [, top, raised] = motion.tracks[0]!.stations as [Station, Station, Station]
  const size = objectSize(house.objects.find((o) => o.id === 'sofa')!)
  const front = (pose: Station) => {
    const { axes } = placed(size, pose)
    return pose.at[1] + axes.reduce((sum, axis, i) => sum + Math.abs(axis[1]) * size[i]!, 0) / 2
  }
  // The wall in the north begins at 7.82, the last step ends at 7.5.
  expect(front(top)).toBeWithin(7.6, 7.82)
  expect([raised.at[1].toFixed(3), raised.end]).toEqual([top.at[1].toFixed(3), 90])
})

test('part of the way, turned there, and on from there', () => {
  const on = twoFloors('stairs', [1.2, 3, 2.85])
  const read = (stations: unknown[]) => withTrack(on, undefined, 'box', stations, 0).tracks[0]!.stations
  const [, half, turned, over] = read([{}, { stairs: 'st', up: 0.5 }, { turn: 90 }, { stairs: 'st' }])
  expect(half!.at[1]).toBeCloseTo(4, 1)
  expect([turned!.at.map((v) => v.toFixed(3)), Math.round(turned!.turn - half!.turn)]).toEqual([
    half!.at.map((v) => v.toFixed(3)),
    90,
  ])
  expect([over!.floor, Math.round(over!.turn - turned!.turn)]).toEqual(['high', 0])
  // Halfway up and back down: also a way.
  expect(() => read([{}, { stairs: 'st', up: 0.5 }, { turn: 'left' }])).toThrow('turn is a number')
  expect(read([{}, { stairs: 'st', up: 0.4 }, { at: [1.5, 1] }]).at(-1)).toMatchObject({ floor: 'low', at: [1.5, 1] })
  expect(read([{}, { stairs: 'st', up: 0.5, level: true }])[1]!.lean).toBe(0)
  for (const [stations, message] of [
    [[{}, { at: 'high-room' }], 'first {stairs: "st"}'],
    [[{}, { stairs: 'box' }], 'there are "st"'],
    [[{ stairs: 'st' }, {}], 'begin on a floor'],
    [[{}, { stairs: 'st', at: [1, 1] }], 'not both'],
    [[{}, { stairs: 'st', up: -0.5 }], 'up is from 0 to 1'],
  ] as const) {
    expect(() => read([...stations])).toThrow(message)
  }
})

test('from far behind the last step, and from the middle of the stairs to a short landing', () => {
  const on = twoFloors('stairs', [1, 2, 2.85], 'high')
  const far = { ...on, objects: on.objects.map((o) => (o.id === 'st' ? { ...o, position: [4, 1.2] as P2 } : o)) }
  const track = withTrack(far, undefined, 'box', [{ at: [4, 7.4] }, { stairs: 'st' }], 0).tracks[0]!
  for (const pose of track.stations[1]!.path!) if (pose.at[1] > 3) expect(pose.z).toBeGreaterThan(2.9)
  const half = withTrack(
    house,
    undefined,
    'sofa',
    [{ at: [6, 2.6] }, { stairs: 'stairs', up: 0.5 }, { at: [6.3, 6.5] }],
    0,
  ).tracks[0]!.stations[2]!.path!
  // Up the rest of the steps, only then over the edge.
  expect(Math.max(...half.map((pose) => pose.at[1]))).toBeGreaterThan(6.4)
  for (const pose of half) if (pose.at[1] < 6.3) expect(pose.z).toBeLessThan(2.2)
})

test('where it looks counts there where it ends', () => {
  const on = twoFloors('cornerstairs', [2.2, 2.2, 2.85])
  const read = (stations: unknown[]) =>
    withTrack(on, undefined, 'box', stations, 0).tracks[0]!.stations.map(
      (one) => ((Math.round(one.turn) % 360) + 360) % 360,
    )
  // The front of 90 degrees looks to the east.
  const faces = { faces: 'east' }
  expect(read([{}, { stairs: 'st', ...faces }])[1]).toBe(90)
  expect(read([{}, { stairs: 'st', up: 0.3 }, { stairs: 'st', ...faces }])[2]).toBe(90)
  expect(read([{}, { stairs: 'st', up: 0.5 }, faces])[2]).toBe(90)
})

test('level or higher little by little, on the spot and on the way', () => {
  const on = twoFloors('stairs', [1.2, 3, 2.85])
  const stations = [{}, { stairs: 'st', up: 0.5 }, { level: true }, { stairs: 'st', lift: 0.6 }]
  const [, half, level, up] = withTrack(on, undefined, 'box', stations, 0).tracks[0]!.stations
  expect(level!.path![0]!.lean).toBeCloseTo(half!.lean, 3)
  expect([level!.path![4]!.lean > 5, level!.lean]).toEqual([true, 0])
  expect(up!.path![0]!.z - level!.z).toBeLessThan(0.2)
  expect(up!.z).toBeGreaterThan(3.5)
})

test('the ceiling: a graze is nothing, the inner corner of the opening counts', () => {
  const on = twoFloors('cornerstairs', [2.4, 2.4, 2.85])
  const box: House = { ...on, objects: on.objects.map((o) => (o.id === 'box' ? { ...o, size: [2, 0.1, 0.4] } : o)) }
  const lifted = (at: P2, lift: number, rotation: number) =>
    go(box, 'box', [{ at, lift, rotation }, { at: [at[0] + 0.02, at[1]] }]).problems
  // The ceiling is at 2.75; the stairs leave the corner in the south-west to it.
  expect(lifted([1.5, 6.5], 2.205, 0)).toEqual([])
  expect(lifted([1.5, 6.5], 2.3, 0).map((one) => [one.kind, one.missing])).toEqual([['ceiling', 0.1]])
  // From one arm of the opening to the other, over the corner at [4.2, 4.2].
  expect(lifted([4.23, 4.23], 2.6, -45)).toEqual([])
  expect(lifted([4.17, 4.17], 2.6, -45).map((one) => one.kind)).toEqual(['well'])
})

test('what was left leaning on the stairs is in the way there, too', () => {
  const on = twoFloors('stairs', [1.2, 3, 2.85])
  const both = {
    ...on,
    objects: [
      ...on.objects,
      { ...house.objects.find((o) => o.id === 'sofa')!, floor: 'low', position: [1.5, 3] as P2 },
    ],
  }
  const first = withTrack(both, undefined, 'sofa', [{}, { stairs: 'st', up: 0.5 }], 0)
  const sofa = first.tracks[0]!.stations.at(-1)!
  // Beside its upper end, high above the floor.
  const across = [{ at: [2, 4.8], lift: sofa.z + 1 }, { at: [6, 4.8] }]
  const { problems } = report(both, tryOut(both, withTrack(both, first, 'box', across, 30)), 1)
  expect(problems.map((one) => one.what)).toContain('sofa')
})

test('the ceiling: leaning over the edge of the opening, and just as high as the ceiling', () => {
  const on = twoFloors('stairs', [1.2, 3, 2.85])
  const tall: House = {
    ...on,
    objects: on.objects.map((o) => (o.id === 'box' ? { ...o, size: [0.6, 0.5, 2.85] } : o)),
  }
  const kinds = (at: P2, more: object) =>
    go(tall, 'box', [{ at, ...more }, { at: [at[0] + 0.02, at[1]] }]).problems.map((one) => [one.kind, one.missing])
  // Its top is at 3, as high as the floor above.
  expect(kinds([1.5, 6.5], {})).toEqual([['ceiling', 0.25]])
  // From below 2.75 outside to above 3 over the opening, that ends at x = 4.6: no corner of it is in the ceiling.
  const board: House = {
    ...on,
    objects: on.objects.map((o) => (o.id === 'box' ? { ...o, size: [0.6, 0.5, 0.6] } : o)),
  }
  const { problems } = go(board, 'box', [
    { at: [4.55, 4], upright: 30, lift: 2.3 },
    { at: [4.57, 4], upright: 30 },
  ])
  expect(problems.map((one) => one.kind)).toEqual(['well'])
})
