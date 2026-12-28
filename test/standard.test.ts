import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  bench,
  checkHouse,
  checkProp,
  type Files,
  fillProps,
  freezeHouse,
  type House,
  type Look,
  type Option,
  type OptionValues,
  type P2,
  readFiles,
  STANDARD_PIECES,
  standardPiece,
  standardPieces,
  validateHouse,
} from '../src/index'
import { pieceFiles } from './standard'

const root = resolve(import.meta.dir, '..')
const KINDS = Object.keys(STANDARD_PIECES)
const SMALL = ['books', 'vase']

/** One of each kind, far from each other. */
const furnished = (look?: House['look'], kinds = KINDS): House => {
  const outline: P2[] = [[0, 0], [90, 0], [90, 9], [0, 9]] // prettier-ignore
  const house = bench()
  house.floors[0]!.rooms = [{ id: 'room', name: 'Room', outline, floor: 'planks', walls: '#ffffff' }]
  const objects = kinds.map((from, i) => {
    return { id: `my-${from}`, type: 'custom', from, floor: 'bench', position: [3 + i * 4.5, 4] as P2, rotation: 0 }
  })
  return { ...house, objects, ...(look !== undefined && { look }) }
}

test('src/pieces is what is in pieces/ (bun scripts/pieces.ts)', async () => {
  const files = await pieceFiles(`${root}/pieces`)
  expect(readdirSync(`${root}/src/pieces`).sort()).toEqual(Object.keys(files).sort())
  for (const [file, text] of Object.entries(files))
    expect(readFileSync(`${root}/src/pieces/${file}`, 'utf8')).toBe(text)
})

describe('the standard pieces', () => {
  test('are listed with a line each, their options and their text', async () => {
    const all = await standardPieces()
    expect(all.map(({ name, about }) => [name, about])).toEqual(Object.entries(STANDARD_PIECES))
    for (const { name, text, options } of all) {
      expect(text).toBe(readFileSync(`${root}/pieces/${name}.prop.ts`, 'utf8'))
      const count = Object.keys(options.properties).length
      expect([name, count >= (SMALL.includes(name) ? 2 : 3) && count <= 8]).toEqual([name, true])
    }
    expect(await standardPiece('throne')).toBeUndefined()
    expect(await standardPiece('toString')).toBeUndefined()
  })

  test('mean the same by the names they share, so that they fit together', async () => {
    const shared = new Map<string, Option>()
    for (const { name, options } of await standardPieces())
      for (const key of ['wood', 'fabric', 'soft', 'metal', 'accent', 'era', 'cloth']) {
        const { description: _, ...option } = options.properties[key] ?? {}
        if (!Object.keys(option).length) continue
        const first = shared.get(key) ?? (option as Option)
        shared.set(key, first)
        expect([name, key, option]).toEqual([name, key, first])
      }
    expect(shared.size).toBe(7)
  })

  test.each(KINDS)('%s has no fault, whatever it is set to', async (name) => {
    const { options, text } = (await standardPiece(name))!
    const ends = (option: Option): OptionValues[string][] => {
      if (option.type === 'boolean') return [true, false]
      if (option.type === 'string') return 'enum' in option ? [...option.enum] : ['#123456']
      return [option.minimum, option.maximum]
    }
    const all = Object.entries(options.properties)
    const least = Object.fromEntries(all.map(([key, option]) => [key, ends(option)[0]!]))
    const most = Object.fromEntries(all.map(([key, option]) => [key, ends(option).at(-1)!]))
    const sets = all.flatMap(([key, option]) => ends(option).map((value) => ({ [key]: value })))
    for (const [seed, set] of [{}, {}, {}, least, most, ...sets].entries()) {
      const { problems, parts } = await checkProp(text, { options: set, seed })
      expect({ set, problems, some: parts && parts.length < 450 }).toEqual({ set, problems: [], some: true })
    }
  })

  test('are there without any file; a look or a file of the host takes their place', async () => {
    const house = furnished()
    expect(validateHouse(house)).toEqual([])
    const files = await readFiles(house, () => null)
    const { house: full, problems, of } = await fillProps(house, files)
    expect(problems).toEqual([])
    expect(checkHouse(house, { files, props: of }).filter(({ severity }) => severity === 'error')).toEqual([])
    expect(full.objects.every(({ parts }) => parts!.length > 0)).toBe(true)

    const own = "export default () => ({ parts: [part('mine', { shape: 'box', size: [1, 1, 1], surface: 'wood' })] })"
    const parts = async (from: string, read: Files, look?: Look) =>
      (await fillProps(furnished(look, [from]), read)).house.objects[0]!.parts!.map(({ name }) => name)
    expect(await parts('chair', { chair: own })).toEqual(['mine'])
    expect(await parts('chair', { 'own.prop.ts': own }, { kinds: { chair: 'own.prop.ts' } })).toEqual(['mine'])
    // What stands on one is a kind, too.
    expect(await parts('desk', { books: own })).toContain('books.mine')
    expect(await parts('desk', { books: new Error('no such file') })).toContain('books.cover 1')
  })

  test('frozen they are the same, with all that is on them', async () => {
    const house = furnished({ values: { wood: '#222222' } }, ['desk', 'shelf'])
    const { house: full } = await fillProps(house, {})
    const { house: whole, problems } = await freezeHouse(house, {})
    expect(problems).toEqual([])
    expect(whole.objects.map(({ parts }) => parts)).toEqual(full.objects.map(({ parts }) => parts))
    expect(Object.keys(whole.objects[0]!.recipe!.file!.files!)).toEqual(['books'])
  })
})

test('a look with pieces of its own furnishes a house that only names kinds', async () => {
  const folder = `${root}/examples/gnome`
  const names = readdirSync(folder)
  const read = (name: string) => (names.includes(name) ? readFileSync(`${folder}/${name}`, 'utf8') : null)
  const house = furnished('gnome.look.json')
  const { house: full, problems, of } = await fillProps(house, await readFiles(house, read), { read })
  expect(problems).toEqual([])
  const own = house.objects.flatMap((object) => of(object)!.file ?? [])
  expect(own.sort()).toEqual(names.filter((name) => name.endsWith('.prop.ts')).sort())
  expect(full.objects.find(({ id }) => id === 'my-armchair')!.name).toBe('Toadstool')
  // The others are the standard ones in its colors.
  expect(JSON.stringify(full.objects.find(({ id }) => id === 'my-sofa')!.parts)).toContain('fabric:#5f7f4a')
  for (const name of own) {
    const { problems: wrong } = await checkProp(read(name)!, { seed: 3 })
    expect([name, wrong]).toEqual([name, []])
  }
})
