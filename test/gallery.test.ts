import { expect, test } from 'bun:test'
import {
  address,
  byName,
  counterpart,
  destination,
  exhibit,
  fieldsOf,
  items,
  matches,
  settingsOf,
} from '../demo/gallery-stock'
import { CATALOG } from '../src/house/catalog'
import { STOCK } from '../src/scenery/stock'

const find = (path: string) => destination('#' + path).item!

test('Every gallery address distinguishes names shared by several kinds', () => {
  expect(items.length).toBe(STOCK.filter((one) => one.level !== 'layout').length + Object.keys(CATALOG).length)
  for (const item of items) expect(destination(address(item)).item).toBe(item)
  expect(counterpart(find('older/armchair'))).toBe(find('piece/armchair'))
  expect(counterpart(find('suite/desk'))).toBeUndefined()
})

test('Filters intersect and search includes descriptions, roles and tags', () => {
  const item = find('style/fachwerk')
  const filter = { query: 'BARNS farm village fach', role: 'house', tag: 'rustic' }
  expect(matches(item, filter)).toBe(true)
  expect(matches(item, { ...filter, tag: 'glass' })).toBe(false)
  expect(matches(item, { ...filter, role: 'station' })).toBe(false)
})

test('Search finds the thing of that name first, and no words inside others', () => {
  const search = (query: string) =>
    byName(
      items.filter((item) => matches(item, { query, role: '', tag: '' })),
      query,
    ).map((item) => item.name)
  expect(search('bed')[0]).toBe('bed')
  expect(search('bed')).toContain('bunkbed')
  expect(search('bed')).not.toContain('barberchair')
  expect(search('car')[0]).toBe('car')
})

test('A link keeps the seed, comparison and custom colors, and can only set declared options', async () => {
  const item = find('piece/armchair')
  const show = await exhibit(item)
  const color = fieldsOf(show, {}).find((one) => one.kind === 'color')!
  const settings = { seed: 0, compare: true, values: { [color.name]: '#0123ab' } }
  const { query } = destination(address(item, settings))
  expect(settingsOf(show, query)).toEqual(settings)
  query.set('width', '9999')
  query.set('unknown', '123')
  expect(settingsOf(show, query)).toEqual(settings)
  expect(destination('#piece/constructor').item).toBeUndefined()
})

test('Piece options in the gallery accept any piece name, list or weights and are not color pickers', async () => {
  const item = find('piece/shelf')
  const show = await exhibit(item)
  const things = fieldsOf(show, {}).find((one) => one.name === 'things')!
  expect(things).toMatchObject({
    kind: 'choice',
    means: 'piece',
    color: false,
    options: expect.arrayContaining(['default', 'vase', 'books']),
  })
  for (const value of ['lantern', ['vase', 'books'], { vase: 3, books: 1 }]) {
    const settings = { seed: 2, compare: false, values: { full: 0, things: value } }
    const { query } = destination(address(item, settings))
    expect(settingsOf(show, query)).toEqual(settings)
  }
  const { snippet } = await import('../demo/gallery-model')
  expect(snippet(show, { seed: 2, compare: false, values: { things: { vase: 3, books: 1 } } })).toEqual({
    from: 'shelf',
    seed: 2,
    options: { things: { vase: 3, books: 1 } },
  })
})

test('Every declaration has a control, including colors alongside choices and room and plot dimensions', async () => {
  for (const item of items) {
    const show = await exhibit(item)
    const fields = fieldsOf(show, {})
    expect(fields.length).toBe(Object.keys(show.space).length + Object.keys(show.options).length)
    for (const field of fields) expect(field.value).toBe(field.initial!)
    if (item.level === 'suite' || item.level === 'room')
      expect(Object.keys(show.space)).toEqual(['roomWidth', 'roomDepth'])
    if (item.level === 'style') expect(Object.keys(show.space)).toContain('plotWidth')
  }
  expect(fieldsOf(await exhibit(find('piece/car')), {})).toContainEqual(
    expect.objectContaining({ name: 'paint', kind: 'choice', color: true, means: 'color' }),
  )
  expect((await exhibit(find('style/tents'))).space.slope).toBeDefined()
})

test('Copied settings keep the plot apart from options and omit preview dimensions', async () => {
  const { snippet } = await import('../demo/gallery-model')
  const house = await exhibit(find('style/timber'))
  const room = await exhibit(find('room/living'))
  const changed = (show: typeof room, values: URLSearchParams) => snippet(show, settingsOf(show, values))
  expect(changed(house, new URLSearchParams('plotWidth=12&pitch=48'))).toEqual({
    from: 'timber',
    seed: 1,
    inside: false,
    plot: { wide: 12 },
    options: { pitch: 48 },
  })
  expect(changed(room, new URLSearchParams('roomWidth=6.5&seed=2'))).toEqual({ from: 'living', seed: 2 })
  expect(changed(await exhibit(find('older/spiralstairs')), new URLSearchParams('mirror=true&turn=120'))).toEqual({
    type: 'spiralstairs',
    turn: -120,
  })
  expect(changed(await exhibit(find('older/custom')), new URLSearchParams())).toHaveProperty('parts.0.shape', 'box')
})
