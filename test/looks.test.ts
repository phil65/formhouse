import { Glob } from 'bun'
import { describe, expect, test } from 'bun:test'
import { blankHouse } from '../src/house/blank'
import { adjusted } from '../src/agent/carpentry'
import {
  applyOps,
  bench,
  type Changes,
  type Control,
  checkHouse,
  checkProp,
  editWithProps,
  type Files,
  filesOf,
  fillProps,
  freezeHouse,
  type House,
  type HouseObject,
  type Look,
  objectSize,
  type P2,
  packHouse,
  type Part,
  type PropText,
  propText,
  validateHouse,
} from '../src/index'
import { lookIn, rolled } from '../src/house/look'
import { runProps } from '../src/props/fill'
import { STANDARD_PIECES } from '../src/props/standard'
import {
  checkScenery,
  freezeScenery,
  type GrowOptions,
  growScenery,
  lookOptions,
  type Scenery,
  STYLES as SHIPPED,
  styleOptions,
} from '../src/scenery/index'
import { CAMPS } from './homes'

const CHAIR = `export const options = {
  wood: { type: 'string', format: 'color', default: '#111111' },
  era: { type: 'string', enum: ['plain', 'rustic'], default: 'plain' },
  width: { type: 'number', minimum: 0.5, maximum: 1, default: 0.6 },
}
export default (where, dice, set) => ({ name: 'Chair', parts: [
  part('seat', { shape: 'box', size: [set.width, 0.5, 0.4], surface: set.wood }),
  part('back', { shape: 'box', size: [set.width, 0.05, 0.9], at: [0, 0.2, 0], surface: set.era === 'rustic' ? 'wood' : 'metal' }),
  put('cushion', { from: 'cushion', options: { wide: 0.4 }, at: [0, 0, 0.4] }),
] })`
const CUSHION = `export const options = {
  wide: { type: 'number', minimum: 0.1, maximum: 0.5, default: 0.3 },
  soft: { type: 'string', format: 'color', default: '#222222' },
}
export default (where, dice, set) => ({ parts: [
  part('pad', { shape: 'cushion', size: [set.wide, 0.4, 0.1], surface: set.soft, rotate: dice.between('turn', -9, 9) }),
  part('button', { shape: 'sphere', size: [0.03, 0.03, 0.03], at: [0, 0, 0.09], surface: 'metal' }),
] })`
const ROUND = `export const options = { soft: { type: 'string', format: 'color', default: '#333333' } }
export default (where, dice, set) => ({ parts: [part('pad', { shape: 'cylinder', size: [0.3, 0.3, 0.1], surface: set.soft })] })`
const DESK = `export default () => ({ parts: [
  part('top', { shape: 'box', size: [1, 0.6, 0.05], at: [0, 0, 0.7], surface: 'wood' }),
  put('books', { from: 'books', at: [0, 0, 0.75] }),
] })`
const DISK: Files = { 'chair.prop.ts': CHAIR, cushion: CUSHION, 'round.prop.ts': ROUND }

type Made = Exclude<PropText, { problem: string }>
type Given = Partial<HouseObject> & { id: string }
const chair = (more: Partial<HouseObject> = {}): Given => ({ id: 'chair', from: 'chair.prop.ts', ...more })
const furnished = (look: House['look'], ...things: Given[]): House => {
  const house = bench()
  const outline: P2[] = [[-3, -3], [3, -3], [3, 3], [-3, 3]] // prettier-ignore
  house.floors[0]!.rooms = [{ id: 'room', name: 'Room', outline, floor: 'planks', walls: '#ffffff' }]
  const objects = things.map((one): HouseObject => {
    return { type: 'custom', floor: 'bench', position: [0, 0], rotation: 0, ...one }
  })
  return { ...house, ...(look !== undefined && { look }), objects }
}
const fill = async (house: House, files: Files = DISK) => {
  expect(validateHouse(house)).toEqual([])
  const { house: full, problems, ...rest } = await fillProps(house, files)
  const parts = full.objects.map((one) => Object.fromEntries((one.parts ?? []).map((part) => [part.name!, part])))
  return { ...rest, full, parts, said: problems.map(({ message }) => message), problems }
}
const BROWN = '#8a5f38'
const RED = '#b3261e'

const [first] = Object.keys(STANDARD_PIECES)

describe('a look', () => {
  test('gives each piece what it has an option for, and what stands on it, too', async () => {
    const look: Look = { values: { wood: BROWN, era: 'rustic', soft: RED, width: 7, pitch: 50 } }
    const { parts, said } = await fill(furnished(look, chair()))
    expect(said).toEqual([])
    const [{ seat, back, 'cushion.pad': pad }] = parts as [Record<string, Part>]
    expect([seat!.surface, back!.surface, pad!.surface]).toEqual([BROWN, 'wood', RED])
    // 7 m is no width it takes.
    expect(seat!.size![0]).toBe(0.6)
  })

  test('reaches an option of another name that says so, and one that takes texts and colors', async () => {
    const text = `export const options = {
  legs: { type: 'string', anyOf: [{ enum: ['dark', 'pale'] }, { format: 'color' }], default: 'dark', look: 'wood' },
}
export default (where, dice, { legs }) => ({ parts: [part('leg', { shape: 'box', size: [0.1, 0.1, 0.4], surface: { dark: '#222222', pale: '#dddddd' }[legs] ?? 'wood:' + legs })] })`
    const legOf = async (look?: Look, options?: HouseObject['options']) => {
      const { parts, controls, problems } = await checkProp(text, {
        ...(look && { look }),
        ...(options && { options }),
      })
      expect(problems).toEqual([])
      const [{ kind, options: choices, value, initial }] = controls as [Control]
      expect([kind, initial]).toEqual(['choice', 'dark'])
      return [parts![0]!.surface, value, choices]
    }
    expect(await legOf()).toEqual(['#222222', 'dark', ['dark', 'pale']])
    expect(await legOf({ values: { wood: BROWN } })).toEqual([`wood:${BROWN}`, BROWN, ['dark', 'pale', BROWN]])
    expect(await legOf({ values: { wood: BROWN } }, { legs: 'pale' })).toEqual(['#dddddd', 'pale', ['dark', 'pale']])
  })

  test('is laid over by one further in, name by name; what is asked for wins', async () => {
    const house = furnished(
      { values: { wood: BROWN, era: 'rustic' } },
      chair(),
      chair({ id: 'b', look: { values: { wood: '#aa0000' } } }),
      chair({ id: 'c', look: { values: { wood: '#aa0000' } }, options: { wood: '#bb0000' } }),
      chair({ id: 'd', floor: undefined }),
    )
    house.floors[0]!.rooms[0]!.look = { values: { wood: '#cc0000' } }
    const { parts } = await fill(house)
    expect(parts.map(({ seat }) => seat!.surface)).toEqual(['#cc0000', '#aa0000', '#bb0000', BROWN])
    expect(parts.map(({ back }) => back!.surface)).toEqual(['wood', 'wood', 'wood', 'wood'])
  })

  test('has one of a list for the whole house', async () => {
    const wood = ['#100000', '#200000', '#300000', '#400000', '#500000']
    const things = ['a', 'b', 'c', 'd'].map((id) => chair({ id }))
    const { parts } = await fill(furnished({ values: { wood } }, ...things))
    const found = new Set(parts.map(({ seat }) => seat!.surface))
    expect(found.size).toBe(1)
    expect(wood).toContain([...found][0]!)
  })

  test('has each as often as its weight says, and never one with none', () => {
    const look: Look = {
      values: { era: { rustic: 8, classic: 2, modern: 0 }, width: { 0.8: 1, 1.2: 1 }, gold: { true: 1 } },
      kinds: { stool: { 'round.prop.ts': 3, stool: 1 } },
    }
    const all = Array.from({ length: 1000 }, (_, i) => rolled(look, `house-${i}`))
    const share = (is: (one: (typeof all)[number]) => boolean) => all.filter(is).length / all.length
    expect(share(({ values }) => values.era === 'rustic')).toBeCloseTo(0.8, 1)
    expect(share(({ values }) => values.era === 'modern')).toBe(0)
    expect(share(({ kinds }) => kinds.stool === 'stool')).toBeCloseTo(0.25, 1)
    // What a name in it says is a number or a yes, as an option wants it.
    expect(new Set(all.map(({ values }) => values.width))).toEqual(new Set([0.8, 1.2]))
    expect(share(({ values }) => values.gold === true)).toBe(1)
    expect(rolled(look, 'house-1')).toEqual(all[1]!)
    // A name of a file stays one, and so does a text that only looks like a number.
    const odd = rolled({ values: { size: { '01': 1 } }, kinds: { living: { '1.2': 1 } } }, 'a')
    expect(odd).toEqual({ values: { size: '01' }, kinds: { living: '1.2' } })
  })

  test('says which file stands for a kind; what that one has no option for falls away', async () => {
    const look: Look = { kinds: { cushion: 'round.prop.ts', armchair: 'chair.prop.ts' } }
    const house = furnished(look, { id: 'a', from: 'armchair', options: { width: 0.8, gold: true } })
    const { parts, said, puts, of, full } = await fill(house)
    expect(said).toEqual([])
    expect(parts[0]!['cushion.pad']!.shape).toBe('cylinder')
    expect(objectSize(full.objects[0]!)[0]).toBe(0.8)
    expect(puts).toEqual(['chair.prop.ts', 'round.prop.ts'])
    expect(of(house.objects[0]!)!.faults.map(({ severity, message }) => [severity, message])).toEqual([
      ['warning', expect.stringContaining('has no option "gold"')],
    ])
    expect(filesOf(house).map(({ name }) => name)).toEqual(['chair.prop.ts'])
  })

  test('without one a kind is a file of the host, or it is told what to write', async () => {
    const { said, parts } = await fill(furnished(undefined, { id: 'a', from: 'throne' }, { id: 'b', from: 'cushion' }))
    expect(said).toEqual([
      expect.stringContaining(
        'object "a": the file "throne" is missing: no look says which file stands for this kind, as in "kinds": {"throne": "my-throne.prop.ts"}, and none of this name comes along: there are ' +
          `${first}, `,
      ),
    ])
    expect(parts[1]!.pad).toBeDefined()
  })

  test('has one of several files for a kind, the same for the whole house', async () => {
    const seats = ['one', 'two', 'three', 'four', 'five'].map((name) => `${name}.prop.ts`)
    const files = { ...DISK, ...Object.fromEntries(seats.map((name) => [name, ROUND])) }
    const stools = ['a', 'b', 'c'].map((id) => ({ id, from: 'stool' }))
    const house = furnished({ kinds: { stool: seats, cushion: ['round.prop.ts'] } }, chair(), ...stools)
    // Another list in one of them is for that one alone.
    house.objects.push({ ...house.objects[1]!, id: 'd', look: { kinds: { stool: ['chair.prop.ts'] } } })
    const { of, said, parts } = await fill(house, files)
    expect(said).toEqual([])
    expect(parts[0]!['cushion.pad']!.shape).toBe('cylinder')
    const [, a, b, c, d] = house.objects.map((object) => of(object)!.file)
    expect(seats).toContain(a!)
    expect([b, c, d]).toEqual([a, a, 'chair.prop.ts'])
    // The host is asked for the one it is, not for the others.
    const props = filesOf(house).flatMap(({ name, kind }) => (kind === 'prop' ? [name] : []))
    expect(props).toEqual(['chair.prop.ts', a!])
    expect((await fill(house, { ...DISK, [a!]: ROUND })).said).toEqual([])
    // The kinds don't all take the one at the same place of their lists.
    const kinds = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`k${i}`, seats]))
    const many = furnished({ kinds }, ...Object.keys(kinds).map((from) => ({ id: from, from })))
    expect(filesOf(many).length).toBeGreaterThan(1)
  })

  test('in a file may have a list, too: what it is comes through `read`, or is in `puts`', async () => {
    const look = JSON.stringify({ kinds: { stool: ['one.prop.ts', 'two.prop.ts'], armchair: 'sofa' } })
    const files: Files = { 'seats.look.json': look }
    const disk: Files = { 'one.prop.ts': ROUND, 'two.prop.ts': CUSHION }
    const house = furnished('seats.look.json', { id: 'a', from: 'stool' }, { id: 'b', from: 'armchair' })
    expect(filesOf(house).map(({ name }) => name)).toEqual(['seats.look.json'])
    const first = await fillProps(house, files)
    expect(first.puts).toHaveLength(2)
    expect(first.puts[1]).toBe('sofa')
    const next = await fillProps(house, { ...files, ...Object.fromEntries(first.puts.map((name) => [name, disk[name]])) }) // prettier-ignore
    expect(next.problems).toEqual([])
    const asked: string[] = []
    const read = (name: string) => (asked.push(name), disk[name])
    const { house: full } = await fillProps(house, files, { read })
    expect(asked).toEqual(first.puts)
    expect(full).toEqual(next.house)
  })

  test('may be a file; what is wrong in it is told with its line, and the rest counts', async () => {
    const text = `{
  "values": { "wood": "${BROWN}", "era": { "a": "b" } },
  "kind": {},
  "kinds": { "cushion": "round" }
}`
    const house = furnished('rustic.look.json', chair())
    expect(filesOf(house).map(({ name, kind, uses }) => [name, kind, uses[0]!.path, uses[0]!.ids])).toEqual([
      ['rustic.look.json', 'look', ['look'], ['chair']],
      ['chair.prop.ts', 'prop', ['objects', '0', 'from'], ['chair']],
    ])
    const files = { ...DISK, 'rustic.look.json': text }
    const { problems, said, parts, of } = await fill(house, files)
    expect(said).toEqual([
      expect.stringContaining('house: the file "rustic.look.json", line 2: values: era must say how often'),
      'house: the file "rustic.look.json", line 3: no field is called "kind"; did you mean "kinds"?',
      expect.stringContaining('house: the file "rustic.look.json", line 4: kinds: cushion must be the name of a file'),
    ])
    expect(problems[0]).toMatchObject({ severity: 'warning', path: ['look'], kind: 'file' })
    expect(parts[0]!.seat!.surface).toBe(BROWN)
    const checked = checkHouse(house, { files, props: of }).map(({ message }) => message)
    expect(checked.filter((one) => one.includes('rustic'))).toEqual(said)
    const gone = await fill(house)
    expect(gone.said).toEqual(['house: the file "rustic.look.json" is missing'])
    expect(gone.parts[0]!.seat).toBeDefined()
    // Another text of the same look: the chair is made again.
    const next = await fillProps(
      house,
      { ...files, 'rustic.look.json': '{"values": {"wood": "#010101"}}' },
      { before: { of } },
    )
    expect(next.house.objects[0]!.parts![0]!.surface).toBe('#010101')
  })

  test('is checked where it is written', () => {
    const wrong = (look: unknown) => validateHouse({ ...furnished(undefined), look })[0]
    expect(wrong({ values: { wood: [] } })).toContain('values: wood must be a number, a text, true or false, or a list')
    expect(wrong({ colors: {} })).toContain('no field is called "colors"')
    expect(wrong({ kinds: { 'a.prop.ts': 'b.prop.ts' } })).toContain('must be a word such as armchair')
    expect(wrong({ values: { era: { rustic: 8, classic: 2 } } })).toBeUndefined()
    for (const era of [{}, { rustic: 0 }, { rustic: -1, classic: 2 }, { rustic: 'often' }])
      expect(wrong({ values: { era } })).toContain('values: era must say how often each of up to 24 is there')
    expect(wrong({ kinds: { armchair: { sofa: 0 } } })).toContain('as in {"armchair": 3, "toadstool.prop.ts": 1}')
    const file = '{\n "values": {\n  "top": { "wood": 1 },\n  "wood": { "oak": -1 }\n }\n}'
    expect(lookIn(file).wrong.map(({ line }) => line)).toEqual([4])
    expect(wrong({ kinds: { sofa: { sofaa: 1 } } })).toContain('did you mean "sofa"?')
    const kind = (armchair: unknown) => wrong({ kinds: { armchair } })
    expect(['sofa', 'armchair', 'a.prop.ts', ['a.prop.ts', 'sofa']].map(kind)).toEqual(Array(4).fill(undefined))
    for (const value of [[], [3], [['sofa']], Array(25).fill('sofa'), 3, ''])
      expect(kind(value)).toContain('kinds: armchair must be the name of a file such as "toadstool.prop.ts"')
    expect(kind([])).toContain('or a list of up to 24 of these, got []')
    expect(kind(['a.prop.ts', 'sofaa'])).toContain('and "sofaa" is neither; did you mean "sofa"?')
    expect(kind('qqqqqq')).toContain(`and "qqqqqq" is neither; there are ${first}, `)
    // A room is no piece. What a kind of somebody's own is for nobody knows here.
    expect(kind('living')).toContain('"living" is neither')
    expect(wrong({ kinds: { living: 'sofa' } })).toContain('"cosy.room.ts" or of a room that comes along')
    expect(wrong({ kinds: { lounge: 'living', throne: 'armchair', study: 'living' } })).toBeUndefined()
    const own = furnished(undefined, { id: 'a', from: undefined, look: {}, parts: [] })
    expect(validateHouse(own).join()).toContain('look is for a piece from a file')
  })

  test('that an edit changes makes the pieces anew', async () => {
    const house = furnished(undefined, chair())
    const op = { op: 'set', id: 'house', item: { look: { values: { wood: BROWN } } } }
    const { house: next, of } = await editWithProps(house, [op], (name) => DISK[name])
    expect(of(next.objects[0]!)!.parts![0]!.surface).toBe(BROWN)
  })
})

describe('changes by hand to a piece', () => {
  const changedBy = (changes: Changes) => fill(furnished(undefined, chair({ changes })))

  test('are laid over it: nothing else is another one', async () => {
    const plain = (await fill(furnished(undefined, chair()))).parts[0]!
    const { parts, said } = await changedBy({
      seat: { surface: RED },
      back: 'none',
      cushion: { at: [0.1, 0, 0.4], options: { soft: RED }, changes: { button: 'none' } },
    })
    expect(said).toEqual([])
    const pad = { ...plain['cushion.pad']!, surface: RED, at: [0.1, 0, 0.4] }
    expect(parts[0]!).toEqual({ seat: { ...plain.seat!, surface: RED }, 'cushion.pad': pad } as never)
  })

  test('another file, seed or look for what stands on it', async () => {
    const shape = async (changes: Changes) => (await changedBy(changes)).parts[0]!['cushion.pad']!
    const plain = await shape({})
    expect((await shape({ cushion: { from: 'round.prop.ts' } })).shape).toBe('cylinder')
    expect((await shape({ cushion: { seed: 4 } })).rotate).not.toEqual(plain.rotate!)
    expect(await shape({ cushion: { look: { values: { soft: RED } } } })).toEqual({ ...plain, surface: RED })
  })

  test('that do nothing or are wrong are told by their names, and the rest is there', async () => {
    const { problems, parts, of, full } = await changedBy({
      leg: 'none',
      seat: { surface: 'a:b:c' },
      cushion: { at: 3, changes: {} },
    })
    expect(problems.map(({ message, severity, path }) => [message, severity, path])).toEqual([
      [expect.stringContaining('object "chair": changes "seat": surface must be'), 'error', ['objects', 0, 'changes', 'seat']], // prettier-ignore
      [expect.stringContaining('changes "cushion": at must be [x, y, z] in metres'), 'error', ['objects', 0, 'changes', 'cushion']], // prettier-ignore
      ['object "chair": changes "leg": there is none (any more), so this does nothing; there is seat, back, cushion', 'warning', ['objects', 0, 'changes', 'leg']], // prettier-ignore
    ])
    expect(Object.keys(parts[0]!)).toHaveLength(4)
    const house = furnished(undefined, chair({ changes: { cushion: { changes: { zip: 'none' } } } }))
    const deeper = await fill(house)
    expect(deeper.said).toEqual([expect.stringContaining('changes "cushion.zip": there is none (any more)')])
    expect(checkHouse(house, { props: deeper.of }).map(({ message }) => message)).toContain(deeper.said[0]!)
    expect(of(full.objects[0]!)).toBeDefined()
    expect((await changedBy({ cushion: { from: 'gone.prop.ts' } })).said).toEqual([
      'object "chair": changes "cushion": the file "gone.prop.ts" is missing',
    ])
    expect((await changedBy({ seat: 'none', back: 'none', cushion: 'none' })).said[0]).toContain('has nothing left')
    const emptied = await fill(
      furnished(undefined, chair({ changes: { cushion: { changes: { pad: 'none', button: 'none' } } } })),
    )
    expect(emptied.said).toEqual(['object "chair": changes "cushion": has nothing left with these changes'])
    expect(emptied.problems[0]!.path).toEqual(['objects', 0, 'changes', 'cushion'])
  })

  test('one that can not be done leaves what stands on it as it was; null is what it is without', async () => {
    const [{ 'cushion.pad': before }] = (await fill(furnished(undefined, chair()))).parts as [Record<string, Part>]
    const wrong = async (cushion: Changes[string]) => {
      const { parts, said } = await fill(furnished(undefined, chair({ changes: { cushion } })))
      return { pad: parts[0]!['cushion.pad'], said }
    }
    for (const change of [{ options: { wide: 9 } }, { from: 'gone' }, { from: 'chair.prop.ts' }]) {
      const { pad, said } = await wrong(change)
      expect(pad).toEqual(before!)
      expect(said).toEqual([expect.stringContaining('object "chair": changes "cushion": ')])
    }
    const { pad, said } = await wrong({ at: null, turn: null })
    expect(said).toEqual([])
    expect(pad!.at![2]).toBe(0)
  })

  test('a list in one is rolled for each house', async () => {
    const soft = ['#100000', '#200000', '#300000', '#400000', '#500000', '#600000']
    const make = (roll: string) => {
      const thing = {
        ...furnished(undefined, chair({ seed: 1, changes: { cushion: { look: { values: { soft } } } } })).objects[0]!,
      }
      return { thing, roll }
    }
    const all = ['a', 'b', 'c', 'd', 'e', 'f'].map(make)
    const around = (thing: object) => ({ high: 2.5, looks: [], ...all.find((one) => one.thing === thing)!, seed: 1 })
    const of = await runProps(
      all.map(({ thing }) => thing),
      DISK,
      { around: around as never },
    )
    const found = all.map(({ thing }) => of(thing)!.parts!.find(({ name }) => name === 'cushion.pad')!.surface)
    expect(new Set(found).size).toBeGreaterThan(1)
  })

  test('are checked as they are written, however deep', () => {
    const wrong = (changes: unknown) => validateHouse(furnished(undefined, chair({ changes: changes as Changes })))[0]
    expect(wrong({ seat: 3 })).toContain('"seat" is "none", or the fields that are different, got 3')
    expect(wrong({ a: { changes: { b: { options: { c: [] } } } } })).toContain('"b" has options that are no numbers')
    let deep: Changes = { a: 'none' }
    for (let i = 0; i < 9; i++) deep = { a: { changes: deep } }
    expect(wrong(deep)).toContain('at most 6 changes in each other')
  })

  test('a piece without a place yet comes into a room with a look from a file', async () => {
    const house = furnished(undefined)
    house.floors[0]!.rooms[0]!.look = 'rustic.look.json'
    const files: Files = { ...DISK, 'rustic.look.json': JSON.stringify({ values: { wood: BROWN } }) }
    const item = { ...chair(), type: 'custom', place: { center: true } }
    const { house: next } = await editWithProps(house, [{ op: 'add', to: 'room', item }], (name) => files[name])
    expect((await fill(next, files)).parts[0]!.seat!.surface).toBe(BROWN)
  })

  test('go when another file is named, and the look stays', () => {
    const house = furnished(undefined, chair({ look: { values: { soft: RED } }, changes: { back: 'none' }, seed: 3 }))
    const item = { from: 'round.prop.ts' }
    const [next] = applyOps(house, [{ op: 'set', id: 'chair', item }]).house.objects
    expect([next!.changes, next!.seed, next!.look]).toEqual([undefined, undefined, { values: { soft: RED } }])
  })
})

test('a file by itself is tried with a look and changes', async () => {
  const look = { values: { wood: BROWN, era: 3 }, kinds: { cushion: 'round.prop.ts' } }
  const { parts, problems } = await checkProp(CHAIR, { look, changes: { back: 'none' }, files: DISK })
  expect(parts!.map(({ name, surface }) => [name, surface])).toEqual([
    ['seat', BROWN],
    ['cushion.pad', '#333333'],
  ])
  expect(problems.filter(({ severity }) => severity === 'error')).toEqual([])
})

describe('frozen', () => {
  const look: Look = { values: { wood: [BROWN, RED], era: 'rustic' }, kinds: { cushion: 'round.prop.ts' } }
  const changes: Changes = { back: { size: [0.6, 0.05, 1.1] }, cushion: { look: 'soft.look.json' } }
  const files: Files = { ...DISK, 'soft.look.json': '{"values": {"soft": "#abcdef"}}' }

  test('a house has the same pieces, complete, and their sliders', async () => {
    const house = furnished(look, chair({ changes, options: { width: 0.7 } }), chair({ id: 'b' }))
    house.floors[0]!.rooms[0]!.look = { values: { soft: '#fedcba' } }
    const { full } = await fill(house, files)
    const { house: frozen, problems } = await freezeHouse(house, files)
    expect(problems).toEqual([])
    expect(frozen.objects.map(({ parts }) => parts!)).toEqual(full.objects.map(({ parts }) => parts!))
    // Nothing hears a look any more.
    expect(JSON.stringify([frozen.look, frozen.floors])).not.toContain('look')
    expect(validateHouse(JSON.parse(packHouse({ name: 'x', house: frozen, original: frozen })).house)).toEqual([])
    const wider = await adjusted(frozen.objects[0]!, { width: 0.9 }, undefined)
    const asked = await fill(furnished(look, chair({ changes, options: { width: 0.9 } })), files)
    // The room's color is the one that got in between.
    const plain = (parts: HouseObject['parts']) => parts!.map(({ name, size, shape }) => [name, size, shape])
    expect(plain(wider!.parts)).toEqual(plain(asked.full.objects[0]!.parts))
    expect(wider!.parts[0]!.surface).toBe(full.objects[0]!.parts![0]!.surface!)
  })

  test('one of a list and a piece of another name stay what they are', async () => {
    const list = ['round.prop.ts', 'chair.prop.ts', 'other.prop.ts']
    const all: Files = { ...DISK, 'other.prop.ts': ROUND, 'desk.prop.ts': DESK }
    const own = { kinds: { stool: list, armchair: 'sofa', books: 'vase' } }
    const things = [{ from: 'stool' }, { from: 'armchair' }, { from: 'desk.prop.ts' }]
    const house = furnished(own, ...things.map((one, i) => ({ id: `t${i}`, ...one })))
    const { full, of } = await fill(house, all)
    const { house: frozen, problems } = await freezeHouse(house, all)
    expect(problems).toEqual([])
    expect(validateHouse(frozen)).toEqual([])
    expect(frozen.objects.map(({ parts }) => parts!)).toEqual(full.objects.map(({ parts }) => parts!))
    const file = of(house.objects[0]!)!.file!
    expect(list).toContain(file)
    const look = { values: {}, kinds: { ...own.kinds, stool: file } }
    expect(frozen.objects.map(({ recipe }) => recipe!.file!.look)).toEqual([look, look, look])
    expect(Object.keys(frozen.objects[2]!.recipe!.file!.files!)).toEqual(['vase'])
    for (const object of frozen.objects) {
      const { text, fixed, ...given } = (await propText(object)) as Made
      expect(fixed).toBeUndefined()
      expect((await checkProp(text, given)).parts).toEqual(object.parts!)
    }
    // And with its sliders.
    const wider = await adjusted(frozen.objects[1]!, { width: 2.2 }, undefined)
    const asked = await fill(furnished(own, { id: 't1', from: 'armchair', options: { width: 2.2 } }))
    expect(wider!.parts).toEqual(asked.full.objects[0]!.parts!)
  })

  test('the looks of a house, a room and a thing together may have more names than one', async () => {
    const names = (letter: string) => ({
      values: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [letter + i, i])),
    })
    const house = furnished(names('a'), chair({ look: names('b') }))
    const { house: whole } = await freezeHouse(house, DISK)
    expect(validateHouse(whole)).toEqual([])
  })

  test('a piece gives back its file with its look and changes', async () => {
    const house = furnished(look, chair({ changes }), chair({ id: 'b' }))
    const { house: one } = await freezeHouse(house, files, { ids: ['chair'] })
    expect([one.objects.map(({ from }) => from), one.look]).toEqual([[undefined, 'chair.prop.ts'], look])
    const { text, look: own, changes: back, fixed, files: others } = (await propText(one.objects[0]!)) as Made
    expect([text, back, fixed]).toEqual([CHAIR, changes, undefined])
    expect(Object.keys(others!).sort()).toEqual(['round.prop.ts', 'soft.look.json'])
    const again = await fill(furnished(undefined, chair({ look: own!, changes: back! })), files)
    expect(again.full.objects[0]!.parts!).toEqual(one.objects[0]!.parts!)
  })
})

describe('in a place', () => {
  const PLACE: Scenery = {
    seed: 3,
    style: 'fachwerk',
    ground: { size: 140 },
    village: { houses: 6, ways: ['A'] },
    trees: 3,
  }
  const BOX = `export const options = {
  walls: { type: 'string', enum: ['white', 'red'], default: 'white' },
  high: { type: 'number', minimum: 2, maximum: 5, default: 3 },
}
export default (plot, dice, set) => {
  const outline = [[1, 1], [7, 1], [7, 7], [1, 7]]
  return {
    version: 1, name: 'Box',
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [0, 0, plot.wide, plot.deep], zones: [] },
    materials: {},
    floors: [{ id: 'ground', name: 'Ground', height: set.high,
      walls: outline.map((from, i) => ({ id: 'wall-' + i, from, to: outline[(i + 1) % 4], thickness: 0.3, exterior: true, surface: set.walls, openings: [] })),
      rooms: [{ id: 'room', name: 'Room', outline, floor: 'planks', walls: '#ffffff' }] }],
    roofs: [{ id: 'roof', type: 'flat', rect: [1, 1, 7, 7], eaves: set.high, pitch: 0, overhang: 0, surface: 'gravel', items: [] }],
    objects: [{ id: 'seat', type: 'custom', from: 'cushion', floor: 'ground', position: [3, 3], rotation: 0 }],
  }
}`
  const STYLES: Record<string, string> = { box: BOX, broken: `${BOX}\n)` }
  const options: GrowOptions = { styleOf: (name) => STYLES[name], read: (name) => DISK[name] }
  const grow = async (more: Partial<Scenery> = {}, with_ = options) => {
    const { grown, problems, style } = await growScenery({ ...PLACE, ...more }, with_)
    const said = [...problems, ...style].map(({ message }) => message)
    return { grown: grown!, said, problems, style, house: (id: string) => grown!.houses.find((one) => one.id === id)! }
  }
  const wallOf = ({ house }: { house: House }) => house.floors[0]!.walls[0]!.surface

  test('its look sets the options of the style, unless the file does', async () => {
    const look: Look = { values: { walls: 'red', high: 4 } }
    const { grown, said } = await grow({ style: 'box', look })
    expect(said).toEqual([])
    expect(new Set(grown.houses.map(wallOf))).toEqual(new Set(['red']))
    const asked = await grow({ style: 'box', look, options: { walls: 'white' } })
    expect(asked.grown.houses.map(({ house }) => [wallOf({ house }), house.floors[0]!.height])).toEqual(
      Array(6).fill(['white', 4]),
    )
    const mixed = await grow({ style: 'box', village: { houses: 20 }, ground: { size: 200 }, look: { values: { walls: ['red', 'white'] } } }) // prettier-ignore
    expect(new Set(mixed.grown.houses.map(wallOf)).size).toBe(2)
    // The one that is built in hears it, too.
    const dark = await grow({ look: { values: { beams: 'black', roofs: 'tiled' } } })
    expect(dark.grown).toEqual((await grow({ options: { beams: 'black' } })).grown)
  })

  test.each([...SHIPPED])(
    '%s takes the common names, as colors of its materials, and changes nothing else',
    async (style) => {
      const values = { walls: '#e8b830', roof: '#2f6f8f', wood: '#b3261e', accent: '#1f8a5f' }
      // Of these only some houses have wood or cloth.
      const houses = ['downtown', 'festival'].includes(style) ? 14 : 6
      const at = { style, seed: 7, village: { houses, ways: ['A'] }, ground: { size: 200 } }
      const [plain, bright] = [await grow(at), await grow({ ...at, look: { values } })]
      expect(bright.said).toEqual([])
      const text = JSON.stringify(bright.grown)
      // Tents are of cloth, and the walls of `log` are wood.
      const usual = { walls: 'plaster', roof: 'rooftiles', wood: 'wood', accent: 'wood' }
      const cloth = { walls: 'fabric', roof: 'fabric', accent: 'fabric' }
      const town = { walls: 'brick|concrete', roof: 'gravel', wood: 'planks', accent: 'lacquer' }
      const own = {
        ...{ tents: cloth, festival: cloth, machiya: { accent: 'fabric' }, log: { walls: 'wood' } },
        frontier: { walls: 'planks' },
        boathouse: { walls: 'planks' },
        ...{ downtown: town, brownstone: { ...town, wood: 'wood' }, warehouse: town },
        castle: { walls: 'stone', roof: 'rooftiles|metal' },
        greenhouse: { walls: 'brick', roof: 'glass' },
        pagoda: { accent: 'metal' },
        station: { walls: 'brick', roof: 'metal' },
        windmill: { walls: 'brick', roof: 'planks' },
      }
      const materials = { ...usual, ...own[style as keyof typeof own] }
      for (const [name, material] of Object.entries(materials))
        // The window frames of `harbour` are painted in plain colors.
        expect(text).toMatch(new RegExp(`"((${material}):|)${values[name as keyof typeof values]}"`))
      const shapes = (one: string) => one.replace(/(?:\w+:)?#[0-9a-f]{6}|rooftiles(?=")/g, '')
      const bodies = ({ grown }: typeof plain) =>
        grown.houses.map(({ at: place, walls, house: { floors, roofs } }) =>
          shapes(JSON.stringify([place, walls, floors, roofs])),
        )
      expect(bodies(bright)).toEqual(bodies(plain))
      // No plaster is left as it was.
      const isTown = ['downtown', 'brownstone', 'warehouse'].includes(style)
      const outside = bright.grown.houses.flatMap(({ house }) =>
        // The sides of a row, where neighbours stand, are of cheap bricks.
        house.floors.flatMap(({ walls }) => (isTown ? walls.slice(0, 1) : walls).map(({ surface }) => surface)),
      )
      const made =
        style === 'log'
          ? ['wood']
          : style === 'castle'
            ? ['stone']
            : ['plaster', 'brick', ...(isTown ? ['concrete'] : [])]
      if (['frontier', 'boathouse'].includes(style)) made.push('planks')
      const first = outside.filter((surface) => made.some((one) => surface?.startsWith(one)))
      if (!CAMPS.includes(style) && style !== 'playground')
        expect(first.filter((surface) => surface?.endsWith(values.walls)).length).toBeGreaterThan(first.length / 2)
      // Words go on working, one a house with a list.
      const list = await grow({ ...at, look: { values: { walls: ['#112233', '#445566'] } } })
      expect(['#112233', '#445566'].map((color) => JSON.stringify(list.grown).includes(color))).toEqual([true, true])
      const { schema } = await styleOptions(style)
      const words = {
        tents: 'striped',
        festival: 'white',
        machiya: 'white',
        suburb: 'warm',
        downtown: 'brick',
        brownstone: 'painted',
      }
      const word = words[style as keyof typeof words] ?? 'yellow'
      const heard = lookOptions(schema!, { values: { ...values, walls: ['#112233', word, 'no such word', 3] } })
      expect(Object.values(heard).flat().sort()).toEqual([
        '#112233',
        '#1f8a5f',
        '#2f6f8f',
        '#b3261e',
        ...['mixed', word].sort(),
      ])
    },
  )

  test("a look's names reach the options that take them, and their own names are stronger", async () => {
    const { schema } = await styleOptions('fachwerk')
    const of = (values: Look['values']) => lookOptions(schema!, { values })
    expect(of({ wood: '#123456', cloth: '#111111' })).toEqual({ beams: '#123456' })
    expect(of({ wood: '#123456', beams: 'black' })).toEqual({ beams: 'black' })
    // One that doesn't fit doesn't count.
    expect(of({ wood: '#123456', beams: 'pink', walls: ['pink'] })).toEqual({ beams: '#123456' })
    expect(lookOptions(schema!, '{"values": {"roof": "#345678", "wood": ["#111111", "#222222"]}}')).toEqual({
      beams: ['#111111', '#222222'],
      roof: '#345678',
    })
    // What a house gets when the list gives it one that doesn't fit.
    expect(of({ wood: '#123456', beams: ['black', 'pink'], walls: ['white', 'pink'] })).toEqual({
      beams: ['black', '#123456'],
      walls: ['white', 'mixed'],
    })
    expect(lookOptions(schema!, 'no look')).toEqual({})
  })

  test('the pieces in its houses are made, in its look; without their files they are left out', async () => {
    const look: Look = { values: { soft: ['#123456', '#654321'] } }
    const { grown, said } = await grow({ style: 'box', village: { houses: 12 }, look })
    expect(said).toEqual([])
    const seats = grown.houses.map(({ house }) => house.objects[0]!)
    expect(seats.every(({ from, parts }) => from === undefined && parts!.length === 2)).toBe(true)
    expect(new Set(seats.map(({ parts }) => parts![0]!.surface)).size).toBe(2)
    expect(new Set(seats.map(({ parts }) => parts![0]!.rotate)).size).toBeGreaterThan(6)
    for (const { house } of grown.houses) expect(checkHouse(house, { placement: false })).toEqual([])
    const without = await grow({ style: 'box' }, { styleOf: options.styleOf! })
    expect(without.style).toEqual([
      { severity: 'warning', message: expect.stringContaining('the file "cushion" is missing'), plots: expect.any(Array) as string[] }, // prettier-ignore
    ])
    expect(without.style[0]!.plots).toHaveLength(6)
    expect(without.grown.houses[0]!.house.objects).toEqual([])
  })

  test('one of several files for a kind goes by the house, and a plot may say another', async () => {
    const kinds = { cushion: ['round.prop.ts', 'books'] }
    const styleOf = () => BOX.replace(
      "position: [3, 3], rotation: 0 }",
      "position: [3, 3], rotation: 0 }, { id: 'other', type: 'custom', from: 'cushion', floor: 'ground', position: [5, 5], rotation: 0 }",
    ) // prettier-ignore
    const place = { style: 'own', village: { houses: 14 }, ground: { size: 200 }, look: { kinds } }
    const with_ = { ...options, styleOf }
    const { grown, said } = await grow(place, with_)
    expect(said).toEqual([])
    const names = ({ house }: { house: House }) => house.objects.map(({ parts }) => parts!.map(({ name }) => name))
    const all = grown.houses.map(names)
    for (const [seat, other] of all) expect(seat).toEqual(other!)
    expect(new Set(all.map((one) => JSON.stringify(one))).size).toBe(2)
    const { id } = grown.houses[0]!
    const scenery = { ...place, changes: { [id]: { look: { kinds: { cushion: 'vase' } } } } }
    const { grown: next, said: wrong } = await grow(scenery, with_)
    expect(wrong).toEqual([])
    expect(next.houses.slice(1)).toEqual(grown.houses.slice(1))
    expect(names(next.houses[0]!)[0]).toEqual(['vase'])
    const frozen = freezeScenery({ ...PLACE, ...scenery }, next)
    expect(checkScenery(frozen, { styles: ['own'] })).toEqual([])
    expect((await grow(frozen, { styleOf })).grown).toEqual(next)
  })

  test('changes to one house leave all others as they were', async () => {
    const before = await grow()
    const [first, second, third] = before.grown.houses.map(({ id }) => id) as [string, string, string]
    const { grown, said, house } = await grow({
      changes: {
        [first]: { name: 'Mill', changes: { 'front-door': { surface: RED }, chimney: 'none' } },
        [second]: { from: 'box', options: { walls: 'red' }, changes: { seat: { look: { values: { soft: RED } } } } },
        [third]: { look: { values: { beams: 'red' } }, options: { walls: 'white' } },
      },
    })
    expect(said).toEqual([])
    // Another house has another garden: test/scenery.test.ts.
    expect({ ...grown, outside: undefined, houses: grown.houses.slice(3) }).toEqual({
      ...before.grown,
      outside: undefined,
      houses: before.grown.houses.slice(3),
    })
    const old = before.house(first).house
    const now = house(first).house
    expect(now.name).toBe('Mill')
    expect(now.roofs[0]!.items).toEqual([])
    const doors = (one: House) => one.floors.flatMap(({ walls }) => walls.flatMap(({ openings }) => openings))
    expect(doors(now).find(({ id }) => id === 'front-door')!.surface).toBe(RED)
    expect(doors(now).filter(({ id }) => id !== 'front-door')).toEqual(
      doors(old).filter(({ id }) => id !== 'front-door'),
    )
    expect(house(second)).toMatchObject({ inPlot: true, house: { name: 'Box' } })
    expect(house(second).house.objects[0]!.parts![0]!.surface).toBe(RED)
    expect(JSON.stringify(house(third).house)).not.toEqual(JSON.stringify(before.house(third).house))
  })

  test('a change that is wrong or does nothing is told, and the house stays', async () => {
    const before = await grow()
    const [first, second, third, fourth] = before.grown.houses.map(({ id }) => id) as [string, string, string, string]
    const { grown, problems } = await grow({
      look: 'gone.look.json',
      changes: {
        [first]: { from: 'tower' },
        [second]: { from: 'broken' },
        [third]: { options: { gold: true } },
        [fourth]: {
          changes: { tower: 'none', ground: { height: 99 }, 'front-door': { width: 90 }, roof: { changes: {} } },
        },
      },
    })
    expect(grown).toEqual(before.grown)
    const at = (id: string) => ['changes', id]
    expect(problems.map(({ message, severity, path }) => [message, severity, path])).toEqual([
      ['look: the file "gone.look.json" is missing', 'warning', ['look']],
      [`changes "${first}": there is no style "tower"; it stays a house of "fachwerk"`, 'warning', [...at(first), 'from']],
      [expect.stringContaining(`changes "${second}": the style "broken" can't be used: line `), 'warning', [...at(second), 'from']],
      [expect.stringContaining(`changes "${third}": options: the style "fachwerk" has no option "gold"`), 'warning', [...at(third), 'options', 'gold']],
      [expect.stringContaining(`changes "${fourth}", "tower": there is none (any more)`), 'warning', [...at(fourth), 'changes', 'tower']],
      [expect.stringContaining(`changes "${fourth}", "ground": `), 'warning', [...at(fourth), 'changes', 'ground']],
      [expect.stringContaining(`changes "${fourth}", "front-door": `), 'warning', [...at(fourth), 'changes', 'front-door']],
      [expect.stringContaining('has nothing in it that could have changes'), 'warning', [...at(fourth), 'changes', 'roof']],
    ]) // prettier-ignore
    const known = checkScenery({
      ...PLACE,
      changes: { [first]: { from: 'tower' }, [third]: { options: { gold: true } } },
    })
    expect(known.map(({ message }) => message)).toEqual([problems[1]!.message, problems[3]!.message])
  })

  test('a changed piece that can not be made or has no room is as the style made it', async () => {
    const big = CUSHION.replace('size: [set.wide, 0.4, 0.1]', 'size: [30, 0.4, 0.1]')
    const files: Files = { ...DISK, 'big.prop.ts': big }
    const with_ = { ...options, read: (name: string) => files[name] }
    const before = await grow({ style: 'box' }, with_)
    const ids = before.grown.houses.map(({ id }) => id)
    const seat = [{ options: { wide: 99 } }, { from: 'gone.prop.ts' }, { from: 'big.prop.ts' }]
    const changes = Object.fromEntries(
      seat.map((one, i) => [ids[i]!, { changes: { seat: one, room: { name: 'Hall' } } }]),
    )
    const { grown, problems, style } = await grow({ style: 'box', changes }, with_)
    expect(style).toEqual([])
    expect(problems.map(({ path, message }) => [path, message])).toEqual([
      [
        ['changes', ids[0]!, 'changes', 'seat'],
        expect.stringContaining('takes a number from 0.1 to 0.5 for wide, got 99'),
      ],
      [['changes', ids[1]!, 'changes', 'seat'], expect.stringContaining('the file "gone.prop.ts" is missing')],
      [['changes', ids[2]!, 'changes', 'seat'], expect.stringContaining('object "seat" reaches')],
    ])
    expect(grown.houses.map(({ house }) => house.objects)).toEqual(
      before.grown.houses.map(({ house }) => house.objects),
    )
    expect(grown.houses.map(({ house }) => house.floors[0]!.rooms[0]!.name).slice(0, 4)).toEqual([
      'Hall',
      'Hall',
      'Hall',
      'Room',
    ])
  })

  test('another file has other options, looks from files count, and parts that are none are told', async () => {
    const style = BOX.replace(
      "from: 'cushion',",
      "from: 'pouf', look: 'pouf.look.json', options: { wide: 0.4 }, changes: { pad: { at: [0, 0, 1] } },",
    )
    const pouf = JSON.stringify({ kinds: { pouf: 'pad.prop.ts' }, values: { soft: '#0000aa', wide: 7 } })
    const with_ = {
      styleOf: () => style,
      read: (name: string) => ({ ...DISK, 'pouf.look.json': pouf, 'pad.prop.ts': CUSHION })[name],
    }
    const { grown: before } = await grow({ style: 'own' }, with_)
    const [a, b, c, d] = before.houses.map(({ id }) => id) as [string, string, string, string]
    const {
      grown,
      problems,
      style: wrong,
    } = await grow(
      {
        style: 'own',
        changes: {
          [a]: { changes: { seat: { look: { values: { soft: RED } }, changes: { pad: { rotate: 0 } } } } },
          [b]: { changes: { seat: { from: 'round.prop.ts' } } },
          [c]: { changes: { seat: { look: 'gone.look.json' }, room: { look: 'gone.look.json' } } },
          [d]: { changes: { seat: { parts: 42, changes: { pad: 'none' } } } },
        },
      },
      with_,
    )
    expect(wrong).toEqual([])
    const pads = grown.houses.map(({ house }) => house.objects[0]!.parts![0]!)
    expect(pads[0]).toMatchObject({ surface: RED, at: [0, 0, 1], rotate: 0 })
    expect(pads[1]).toMatchObject({ shape: 'cylinder', surface: '#0000aa' })
    expect(pads.slice(2)).toEqual(before.houses.slice(2).map(({ house }) => house.objects[0]!.parts![0]!))
    expect(problems.map(({ path }) => path)).toEqual([
      ['changes', c, 'changes', 'seat'],
      ['changes', c, 'changes', 'room'],
      ['changes', d, 'changes', 'seat'],
    ])
    const { style: told } = await grow({ style: 'own' }, { ...with_, read: (name) => DISK[name] })
    expect(told[0]).toMatchObject({
      severity: 'warning',
      message: 'object "seat": the file "pouf.look.json" is missing',
    })
  })

  test('frozen it grows as it was, whatever made it', async () => {
    const scenery: Scenery = { ...PLACE, look: { values: { soft: ['#123456', '#654321'], beams: 'red' } } }
    const { grown: first } = await grow(scenery)
    const [a, b, c] = first.houses.map(({ id }) => id) as [string, string, string]
    scenery.changes = { [a]: { from: 'box' }, [b]: { from: 'coast', seed: 4 }, [c]: { changes: { chimney: 'none' } } }
    const { grown, said } = await grow(scenery)
    expect(said).toEqual([])
    const frozen = JSON.parse(JSON.stringify(freezeScenery(scenery, grown))) as Scenery
    expect(checkScenery(frozen)).toEqual([])
    // No style, no file is asked for, and another look does nothing.
    const again = await grow({ ...frozen, look: { values: { beams: 'black' } } }, {})
    expect(again.said).toEqual([])
    expect(JSON.stringify(again.grown)).toBe(JSON.stringify(grown))
    const one = freezeScenery(scenery, grown, [c])
    expect([one.changes![a], Object.keys(one.changes![c]!)]).toEqual([{ from: 'box' }, ['house']])
    expect(JSON.stringify((await grow(one)).grown)).toBe(JSON.stringify(grown))
  })

  test('a house made by hand stands in a plot with its front to the way', async () => {
    const { grown } = await grow({ style: 'box' })
    const { id, house } = grown.houses[0]!
    const { grown: next, said } = await grow({ changes: { [id]: { house, name: 'Mine' } } })
    expect(said).toEqual([])
    expect(next.houses[0]).toMatchObject({ id, house: { name: 'Mine' } })
    const wrong = (change: unknown) => checkScenery({ ...PLACE, changes: { [id]: change } })[0]!.message
    expect(wrong({ house: { ...house, floors: [] } })).toContain(`changes "${id}": its house can't be used: `)
    expect(wrong({ house, options: {} })).toContain('has a finished house, for which options does nothing')
    expect(wrong({ inPlot: true })).toContain('inPlot is for a finished house')
  })
})

test('the places made of a sentence are right, and so are their looks', async () => {
  const names = [...new Glob('*.scenery.yaml').scanSync('examples/places')]
  expect(names.length).toBeGreaterThan(9)
  for (const name of names) {
    const scenery = Bun.YAML.parse(await Bun.file(`examples/places/${name}`).text()) as { look: string }
    expect([name, checkScenery(scenery)]).toEqual([name, []])
    expect([name, lookIn(await Bun.file(`examples/places/${scenery.look}`).text()).wrong]).toEqual([name, []])
  }
})

test('a look that breaks nothing new can be set while a piece is broken, and one that repairs it, too', async () => {
  const home = blankHouse('Home', { floor: 'Ground', room: 'Room' })
  const chair = { type: 'custom' as const, from: 'chair', floor: 'ground', position: [3, 3] as [number, number], rotation: 0 } // prettier-ignore
  home.objects = [
    { ...chair, id: 'chair' },
    { ...chair, id: 'odd', from: 'gone.prop.ts', position: [6, 3] },
  ]
  const look = (value: unknown, on = home) => editWithProps(on, [{ op: 'set', id: 'house', item: { look: value } }], async () => undefined) // prettier-ignore
  const { house } = await look({ values: { wood: '#86512f' } })
  await expect(look({ kinds: { chair: 'none.prop.ts' } })).rejects.toThrow('none.prop.ts')
  expect((await look(null, { ...house, look: { kinds: { chair: 'none.prop.ts' } } })).house.look).toBeUndefined()
})
