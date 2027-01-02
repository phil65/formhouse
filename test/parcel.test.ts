import { expect, test } from 'bun:test'
import { applyOps } from '../src/house/edit'
import { readObject } from '../src/house/keep'
import { packHouse, ParcelError, unpackHouse, withPictures } from '../src/house/parcel'
import { patternImage, svgOf } from '../src/house/pattern'
import type { House } from '../src/house/schema'
import { testHouse } from './house'

const house = testHouse('en')
const refuse = () => Promise.reject(new Error('nothing to convert'))
const PIXEL = 'data:image/png;base64,iVBORw0KGgo='

test('a house goes into a file and comes out as it was, its pictures in it', async () => {
  const { house: changed } = applyOps(house, [{ op: 'set', id: 'front-door', item: { surface: 'wall' } }])
  const withPhoto: House = {
    ...changed,
    materials: { ...changed.materials, wall: { image: 'photos/a.jpg', size: [1, 1] } },
  }
  const packed = await withPictures(withPhoto, async (name) => (expect(name).toBe('photos/a.jpg'), PIXEL), refuse)
  const parcel = { name: 'With a photo', house: packed, original: house, picture: PIXEL }
  expect(unpackHouse(packHouse(parcel))).toEqual(parcel)
  // Unchanged: the house is in it once.
  expect(JSON.parse(packHouse({ name: 'x', house, original: house })).original).toBeUndefined()
})

test('pictures of a kind that no file takes are converted, or it is said at once', async () => {
  const materials = {
    a: { image: 'photos/a', size: [1, 1] },
    b: { image: 'data:image/bmp;base64,AAAA', size: [1, 1] },
  }
  const { house: hung } = applyOps(house, [{ op: 'set', id: 'living', item: { walls: 'a', floor: 'b:#ffffff' } }])
  const mixed = { ...hung, materials } as unknown as House
  const save = async (type: string, convert: (url: string) => Promise<string>) => {
    const whole = await withPictures(mixed, async () => `data:${type};base64,AAAA`, convert)
    const parcel = unpackHouse(packHouse({ name: 'x', house: whole, original: whole }))
    return Object.values(parcel.house.materials).map((m) => m.image)
  }
  expect(await save('image/avif', async () => PIXEL)).toEqual(['data:image/avif;base64,AAAA', PIXEL])
  expect(await save('image/svg+xml', async () => PIXEL)).toEqual([PIXEL, PIXEL])
  await expect(save('image/svg+xml', async (url) => url)).rejects.toThrow('no file takes')
})

test('an SVG that is too large for a house, or has something in it that it must not have, is converted, too', async () => {
  const wide = `<svg viewBox="0 0 9 9">${'<path d="M0 0h9v9z"/>'.repeat(6000)}</svg>`
  const logo: House = { ...house, materials: { logo: { image: 'logo.svg', size: [1, 1] } } }
  for (const image of [patternImage(wide, 2_000_000), `${patternImage('<svg viewBox="0 0 1 1"></svg>')}%3Cscript%3E`]) {
    const whole = await withPictures(
      logo,
      async () => image,
      async () => PIXEL,
    )
    expect(whole.materials.logo!.image).toBe(PIXEL)
    await expect(
      withPictures(
        logo,
        async () => image,
        async (url) => url,
      ),
    ).rejects.toThrow('no file takes')
  }
})

test('a photo that nothing shows any more does not go along', () => {
  const photo = { image: PIXEL, size: [1, 1] as [number, number] }
  const pattern = { image: patternImage('<svg viewBox="0 0 1 1"></svg>'), size: [1, 1] as [number, number] }
  const materials = { down: photo, hung: photo, made: photo, plan: photo, drawn: pattern }
  const code = 'part("top", {surface: param("Wood", false) ? "wood" : "made"})'
  const recipe = { steps: [code], controls: [], values: {} }
  const parts = [{ name: 'top', shape: 'box', size: [1, 1, 0.1], surface: 'wood' }]
  const at = { room: 'living' }
  const { house: furnished } = applyOps(house, [
    { op: 'add', to: 'objects', item: { id: 'p', type: 'picture', accent: 'hung', ...at } },
    { op: 'add', to: 'objects', item: { id: 'q', type: 'custom', parts, recipe, ...at } },
  ])
  const underlays = [{ id: 'sheet', floor: 'ground', surface: 'plan', position: [0, 0] as [number, number] }]
  const parcel = unpackHouse(
    packHouse({ name: 'x', house: { ...furnished, underlays, materials }, original: { ...house, materials } }),
  )
  expect(Object.keys(parcel.house.materials)).toEqual(['hung', 'made', 'plan', 'drawn'])
  expect(Object.keys(parcel.original.materials)).toEqual(['drawn'])
})

test('other files, broken ones and what would load something are refused', () => {
  const file = JSON.parse(packHouse({ name: 'x', house, original: house })) as Record<string, unknown>
  const problem = (value: unknown) => {
    try {
      unpackHouse(typeof value === 'string' ? value : JSON.stringify(value))
      return 'fine'
    } catch (error) {
      return (error as ParcelError).problem
    }
  }
  expect(problem(file)).toBe('fine')
  expect(problem('')).toBe('broken')
  expect(problem('{"a": 1')).toBe('broken')
  expect(['[1]', 'null', '"a"', ''].map(readObject)).toEqual([undefined, undefined, undefined, undefined])
  expect(problem(house)).toBe('broken')
  expect(problem({ ...file, house: { ...house, floors: 3 } })).toBe('broken')
  expect(problem({ ...file, original: { ...house, floors: [] } })).toBe('broken')
  expect(problem({ ...file, housewizard: 2 })).toBe('newer')
  for (const version of [0, -1, 0.5, 1.5, '1', null]) expect(problem({ ...file, housewizard: version })).toBe('broken')
  for (const image of [
    'https://example.org/a.png',
    'photos/a.jpg',
    'data:image/svg+xml;base64,AAAA',
    'data:text/html,x',
  ])
    expect(problem({ ...file, house: { ...house, materials: { wall: { image, size: [1, 1] } } } })).toBe('broken')
  expect(unpackHouse(JSON.stringify({ ...file, picture: 'https://example.org/a.png' })).picture).toBeUndefined()
  expect(unpackHouse(JSON.stringify({ ...file, name: ' ' })).name).toBe(house.name)
})

test('a pattern travels in the file, a harmful one does not', () => {
  const tiled = (svg: string): House => ({ ...house, materials: { tiles2: { image: svg, size: [0.3, 0.3] } } })
  const fine = tiled(patternImage('<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="6" fill="#4a6fa5"/></svg>'))
  const parcel = unpackHouse(packHouse({ name: 'x', house: fine, original: fine }))
  expect(svgOf(parcel.house.materials.tiles2!.image!)).toContain('<circle')
  const code = encodeURIComponent('<svg viewBox="0 0 4 4" onload="x()"></svg>')
  const evil = tiled(`data:image/svg+xml;charset=utf-8,${code}`)
  expect(() => unpackHouse(packHouse({ name: 'x', house: evil, original: evil }))).toThrow('event')
})

test('no file is written that nobody could open', () => {
  const shown = (image: string): House => {
    const materials = { wall: { image, size: [1, 1] as [number, number] } }
    const [floor, ...rest] = house.floors
    const rooms = floor!.rooms.map((room) => ({ ...room, walls: 'wall' }))
    return { ...house, materials, floors: [{ ...floor!, rooms }, ...rest] }
  }
  for (const image of ['photos/a.jpg', 'https://example.org/a.png', 'data:image/bmp;base64,AAAA']) {
    const pack = (one: House, original: House) => () => packHouse({ name: 'x', house: one, original })
    expect(pack(shown(image), house)).toThrow('material "wall": its picture is not in the house')
    expect(pack(house, shown(image))).toThrow('withPictures')
  }
  // One that nothing shows doesn't go along.
  const unused = { ...house, materials: { wall: { image: 'photos/a.jpg', size: [1, 1] as [number, number] } } }
  expect(unpackHouse(packHouse({ name: 'x', house: unused, original: house })).house.materials).toEqual({})
})
