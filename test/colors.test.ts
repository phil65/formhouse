import { expect, test } from 'bun:test'
import { adjusted, rebuild } from '../src/agent/carpentry'
import { MATERIAL_NAMES } from '../src/house/surface'
import {
  MATERIALS,
  paintOps,
  recolored,
  type Slot,
  slotsOf,
  valueOf,
  withColor,
  withMaterial,
} from '../src/house/colors'
import { testHouse } from './house'
import { entries } from '../src/house/find'
import type { HouseObject } from '../src/house/schema'
import { HouseStore } from '../src/house/store'

const house = testHouse('de')
const store = () => new HouseStore({ original: house })
const slot = (id: string, name: Slot['name']) => slotsOf(house, id).find((s) => s.name === name)!

test('a color keeps the material, a material keeps the color where that makes sense', () => {
  expect(withColor('#aabbcc', '#112233', 'thing')).toBe('#112233')
  expect(withColor('velvet:#aabbcc', '#112233', 'thing')).toBe('velvet:#112233')
  expect(withColor('snow', '#dce8f5', 'ground')).toBe('snow:#dce8f5')
  expect(withColor('brick', '#112233', 'facade')).toBe('brick:#112233')
  expect(withColor('living-photo', '#112233', 'floor')).toBe('parquet:#112233')
  expect(withMaterial('#aabbcc', 'fabric')).toBe('fabric:#aabbcc')
  expect(withMaterial('fabric:#aabbcc', 'wood')).toBe('wood')
  expect(withMaterial('wood:#aabbcc', 'fabric')).toBe('fabric')
  expect(withMaterial('fabric:#aabbcc', '')).toBe('#aabbcc')
  for (const name of Object.values(MATERIALS).flat()) if (name) expect(Object.keys(MATERIAL_NAMES)).toContain(name)
})

test('everything with a color can be painted, and stays valid', () => {
  for (const { id } of entries(house)) {
    for (const one of slotsOf(house, id)) {
      const mine = store()
      mine.edit(paintOps(house, one, '#123456', true))
      expect([id, one.name, valueOf(mine.house, id, one)]).toEqual([id, one.name, '#123456'])
      mine.undo()
      expect(mine.house).toEqual(house)
    }
  }
})

test('walls are painted outside together, inside room by room', () => {
  const wall = house.floors[0]!.walls.find((w) => w.exterior)!
  const slots = slotsOf(house, wall.id)
  expect(slots[0]).toMatchObject({ name: 'facade', together: true })
  expect(slots[0]!.ids.length).toBeGreaterThan(3)
  expect(slots.slice(1).every((s) => s.name === 'walls' && s.of)).toBe(true)
  const mine = store()
  mine.edit(paintOps(house, slots[0]!, 'plaster:#e6b84c', true))
  expect(mine.house.floors[1]!.walls.filter((w) => w.exterior).every((w) => w.surface === 'plaster:#e6b84c')).toBe(true)
  mine.undo()
  mine.edit(paintOps(house, slots[0]!, 'plaster:#e6b84c', false))
  expect(mine.house.floors[0]!.walls.filter((w) => w.surface === 'plaster:#e6b84c')).toHaveLength(1)
})

test('shutters change together, a door alone', () => {
  const openings = house.floors.flatMap((f) => f.walls.flatMap((w) => w.openings))
  const window = openings.find((o) => o.shutters)!
  expect(slot(window.id, 'shutters').ids.length).toBeGreaterThan(2)
  expect(slot(openings.find((o) => o.type === 'door')!.id, 'door').together).toBe(false)
})

test('a designed piece keeps its sliders and its new color', async () => {
  const steps = [
    `const n = param("Böden", 2, {min: 1, max: 5}), c = param("Farbe", "#aa0000")
     for (let i = 0; i < n; i++) part("shelf " + i, {shape: "box", size: [1, 0.3, 0.02], at: [0, 0, i * 0.3], surface: c})
     part("back", {shape: "box", size: [1, 0.02, 1], at: [0, 0.16, 0], surface: "wood"})`,
  ]
  const { draft } = await rebuild({ steps, values: {} }, undefined)
  const { parts, controls } = draft
  let piece = {
    id: 'shelf',
    type: 'custom',
    position: [0, 0],
    rotation: 0,
    parts,
    recipe: { steps, controls, values: {} },
  } as HouseObject
  // Choosing goes on until it pleases: one more program, not three.
  for (const color of ['#111111', '#222222', '#00aa00']) piece = { ...piece, ...recolored(piece, [0, 1], color) }
  expect(piece.recipe!.steps).toHaveLength(2)
  expect(piece.parts!.map((p) => p.surface)).toEqual(['#00aa00', '#00aa00', 'wood'])
  const more = (await adjusted(piece, { Böden: 4 }, undefined))!
  expect(more.parts.filter((p) => p.surface === '#00aa00')).toHaveLength(4)
  // The piece's own control for the color goes on working.
  const other = (await adjusted(piece, { Farbe: '#0000aa' }, undefined))!
  expect(other.parts[0]!.surface).toBe('#0000aa')
  // One part only.
  const one = { ...piece, ...recolored(piece, [2], 'brass') }
  expect((await adjusted(one, { Böden: 3 }, undefined))!.parts.at(-1)!.surface).toBe('brass')
})

test('parts that get the color of others are still themselves for the sliders', async () => {
  const at = (x: number) => `{shape: "box", size: [1, 1, 1], at: [${x}, 0, 0]`
  const steps = [
    `param("Wide", 1); part("seat", ${at(0)}, surface: "wood"}); part("leg", ${at(1)}, surface: "wood"})
     part("cushion", ${at(2)}, surface: "#111111"})`,
  ]
  const { parts, controls } = (await rebuild({ steps, values: {} }, undefined)).draft
  const made = { id: 'x', type: 'custom', position: [0, 0], rotation: 0, parts } as unknown as HouseObject
  let piece: HouseObject = { ...made, recipe: { steps, controls, values: {} } }
  const looks = async () => (await adjusted(piece, { Wide: 2 }, undefined))!.parts.map((p) => p.surface)
  // All of the wood, then all that has that color now.
  piece = { ...piece, ...recolored(piece, [0, 1], '#111111') }
  piece = { ...piece, ...recolored(piece, [0, 1, 2], '#222222') }
  expect(await looks()).toEqual(['#222222', '#222222', '#222222'])
  // One of two, twice: the other one stays.
  piece = { ...made, recipe: { steps, controls, values: {} } }
  piece = { ...piece, ...recolored(piece, [0], '#333333') }
  piece = { ...piece, ...recolored(piece, [0], '#444444') }
  expect(piece.recipe!.steps).toHaveLength(2)
  expect(await looks()).toEqual(['#444444', 'wood', '#111111'])
  // A mark that is none is only a comment.
  piece = { ...piece, recipe: { ...piece.recipe!, steps: [...steps, '// painted by hand'] } }
  expect(recolored(piece, [2], 'red').recipe!.steps).toHaveLength(3)
})

test('another try is one step with what comes of it', () => {
  const mine = store()
  const paint = (surface: string) => mine.edit([{ op: 'set', id: 'main-roof', item: { surface } }], surface)
  paint('red')
  mine.retry(house, 'again')
  expect(mine.house).toEqual(house)
  paint('blue')
  paint('green')
  expect(mine.history).toEqual(['red', 'blue', 'green'])
  mine.undo()
  mine.undo()
  expect(mine.house.roofs[0]!.surface).toBe('red')
  mine.redo()
  expect(mine.house.roofs[0]!.surface).toBe('blue')
})
