/** Whether a building holds together, what is out of reach after a change, and above all: what is no fault. */
import { describe, expect, test } from 'bun:test'
import { blankHouse } from '../src/house/blank'
import { blockedWays } from '../src/house/blocked'
import { checkHouse } from '../src/house/check'
import { applyOps } from '../src/house/edit'
import { faultsAfter } from '../src/house/place'
import type { House, HouseObject, P2, Room, Wall } from '../src/house/schema'
import { validateHouse } from '../src/house/validate'
import { growHouse, STYLES } from '../src/scenery/index'
import { testHouse } from './house'

const KINDS = ['plan', 'stairs', 'way']
const told = (house: House) =>
  checkHouse(house).flatMap(({ kind, message, severity }) =>
    severity === 'error' || KINDS.includes(kind!) ? [message] : [],
  )
/** The example house after a change. */
const after = (change: (house: House) => void) => {
  const house = testHouse('en')
  change(house)
  return told(house)
}
const box = (w: number, s: number, e: number, n: number): P2[] => [[w, s], [e, s], [e, n], [w, n]] // prettier-ignore
const room = (id: string, outline: P2[], more: Partial<Room> = {}): Room => ({
  id,
  name: id,
  outline,
  floor: 'parquet',
  walls: '#ffffff',
  ...more,
})
const wall = (id: string, from: P2, to: P2, more: Partial<Wall> = {}): Wall => ({
  id,
  from,
  to,
  thickness: 0.12,
  exterior: false,
  openings: [],
  ...more,
})
const door = (id: string, at: number) => ({ id, type: 'door' as const, at, width: 0.9, height: 2, sill: 0 })
const thing = (id: string, type: string, position: P2, more: Partial<HouseObject> = {}): HouseObject => ({
  id,
  type,
  floor: 'ground',
  position,
  rotation: 0,
  ...more,
})
/** Ten by eight metres, one room, a door in the middle of the south, and a thing so that it is no shell. */
const small = (change: (house: House, floor: House['floors'][number]) => void = () => {}): House => {
  const house = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  house.objects.push(thing('lamp', 'floorlamp', [9, 7]))
  change(house, house.floors[0]!)
  expect(validateHouse(house)).toEqual([])
  return house
}
/** Divided at x = 6; the door between the two is what a test adds. */
const divided = (change: (house: House, inner: Wall) => void = () => {}) =>
  small((house, floor) => {
    const inner = wall('inner', [6, 0], [6, 8])
    floor.walls.push(inner)
    floor.rooms = [room('west', box(0, 0, 6, 8)), room('east', box(6, 0, 10, 8))]
    change(house, inner)
  })
const upstairs = (house: House, rooms: Room[], more: Partial<House['floors'][number]> = {}) => {
  const walls = house.floors[0]!.walls.filter(({ exterior }) => exterior).map((one) => ({ ...one, id: `u-${one.id}`, openings: [] })) // prettier-ignore
  house.floors.push({ id: 'upper', name: 'Upstairs', height: 2.5, walls, rooms, ...more })
}

describe('a building with a fault', () => {
  test('no way in, and then every room without one, in one line a storey', () => {
    const [house, rooms, ...rest] = after(({ floors }) => {
      for (const one of floors[0]!.walls) one.openings = one.openings.filter(({ type }) => type === 'window')
    })
    expect(house).toStartWith('no way leads into the house')
    // One begins somewhere: the hall with the stairs. Upstairs all is as it was.
    expect(rooms).toMatch(/^no way leads into Living room \(living\), kitchen, study and garage:/)
    expect(rest).toEqual([])
  })

  test('a room without a door', () => {
    expect(told(divided())).toEqual([expect.stringMatching(/^no way leads into east: put a door/)])
    expect(told(divided((_, inner) => inner.openings.push({ ...door('d', 4), type: 'window', sill: 1, height: 1 })))).toHaveLength(1) // prettier-ignore
    expect(told(divided((_, inner) => inner.openings.push(door('d', 4))))).toEqual([])
  })

  test('a storey without stairs is told once', () => {
    const lines = after((house) => (house.objects = house.objects.filter(({ type }) => type !== 'stairs')))
    expect(lines).toEqual(['no stairs lead to "upper": add stairs on "ground", up to "upper"'])
    const cellar = after(({ floors: [ground, ...rest], floors }) => {
      const walls = ground!.walls.slice(0, 4).map((one) => ({ ...one, id: `c-${one.id}`, openings: [] }))
      const own = { id: 'cellar', name: 'Cellar', height: 2.2, elevation: -2.3, walls, rooms: [room('store', box(0, 0, 10, 8))] } // prettier-ignore
      floors.splice(0, floors.length, own, { ...ground!, elevation: 0.15 }, ...rest)
    })
    expect(cellar).toEqual(['no stairs lead down to "cellar": add stairs on "cellar", up to "ground"'])
  })

  test('an outer wall that is missing, for all rooms behind it at once', () => {
    const lines = after(({ floors: [ground] }) => {
      ground!.walls = ground!.walls.filter(({ id }) => id !== 'g-north')
    })
    expect(lines).toEqual([
      expect.stringMatching(/^Living room \(living\), hall and study have no wall on the north, 8/),
    ])
  })

  test('the same room twice, with the place in the file', () => {
    const house = testHouse('en')
    house.floors[0]!.rooms.push({ ...structuredClone(house.floors[0]!.rooms[0]!), id: 'copy' })
    expect(checkHouse(house).filter(({ kind }) => kind === 'plan')).toMatchObject([
      { id: 'copy', path: ['floors', 0, 'rooms', 5], message: expect.stringContaining('lies on Living room (living)') },
    ])
  })

  test('walls that nearly meet, and walls that are nearly in line', () => {
    const inner = (from: P2, to: P2) =>
      told(small((_, floor) => floor.walls.push(wall('inner', from, to)))).map((text) => text.split(':')[0])
    expect(inner([4, 0], [4, 7.7])).toEqual(['wall inner stops 15 cm short of g-north'])
    // At its face, on its middle, a little beyond, and far away: a joint, or meant.
    for (const end of [7.85, 8, 8.1, 7]) expect(inner([4, 0], [4, end])).toEqual([])
    const bent = (y: number) =>
      told(small((_, { walls }) => walls.push(wall('a', [2, 4], [4, 4]), wall('b', [4, 4], [6, y])))).map((text) => text.split(':')[0]) // prettier-ignore
    expect(bent(4.1)).toEqual(['walls a and b are almost in line, 2.9° off'])
    for (const y of [4, 4.01, 4.5]) expect(bent(y)).toEqual([])
  })

  test('stairs nobody can climb, with what they need', () => {
    const steep = (size: [number, number, number], more: Partial<HouseObject> = {}) =>
      told(
        small((house) => {
          upstairs(house, [room('top', box(0, 0, 10, 8))])
          house.objects.push(thing('flight', 'stairs', [5, 5], { size, ...more }))
        }),
      ).filter((text) => text.includes('treads'))
    expect(steep([0.9, 1.2, 2.75])).toEqual([
      expect.stringContaining('treads of 8 cm, steep as a ladder: 2.75 m up need a run of about 3.75 m, or type "windingstairs"'), // prettier-ignore
    ])
    // An old house, a ladder, two steps up, and what comes along as it is.
    expect(steep([0.9, 2.6, 2.75])).toEqual([])
    expect(steep([0.5, 1, 2.75])).toEqual([])
    expect(steep([0.8, 1, 2.75], { name: 'Loft ladder' })).toEqual([])
    expect(steep([1.2, 0.4, 0.36])).toEqual([])
    for (const type of ['cornerstairs', 'windingstairs', 'spiralstairs'])
      expect(steep([1.9, type === 'cornerstairs' ? 2.5 : 2.1, 2.75], { type })).toEqual([])
    expect(steep([0.7, 0.7, 2.75], { type: 'spiralstairs', turn: 90 })).toHaveLength(1)
  })
})

describe('what is no fault', () => {
  test('the example house, a blank one, and all that grow from the styles', async () => {
    expect(told(testHouse('en'))).toEqual([])
    expect(told(small())).toEqual([])
    for (const from of STYLES) {
      const { house } = await growHouse({ from, seed: 3, inside: false })
      expect([from, told(house!)]).toEqual([from, []])
    }
  }, 60_000)

  test('a home with its rooms and stairs', async () => {
    for (const from of ['suburb', 'timber', 'toadstool']) {
      const { house } = await growHouse({ from, seed: 3 })
      expect([from, told(house!)]).toEqual([from, []])
    }
  }, 60_000)

  test('two rooms without a wall between them: that is the way', () => {
    const open = divided((house) => house.floors[0]!.walls.pop())
    expect(told(open)).toEqual([])
    // Also when a part of the wall is there.
    expect(told(divided((_, inner) => (inner.to = [6, 5])))).toEqual([])
  })

  test('a passage, a glass door or a garage door is a way as any other', () => {
    for (const type of ['passage', 'glassdoor', 'garage'] as const)
      expect(told(divided((_, inner) => inner.openings.push({ ...door('d', 4), type })))).toEqual([])
  })

  test('a balcony, a shed by itself, a shaft, and a house of one room', () => {
    const house = divided((house, inner) => {
      inner.openings.push(door('d', 4))
      const [ground] = house.floors
      const box4 = box(14, 0, 16, 2)
      ground!.walls.push(...box4.map((from, i) => wall(`shed-${i}`, from, box4[(i + 1) % 4]!, { exterior: true })))
      ground!.rooms.push(room('shed', box4), room('terrace', box(0, 8, 10, 11), { open: true }))
      upstairs(house, [room('upper-west', box(0, 0, 6, 8)), room('upper-east', box(6, 0, 10, 8))])
      house.floors[1]!.rooms.push(room('balcony', box(10, 0, 12, 8), { open: true }))
      house.objects.push(thing('flight', 'stairs', [3, 5], { size: [0.95, 3.2, 2.75] }))
    })
    // Upstairs the rooms are one: no wall is between them.
    expect(told(house)).toEqual([])
    expect(told(small((_, { walls }) => walls.forEach((one) => (one.openings = []))))).toEqual([])
    const shaft = divided((house, inner) => {
      inner.openings.push(door('d', 4))
      house.floors[0]!.walls.push(wall('s-1', [0, 1], [1, 1]), wall('s-2', [1, 1], [1, 0]))
      house.floors[0]!.rooms = [
        room('west', [[1, 0], [6, 0], [6, 8], [0, 8], [0, 1], [1, 1]]), // prettier-ignore
        room('shaft', box(0, 0, 1, 1)),
        room('east', box(6, 0, 10, 8)),
      ]
    })
    expect(told(shaft)).toEqual([])
  })

  test('an attic, also with a hatch or a ladder of its own', () => {
    const over = (id: string, ...objects: HouseObject[]) =>
      told(
        divided((house, inner) => {
          inner.openings.push(door('d', 4))
          upstairs(house, [room(id, box(0, 0, 10, 8))], { name: 'Top' })
          house.objects.push(...objects)
        }),
      )
    expect(over('studio')).toHaveLength(1)
    expect(over('attic')).toEqual([])
    const tower = divided((house, inner) => {
      inner.openings.push(door('d', 4))
      upstairs(house, [room('tower', box(0, 0, 3, 3))])
      house.floors[1]!.walls = box(0, 0, 3, 3).map((from, i, all) => wall(`t-${i}`, from, all[(i + 1) % 4]!))
    })
    expect(told(tower)).toEqual([])
    const parts: HouseObject['parts'] = [{ shape: 'box', size: [0.5, 0.1, 2.7], surface: 'wood' }]
    expect(over('studio', thing('way-up', 'custom', [2, 4], { parts, name: 'Leiter' }))).toEqual([])
    expect(over('studio', thing('lamp-2', 'floorlamp', [2, 4], { name: 'Ladder lamp' }))).toHaveLength(1)
  })

  test('a gallery over the hall, and a room under the roof without a low wall', () => {
    const gallery = divided((house, inner) => {
      inner.openings.push(door('d', 4))
      upstairs(house, [room('gallery', box(0, 0, 5, 8))])
      house.objects.push(thing('flight', 'stairs', [3, 5], { size: [0.95, 3.2, 2.75] }))
    })
    expect(told(gallery)).toEqual([])
    const tent = divided((house, inner) => {
      inner.openings.push(door('d', 4))
      upstairs(house, [room('studio', box(0, 0, 10, 8))])
      house.floors[1]!.walls = house.floors[1]!.walls.filter(({ id }) => !/south|north/.test(id))
      house.roofs[0]!.eaves = 2.9
      house.objects.push(thing('flight', 'stairs', [3, 4], { size: [0.95, 3.2, 2.75] }))
    })
    expect(told(tent)).toEqual([])
  })

  test('a bare shell, and one with rooms that nobody has divided or furnished yet', () => {
    const shell = divided((house) => {
      house.objects = []
      upstairs(house, [room('top', box(0, 0, 10, 8))])
    })
    expect(told(shell)).toEqual([])
    shell.floors.forEach((floor) => (floor.rooms = []))
    expect(told(shell)).toEqual([])
  })

  test('a flat, whose way in is a stairwell; a round wall', () => {
    const flat = divided((house, inner) => {
      inner.openings.push(door('d', 4))
      house.floors[0]!.walls[0]!.openings = []
      house.building = { storey: 2, storeys: 4 }
      house.roofs = []
    })
    expect(told(flat)).toEqual([])
    const points = Array.from({ length: 72 }, (_, i): P2 => {
      const angle = (i / 72) * 2 * Math.PI
      return [5 + 4 * Math.cos(angle), 4 + 4 * Math.sin(angle)]
    })
    const tower = small((_, floor) => {
      floor.walls = points.map((from, i) => wall(`w-${i}`, from, points[(i + 1) % 72]!, { exterior: true }))
      floor.rooms = [room('round', points)]
    })
    expect(told(tower)).toEqual([])
  })
})

test('after a change it is only what got worse', () => {
  const house = divided()
  const warnings = (ops: object[], from = house) =>
    applyOps(from, ops).wrong.flatMap(({ kind, message }) => (KINDS.includes(kind) ? [message] : []))
  // One doesn't get into the room to the east, and that is no news.
  expect(warnings([{ op: 'set', id: 'east', item: { walls: '#eeeeee' } }])).toEqual([])
  expect(warnings([{ op: 'set', id: 'lamp', item: { position: [8, 6] } }])).toEqual([])
  expect(warnings([{ op: 'remove', id: 'front-door' }])).toEqual([expect.stringContaining('into the house')])
  const whole = testHouse('en')
  expect(warnings([{ op: 'remove', id: 'study-door' }], whole)).toEqual([expect.stringContaining('into study:')])
  const steep = { op: 'set', id: 'stairs', item: { size: [0.95, 1.2, 2.85] } }
  const result = applyOps(whole, [steep])
  expect(result.warnings.join()).toContain('treads of 8 cm')
  // They live with it: another color is no reason to hear it again.
  expect(warnings([{ op: 'set', id: 'stairs', item: { surface: 'white' } }], result.house)).toEqual([])
})

test('stairs between two storeys upstairs do not hide that none lead up to them', () => {
  const house = divided((house, inner) => {
    inner.openings.push(door('d', 4))
    upstairs(house, [room('first', box(0, 0, 10, 8))])
    const [, first] = house.floors
    const walls = first!.walls.map((one) => ({ ...one, id: `top-${one.id}` }))
    house.floors.push({
      ...first!,
      id: 'second',
      name: 'Second',
      walls,
      rooms: [room('second-room', box(0, 0, 10, 8))],
    })
    house.objects.push(thing('flight', 'stairs', [3, 5], { floor: 'upper', size: [0.95, 3.2, 2.75] }))
  })
  expect(told(house)).toEqual(['no stairs lead to "upper": add stairs on "ground", up to "upper"'])
})

test('also a new name, the first thing in a shell and a second gap make something new', () => {
  const news = (before: House, ops: object[]) =>
    applyOps(before, ops).wrong.flatMap(({ kind, message }) => (kind === 'plan' ? [message] : []))
  const top = (house: House, inner: Wall) => {
    inner.openings.push(door('d', 4))
    upstairs(house, [room('studio', box(0, 0, 10, 8), { name: 'Attic' })])
  }
  expect(news(divided(top), [{ op: 'set', id: 'studio', item: { name: 'Bedroom' } }])).toHaveLength(1)
  const shell = divided((house) => (house.objects = []))
  const begun = { ...shell, objects: [thing('sofa', 'sofa', [2, 4])] }
  expect(faultsAfter(shell, begun, ['sofa']).map(({ message }) => message)).toEqual([expect.stringContaining('into east')]) // prettier-ignore

  const north = (id: string, from: number, to: number) => wall(id, [from, 8], [to, 8], { exterior: true })
  const gap = small((_, floor) => {
    floor.walls = floor.walls.filter(({ id }) => id !== 'g-north')
    floor.walls.push(north('n-1', 0, 2), north('n-2', 3.2, 7), north('n-3', 7, 8.2), north('n-4', 8.2, 10))
  })
  expect(news(gap, [{ op: 'remove', id: 'n-3' }])).toEqual([expect.stringContaining('no wall on the north')])
  expect(news(gap, [{ op: 'set', id: 'n-3', item: { surface: 'brick' } }])).toEqual([])
})

describe('what one does not get to any more', () => {
  /** A bedroom of 3 by 4 metres with its door at the west end of the south. */
  const bedroom = (...objects: HouseObject[]): House =>
    small((house, floor) => {
      house.objects = objects
      floor.walls.push(wall('b-north', [0, 4], [3, 4]), wall('b-east', [3, 4], [3, 0]))
      floor.walls[0]!.openings = [door('front-door', 0.7)]
      floor.rooms = [room('bedroom', box(0, 0, 3, 4))]
    })
  const bed = thing('bed', 'bed', [1.9, 2.9], { size: [1.6, 2, 0.5] })
  const shelf = (id: string, position: P2, more: Partial<HouseObject> = {}) =>
    thing(id, 'shelf', position, { size: [2.4, 0.4, 2], rotation: 180, ...more })
  const lines = (before: House, now: House) => {
    const ids = now.objects.map(({ id }) => id)
    return blockedWays(before, now, ids).map(({ message }) => message)
  }

  test('names what is in the way, once for a room', () => {
    const before = bedroom(bed, shelf('rack', [1.6, 3.7]))
    expect(lines(before, bedroom(bed, shelf('rack', [1.6, 1.6])))).toEqual([
      "rack is in the way in bedroom: one can't get to bed any more, leave 60 cm to walk past it",
    ])
    // It was so before.
    const shut = bedroom(bed, shelf('rack', [1.6, 1.6]))
    expect(lines(shut, bedroom({ ...bed, surface: 'red' }, shelf('rack', [1.6, 1.6])))).toEqual([])
    expect(lines(shut, bedroom(bed))).toEqual([])
    // What took no room is in nobody's way; once it takes room again it is, as if it had come there.
    const aside = bedroom(bed, shelf('rack', [1.6, 1.6], { solid: false }))
    expect(lines(before, aside)).toEqual([])
    expect(lines(aside, shut)).toEqual([
      "rack is in the way in bedroom: one can't get to bed any more, leave 60 cm to walk past it",
    ])
    // Several at once: nobody knows which.
    const two = [shelf('a', [1.6, 1.6]), shelf('b', [1.6, 1.1])]
    expect(lines(bedroom(bed), bedroom(bed, ...two))).toEqual([expect.stringMatching(/^in bedroom one can't get to bed/)]) // prettier-ignore
  })

  test('from one door to the other', () => {
    const hall = (...objects: HouseObject[]) =>
      divided((house, inner) => {
        inner.openings.push(door('inner-door', 7))
        house.objects = objects
      })
    const across = shelf('rack', [2.95, 4], { size: [5.8, 0.4, 2] })
    expect(lines(hall(), hall(across))).toEqual([
      expect.stringMatching(/^rack is in the way in west: one can't get from front-door to inner-door any more/),
    ])
  })

  test('nothing of what one steps over, walks under, or pulls aside', () => {
    const parts = (...boxes: [size: [number, number, number], at: [number, number, number]][]) =>
      boxes.map(([size, at]) => ({ shape: 'box' as const, size, at, surface: 'wood' }))
    const quiet: HouseObject[] = [
      thing('rug', 'rug', [1.5, 1.5], { size: [2.6, 2, 0.02] }),
      thing('light', 'pendant', [1.5, 1.4], { size: [1.6, 0.8, 0.4] }),
      thing('step', 'custom', [1.5, 1.5], {
        parts: parts([
          [2.7, 1, 0.18],
          [0, 0, 0],
        ]),
      }),
      thing('beams', 'custom', [1.5, 2], { parts: parts([[2.6, 0.2, 0.2], [0, 0, 2.2]], [[0.1, 0.1, 2.4], [1.3, 0, 0]]) }), // prettier-ignore
      thing('chair', 'chair', [1.1, 1.5]),
    ]
    for (const one of quiet) expect([one.id, lines(bedroom(bed), bedroom(bed, one))]).toEqual([one.id, []])
  })

  test('a door that is blocked is told once; what became small is not out of reach', () => {
    const before = bedroom(bed)
    // The whole width of the room, right before the door: that it blocks the door is told elsewhere.
    const close = shelf('rack', [1.5, 0.45], { size: [2.6, 0.4, 2] })
    const all = checkHouse(bedroom(bed, close)).filter(({ kind }) => kind === 'door')
    expect([all.length, lines(before, bedroom(bed, close))]).toEqual([1, []])
    // Two that leave the door too little together, and each by itself enough.
    const narrow = (...objects: HouseObject[]) => {
      const house = bedroom(bed, ...objects)
      house.floors[0]!.walls[0]!.openings[0]!.width = 0.8
      return house
    }
    const pair = [shelf('a', [0.33, 0.62], { size: [0.3, 0.9, 2] }), shelf('b', [1.86, 0.62], { size: [1.9, 0.9, 2] })]
    expect(checkHouse(narrow(...pair)).filter(({ kind }) => kind === 'door')).toEqual([])
    expect(lines(narrow(), narrow(...pair))).toEqual([expect.stringContaining("can't get to bed any more")])

    const rack = (width: number) => bedroom(thing('rack', 'shelf', [2, 3], { size: [width, 0.65, 2] }))
    expect(lines(rack(0.8), rack(0.5))).toEqual([])
  })

  /** Upstairs ten metres long and three deep, over a hall that goes up through both storeys. */
  const gallery = (flight: P2, ...objects: HouseObject[]) =>
    divided((house, inner) => {
      inner.openings.push(door('d', 4))
      upstairs(house, [room('gallery', box(0, 5, 10, 8))])
      house.floors[1]!.walls.find(({ id }) => id === 'u-g-west')!.openings = [door('west-door', 1.2)]
      house.floors[1]!.walls.find(({ id }) => id === 'u-g-east')!.openings = [door('east-door', 6.5)]
      const stairs = { rotation: 90, size: [0.95, 3.2, 2.75] as [number, number, number] }
      house.objects = [thing('flight', 'stairs', flight, stairs), ...objects]
    })

  test('nobody comes over the railing of a gallery', () => {
    const desk = thing('desk', 'desk', [8, 7.3], { floor: 'upper' })
    const across = shelf('rack', [5, 6.4], { floor: 'upper', rotation: 90, size: [2.6, 0.4, 2] })
    const shut = (...objects: HouseObject[]) => {
      const house = gallery([3, 2], desk, ...objects)
      house.floors[1]!.walls.find(({ id }) => id === 'u-g-east')!.openings = []
      return house
    }
    expect(lines(shut(), shut(across))).toEqual([expect.stringMatching(/^rack is in the way in gallery.* to desk any more/)]) // prettier-ignore
  })

  test('stairs that are moved cut off what is over them', () => {
    const wide = { size: [2.9, 3.2, 2.75] as [number, number, number] }
    const at = (y: number) => {
      const house = gallery([5, y])
      Object.assign(house.objects[0]!, wide)
      return house
    }
    expect(lines(at(2), at(6.5))).toEqual([expect.stringMatching(/^flight is in the way in gallery: one can't get from/)]) // prettier-ignore
  })

  test('a table with chairs all around it', () => {
    const table = thing('table', 'table', [1.5, 2.2], { size: [1.2, 0.8, 0.75] })
    const chairs = [[1.2, 1.7], [1.8, 1.7], [1.2, 2.7], [1.8, 2.7], [0.75, 2.2], [2.25, 2.2]] // prettier-ignore
    const seats = chairs.map((at, i) => thing(`chair-${i}`, 'chair', at as P2))
    expect(lines(bedroom(table), bedroom(table, ...seats))).toEqual([])
  })

  test('what is open to the next room is reached from there', () => {
    const open = (...objects: HouseObject[]) =>
      divided((house) => {
        house.floors[0]!.walls.pop()
        house.objects = [thing('desk', 'desk', [5, 6.5], { rotation: 90 }), ...objects]
      })
    // Across the whole room to the west, between its door and the desk.
    expect(lines(open(), open(shelf('rack', [2.95, 4], { size: [5.8, 0.4, 2] })))).toEqual([])
  })
})
