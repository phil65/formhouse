import { expect, test } from 'bun:test'
import { idsText, planText } from '../src/agent/plan'
import { describeHouse } from '../src/agent/text'
import { CATALOG } from '../src/house/catalog'
import { applyOps } from '../src/house/edit'
import { entries } from '../src/house/find'
import type { HouseObject } from '../src/house/schema'
import { testHouse } from './house'

const house = testHouse('en')
const lineOf = (text: string, start: string) => text.split('\n').find((line) => line.trim().startsWith(`- ${start}`))

test('the plan in the prompt has every thing, and is shorter than the whole text', () => {
  const plan = planText(house)
  for (const { kind, id } of entries(house)) if (!['house', 'scene'].includes(kind)) expect(plan).toContain(id)
  expect(plan.length).toBeLessThan(describeHouse(house).length * 0.85)
})

test('a size is said where it is not the usual one', () => {
  const plan = planText(house)
  expect(lineOf(plan, 'sofa')).toBe('  - sofa (4.44, 3.9) faces west')
  expect(lineOf(plan, 'double-bed')).toBe('  - double-bed bed (2.4, 2.85) faces south, 1.8x2.1x0.95')
  // The text of a thing has it all the same.
  expect(describeHouse(house, 'sofa')).toContain('2.1x0.95x0.85')
})

test('doors and windows say where they are, walls only what is unusual', () => {
  const plan = planText(house)
  expect(plan).toContain('the outer ones plaster:#f3e6c8 unless it says otherwise')
  expect(lineOf(plan, 'g-south')).toBe('- g-south: outer south wall, (0, 0) to (10, 0)')
  expect(lineOf(plan, 'garage-east')).toEndWith(', plaster:#e9dcc0')
  expect(lineOf(plan, 'kitchen-window')).toEndWith('at 8.5 (x 7.9..9.1), sill 1, joins kitchen and outside')
  const thick = structuredClone(house)
  Object.assign(thick.floors[0]!.walls[0]!, { thickness: 0.4, surface: undefined })
  expect(lineOf(planText(thick), 'g-south')).toEndWith('(10, 0), 0.4 thick, no surface')
})

test('many of one type are one line, those with a name or a note keep theirs', () => {
  const bush = (i: number): HouseObject => ({
    id: `shrub-${i}`,
    type: 'bush',
    position: [i / 4, -5],
    rotation: 0,
  })
  const many = structuredClone(house)
  many.objects.push(...Array.from({ length: 200 }, (_, i) => bush(i + 1)))
  Object.assign(many.objects.at(-1)!, { name: 'The rose', note: 'from Rome' })
  const plan = planText(many)
  expect(lineOf(plan, '202 x bush')).toBe(
    '- 202 x bush, within x 0.25..49.75, y -5..-1.1: bush-1 to bush-3, shrub-1 to shrub-199 (each one: house.objects)',
  )
  expect(lineOf(plan, 'shrub-200')).toBe('- shrub-200 "The rose" bush (50, -5), note "from Rome"')
  expect(plan.length - planText(house).length).toBeLessThan(200)
  // A few of them all say where they are.
  expect(lineOf(plan, '4 x chair')).toContain('chair-1 (3.5, 5.95) faces north, chair-2 (4.3, 5.95) faces north')
  expect(lineOf(plan, '4 x fence')).toContain(', each faces south: fence-1 (-5.8, -9.6), ')
  expect(CATALOG.fence!.size[0]).toBe(4)
})

test('ids with numbers in a row', () => {
  expect(idsText(['bush', 'bush-2', 'bush-3', 'bush-5', 'tree-6'])).toBe('bush, bush-2 to bush-3, bush-5, tree-6')
  expect(idsText('abcdefghijk'.split(''))).toBe('a, b, c, d, e, f, g, h and 3 more')
})

test('cables are counted, a zone with many corners says how many', () => {
  const add = (item: object, to?: string) => ({ op: 'add', to: to ?? 'objects', item })
  const { house: wired } = applyOps(house, [
    add({ id: 'box', type: 'fusebox', place: { room: 'hall', against: 'north' } }),
    add({ id: 's1', type: 'socket', place: { room: 'living', against: 'north' } }),
    add({ id: 'cable-1', type: 'power', stops: ['box', 's1'] }, 'lines'),
  ])
  expect(planText(wired)).toContain('house.lines): 1 x power cable-1')
  expect(describeHouse(wired, 'cable-1')).toContain(' m: (')
  const pond = structuredClone(house)
  const outline = Array.from({ length: 20 }, (_, i): [number, number] => [
    -5 + 2 * Math.cos((i / 10) * Math.PI),
    -5 + 2 * Math.sin((i / 10) * Math.PI),
  ])
  pond.scene.zones.push({ id: 'pond', name: 'Pond', outline, surface: 'water' })
  expect(lineOf(planText(pond), 'zone pond')).toContain('outline of 20 points (house.text("pond") has them)')
  expect(describeHouse(pond, 'pond')).toContain('outline (-3, -5) ')
})
