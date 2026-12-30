/** Rooms in one step: one more beside another, one divided, two made one. */
import { describe, expect, test } from 'bun:test'
import { buildingFaults } from '../src/house/building-check'
import { applyOps } from '../src/house/edit'
import { area, roomAt } from '../src/house/plan'
import { addRoom, type Division, joinRooms, type NewRoom, type RoomChange, splitRoom } from '../src/house/room-ops'
import { findWay } from '../src/house/route'
import type { Floor, House, P2, Room, Side, Wall } from '../src/house/schema'
import { growHouse } from '../src/scenery/house'
import { testHouse } from './house'

const home = testHouse('en')

function done(house: House, { ops, notes, id }: RoomChange) {
  const { house: after } = applyOps(house, ops)
  expect(buildingFaults(after, house).map(({ message }) => message)).toEqual([])
  return { after, notes, id, room: room(after, id) }
}
const add = (options: NewRoom, house = home) => done(house, addRoom(house, options))
const split = (id: string, options: Division, house = home) => done(house, splitRoom(house, id, options))
const join = (one: string, other: string, house = home) => done(house, joinRooms(house, one, other))
const why = (work: () => unknown): string => {
  try {
    work()
  } catch (error) {
    return (error as Error).message
  }
  return 'it works'
}
const floors = (house: House): Floor[] => house.floors
const room = (house: House, id: string): Room =>
  floors(house)
    .flatMap(({ rooms }) => rooms)
    .find((one) => one.id === id)!
const wall = (house: House, id: string): Wall | undefined =>
  floors(house)
    .flatMap(({ walls }) => walls)
    .find((one) => one.id === id)
const ids = (items: { id: string }[]) => items.map(({ id }) => id)
const box = (outline: P2[]) => {
  const [xs, ys] = [outline.map(([x]) => x), outline.map(([, y]) => y)]
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
const newWalls = (after: House, before = home) => {
  const old = new Set(ids(floors(before).flatMap(({ walls }) => walls)))
  return ids(floors(after).flatMap(({ walls }) => walls)).filter((id) => !old.has(id))
}

describe('one more room', () => {
  test('shares the wall that is there and gets three more, a door and a flat roof', () => {
    const { after, id, room, notes } = add({ beside: 'living', side: 'west', size: [4, 3], name: 'Bedroom', from: 'bedroom' }) // prettier-ignore
    expect(id).toBe('bedroom-2')
    expect(box(room.outline)).toEqual([-4, 0, 0, 3])
    expect(newWalls(after).toSorted()).toEqual(['bedroom-2-north', 'bedroom-2-south', 'bedroom-2-west'])
    expect(ids(wall(after, 'g-west')!.openings)).toContain('bedroom-2-door')
    expect(after.roofs.at(-1)).toMatchObject({ type: 'flat', rect: [-4.15, -0.15, -0.15, 3.15] })
    expect(findWay(after, 'front-door', id)).not.toHaveProperty('why')
    expect(notes).toEqual(['"bedroom-2" has no window yet'])
  })

  test('as long as that side without a second measure; windows that looked out there are gone, and told', () => {
    const { after, notes, room } = add({ beside: 'study', side: 'north', size: 3.5, id: 'sun-room', roof: false })
    expect(box(room.outline)).toEqual([7, 8, 10, 11.5])
    expect(ids(wall(after, 'g-north')!.openings)).not.toContain('study-window')
    expect(notes[0]).toContain('study-window looked out')
    expect(after.roofs).toHaveLength(home.roofs.length)
  })

  test('a window in which a new wall would end moves aside, or goes when it has no space', () => {
    const { after, notes } = add({ beside: 'living', side: 'west', size: [4, 3.5] })
    // The wall ends 4.5 m along, half of it is 0.15 m.
    const [window] = wall(after, 'g-west')!.openings
    expect(window).toMatchObject({ id: 'living-window-west', width: 1.4 })
    expect(window!.at).toBeCloseTo(3.57)
    expect(notes[0]).toContain('living-window-west moved 0.43 m aside')
    const full = structuredClone(home)
    wall(full, 'g-west')!.openings.push({ id: 'other', type: 'window', at: 2.6, width: 1, height: 1.2, sill: 0.9 })
    const tight = add({ beside: 'living', side: 'west', size: [4, 3.5] }, full)
    expect(ids(wall(tight.after, 'g-west')!.openings)).toEqual(['other', 'room-door'])
    expect(tight.notes[0]).toContain('living-window-west looked out')
  })

  test('in a corner of the house: only what is missing of its walls', () => {
    const { after } = add({ beside: 'garage', side: 'north', size: 2, id: 'shed-room', door: 'passage' })
    expect(newWalls(after).toSorted()).toEqual(['shed-room-east', 'shed-room-north', 'shed-room-west'])
    // The house itself is the rest of the wall in the west.
    expect(wall(after, 'shed-room-west')).toMatchObject({ from: [10, 9], to: [10, 8] })
    expect(wall(after, 'garage-north')!.openings.at(-1)).toMatchObject({ id: 'shed-room-door', type: 'passage' })
  })

  test('upstairs, on the roof of the garage: a roof of its own', () => {
    const { after } = add({ beside: 'craft', side: 'east', size: [3, 3], id: 'loggia' })
    expect(after.roofs.at(-1)).toMatchObject({ id: 'loggia-roof', eaves: 5.5 })
    expect(after.floors[1]!.rooms.at(-1)!.id).toBe('loggia')
    // Over nothing: it is told.
    const over = applyOps(home, addRoom(home, { beside: 'bedroom', side: 'west', size: 2 }).ops)
    expect(over.house.floors[1]!.rooms).toHaveLength(home.floors[1]!.rooms.length + 1)
    expect(addRoom(home, { beside: 'bedroom', side: 'west', size: 2 }).notes.join()).toContain('nothing is under')
  })

  test("what doesn't fit says what would", () => {
    const wide = why(() => addRoom(home, { beside: 'living', side: 'west', size: 9 }))
    expect(wide).toContain('the plot ends there')
    const [, x, y] = /size: \[([\d.]+), ([\d.]+)\] fits/.exec(wide)!
    expect(box(add({ beside: 'living', side: 'west', size: [+x!, +y!] }).room.outline)[0]).toBeCloseTo(-x!)
    expect(why(() => addRoom(home, { beside: 'kitchen', side: 'east', size: [4, 3] }))).toContain('"garage" is there already') // prettier-ignore
    expect(why(() => addRoom(home, { beside: 'living', side: 'west', at: 20 }))).toContain("isn't beside")
    expect(why(() => addRoom(home, { beside: 'living', side: 'left' as Side }))).toContain('not "left"')
    expect(why(() => addRoom(home, { beside: 'attic', side: 'west' }))).toContain('there is no room "attic"; there are "living"') // prettier-ignore
    expect(why(() => addRoom(home, { beside: 'living', side: 'west', size: [4, 0.2] }))).toContain('at least 0.8')
  })
})

describe('one room divided', () => {
  test('the part at that side is the new one, with a door where nothing stands', () => {
    const { after, id, room: bath } = split('bedroom', { side: 'west', size: 2, name: 'Bath 2', from: 'bath' })
    expect([box(bath.outline), box(room(after, 'bedroom').outline)]).toEqual([
      [0, 0, 2, 4],
      [2, 0, 5, 4],
    ])
    expect(bath).toMatchObject({ name: 'Bath 2', from: 'bath' })
    expect(ids(wall(after, `bedroom-${id}`)!.openings)).toEqual(['bath-2-door'])
    expect(wall(after, `bedroom-${id}`)!.exterior).toBeFalsy()
  })

  test('half without a size, beside a window that is in the way; with a size it says which would do', () => {
    const { room: dining } = split('living', { side: 'north', name: 'Dining' })
    expect(area(dining.outline)).toBeCloseTo(16)
    const window = home.floors[0]!.walls.find(({ id }) => id === 'g-west')!.openings.find(({ type }) => type === 'window')! // prettier-ignore
    const size = window.at
    const said = why(() => splitRoom(home, 'living', { side: 'north', size }))
    expect(said).toContain(`the new wall would end in ${window.id}`)
    const other = Number(/size ([\d.]+)/.exec(said)![1])
    expect(split('living', { side: 'north', size: other }).room.outline).toHaveLength(4)
    expect(why(() => splitRoom(home, 'living', { side: 'north', size: 7.6 }))).toContain('size must be 0.8 to 7.2 m')
  })

  test('a size that ends just in a window goes beside it, which is told; one well in it is refused', () => {
    // The window in the west is at 4 m, 1.4 m wide.
    const { notes, room: part } = split('living', { side: 'north', size: 3.4, id: 'x' })
    const [, s, , n] = box(part.outline)
    expect(n! - s!).toBeLessThan(3.4)
    expect(notes).toEqual([`size ${+(n! - s!).toFixed(2)} in the place of 3.4: the wall would have ended in living-window-west`]) // prettier-ignore
    expect(why(() => splitRoom(home, 'living', { side: 'north', size: 4 }))).toContain('would end in')
    const corner = splitRoom(home, 'living', { side: 'south-west', size: [1.7, 2] })
    expect(corner.notes.join()).toMatch(/^size \[1\.\d+, 2\] in the place of \[1\.7, 2\]/)
    expect(split('living', { side: 'north', size: 2.5, id: 'x' }).notes).toEqual([])
  })

  test('without a door, or with one of these fields', () => {
    expect(split('living', { side: 'north', size: 3, id: 'x', door: false }).after.floors[0]!.walls.at(-1)!.openings).toEqual([]) // prettier-ignore
    const { after } = split('living', { side: 'north', size: 3, id: 'x', door: { type: 'glassdoor', width: 1.6 } })
    expect(wall(after, 'living-x')!.openings[0]).toMatchObject({ id: 'x-door', type: 'glassdoor', width: 1.6 })
  })
})

describe('a corner of a room', () => {
  test('two walls that meet, the door in one of them; the rest keeps its window', () => {
    const { after, id, room: bath } = split('bedroom', { side: 'south-east', size: [2.2, 1.7], name: 'Bath 2', from: 'bath' }) // prettier-ignore
    expect(box(bath.outline)).toEqual([2.8, 0, 5, 1.7])
    const rest = room(after, 'bedroom').outline
    expect(rest).toHaveLength(6)
    expect(area(rest) + area(bath.outline)).toBeCloseTo(area(room(home, 'bedroom').outline))
    expect(newWalls(after)).toEqual([`bedroom-${id}`, `bedroom-${id}-2`])
    const doors = newWalls(after).flatMap((one) => ids(wall(after, one)!.openings))
    expect(doors).toEqual(['bath-2-door'])
    // They meet in one point, and end at the walls that are there.
    const [one, other] = newWalls(after).map((name) => wall(after, name)!)
    expect(one!.to).toEqual(other!.from)
    expect(after.floors[1]!.walls.flatMap(({ openings }) => ids(openings))).toContain('bedroom-window')
    expect(findWay(after, 'landing', id)).not.toHaveProperty('why')
  })

  test('each corner, one number for both sides, half of each without a size', () => {
    const shut = structuredClone(home)
    for (const wall of shut.floors[0]!.walls) if (wall.id !== 'g-south') wall.openings = []
    for (const side of ['north-east', 'south-east', 'south-west', 'north-west'] as const) {
      const { ops } = splitRoom(shut, 'study', { side, size: [2.2, 1.5], id: 'part' })
      const part = room(applyOps(shut, ops).house, 'part')
      const [w, s, e, n] = box(part.outline)
      expect([e! - w!, n! - s!].map((metres) => +metres.toFixed(3))).toEqual([2.2, 1.5])
      expect([side.includes('west') ? w : e, side.includes('south') ? s : n]).toEqual([
        side.includes('west') ? 7 : 10,
        side.includes('south') ? 4.5 : 8,
      ])
    }
    expect(box(split('bedroom', { side: 'south-east', size: 2 }).room.outline)).toEqual([3, 0, 5, 2])
    const half = split('kitchen', { side: 'north-east' }).room
    expect(area(half.outline)).toBeCloseTo((3 * 4.5) / 4, 0)
  })

  test('sizes and corners that are none are refused, with what would fit', () => {
    const said = (side: string, size?: unknown) => why(() => splitRoom(home, 'living', { side, size } as Division))
    expect(said('south-middle', [2, 2])).toContain('a corner is "north-east"')
    expect(said('south', [2, 2])).toContain('goes with a corner')
    expect(said('south-west', [2, 2, 2])).toContain('[west to east, south to north]')
    expect(said('south-west', [2, 7.6])).toContain('size south to north must be 0.8 to 7.2 m')
    // The window in the south is at 2.5 m, 1.8 m wide.
    const window = said('south-west', [2.5, 2])
    expect(window).toMatch(/would end in living-window-south; size \[[\d.]+, [\d.]+\]/)
    const [, x, y] = /size \[([\d.]+), ([\d.]+)\]/.exec(window)!
    expect(split('living', { side: 'south-west', size: [+x!, +y!] }).room.outline).toHaveLength(4)
  })

  test('divided and joined again is the room from before', () => {
    const { after, id } = split('bedroom', { side: 'south-east', size: [2.2, 1.7], name: 'Bath 2' })
    const again = join('bedroom', id, after)
    expect(area(again.room.outline)).toBeCloseTo(area(room(home, 'bedroom').outline))
    expect(newWalls(again.after)).toEqual([])
  })
})

describe('two rooms made one', () => {
  test('the wall between them goes, what went with it is told', () => {
    const { after, notes, room: living } = join('living', 'hall')
    expect(box(living.outline)).toEqual([0, 0, 7, 8])
    expect([wall(after, 'g-hall-west'), room(after, 'hall')]).toEqual([undefined, undefined])
    expect(notes).toEqual(['gone with the wall: living-door'])
  })

  test('a wall that goes on is shortened, or cut in two, and keeps its openings in place', () => {
    const hall = join('hall', 'study')
    expect(wall(hall.after, 'g-hall-east')).toMatchObject({ from: [7, 0], to: [7, 4.5] })
    expect(area(hall.room.outline)).toBeCloseTo(area(room(home, 'hall').outline) + area(room(home, 'study').outline))
    const kitchen = join('kitchen', 'garage')
    expect(wall(kitchen.after, 'g-east')).toMatchObject({ from: [10, 0], to: [10, 1] })
    expect(wall(kitchen.after, 'g-east-2')).toMatchObject({ from: [10, 4.5], to: [10, 8], exterior: true })
  })

  test('only rooms beside each other, and none around another', () => {
    expect(why(() => joinRooms(home, 'bedroom', 'bath'))).toContain('beside it are "child", "landing"')
    expect(why(() => joinRooms(home, 'living', 'bedroom'))).toContain('different storeys')
    expect(why(() => joinRooms(home, 'living', 'living'))).toContain('name two rooms')
    const rect = (w: number, s: number, e: number, n: number): P2[] => [[w, s], [e, s], [e, n], [w, n]] // prettier-ignore
    const around: House = structuredClone(home)
    const base = around.floors[0]!.rooms[0]!
    around.floors[0]!.rooms = [
      { ...base, id: 'u', outline: [[0, 0], [9, 0], [9, 9], [6, 9], [6, 3], [3, 3], [3, 9], [0, 9]] }, // prettier-ignore
      { ...base, id: 'lid', outline: rect(3, 6, 6, 9) },
    ]
    expect(why(() => joinRooms(around, 'u', 'lid'))).toContain('has no holes')
  })

  test('divided and joined again is the room from before', () => {
    const { after, id } = split('living', { side: 'north', size: 3, name: 'Dining' })
    const again = join('living', id, after)
    expect(box(again.room.outline)).toEqual(box(room(home, 'living').outline))
    expect(again.room.outline).toHaveLength(4)
    expect(ids(again.after.floors[0]!.walls)).toEqual(ids(home.floors[0]!.walls))
  })
})

describe('what a review found', () => {
  const rect = (w: number, s: number, e: number, n: number): P2[] => [[w, s], [e, s], [e, n], [w, n]] // prettier-ignore
  /** One storey of rooms with a wall around each line that is given. */
  const plain = (rooms: Record<string, P2[]>, walls: [id: string, from: P2, to: P2][]): House => ({
    ...structuredClone(home),
    objects: [],
    lines: [],
    roofs: [],
    floors: [
      {
        ...home.floors[0]!,
        rooms: Object.entries(rooms).map(([id, outline]) => ({
          id,
          name: id,
          outline,
          floor: 'planks',
          walls: '#fff',
        })),
        walls: walls.map(([id, from, to]) => ({ id, from, to, thickness: 0.3, exterior: true, openings: [] })),
      },
    ],
  })
  const ell = plain({ ell: [[0, 0], [6, 0], [6, 2], [2, 2], [2, 6], [0, 6]] }, [['s', [0, 0], [6, 0]], ['e', [6, 0], [6, 2]], ['in', [6, 2], [2, 2]], ['up', [2, 2], [2, 6]], ['n', [2, 6], [0, 6]], ['w', [0, 6], [0, 0]]]) // prettier-ignore

  test('a corner of an L divided: a wall only where there is none', () => {
    // Also a little beside it: no wall right along another one.
    for (const size of [2, 1.9]) {
      const { ops, id } = splitRoom(ell, 'ell', { side: 'south', size })
      const { house: after } = applyOps(ell, ops)
      const made = wall(after, `ell-${id}`)!
      expect(box([made.from, made.to])).toEqual([0, 2, 2, 2])
      expect(made.openings).toHaveLength(1)
      expect([area(room(after, 'ell').outline), area(room(after, id).outline)]).toEqual([8, 12])
    }
  })

  test('a corner that two walls can not close off, and one of an L that needs only one', () => {
    // In the south-east the L is 2 m deep: up to its inner corner one wall does.
    const { ops, id } = splitRoom(ell, 'ell', { side: 'south-east', size: [4, 2] })
    const { house: after } = applyOps(ell, ops)
    expect(newWalls(after, ell)).toEqual([`ell-${id}`])
    expect([area(room(after, 'ell').outline), area(room(after, id).outline)]).toEqual([12, 8])
    expect(why(() => splitRoom(ell, 'ell', { side: 'north-east', size: [1.5, 1.5] }))).toContain('no such corner')
    // The rest would be two wings that touch in a point.
    expect(why(() => splitRoom(ell, 'ell', { side: 'south-west', size: [2, 2] }))).toContain('no such corner')
    // Seen from the north-west only the tip of the slanted side would be left.
    const slanted = plain({ a: [[0, 0], [6, 0], [6, 6], [3, 6]] }, []) // prettier-ignore
    expect(why(() => splitRoom(slanted, 'a', { side: 'north-west', size: [3.2, 3], door: false }))).toContain('no such')
  })

  test('a corner between windows on both sides, where both sizes have to change', () => {
    const window = (id: string, at: number, width: number) => ({
      id,
      type: 'window' as const,
      at,
      width,
      height: 1,
      sill: 1,
    })
    const square = plain({ a: rect(0, 0, 6, 6) }, [['s', [0, 0], [6, 0]], ['w', [0, 0], [0, 6]]]) // prettier-ignore
    wall(square, 's')!.openings.push(window('s1', 3, 3.2))
    wall(square, 'w')!.openings.push(window('w1', 1.1, 1.4), window('w2', 3, 0.9), window('w3', 4.9, 1.4))
    const { ops, id } = splitRoom(square, 'a', { side: 'south-west' })
    expect(area(room(applyOps(square, ops).house, id).outline)).toBeGreaterThan(1)
  })

  test('beside a slanted wall it says so instead of leaving a gap', () => {
    const slanted = plain({ a: [[0, 0], [4, 0], [3.2, 20], [0, 20]] }, [['e', [4, 0], [3.2, 20]]]) // prettier-ignore
    expect(why(() => addRoom(slanted, { beside: 'a', side: 'east', size: 3 }))).toContain('no straight side')
  })

  test('no wall over the opening of the stairs', () => {
    // They come up in the landing, y 4.4 to 7.4 or so.
    const said = why(() => splitRoom(home, 'landing', { side: 'north', size: 2 }))
    expect(said).toContain('the opening of the stairs')
    const { ops } = splitRoom(home, 'landing', { side: 'south', size: 2 })
    expect(ops).toHaveLength(4)
  })

  test('a door that is asked for elsewhere, or a wall in a door', () => {
    const far = why(() => addRoom(home, { beside: 'living', side: 'west', size: [4, 3], door: { at: 1 } }))
    expect(far).toMatch(/not between the two rooms: at [\d.]+ to [\d.]+/)
    // The front door is in the south wall at 6 m.
    const inDoor = why(() => addRoom(home, { beside: 'living', side: 'south', size: [6, 3] }))
    expect(inDoor).toContain('a wall of it would end in front-door; size: [')
    const [, x, y] = /size: \[([\d.]+), ([\d.]+)\]/.exec(inDoor)!
    expect(why(() => addRoom(home, { beside: 'living', side: 'south', size: [+x!, +y!] }))).toBe('it works')
  })

  test('partly under another storey: a roof over the rest', () => {
    const two = plain({ a: rect(0, 0, 4, 4) }, [['n', [4, 4], [0, 4]]])
    two.floors.push({ ...two.floors[0]!, id: 'top', name: 'Top', rooms: [{ ...two.floors[0]!.rooms[0]!, id: 'over', outline: rect(0, 4, 3, 8) }], walls: [] }) // prettier-ignore
    const roof = addRoom(two, { beside: 'a', side: 'north', size: 3 }).ops.find(
      (op) => op.op === 'add' && op.to === 'roofs',
    ) as { item?: unknown } | undefined
    expect(roof?.item).toMatchObject({ rect: [3.15, 4.15, 4.15, 7.15] })
    two.floors[1]!.rooms[0]!.outline = rect(0, 4, 4, 8)
    expect(
      addRoom(two, { beside: 'a', side: 'north', size: 3 }).ops.some((op) => op.op === 'add' && op.to === 'roofs'),
    ).toBe(false)
    two.floors[1]!.rooms[0]!.outline = rect(0, 4, 2, 5.5)
    expect(addRoom(two, { beside: 'a', side: 'north', size: 3 }).notes.join()).toContain('add a roof over the rest')
  })

  test('a cable that only passes through what goes is told', () => {
    const wired: House = { ...structuredClone(home), lines: [{ id: 'long', type: 'power', floor: 'ground', state: 'planned', path: [[7, 0.5, 2.3], [7, 7.5, 2.3]] } as never] } // prettier-ignore
    expect(joinRooms(wired, 'hall', 'study').notes.join()).toContain('cables or pipes ran in g-hall-east')
    expect(joinRooms(home, 'hall', 'study').notes.join()).not.toContain('cables')
  })

  test('sizes that are told to fit leave space for the door', () => {
    const narrow = plain({ a: rect(0, 0, 1.2, 6) }, [['e', [1.2, 0], [1.2, 6]], ['w', [0, 6], [0, 0]]]) // prettier-ignore
    wall(narrow, 'e')!.openings.push({ id: 'window', type: 'window', at: 3, width: 1.2, height: 1.2, sill: 0.9 })
    const said = why(() => splitRoom(narrow, 'a', { side: 'north', size: 3 }))
    expect(said).toContain('would end in window')
    expect(said).not.toContain('fits')
    expect(why(() => splitRoom(narrow, 'a', { side: 'north', size: 3, door: false }))).toContain('fits')
  })

  test('a wide opening is a passage; floor and walls as in the bath that is there', () => {
    const wide = split('living', { side: 'north', size: 3, id: 'x', door: { width: 2.6 } })
    expect(wall(wide.after, 'living-x')!.openings[0]).toMatchObject({ type: 'passage', width: 2.6 })
    const { floor, walls } = room(home, 'bath')
    expect(split('bedroom', { side: 'west', size: 2, from: 'bath' }).room).toMatchObject({ floor, walls })
  })
})

test('a grown home: each change is a house without holes, or refused with a reason', async () => {
  const house = (await growHouse({ from: 'suburb', seed: 6 })).house!
  let changes = 0
  // Every second one: a change of a house this large takes a while.
  for (const { id } of house.floors.flatMap(({ rooms }) => rooms).filter(({ open }, i) => !open && i % 2 === 0)) {
    for (const side of ['north', 'east', 'south', 'west'] as const)
      for (const work of [
        () => addRoom(house, { beside: id, side, size: 3 }),
        () => splitRoom(house, id, { side }),
        () => splitRoom(house, id, { side: ({ north: 'north-east', east: 'south-east', south: 'south-west', west: 'north-west' } as const)[side] }), // prettier-ignore
      ]) {
        let change: RoomChange | undefined
        const said = why(() => (change = work()))
        if (!change) {
          expect(said).toMatch(/^(addRoom|split): /)
          continue
        }
        changes++
        const { house: after } = applyOps(house, change.ops)
        const made = room(after, change.id)
        const on = after.floors.find(({ rooms }) => rooms.includes(made))!
        const [w, s, e, n] = box(made.outline) as [number, number, number, number]
        expect(area(made.outline)).toBeGreaterThan(0.5)
        if (made.outline.length === 4) expect(roomAt(on, [(w + e) / 2, (s + n) / 2])?.id).toBe(made.id)
      }
  }
  expect(changes).toBeGreaterThan(10)
}, 30_000)
