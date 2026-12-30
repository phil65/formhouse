import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { leafOf } from '../src/build/moving'
import { buildObject } from '../src/build/objects'
import { placeObject } from '../src/build/placing'
import { buildStructure } from '../src/build/structure'
import { MaterialLibrary } from '../src/build/materials'
import { blankHouse } from '../src/house/blank'
import { applyOps } from '../src/house/edit'
import { corners } from '../src/house/motion'
import { planSheet } from '../src/house/floorplan'
import { placementFaults, placementWarnings } from '../src/house/place'
import type { House, HouseObject, Joint, Opening, P2, P3, Part, Wall } from '../src/house/schema'
import { leafOfDoor, leavesOfThing, openAt } from '../src/house/leaf'
import { leavesDoors, leavesFurniture, opensTo } from '../src/house/swing'
import { designProblems } from '../src/house/workshop'

/** Two rooms side by side, 4 m wide each, with a door in the wall between them that opens to the east. */
function twoRooms(more: Partial<Opening> = {}, wallOf: 'mid' | 'south' = 'mid'): House {
  const house = blankHouse('Test', { floor: 'Ground floor', room: 'Room' })
  const floor = house.floors[0]!
  const wall = (id: string, from: Wall['from'], to: Wall['to'], exterior = true): Wall => ({
    id,
    from,
    to,
    thickness: exterior ? 0.3 : 0.12,
    exterior,
    openings: [],
  })
  floor.walls = [
    wall('south', [0, 0], [8, 0]),
    wall('east', [8, 0], [8, 4]),
    wall('north', [8, 4], [0, 4]),
    wall('west', [0, 4], [0, 0]),
    wall('mid', [4, 0], [4, 4], false),
  ]
  const room = floor.rooms[0]!
  floor.rooms = [
    { ...room, id: 'hall', name: 'Hall', outline: [[0, 0], [4, 0], [4, 4], [0, 4]] }, // prettier-ignore
    { ...room, id: 'bedroom', name: 'Bedroom', outline: [[4, 0], [8, 0], [8, 4], [4, 4]] }, // prettier-ignore
  ]
  const door = { id: 'door', type: 'door', at: 2, width: 0.9, height: 2.05, sill: 0, ...more } as Opening
  floor.walls.find(({ id }) => id === wallOf)!.openings = [door]
  // The hall has more doors, so that this one opens to the bedroom.
  floor.walls[3]!.openings = [{ id: 'way-in', type: 'door', at: 2, width: 0.9, height: 2.05, sill: 0 }]
  house.objects = []
  return house
}
const at = (house: House, ...objects: Partial<HouseObject>[]): House => ({
  ...house,
  objects: objects.map((one, i) => ({
    id: `thing-${i}`,
    type: 'box',
    floor: house.floors[0]!.id,
    rotation: 0,
    position: [0, 0],
    ...one,
  })) as HouseObject[],
})
const opens = (house: House, ids = house.objects.map(({ id }) => id)) =>
  placementFaults(house, ids)
    .filter(({ kind }) => kind === 'opens')
    .map(({ message }) => message)
const degrees = (house: House) => (opensTo(house, 'door')!.share * 1.5 * 180) / Math.PI

describe('the door of a room', () => {
  test('opens wide where nothing is in its way, and until it meets what is', () => {
    expect(opensTo(twoRooms(), 'door')).toEqual({ share: 1 })
    // Its hinge is at the north end: y = 2.42, x = 4.06, and its leaf 0.84 long.
    const house = at(twoRooms(), { id: 'wardrobe', type: 'wardrobe', position: [4.8, 2.35], size: [0.6, 1.2, 2] })
    const { share, meets } = opensTo(house, 'door')!
    expect(meets).toEqual({ kind: 'thing', id: 'wardrobe' })
    expect(share).toBeGreaterThan(0.2)
    expect(degrees(house)).toBeLessThan(50)
  })

  test('a warning says what it meets, and what is said to help does', () => {
    const house = at(twoRooms(), { id: 'wardrobe', type: 'wardrobe', position: [5.09, 1.75], size: [0.9, 0.5, 2] })
    const [message, ...others] = opens(house)
    expect(others).toEqual([])
    expect(message).toMatch(
      /^door door opens \d+° only, then meets wardrobe: move that [\d.]+ m to the \w+, or set its /,
    )
    // Both for the door and for the thing, and once for both.
    expect(opens(house, ['door'])).toEqual([message!])
    expect(opens(house, ['wardrobe', 'door'])).toEqual([message!])
    expect(opens(house, ['hall'])).toEqual([])

    const [, far, side] = /move that ([\d.]+) m to the (\w+)/.exec(message!)!
    const [dx, dy] = { north: [0, 1], south: [0, -1], east: [1, 0], west: [-1, 0] }[side!]!
    const moved = structuredClone(house)
    moved.objects[0]!.position = [5.09 + dx! * Number(far), 1.75 + dy! * Number(far)]
    expect(placementWarnings(moved, ['wardrobe', 'door'])).toEqual([])
    const [, hinge] = /set its hinge to "(\w+)"/.exec(message!)!
    const { house: turned } = applyOps(house, [{ op: 'set', id: 'door', item: { hinge } }])
    expect(opens(turned)).toEqual([])
  })

  test('nothing is said where one still gets past the door, nor of rugs, cats and what is far away', () => {
    const near = at(twoRooms(), { id: 'wardrobe', type: 'wardrobe', position: [4.6, 3], size: [1, 0.6, 2] })
    expect(degrees(near)).toBeGreaterThan(50)
    expect(degrees(near)).toBeLessThan(86)
    expect(opens(near)).toEqual([])
    const lying = [
      { type: 'rug', position: [4.9, 2], size: [1.2, 1.8, 0.02] },
      { type: 'cat', position: [4.5, 2.2] },
      { type: 'wardrobe', position: [7, 2], size: [1, 0.6, 2] },
    ] as Partial<HouseObject>[]
    for (const thing of lying) expect(opensTo(at(twoRooms(), thing), 'door')).toEqual({ share: 1 })
  })

  test('nothing is said twice: not where the thing stands before the door already', () => {
    const house = at(twoRooms(), { id: 'wardrobe', type: 'wardrobe', position: [4.4, 2], size: [0.6, 1, 2] })
    expect(degrees(house)).toBeLessThan(50)
    expect(placementFaults(house, ['door', 'wardrobe']).map(({ kind }) => kind)).toEqual(['door'])
  })

  test('of glass swings on the plan, too, unless its panes slide', () => {
    const leaves = (panes: number) => {
      const house = twoRooms({ type: 'glassdoor', panes }, 'south')
      house.floors[0]!.walls[3]!.openings = []
      const [, , from, to] = planSheet(house, house.floors[0]!, 'x')!.svg.match(/M([\d.]+) ([\d.]+)L[\d.]+ ([\d.]+)" [^>]*width="0.5"/) ?? [] // prettier-ignore
      // Into the house, which is further up on the sheet.
      return from === undefined ? 'none' : Number(to) < Number(from) ? 'in' : 'out'
    }
    expect([leaves(1), leaves(2)]).toEqual(['in', 'none'])
  })

  test('meets a wall that runs into its room', () => {
    const house = twoRooms({ width: 1.2 })
    house.floors[0]!.walls.push({
      ...house.floors[0]!.walls[4]!,
      id: 'short',
      from: [4.5, 2],
      to: [4.5, 4],
      openings: [],
    })
    expect(opensTo(house, 'door')?.meets).toEqual({ kind: 'wall', id: 'short' })
    expect(opens(house, ['door'])[0]).toContain('then meets the wall short')
    // Also when it is the wall that is new.
    const { id, from, to, thickness } = house.floors[0]!.walls.pop()!
    const wall = { id, from, to, thickness, exterior: false }
    const { warnings } = applyOps(house, [{ op: 'add', to: house.floors[0]!.id, item: wall }])
    expect(warnings.join()).toContain('then meets the wall short')
  })

  test('what slides, lifts or has no leaf is not asked for', () => {
    for (const more of [
      { type: 'glassdoor', width: 1.8 },
      { type: 'garage', width: 2.4 },
      { type: 'passage' },
      { type: 'window', sill: 0.9, height: 1.2 },
    ] as Partial<Opening>[])
      expect(opensTo(twoRooms(more, 'south'), 'door')).toBeUndefined()
  })

  test('opens into the room beside a balcony or beside nothing, and the plan draws it so', () => {
    const side = (change: (floor: House['floors'][number]) => void, isTurned: boolean) => {
      const house = twoRooms()
      const floor = house.floors[0]!
      const wall = floor.walls.find(({ id }) => id === 'mid')!
      if (isTurned) [wall.from, wall.to] = [wall.to, wall.from]
      change(floor)
      const [x] = openAt(leafOfDoor(house, floor, wall, wall.openings[0]!)!, 1)[0]!.middle
      // The leaf is the only line with two points that is drawn that thick.
      const leaves = [
        ...planSheet(house, floor, 'x')!.svg.matchAll(/M([\d.]+) [\d.]+L([\d.]+) [\d.]+" [^>]*width="0.5"/g),
      ]
      const ways = leaves.map(([, from, to]) => Number(to) - Number(from)).filter((way) => Math.abs(way) > 1)
      // That of the other door goes into the hall, to the east.
      const drawn = ways.at(-1)! > 0 ? 'east' : 'west'
      expect({ isTurned, drawn }).toEqual({ isTurned, drawn: x > 4 ? 'east' : 'west' })
      return drawn
    }
    for (const isTurned of [false, true]) {
      // Out of the hall with its two doors.
      expect(side(() => {}, isTurned)).toBe('east')
      expect(side(({ rooms }) => (rooms[1]!.open = true), isTurned)).toBe('west')
      expect(side(({ rooms }) => rooms.pop(), isTurned)).toBe('west')
      expect(side(({ rooms }) => (rooms[0]!.open = true), isTurned)).toBe('east')
      expect(side(({ rooms }) => rooms.shift(), isTurned)).toBe('east')
      // As many on both sides, or no room at all: to the right of the wall.
      expect(side(({ walls }) => (walls[3]!.openings = []), isTurned)).toBe(isTurned ? 'west' : 'east')
      expect(side(({ rooms }) => rooms.splice(0), isTurned)).toBe(isTurned ? 'west' : 'east')
    }
  })

  for (const [what, more, wallOf] of [
    ['between rooms', {}, 'mid'],
    ['between rooms, hinged on the right', { hinge: 'right' }, 'mid'],
    ['outer', {}, 'south'],
    ['outer, hinged on the right', { hinge: 'right' }, 'south'],
    ['of glass', { type: 'glassdoor', panes: 1 }, 'south'],
  ] as [string, Partial<Opening>, 'mid' | 'south'][])
    for (const turned of [false, true])
      test(`is asked for where the picture has it: ${what}${turned ? ', other way' : ''}`, () => {
        const house = twoRooms(more, wallOf)
        const [floor] = house.floors as [House['floors'][number]]
        const wall = floor.walls.find(({ id }) => id === wallOf)!
        if (turned) [wall.from, wall.to] = [wall.to, wall.from]
        const leaf = leafOf(buildStructure(house, 'outside', new MaterialLibrary(house)), 'door')!
        const swing = leafOfDoor(house, floor, wall, wall.openings[0]!)!
        for (const share of [0, 0.5, 1]) {
          leaf.open(share)
          leaf.object.updateWorldMatrix(true, true)
          const seen = new THREE.Box3().setFromObject(leaf.object)
          const asked = new THREE.Box3().setFromPoints(
            openAt(swing, share)
              .flatMap(corners)
              .map(([x, y, z]) => new THREE.Vector3(x, z, -y)),
          )
          // The handles stand out of it, and an outer one is thicker.
          for (const end of ['min', 'max'] as const)
            for (const axis of ['x', 'y', 'z'] as const)
              expect(Math.abs(seen[end][axis] - asked[end][axis])).toBeLessThan(0.09)
        }
        expect(leaf.reach(house)).toBe(1)
      })
})

/** One metre wide, 0.6 deep and 2 high, with a body, two doors of 0.5 m and a drawer. */
const WARDROBE: Part[] = [
  { shape: 'box', size: [1, 0.56, 1.98], at: [0, 0.02, 0], surface: 'wood' },
  ...(['left', 'right'] as const).map((name, i): Part => {
    const side = i ? 1 : -1
    const joint = { name: `${name} door`, at: [side * 0.5, -0.3, 0] as P3, turn: side * 100 }
    return { shape: 'box', size: [0.5, 0.04, 1.6], at: [side * 0.25, -0.28, 0.38], surface: 'wood', joint }
  }),
  {
    shape: 'box',
    size: [0.9, 0.04, 0.3],
    at: [0, -0.28, 0.05],
    surface: 'wood',
    joint: { name: 'drawer', by: [0, -0.4, 0] },
  },
]

describe('doors of furniture', () => {
  const wardrobe = (more: Partial<HouseObject> = {}): Partial<HouseObject> => ({
    id: 'wardrobe',
    type: 'custom',
    parts: WARDROBE,
    // Its back to the north wall, its front at y 3.
    position: [2, 3.3],
    ...more,
  })
  /** Lies along x, its near side so far before the wardrobe. */
  const bed = (gap: number): Partial<HouseObject> => ({
    id: 'bed',
    type: 'bed',
    size: [1.8, 2.1, 0.9],
    position: [2, 3 - gap - 0.9],
    rotation: 90,
  })
  const room = twoRooms()

  test('a bed 40 cm before a wardrobe is in the way, one at a metre is not', () => {
    const near = at(room, wardrobe(), bed(0.4))
    const [text, ...more] = opens(near)
    expect(more).toEqual([])
    expect(text).toMatch(/wardrobe.*doesn't open far enough: left door \d\d°, right door \d\d° only, then .*bed/)
    expect(opens(at(room, wardrobe(), bed(1)))).toEqual([])
    // Whichever of the two was moved, and nothing about others.
    expect([opens(near, ['wardrobe']), opens(near, ['bed']), opens(near, ['door'])]).toEqual([[text!], [text!], []])
  })

  test('what is said to help does', () => {
    const near = at(room, wardrobe(), bed(0.4))
    const [, by, side] = /move that ([\d.]+) m to the (\w+)/.exec(opens(near)[0]!)!
    const [dx, dy] = { north: [0, 1], south: [0, -1], west: [-1, 0], east: [1, 0] }[side!]!
    const [x, y] = near.objects[1]!.position
    const there: Partial<HouseObject> = { ...near.objects[1], position: [x + dx! * Number(by), y + dy! * Number(by)] }
    expect(opens(at(room, wardrobe(), there))).toEqual([])
  })

  test('nor does it put the thing before another door', () => {
    for (const x of [1.5, 1.6, 1.7, 1.8, 1.9, 2.1, 2.3]) {
      const stand: Partial<HouseObject> = { id: 'stand', type: 'box', size: [0.3, 0.3, 0.5], position: [x, 2.75] }
      const [text = ''] = opens(at(room, wardrobe(), stand))
      const [, by, side] = /move that ([\d.]+) m to the (\w+)/.exec(text)!
      const [dx, dy] = { north: [0, 1], south: [0, -1], west: [-1, 0], east: [1, 0] }[side!]!
      const there = [x + dx! * Number(by), 2.75 + dy! * Number(by)] as P2
      expect(opens(at(room, wardrobe(), { ...stand, position: there }))).toEqual([])
    }
  })

  test('how far one opens, by its name', () => {
    const near = at(room, wardrobe(), bed(0.2))
    expect(opensTo(near, 'wardrobe', 'drawer')).toMatchObject({ meets: { kind: 'thing', id: 'bed' } })
    expect(opensTo(near, 'wardrobe', 'drawer')!.share * 0.4).toBeCloseTo(0.2, 1)
    expect(opensTo(near, 'wardrobe')).toEqual(opensTo(near, 'wardrobe', 'left door'))
    expect(opensTo(near, 'wardrobe', 'attic')).toBeUndefined()
    expect(opensTo(near, 'bed')).toBeUndefined()
    expect(opensTo(at(room, wardrobe()), 'wardrobe', 'left door')).toEqual({ share: 1 })
  })

  test('is asked for where the picture has it, also stretched and turned', () => {
    const items = [
      wardrobe(),
      wardrobe({ size: [1.4, 0.4, 1.2], rotation: 30, position: [1.5, 2] }),
      wardrobe({ rotation: 270, position: [0.6, 2], lift: 0.3 }),
    ]
    for (const item of items) {
      const house = at(room, item)
      const object = house.objects[0]!
      const root = buildObject(object, new MaterialLibrary(house), house.scene)
      placeObject(house, object, root)
      for (const leaf of leavesOfThing(house, object)) {
        const shown = leafOf(root, 'wardrobe', leaf.name)!
        for (const share of [0, 0.5, 1]) {
          shown.open(share)
          root.updateWorldMatrix(true, true)
          const got = new THREE.Box3().setFromObject(shown.object, true)
          const wanted = new THREE.Box3().setFromPoints(
            openAt(leaf, share).flatMap(corners).map(([x, y, z]) => new THREE.Vector3(x, z, -y)), // prettier-ignore
          )
          expect(got.min.distanceTo(wanted.min) + got.max.distanceTo(wanted.max)).toBeLessThan(0.001)
        }
      }
    }
  })

  test('chairs are pulled away, and what stands on a chest is taken off', () => {
    expect(opens(at(room, wardrobe(), { type: 'chair', position: [2, 2.6] }))).toEqual([])
    // One from a file whose parts are filled in already.
    const block: Part = { shape: 'box', size: [0.5, 0.5, 0.9] }
    const filled = { type: 'custom', position: [2, 2.6] as P2, parts: [block] }
    expect(opens(at(room, wardrobe(), { ...filled, name: 'Chair' }))).toEqual([])
    expect(opens(at(room, wardrobe(), { ...filled, name: 'Chest' }))).toHaveLength(1)
    const parts: Part[] = [
      { shape: 'box', size: [1, 0.5, 0.45], surface: 'wood' },
      {
        shape: 'box',
        size: [1, 0.5, 0.05],
        at: [0, 0, 0.45],
        surface: 'wood',
        joint: { name: 'lid', at: [0, 0.25, 0.5], axis: 'x', turn: -80 },
      },
    ]
    const chest = { id: 'chest', type: 'custom', parts, position: [2, 3] as P2 }
    expect(opens(at(room, chest, { type: 'plant', size: [0.2, 0.2, 0.3], position: [2, 3], lift: 0.5 }))).toEqual([])
    const [text] = opens(at(room, chest, { type: 'wallshelf', position: [2, 3.1], lift: 0.6 }))
    expect(text).toContain('lid')
  })

  describe('what stands on something is as high as that', () => {
    const block = (id: string, high: number, more: Partial<HouseObject>): Partial<HouseObject> => ({
      id,
      size: [0.4, 0.4, high],
      ...more,
    })
    /** Of a wardrobe only its drawer (up to 0.35 m) or only its doors (from 0.38 m on). */
    const low = wardrobe({ parts: WARDROBE.filter(({ joint }) => !joint || joint.name === 'drawer') })
    const high = wardrobe({ parts: WARDROBE.filter(({ joint }) => joint?.name !== 'drawer') })
    /** A stool of 0.3 m, a tray on it and a box of 0.2 m on that: from 0.4 to 0.6 m. */
    const pile = (position: P2) => [
      block('stool', 0.3, { position }),
      block('tray', 0.1, { position, stands: 'stool' }),
      block('box', 0.2, { position, stands: 'tray' }),
    ]
    const placed = (thing: Partial<HouseObject>) => {
      const house = at(room, thing, ...pile([2, 2.7]))
      const box = house.objects.pop()!
      return { house, box }
    }

    test('for whoever looks for a place', () => {
      const isFine = (thing: Partial<HouseObject>, change: Partial<HouseObject> = {}) => {
        const { house, box } = placed(thing)
        return leavesFurniture(house, house.objects)({ ...box, ...change })
      }
      expect([isFine(low), isFine(high)]).toEqual([true, false])
      // Without a word of what it stands on it is on the floor, and `lift` says the same as `stands`.
      const lying = { stands: undefined }
      expect([isFine(low, lying), isFine(high, lying)]).toEqual([false, true])
      expect([isFine(low, { ...lying, lift: 0.4 }), isFine(high, { ...lying, lift: 0.4 })]).toEqual([true, false])
    })

    test('and on a lid, also with a tray between, it is taken off before', () => {
      const parts: Part[] = [
        { shape: 'box', size: [1, 0.5, 0.45] },
        { shape: 'box', size: [1, 0.5, 0.05], at: [0, 0, 0.45], joint: { name: 'lid', at: [0, 0.25, 0.5], axis: 'x', turn: -80 } }, // prettier-ignore
      ]
      const chest = { id: 'chest', type: 'custom', parts, position: [2, 3] as P2 }
      const [, tray, box] = pile([2, 3])
      const house = at(room, chest, { ...tray, stands: 'chest' }, box!)
      const isFine = leavesFurniture(house, house.objects.slice(0, 2))
      expect(isFine(house.objects[2]!)).toBe(true)
      expect(isFine({ ...house.objects[2]!, stands: undefined, lift: 0.7 })).toBe(false)
      expect(opensTo(house, 'chest')).toEqual({ share: 1 })
    })

    test('before the door of a room', () => {
      const short = twoRooms({ height: 0.35 })
      const house = at(short, ...pile([4.5, 2]))
      const box = house.objects.pop()!
      const isFine = leavesDoors(house, house.floors[0]!)
      expect(isFine(box)).toBe(true)
      expect(isFine({ ...box, stands: undefined })).toBe(false)
      expect(isFine({ ...box, stands: 'stool' })).toBe(true)
      expect(isFine({ ...box, stands: undefined, lift: 0.3 })).toBe(true)
    })

    test('where a warning says how far to move it', () => {
      const stool = block('stool', 0.3, { position: [2, 2.7], size: [1, 0.4, 0.3] })
      const box = block('box', 0.2, { position: [2.1, 2.7], stands: 'stool' })
      const [text = '', ...more] = opens(at(room, high, stool, box))
      expect(more).toEqual([])
      const [, by, side] = /then .*box.* is in the way: move that ([\d.]+) m to the (\w+)/.exec(text)!
      const [dx, dy] = { north: [0, 1], south: [0, -1], west: [-1, 0], east: [1, 0] }[side!]!
      const there: P2 = [2.1 + dx! * Number(by), 2.7 + dy! * Number(by)]
      expect(opens(at(room, high, stool, { ...box, position: there }))).toEqual([])
    })

    test('also on a chair, which is pulled away', () => {
      const onChair = (thing: Partial<HouseObject>) =>
        opens(at(room, thing, { id: 'chair', type: 'chair', position: [2, 2.7] }, block('box', 0.2, { position: [2, 2.7], stands: 'chair' }))) // prettier-ignore
      expect(onChair(low)).toEqual([])
      expect(onChair(high)).toHaveLength(1)
    })
  })

  test('one that opens into its own piece is told the other way', () => {
    const wrong = (joint: Joint) => WARDROBE.map((part, i) => (i === 1 ? { ...part, joint } : part))
    const said = (parts: Part[]) => designProblems(parts).filter((text) => text.includes('opens into'))
    expect(said(WARDROBE)).toEqual([])
    expect(said(wrong({ name: 'left door', at: [-0.5, -0.3, 0], turn: 100 }))).toEqual([
      '"left door" opens into the piece itself: the other way is turn: -100',
    ])
    expect(said(wrong({ name: 'left door', by: [0, 0.4, 0] }))[0]).toContain('by: [0, -0.4, 0]')
    const house = at(room, wardrobe({ parts: wrong({ name: 'left door', at: [-0.5, -0.3, 0], turn: 100 }) }))
    expect(placementWarnings(house, ['wardrobe']).join()).toContain('the other way is turn: -100')
  })
})
