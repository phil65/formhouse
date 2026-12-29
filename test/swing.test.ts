import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { leafOf } from '../src/build/openings'
import { buildStructure } from '../src/build/structure'
import { MaterialLibrary } from '../src/build/materials'
import { blankHouse } from '../src/house/blank'
import { applyOps } from '../src/house/edit'
import { corners } from '../src/house/motion'
import { placementFaults, placementWarnings } from '../src/house/place'
import type { House, HouseObject, Opening, Wall } from '../src/house/schema'
import { leafOfDoor, openAt, opensTo } from '../src/house/swing'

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
