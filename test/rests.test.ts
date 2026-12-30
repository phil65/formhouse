/** Things on boards: `rest` on a part, `stands` in the thing that is on it. */
import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { createTools, type ViewControl } from '../src/agent/tools'
import { applyOps } from '../src/house/edit'
import { moveOps } from '../src/house/move'
import { placementWarnings, restsOn } from '../src/house/place'
import { liftOf, restsOf } from '../src/house/rests'
import type { House, HouseObject, P2, P3, Part } from '../src/house/schema'
import { drag } from '../src/house/snap'
import { HouseStore } from '../src/house/store'
import { validateHouse } from '../src/house/validate'
import { bench, forBench } from '../src/house/workshop'
import { MaterialLibrary } from '../src/build/materials'
import { buildShell } from '../src/build/scenery/shell'
import { editWithProps, fillProps } from '../src/index'

type Given = Partial<HouseObject> & { id: string }

const board = (name: string | undefined, z: number, more: Partial<Part> = {}): Part => {
  return {
    ...(name && { name }),
    shape: 'box',
    size: [1, 0.3, 0.02],
    at: [0, 0, z - 0.02],
    surface: 'wood',
    rest: true,
    ...more,
  }
}
const side: Part = { name: 'side', shape: 'box', size: [0.02, 0.3, 1.6], at: [0.5, 0, 0], mirror: 'x', surface: 'wood' }
const SHELF = [side, board('low', 0.4), board('middle', 0.8), board('high', 1.2), board('top', 1.6)]

function room(...things: Given[]): House {
  const house = bench()
  const outline: P2[] = [[-5, -5], [5, -5], [5, 5], [-5, 5]] // prettier-ignore
  house.floors[0]!.rooms = [{ id: 'room', name: 'Room', outline, floor: 'planks', walls: '#ffffff' }]
  const objects = things.map((one): HouseObject => {
    return { type: 'custom', floor: 'bench', position: [0, 0], rotation: 0, ...one }
  })
  return { ...house, objects }
}
const shelf: Given = { id: 'shelf', parts: SHELF }
const vase: Given = { id: 'vase', type: 'candles', size: [0.2, 0.1, 0.2] }
const get = (house: House, id: string) => house.objects.find((one) => one.id === id)!
const high = (house: House, id: string) => liftOf(house, get(house, id))
const edit = (house: House, ...ops: unknown[]) => {
  const { house: after } = applyOps(house, ops)
  expect(validateHouse(after)).toEqual([])
  return after
}
const on = (stands: string, position: P2 = [0.3, 0]) => room(shelf, { ...vase, stands, position })
const why = (work: () => unknown): string => {
  try {
    work()
  } catch (error) {
    return (error as Error).message
  }
  return 'it works'
}

describe('where one can put things', () => {
  test('the parts that say so, the highest as the top of the whole', () => {
    const rests = restsOf(get(room(shelf), 'shelf'))
    expect(rests.map(({ name, height }) => [name, height])).toEqual([
      [undefined, 1.6],
      ['high', 1.2],
      ['middle', 0.8],
      ['low', 0.4],
    ])
  })

  test('copies one above the other, parts called alike or not at all are counted from the bottom up', () => {
    const names = (...parts: Part[]) => restsOf(get(room({ id: 'one', parts }), 'one')).map(({ name }) => name)
    expect(names(board('row', 0.4, { repeat: { count: 3, step: [0, 0, 0.4] } }))).toEqual([undefined, 'row 2', 'row 1'])
    expect(names(board('row', 0.8), board('row', 0.4), board('row', 1.2))).toEqual([undefined, 'row 2', 'row 1'])
    expect(names(board(undefined, 0.8), board(undefined, 0.4))).toEqual([undefined, 'board 1'])
  })

  test('seats side by side are one top', () => {
    const seat = (name: string, x: number) => board(name, 0.45, { size: [0.7, 0.6, 0.1], at: [x, 0, 0.35] })
    const back: Part = { name: 'back', shape: 'box', size: [1.4, 0.1, 0.9], at: [0, 0.3, 0], surface: 'fabric' }
    const [top, ...others] = restsOf(
      get(room({ id: 'sofa', parts: [back, seat('a', -0.35), seat('b', 0.35)] }), 'sofa'),
    )
    expect(others).toEqual([])
    expect([top!.height, top!.areas.length]).toEqual([0.45, 2])
  })
})

describe('on a board', () => {
  test('put there in words, and refused with the names there are', () => {
    const add = (place: string) => ({
      op: 'add',
      id: 'vase',
      type: 'candles',
      size: [0.2, 0.1, 0.2],
      place: { on: place },
    })
    const laid = edit(room(shelf), add('shelf/middle'))
    expect(get(laid, 'vase')).toMatchObject({ stands: 'shelf/middle', position: [0, 0] })
    expect(high(laid, 'vase')).toBe(0.8)
    expect(high(edit(room(shelf), add('shelf')), 'vase')).toBe(1.6)
    const said = why(() => applyOps(room(shelf), [add('shelf/attic')]))
    expect(said).toContain('nothing on shelf is called "attic": its top is "shelf", and there is "shelf/high"')
  })

  test('it goes along when the shelf is moved, turned, or gets higher', () => {
    const house = on('shelf/middle')
    const moved = edit(house, { op: 'set', id: 'shelf', position: [2, 1], rotation: 90 })
    expect(get(moved, 'vase')).toMatchObject({ position: [2, 1.3], rotation: 90, stands: 'shelf/middle' })
    const taller = edit(house, { op: 'set', id: 'shelf', size: [1.02, 0.3, 3.2] })
    expect(high(taller, 'vase')).toBe(1.6)
    const parts = SHELF.map((part) => (part.name === 'middle' ? board('middle', 0.9) : part))
    expect(high(edit(house, { op: 'set', id: 'shelf', parts }), 'vase')).toBe(0.9)
  })

  test('without its board it is on the nearest one, without the shelf on the floor', () => {
    const house = on('shelf/middle')
    const parts = SHELF.filter(({ name }) => name !== 'middle' && name !== 'high')
    expect(get(edit(house, { op: 'set', id: 'shelf', parts }), 'vase').stands).toBe('shelf/low')
    const alone = edit(house, { op: 'remove', id: 'shelf' })
    expect(get(alone, 'vase').stands).toBeUndefined()
    expect(high(alone, 'vase')).toBe(0)
  })

  test('older houses: what is as high as a board stands on it, also on one that does not say so', () => {
    for (const parts of [SHELF, SHELF.map(({ rest: _, ...part }) => part)]) {
      const old = room({ ...shelf, parts }, { ...vase, lift: 0.8, position: [0.3, 0] })
      expect(restsOn(old, get(old, 'vase'))?.id).toBe('shelf')
      const moved = edit(old, { op: 'set', id: 'shelf', position: [2, 1] })
      expect(get(moved, 'vase')).toMatchObject({ position: [2.3, 1], stands: 'shelf/middle' })
      expect(get(moved, 'vase').lift).toBeUndefined()
    }
  })

  test('things in stacks have the heights of all below them', () => {
    const house = room(
      shelf,
      { id: 'box', stands: 'shelf/low', parts: [board('lid', 0.2)] },
      { ...vase, stands: 'box' },
    )
    expect(high(house, 'vase')).toBeCloseTo(0.6)
    const moved = edit(house, { op: 'set', id: 'shelf', position: [1, 1] })
    expect(['box', 'vase'].map((id) => get(moved, id).position)).toEqual([[1, 1], [1, 1]]) // prettier-ignore
  })
})

describe('by hand', () => {
  /** A pointer that looks straight down onto this point at every height. */
  const pull = (house: House, point: P2) => {
    const start = get(house, 'vase')
    return drag(house, start, { position: start.position, rotation: 0 }, () => point, 0.3)
  }

  test('on the highest board it has room on, from there down to the floor', () => {
    const house = on('shelf/middle')
    expect(pull(house, [0.1, 0])).toMatchObject({ stands: 'shelf', lift: 1.6 })
    const spot = pull(house, [3, 3])!
    const laid = edit(house, ...moveOps(house, get(house, 'vase'), spot))
    expect(get(laid, 'vase').stands).toBeUndefined()
    expect(high(laid, 'vase')).toBe(0)
  })

  test('not where the next board is too close above', () => {
    const parts = [side, board('low', 0.4), board('close', 0.5), board('wide', 1.2)]
    const house = room({ ...shelf, parts }, { ...vase, stands: 'shelf/close' })
    // Seen from the side, only the two lower ones are under the pointer.
    const spot = drag(
      house,
      get(house, 'vase'),
      { position: [0, 0], rotation: 0 },
      (above) => (above < 0.4 ? [0, 0] : [9, 9]),
      0,
    )
    expect(spot?.stands).toBe('shelf/close')
  })
})

describe('what does not go together', () => {
  test('a thing has one height', () => {
    const house = room(shelf, { ...vase, stands: 'shelf', lift: 1 })
    expect(validateHouse(house).join()).toContain('lift')
    // An edit says which one it is.
    expect(get(edit(on('shelf/low'), { op: 'set', id: 'vase', lift: 1.45 }), 'vase').stands).toBeUndefined()
    expect(get(edit(on('shelf/low'), { op: 'set', id: 'vase', lift: 0.8 }), 'vase').stands).toBe('shelf/middle')
    expect(
      get(edit(room(shelf, { ...vase, lift: 1.45 }), { op: 'set', id: 'vase', stands: 'shelf/high' }), 'vase').lift,
    ).toBeUndefined()
  })

  test('a base or a board that is not there is told, and nothing breaks', () => {
    const said = (stands: string) => placementWarnings(on(stands), ['vase']).join()
    expect(said('table')).toContain(`stands on "table", which isn't there`)
    expect(said('shelf/attic')).toContain('has no "attic"')
    expect(said('shelf/low')).toBe('')
    expect(high(on('shelf/attic'), 'vase')).toBe(1.6)
  })

  test('two that stand on each other end somewhere', () => {
    const lid = [board('lid', 0.2)]
    const house = room({ id: 'a', stands: 'b', parts: lid }, { id: 'b', stands: 'a', parts: lid })
    expect(high(house, 'a')).toBeGreaterThan(0)
    expect(
      why(() =>
        applyOps(room({ id: 'a', parts: lid }, { id: 'b', stands: 'a', parts: lid }), [
          { op: 'set', id: 'a', stands: 'b' },
        ]),
      ),
    ).toContain('stands on it itself')
  })
})

test('a sofa that becomes a piece of its own keeps its seat', () => {
  const own = forBench({ type: 'sofa' })
  expect(restsOf({ ...own, type: 'custom' } as HouseObject)[0]!.height).toBeCloseTo(
    restsOf({ type: 'sofa' } as HouseObject)[0]!.height,
  )
})

test('an agent reads what stands where, and puts things on a board', async () => {
  const view: ViewControl = {
    current: () => ({ view: 'bench' }),
    selected: () => null,
    show() {},
    capture: () => Promise.resolve('data:image/png;base64,AAAA'),
  }
  const store = new HouseStore({ original: on('shelf/middle') })
  const run = createTools(store, view).find(({ name }) => name === 'run')!
  const code = `const { rests } = house.get('shelf'), { stands, lift } = house.get('vase')
    set('vase', { on: 'shelf/low' })
    return { rests, stands, lift, now: house.get('vase').lift }`
  const text = JSON.stringify(await run.handler({ code }))
  for (const part of ['high', 'middle', 'low', 'shelf/middle', '0.8', '0.4']) expect(text).toContain(part)
  expect(store.house.objects.find(({ id }) => id === 'vase')!.stands).toBe('shelf/low')
})

/** A file that makes these parts. */
const fileOf = (parts: Part[]) =>
  `export default () => ({ parts: [${parts.map(({ name, ...part }) => `part('${name}', ${JSON.stringify(part)})`).join()}] })`
/** How high something reaches. */
const reach = (shell: THREE.Object3D) => new THREE.Box3().setFromObject(shell, true).max.y

describe('kept through other changes', () => {
  test('a piece from a file that nobody has read keeps what stands on its boards', async () => {
    const text = fileOf(SHELF)
    const { parts: _, ...unread } = { ...shelf, from: 'shelf.prop.ts' }
    const house = room(unread, { ...vase, stands: 'shelf/middle', position: [0.45, 0] })
    expect(edit(house, { op: 'set', id: 'scene', time: 'night' }).objects).toEqual(house.objects)
    const moved = edit(house, { op: 'set', id: 'shelf', position: [2, 1] })
    expect(get(moved, 'vase')).toMatchObject({ position: [2.45, 1], stands: 'shelf/middle' })
    const { house: full } = await fillProps(moved, { 'shelf.prop.ts': text })
    expect(high(full, 'vase')).toBe(0.8)
  })

  test('by hand things without a word say it from then on', () => {
    const house = room(shelf, { ...vase, lift: 0.8, position: [0.3, 0] })
    const moved = edit(house, ...moveOps(house, get(house, 'shelf'), { position: [1, 0], rotation: 0 }))
    expect(get(moved, 'vase')).toMatchObject({ position: [1.3, 0], stands: 'shelf/middle' })
    expect(get(moved, 'vase').lift).toBeUndefined()
  })

  test('nothing is put on what stands on it, in no way', () => {
    const lid = [board('lid', 0.2)]
    const house = room({ id: 'a', parts: lid }, { id: 'b', stands: 'a', parts: lid })
    expect(why(() => applyOps(house, [{ op: 'set', id: 'a', place: { on: 'b' } }]))).toContain('b stands on a itself')
  })

  test('beside something on a table is on the table, for what had a height, too', () => {
    const desk = { id: 'desk', parts: [board('top', 0.75, { size: [3, 1, 0.02], at: [0, 0, 0.73] })] }
    const own = {
      id: 'own',
      lift: 0.4,
      position: [4, 4] as P2,
      parts: [board('lid', 0.1, { size: [0.2, 0.2, 0.1], at: [0, 0, 0] })],
    }
    const house = room(desk, { ...vase, stands: 'desk' }, own)
    const after = edit(house, { op: 'set', id: 'own', place: { next_to: 'vase', side: 'right' } })
    expect(get(after, 'own').stands).toBe('desk')
  })

  test('beside its board it is on the next one down, or in the middle of the one it is given', () => {
    const half = board('half', 0.8, { size: [0.4, 0.3, 0.02], at: [-0.3, 0, 0.78] })
    const house = room(
      { ...shelf, parts: [side, board('low', 0.4), half] },
      { ...vase, stands: 'shelf/half', position: [-0.3, 0] },
    )
    expect(get(edit(house, { op: 'set', id: 'vase', position: [0.3, 0] }), 'vase').stands).toBe('shelf/low')
    const low = room(
      { ...shelf, parts: [side, board('low', 0.4), half] },
      { ...vase, stands: 'shelf/low', position: [0.3, 0] },
    )
    expect(get(edit(low, { op: 'set', id: 'vase', stands: 'shelf/half' }), 'vase').position).toEqual([-0.3, 0])
  })

  test('its cable follows it up', () => {
    const desk = (z: number) => ({ id: 'desk', parts: [board('top', z, { size: [2, 1, 0.02], at: [0, 0, z - 0.02] })] })
    const lines = [{ id: 'cable', type: 'power', state: 'planned', floor: 'bench', path: [[0, 4.9, 0.3], [0, 0, 0.3], [0, 0, 0.75]] }] as House['lines'] // prettier-ignore
    const house = { ...room(desk(0.75), { ...vase, stands: 'desk' }), lines }
    const end = ({ lines: all }: House) => all![0]!.path.at(-1)![2]
    expect(end(edit(house, { op: 'set', id: 'desk', parts: desk(1).parts }))).toBe(1)
    const stack = { ...room(shelf, desk(0.2), { ...vase, stands: 'desk' }), lines: [{ ...lines![0]!, path: [[0, 4.9, 0.1], [0, 0, 0.1], [0, 0, 0.2]] as P3[] }] } // prettier-ignore
    const ops = moveOps(stack, get(stack, 'desk'), { position: [0, 0], rotation: 0, stands: 'shelf/low', lift: 0.4 })
    expect(end(edit(stack, ...ops))).toBeCloseTo(0.6)
  })

  test('a room puts things on the boards of its own pieces, with one height', async () => {
    const files = {
      'my.room.ts': `export default () => ({ things: [
        thing('shelf', { from: 'shelf.prop.ts', place: { center: true } }),
        thing('lamp', { from: 'lamp.prop.ts', place: { on: 'shelf/middle' } }),
      ] })`,
      'shelf.prop.ts': fileOf(SHELF),
      'lamp.prop.ts': `export default () => ({ lift: 1.4, parts: [part('a', { shape: 'box', size: [0.1, 0.1, 0.2], surface: 'red' })] })`,
    }
    const house = room()
    house.floors[0]!.rooms[0]!.from = 'my.room.ts'
    const { house: full, problems } = await fillProps(house, files)
    expect(problems).toEqual([])
    const lamp = get(full, 'room.lamp')
    expect([lamp.stands, lamp.lift, liftOf(full, lamp)]).toEqual(['room.shelf/middle', undefined, 0.8])
    // Something of the house with the name of a thing of the room is another one.
    const own = { ...house, objects: room({ id: 'shelf', parts: [board('top', 0.3)], position: [3, 3] }).objects }
    const read = (name: string) => files[name as keyof typeof files]
    const { house: put } = await editWithProps(own, [{ op: 'set', id: 'room.lamp', stands: 'shelf' }], read)
    const { house: again } = await fillProps(put, files)
    expect(liftOf(again, get(again, 'room.lamp'))).toBe(0.3)
  })

  test('scenery draws what stands on something at its height', () => {
    const table = { id: 'table', floor: undefined, parts: [board('top', 0.7)] }
    const box = {
      id: 'box',
      floor: undefined,
      stands: 'table',
      parts: [{ ...board('box', 0.1), size: [0.1, 0.1, 0.1] as P3, at: [0, 0, 0] as P3 }],
    }
    const shell = buildShell({ ...room(table, box), floors: [], roofs: [] }, new MaterialLibrary())
    expect(reach(shell)).toBeCloseTo(0.8, 2)
  })
})
