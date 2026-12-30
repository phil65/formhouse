import { expect, test } from 'bun:test'
import { readStations, report, tryOut, withTrack } from '../src/agent/moves'
import { objectSize } from '../src/house/catalog'
import {
  checkMotion,
  heldSize,
  lengthOf,
  type Motion,
  placed,
  type Pose,
  poseAt,
  shapeOf,
  stationTimes,
  wordsAt,
  loadOf,
} from '../src/house/motion'
import { blankHouse } from '../src/house/blank'
import type { House, P3 } from '../src/house/schema'
import { shellHouse } from '../src/house/shell'
import { testHouse } from './house'

const house = testHouse('en')
const AWAY = { without: ['sled', 'living-lamp', 'coffee-table', 'armchair', 'cat', 'dining-table'] }
const FLAT: Pose = { at: [0, 0], z: 0, floor: 'ground', turn: 0, end: 0, back: 0, lean: 0, way: 0 }
const GROUND = 0.15
const go = (id: string, stations: unknown[], options: unknown = {}, on: House = house) => {
  const tried = tryOut(on, withTrack(on, undefined, id, stations, 0, options))
  return { ...tried, ...report(on, tried, 0) }
}

test('on its end the width points up, on its back the depth; it stands on the floor over the same point', () => {
  const size = objectSize(house.objects.find((o) => o.id === 'sofa')!)
  const round = (values: number[]) => values.map((v) => Math.round(v * 100) / 100 + 0)
  expect(round(heldSize(size, { end: 90, back: 0 }))).toEqual([0.85, 0.95, 2.1])
  expect(round(heldSize(size, { end: 0, back: 90 }))).toEqual([2.1, 0.85, 0.95])
  for (const [end, back] of [
    [90, 0],
    [-90, 0],
    [35, 0],
    [0, 90],
    [0, -60],
  ] as const) {
    const { axes, origin } = placed(size, { ...FLAT, at: [3, 4], z: 0.1, turn: 30, end, back })
    const all = [-0.5, 0.5].flatMap((x) =>
      [-0.5, 0.5].flatMap((y) =>
        [0, 1].map((z) =>
          [0, 1, 2].map(
            (i) => origin[i]! + axes[0][i]! * x * size[0] + axes[1][i]! * y * size[1] + axes[2][i]! * z * size[2],
          ),
        ),
      ),
    )
    const middle = [0, 1].map((i) => all.reduce((sum, p) => sum + p[i]!, 0) / 8)
    expect(round([...middle, Math.min(...all.map((p) => p[2]!))])).toEqual([3, 4, 0.1])
  }
})

test('the front of a thing on its way looks where its rotation in the house says', () => {
  const { axes } = placed([1, 1, 1], { ...FLAT, turn: 90 })
  // Front = away from its back.
  expect(axes[1].map((v) => Math.round(-v) + 0)).toEqual([1, 0, 0])
})

test('what is narrower than the door gets through, and that it is tight is said', () => {
  const { fits, findings, text } = go(
    'armchair',
    [{ at: [3.4, 2], faces: 'east' }, { at: 'living-door' }, { at: [6, 2] }],
    AWAY,
  )
  expect(fits).toBe(true)
  expect(findings.map((one) => [one.kind, one.id, one.tight, Math.round(one.amount * 100)])).toEqual([
    ['opening', 'living-door', true, 5],
    ['opening', 'living-door', true, 5],
  ])
  expect(text).toStartWith('armchair gets through, but it is tight:')
})

test('too wide, too high, out of line: how much is missing and on which side', () => {
  const across = go('sofa', [{ at: [6, -2], faces: 'south' }, { at: [6, 1.5] }], AWAY)
  expect(across.problems).toContainEqual(
    expect.objectContaining({ station: 1, what: 'front-door', kind: 'opening', missing: 0.53 }),
  )
  expect(across.text).toContain('the opening is 1.05 m wide and 2.15 m high')
  const upright = go('sofa', [{ at: [6, 2], upright: true }, { at: [3.6, 2] }], AWAY)
  expect(upright.problems).toEqual([
    expect.objectContaining({ what: 'living-door', kind: 'opening', missing: 0.05, station: 1 }),
  ])
  expect(upright.text).toContain('5 cm too high')
  const beside = go('chair-1', [{ at: [4, 1.7] }, { at: [6, 1.7] }], AWAY)
  expect(beside.text).toContain('there is room at the north: move that way')
})

test('under an arch what is wide has less room above it than what is narrow', () => {
  const thin = (width: number, y?: number) => {
    const made = structuredClone(house)
    const door = made.floors.flatMap(({ walls }) => walls.flatMap(({ openings }) => openings)).find(({ id }) => id === 'living-door')! // prettier-ignore
    Object.assign(door, { width: 0.9, height: 2.05, arch: 0.45 })
    made.objects.find(({ id }) => id === 'chair-1')!.size = [width, 0.4, 1.9]
    const there = y === undefined ? [{ at: 'living-door' }] : []
    return go('chair-1', [{ at: [3.4, y ?? 2], faces: 'east' }, ...there, { at: [6, y ?? 2] }], AWAY, made)
  }
  expect(thin(0.4).text).not.toContain('too high')
  expect(thin(0.8).text).toContain('too high')
})

test('a wardrobe is raised only where the ceiling lets it', () => {
  const low: House = {
    ...house,
    floors: house.floors.map((f) => (f.id === 'ground' ? { ...f, height: 2.2 } : f)),
    objects: [...house.objects, { id: 'big', type: 'wardrobe', floor: 'ground', position: [2.5, 2], rotation: 0 }],
  }
  const raise = [{ tipped: true }, { tipped: false }]
  const alone = { without: [...AWAY.without, 'christmas-tree', 'presents'] }
  // The diagonal of 2.10 by 0.60 is 2.18.
  expect(go('big', raise, alone, low).problems).toEqual([])
  const lower = { ...low, floors: low.floors.map((f) => (f.id === 'ground' ? { ...f, height: 2.12 } : f)) }
  expect(go('big', raise, alone, lower).problems).toEqual([
    expect.objectContaining({ kind: 'ceiling', what: 'living', missing: 0.06 }),
  ])
})

test('an L gets around where a box would not', () => {
  const sofa = house.objects.find((o) => o.id === 'sofa')!
  const seat = shapeOf(sofa)[0]!
  expect(seat.max[2]).toBeCloseTo(0.45, 2)
  expect(shapeOf(sofa).length).toBeGreaterThan(2)
  expect(shapeOf({ ...sofa, type: 'wardrobe' })).toHaveLength(1)
})

test('things in the way are named, and gone when they are put aside', () => {
  const way = [{ at: [3.5, 2.6] }, { at: [3.5, 5] }]
  expect(go('chair-1', way).problems.map((one) => one.what)).toEqual(['coffee-table'])
  const { fits, motion } = go('chair-1', way, { without: 'coffee-table' })
  expect({ fits, aside: motion.tracks[0]!.aside }).toEqual({ fits: true, aside: ['coffee-table'] })
  // A rug is no obstacle.
  expect(go('chair-1', [{ at: [2.4, 3.6] }, { at: [2.4, 4.5] }], { without: 'cat' }).fits).toBe(true)
})

test('stuck in a doorway counts from the first touch to the last, also when it is far too wide', () => {
  const { findings } = go('sofa', [{ at: [6.4, 2], faces: 'west' }, { at: [2.5, 2] }], AWAY)
  const [door, ...rest] = findings.filter((one) => one.fit || one.id === 'g-hall-west')
  expect([door!.kind, door!.id, Math.round(door!.amount * 100), rest]).toEqual(['opening', 'living-door', 60, []])
  // The wall is 12 cm thick and the sofa 95 deep: that takes 1.07 m, at 0.8 m per second.
  expect(door!.to - door!.from).toBeGreaterThan(1.2)
  // Only past the door, too near to the wall.
  const past = go('sofa', [{ at: [5.45, 1.3], faces: 'west' }, { at: [5.45, 3] }], AWAY)
  expect(past.problems.map((one) => [one.kind, one.what, one.missing])).toContainEqual(['wall', 'g-hall-west', 0.09])
  expect(past.findings.some((one) => one.kind === 'opening')).toBe(false)
  const sill = go('chair-1', [{ at: [2.5, -1.5] }, { at: 'living-window-south' }, { at: [2.5, 1.5] }], AWAY)
  expect(sill.text).toContain('85 cm below its sill (lift it)')
})

test('an opening at the very end of its wall has nothing beside it', () => {
  const [ground, ...others] = house.floors
  const wall = {
    id: 'screen',
    from: [1, 2] as [number, number],
    to: [4, 2] as [number, number],
    thickness: 0.1,
    exterior: false,
    openings: [{ id: 'gap', type: 'passage' as const, at: 2.5, width: 1, height: 2.1, sill: 0 }],
  }
  const screened = { ...house, floors: [{ ...ground!, walls: [...ground!.walls, wall] }, ...others] }
  const past = (x: number) =>
    go('dining-table', [{ at: [x, 1.2] }, { at: [x, 2.3] }], { without: AWAY.without.slice(0, 5) }, screened)
  expect(past(3.9).fits).toBe(true)
  expect(past(3.6).problems.map((one) => one.what)).toEqual(['gap'])
})

test('low under a slope', () => {
  const [ground] = house.floors
  const hut: House = {
    ...house,
    floors: [ground!],
    roofs: [
      {
        id: 'low',
        type: 'shed',
        rect: [0, 0, 10, 8],
        eaves: 0.6,
        pitch: 1,
        overhang: 0.2,
        items: [],
      } as unknown as House['roofs'][0],
    ],
  }
  const { problems } = go('coffee-table', [{}, { at: [3, 3], lift: 0.4 }], {}, hut)
  expect(problems.map((one) => one.kind)).toContain('ceiling')
})

test('what stands on something goes with it when that is put aside, and begins up there', () => {
  const vase = {
    id: 'vase',
    type: 'plant',
    size: [0.2, 0.2, 0.3],
    floor: 'ground',
    position: [3.2, 3.9],
    rotation: 0,
    lift: 0.42,
  }
  const set = { ...house, objects: [...house.objects, vase as House['objects'][0]] }
  const way = [{ at: [3.2, 2.6] }, { at: [3.2, 5] }]
  expect(go('chair-1', way, { without: 'coffee-table' }, set).fits).toBe(true)
  const down = go('vase', [{}, { at: [3.2, 2.7] }], AWAY, set)
  expect(down.motion.tracks[0]!.stations[0]!.z).toBeCloseTo(GROUND + 0.42, 5)
  expect(down.fits).toBe(true)
})

test('one thing after the other: the first is out of the way then', () => {
  const chair = [{ at: [3.5, 2.6] }, { at: [3.5, 5] }]
  const first = withTrack(house, undefined, 'coffee-table', [{}, { at: [1.5, 3.9] }], 0)
  const both = withTrack(house, first, 'chair-1', chair, lengthOf(first) + 1)
  expect(checkMotion(house, both).filter((one) => one.track === 1)).toEqual([])
  expect(both.tracks[1]!.from).toBeCloseTo(lengthOf(first) + 1, 5)
})

test('through a window only when it is named', () => {
  const stations = (at: unknown) => [{ at: [2.5, -1.5], lift: 1 }, { at }, { at: [2.5, 1.5] }]
  expect(go('chair-1', stations([2.5, 0]), AWAY).problems.map((one) => one.kind)).toEqual(['wall', 'wall'])
  expect(go('chair-1', stations('living-window-south'), AWAY).fits).toBe(true)
})

test('stations: they go on from the one before, words for places put it back on its feet', () => {
  const sofa = house.objects.find((o) => o.id === 'sofa')!
  const read = (stations: unknown) => readStations(house, sofa, stations).stations
  const [start, up, turned, there] = read([
    {},
    { upright: true, say: ' Hochkant ' },
    { turn: 270 },
    { room: 'living', against: 'north' },
  ])
  expect(start).toEqual({ ...FLAT, at: [4.44, 3.9], z: GROUND, turn: 270 })
  expect(up).toEqual({ ...start!, end: 90, say: 'Hochkant' })
  expect(turned).toEqual({ ...start!, end: 90, turn: 540 })
  expect(there).toMatchObject({ end: 0, turn: 540 - 180 })
  expect(read(['living-door', [6, 2]]).map((one) => one.at)).toEqual([
    [5, 2],
    [6, 2],
  ])
  // The shorter way round.
  expect(read([{ faces: 'west' }, { faces: 'south' }]).map((one) => one.turn)).toEqual([270, 360])
  for (const [stations, message] of [
    [[{}], 'at least two stations'],
    [[{}, { to: [1, 2] }], 'station 2: there is no "to"'],
    [[{}, { at: 'bedroom' }], 'first {stairs: "stairs"}'],
    [[{}, { at: 'coffee-table' }], 'stands there itself'],
    [[{}, { at: [1, 2], room: 'living' }], 'not both'],
    [[{}, { turn: 20, faces: 'north' }], 'only one of faces and turn'],
    [[{}, { at: [1, Number.NaN] }], 'station 2'],
    [[{}, { faces: 'constructor' }], 'faces: north'],
  ] as const) {
    expect(() => read(stations)).toThrow(message)
  }
  const bed = house.objects.find((o) => o.id === 'double-bed')!
  for (const there of [{ at: 'terrace' }, { room: 'terrace' }])
    expect(() => readStations(house, bed, [{}, there])).toThrow('that is outside')
  expect(() => withTrack(house, undefined, 'stairs', [{}, {}], 0)).toThrow('fixed to the house')
})

test('time: it waits before its way, stays after it, and says what is done', () => {
  const motion: Motion = withTrack(house, undefined, 'chair-1', [{ at: [2, 2] }, { at: [3.6, 2], say: 'Rüber' }], 2)
  const [track] = motion.tracks
  expect(stationTimes(track!)).toEqual([2, 4])
  expect([0, 3, 9].map((at) => Math.round(poseAt(track!, at).at[0] * 100) / 100)).toEqual([2, 2.8, 3.6])
  expect(wordsAt(motion, 3)).toBe('Rüber')
})

test('past the free end of a wall nothing goes through its door', () => {
  const room = (middle = 2.5): House => {
    const hut = shellHouse('Hut', { size: [10, 8], height: 2.5, roof: 'flat' })
    const door = { id: 'gap', type: 'door' as const, at: middle, width: 0.9, height: 2.1, sill: 0 }
    // From the wall in the west into the room, its door right before its end.
    hut.floors[0]!.walls.push({ id: 'stub', from: [0, 4], to: [3, 4], thickness: 0.12, exterior: false, openings: [door] }) // prettier-ignore
    hut.objects = [{ id: 'sofa', type: 'sofa', floor: 'ground', position: [3.6, 2], rotation: 0, size: [2, 0.8, 0.8] }]
    return hut
  }
  const kinds = (x: number, middle?: number, isTight = false) => {
    const house = room(middle)
    house.objects[0]!.position = [x, 2]
    const { motion } = tryOut(house, withTrack(house, undefined, 'sofa', [{ at: [x, 2] }, { at: [x, 6] }], 0, {}))
    return checkMotion(house, motion).filter(({ tight }) => tight === isTight).map(({ kind, id }) => `${kind} ${id}`) // prettier-ignore
  }
  expect(kinds(2.5)).toEqual(['opening gap'])
  // Its middle passes beside the wall.
  expect(kinds(3.6)).toEqual(['wall stub'])
  expect(kinds(4.5)).toEqual([])
  // Where the door ends with its wall nothing is beside it, nor is it too narrow for what passes.
  expect([kinds(3.6, 2.55), kinds(3.6, 2.55, true)]).toEqual([[], []])
})

test('what lies on what stands on a thing is taken off with it', () => {
  const pile = shellHouse('Hut', { size: [10, 8], height: 2.5, roof: 'flat' })
  const box = { type: 'box', floor: 'ground', position: [3, 3] as [number, number], rotation: 0, size: [0.4, 0.4, 0.2] as [number, number, number] } // prettier-ignore
  pile.objects = [{ ...box, id: 'chest' }, { ...box, id: 'tray', stands: 'chest' }, { ...box, id: 'book', stands: 'tray' }, { ...box, id: 'other', position: [5, 3] }] // prettier-ignore
  expect([loadOf(pile, 'chest'), loadOf(pile, 'tray'), loadOf(pile, 'book')]).toEqual([['tray', 'book'], ['book'], []])
})

test('through a round passage nothing goes where its lower corners would be in the wall, however low its sill', () => {
  const home = blankHouse('Home', { floor: 'Ground', room: 'Room' })
  const wall = home.floors[0]!.walls.find(({ openings }) => openings.some(({ id }) => id === 'front-door'))!
  const parts = [{ name: 'box', shape: 'box' as const, size: [1.6, 0.6, 1] as P3, surface: 'wood' }]
  home.objects = [{ id: 'crate', type: 'custom', parts, floor: 'ground', position: [5, 2], rotation: 0 }]
  for (const sill of [0.02, 0.06]) {
    wall.openings = [{ id: 'front-door', type: 'passage', at: 5, width: 2, height: 2, round: 1, sill }]
    expect(go('crate', [[5, 2], [5, -2]], {}, home).text).toMatch(/front-door: 4\d cm below its sill/) // prettier-ignore
  }
})
