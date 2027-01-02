import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  bench,
  checkHouse,
  checkProp,
  type Files,
  filesOf,
  fillProps,
  freezeHouse,
  type House,
  type Look,
  objectSize,
  type Option,
  type OptionValues,
  type P2,
  propOptions,
  readFiles,
  STANDARD_PIECES,
  standardPiece,
  standardPieces,
  validateHouse,
} from '../src/index'
import { type OptionSchema, pieceSuggestions } from '../src/sandbox/options'
import { standardFiles } from './standard'

const root = resolve(import.meta.dir, '..')
const KINDS = Object.keys(STANDARD_PIECES)
const SMALL = ['books', 'vase']
const AXES = ['width', 'depth', 'height']

function checkSize(name: string, options: Readonly<Record<string, OptionSchema>>, set: OptionValues, size: number[]) {
  for (const [i, axis] of AXES.entries()) {
    const option = options[axis]
    if (!option) continue
    const asked = set[axis] ?? option.default
    if (typeof asked !== 'number') throw new Error(`${name}.${axis} must be a number in metres`)
    const measured = size[i]!
    const message = `${name}.${axis} measured ${measured} m instead of ${asked} m for ${JSON.stringify(set)}`
    expect(Math.abs(measured - asked), message).toBeLessThanOrEqual(0.02 + 1e-9)
  }
}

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

test.each(['pieces', 'rooms', 'suites', 'patterns'])(
  'src/%s is what is in the folder of that name (bun scripts/pieces.ts)',
  async (folder) => {
    const files = await standardFiles(`${root}/${folder}`)
    expect(readdirSync(`${root}/src/${folder}`).sort()).toEqual(Object.keys(files).sort())
    for (const [file, text] of Object.entries(files))
      expect(readFileSync(`${root}/src/${folder}/${file}`, 'utf8')).toBe(text)
  },
)

describe('the standard pieces', () => {
  test('are listed with a line each, their options and their text', async () => {
    const all = await standardPieces()
    expect(all.map(({ name, about }) => [name, about])).toEqual(Object.entries(STANDARD_PIECES))
    for (const { name, text, options } of all) {
      expect(text).toBe(readFileSync(`${root}/pieces/${name}.prop.ts`, 'utf8'))
      const count = Object.keys(options.properties).length
      const limit = name === 'kitchenrun' ? 18 : name === 'shelf' ? 10 : name === 'wallshelf' ? 9 : 8
      expect([name, count >= (SMALL.includes(name) ? 2 : 3) && count <= limit]).toEqual([name, true])
    }
    expect(await standardPiece('throne')).toBeUndefined()
    expect(await standardPiece('toString')).toBeUndefined()
  })

  test('mean the same by the names they share, so that they fit together', async () => {
    const shared = new Map<string, Option>()
    for (const { name, options } of await standardPieces())
      for (const key of ['wood', 'fabric', 'soft', 'metal', 'accent', 'era', 'cloth']) {
        const { description: _, means: __, ...option } = options.properties[key] ?? {}
        if (!Object.keys(option).length) continue
        const first = shared.get(key) ?? (option as Option)
        shared.set(key, first)
        expect([name, key, option]).toEqual([name, key, first])
      }
    expect(shared.size).toBe(7)
  })

  test('the seed changes the subject of a print as well as its colours', async () => {
    const { text } = (await standardPiece('picture'))!
    const drawings = new Set<string>()
    for (let seed = 1; seed <= 12; seed++) {
      const { parts, problems } = await checkProp(text, { seed })
      expect(problems).toEqual([])
      drawings.add(parts!.map((p) => p.name).join(','))
    }
    expect(drawings.size).toBeGreaterThanOrEqual(5)
  })

  // A fitted run has enough options for several separate checks.
  const batches = KINDS.flatMap((name) => {
    const count = name === 'kitchenrun' ? 6 : 1
    return Array.from({ length: count }, (_, index) => ({ name, index, count }))
  })
  test.each(batches)(
    '$name has its stated outer size and no faults across its options ($index)',
    async ({ name, index, count }) => {
      const { options, text } = (await standardPiece(name))!
      const ends = (option: OptionSchema): OptionValues[string][] => {
        if (option.means === 'piece') return [...pieceSuggestions(option)]
        if (!('type' in option)) return []
        if (option.type === 'boolean') return [true, false]
        if (option.type === 'string') return 'enum' in option ? [...option.enum] : ['#123456']
        return [option.minimum, option.maximum]
      }
      const all = Object.entries(options.properties)
      const least = Object.fromEntries(all.map(([key, option]) => [key, ends(option)[0]!]))
      const most = Object.fromEntries(all.map(([key, option]) => [key, ends(option).at(-1)!]))
      const sets: OptionValues[] = [{}, {}, {}, least, most]
      for (const [key, option] of all)
        for (const value of ends(option)) {
          sets.push({ [key]: value })
          // Try each shape, switch or count with each size at both ends as well as its default.
          if (value === option.default || 'format' in option) continue
          for (const axis of AXES) {
            const dimension = options.properties[axis]
            if (!dimension || axis === key || (AXES.includes(key) && key < axis)) continue
            for (const end of ends(dimension)) sets.push({ [key]: value, [axis]: end })
          }
        }
      for (const [seed, set] of sets.entries()) {
        if (seed % count !== index) continue
        const { problems, parts, size } = await checkProp(text, { options: set, seed })
        expect({ set, problems, some: parts && parts.length < (name === 'kitchenrun' ? 1200 : 450) }).toEqual({
          set,
          problems: [],
          some: true,
        })
        checkSize(name, options.properties, set, size!)
      }
    },
  )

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

    // One of the host that is wrong is told, and one of a look is no piece.
    const said = async (house: House, files: Files) => {
      const { problems, of } = await fillProps(house, files)
      const checked = checkHouse(house, { files, props: of })
      return [problems, checked].map((all) => all[0]?.message)
    }
    const long = 'object "my-chair": the file "chair" is longer than 150,000 letters'
    expect(await said(furnished(undefined, ['chair']), { chair: ' '.repeat(160_000) })).toEqual([long, long])
    const missing = 'house: the file "chair" is missing'
    expect(await said(furnished('chair', ['chair']), {})).toEqual([missing, missing])
  })

  test('stand for each other where a look says so, in one step', async () => {
    const own = "export default () => ({ parts: [part('mine', { shape: 'box', size: [1, 1, 1], surface: 'wood' })] })"
    const kinds = { armchair: 'sofa', sofa: 'bench', bench: 'own.prop.ts', chair: 'chair' }
    const house = furnished({ kinds }, ['armchair', 'sofa', 'bench', 'chair'])
    expect(validateHouse(house)).toEqual([])
    expect(filesOf(house).map(({ name }) => name)).toEqual(['sofa', 'bench', 'own.prop.ts', 'chair'])
    const names = async (house: House, files: Files) => {
      const { house: full, problems, of } = await fillProps(house, files)
      const checked = checkHouse(house, { files, props: of }).filter(({ severity }) => severity === 'error')
      expect([problems, checked]).toEqual([[], []])
      return full.objects.map(({ parts, name }) => name ?? parts![0]!.name)
    }
    expect(await names(house, { 'own.prop.ts': own })).toEqual(['Sofa', 'Bench', 'mine', 'Chair'])
    // The file of the host under a name is the piece of that name, whoever points there.
    expect(await names(house, { 'own.prop.ts': own, sofa: own })).toEqual(['mine', 'Bench', 'mine', 'Chair'])
    // An inner look gives back the piece that comes along.
    const [first] = house.objects
    const back = { ...house, objects: [{ ...first!, look: { kinds: { armchair: 'armchair' } } }] }
    expect(await names(back, {})).toEqual(['Armchair'])
    // Only for a kind of somebody's own nobody knows whether it is a room.
    const { problems, of } = await fillProps(furnished({ kinds: { throne: 'living' } }, ['throne']), {})
    const message = 'the file "living" is missing: a look names it for "throne", and no piece of this name comes along'
    expect(problems[0]!.message).toContain(message)
    const checked = checkHouse(furnished({ kinds: { throne: 'living' } }, ['throne']), { files: {}, props: of })
    expect(checked[0]!.message).toBe(problems[0]!.message)
  })

  test('frozen they are the same, with all that is on them', async () => {
    const house = furnished({ values: { wood: '#222222' } }, ['desk', 'shelf'])
    const { house: full } = await fillProps(house, {})
    const { house: whole, problems } = await freezeHouse(house, {})
    expect(problems).toEqual([])
    expect(whole.objects.map(({ parts }) => parts)).toEqual(full.objects.map(({ parts }) => parts))
    expect(Object.keys(whole.objects[0]!.recipe!.file!.files!)).toEqual(['books'])
    // Nobody asks for one that another file stands for.
    const asked: string[] = []
    const read = (name: string) => (asked.push(name), name === 'own.prop.ts' ? 'export default 3' : null)
    await freezeHouse(furnished({ kinds: { chair: 'own.prop.ts' } }, ['chair']), {}, { read })
    expect(asked).toEqual(['own.prop.ts'])
  })
})

test.each([
  ['gnome', 'Toadstool', 'sofa', 'fabric:#5f7f4a'],
  ['japanese', 'Zaisu', 'plant', '#536b42'],
  ['midcentury', 'Scoop chair', 'desk', 'wood:#86512f'],
])(
  'the look %s with pieces of its own furnishes a house that only names kinds',
  async (look, armchair, kind, surface) => {
    const folder = `${root}/examples/${look}`
    // The post town reads both its look and its pieces from examples/.
    const prefix = look === 'japanese' ? 'japanese/' : ''
    const files = new Map(readdirSync(folder).map((name) => [prefix + name, readFileSync(`${folder}/${name}`, 'utf8')]))
    const read = (name: string) => files.get(name) ?? null
    const house = furnished(`${prefix}${look}.look.json`, look === 'japanese' ? [...KINDS, 'screen'] : KINDS)
    const { house: full, problems, of } = await fillProps(house, await readFiles(house, read), { read })
    expect(problems).toEqual([])
    const own = [...new Set(house.objects.flatMap((object) => of(object)!.file ?? []))]
    expect(own.sort()).toEqual([...files.keys()].filter((name) => name.endsWith('.prop.ts')).sort())
    expect(full.objects.find(({ id }) => id === 'my-armchair')!.name).toBe(armchair)
    // The others are the standard ones in its colors.
    expect(JSON.stringify(full.objects.find(({ id }) => id === `my-${kind}`)!.parts)).toContain(surface)
    for (const name of own) {
      const options = (await propOptions(read(name)!)).schema!.properties
      const set = (end: 'minimum' | 'maximum') =>
        Object.fromEntries(Object.entries(options).flatMap(([key, one]) => ('maximum' in one ? [[key, one[end]]] : [])))
      const sets = [{}, set('maximum'), set('minimum')]
      for (let seed = 0; seed < 12; seed++) {
        const values = sets[seed % 3]!
        const { problems: wrong, size } = await checkProp(read(name)!, { seed, options: values })
        expect([name, seed, wrong]).toEqual([name, seed, []])
        checkSize(name, options, values, size!)
      }
    }
  },
)

test('dining on the floor puts a cushion at each side of the low table', async () => {
  const read = (name: string) =>
    name.startsWith('japanese/') ? readFileSync(`${root}/examples/${name}`, 'utf8') : null
  const room = bench()
  room.look = 'japanese/japanese.look.json'
  room.floors[0]!.rooms = [
    {
      id: 'dining',
      name: 'Dining',
      from: 'dining',
      seed: 3,
      options: { seats: 4, shape: 'round', corner: false },
      outline: [
        [0, 0],
        [5, 0],
        [5, 4],
        [0, 4],
      ],
      floor: 'planks',
      walls: 'plaster',
    },
  ]
  const { house, problems } = await fillProps(room, {}, { read })
  expect(problems).toEqual([])
  const table = house.objects.find(({ id }) => id === 'dining.table')!
  const top = table.parts!.find(({ name }) => name === 'top')!
  expect(top.at![2] + top.size![2]).toBeCloseTo(0.35)
  const cushions = house.objects.filter(({ name }) => name === 'Zabuton')
  expect(cushions).toHaveLength(4)
  for (const seat of cushions) {
    const [width, , high] = objectSize(seat)
    expect(high).toBeCloseTo(0.09)
    // The front of the cushion goes under the table, its centre stays outside.
    const distance = Math.hypot(seat.position[0] - table.position[0], seat.position[1] - table.position[1])
    const beyond = distance - top.size![0] / 2
    expect(beyond).toBeGreaterThan(0.1)
    expect(beyond).toBeLessThan(width / 2)
  }
})
