import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  checkProp,
  findInStock,
  type Level,
  propOptions,
  ROLES,
  rolesOf,
  STANDARD_PIECES,
  STANDARD_ROOMS,
  STANDARD_SUITES,
  standardPiece,
  stockItem,
  TAGS,
} from '../src/index'
import { metaIn } from '../src/meta'
import { LAYOUTS, STOCK, styleOptions, STYLES } from '../src/scenery/index'

const root = resolve(import.meta.dir, '..')
const namesOf = (items: readonly { name: string }[]) => items.map(({ name }) => name)
const known: readonly string[] = Object.values(TAGS).flat()
const PIECE = (meta: string) => `export const meta = ${meta}
export default () => ({ parts: [part('seat', { shape: 'box', size: [0.4, 0.4, 0.4], at: [0, 0, 0], surface: 'wood' })] })
`

describe('the stock', () => {
  test('has all that comes along, each with a line, a role and tags others know', () => {
    const at = (level: Level) => namesOf(STOCK.filter((item) => item.level === level))
    expect(at('piece')).toEqual(Object.keys(STANDARD_PIECES))
    expect(at('suite')).toEqual(Object.keys(STANDARD_SUITES))
    expect(at('room')).toEqual(Object.keys(STANDARD_ROOMS))
    expect(at('style')).toEqual([...STYLES])
    expect(at('layout')).toEqual(Object.keys(LAYOUTS))
    for (const { level, name, ...meta } of STOCK) {
      expect([name, metaIn(meta, level).wrong]).toEqual([name, []])
      expect([name, meta.about !== '', meta.roles.length > 0]).toEqual([name, true, true])
      expect([name, meta.tags.filter((tag) => !known.includes(tag))]).toEqual([name, []])
    }
  })

  test('is found by a role, a wider one too, and tags only sort', () => {
    const seats = namesOf(findInStock(STOCK, { role: 'seat', tags: ['camp'] }))
    expect(seats[0]).toBe('campchair')
    expect(seats).toContain('sofa')
    expect(seats).not.toContain('table')
    // The very role comes before a narrower one that fits better.
    expect(namesOf(findInStock(STOCK, { role: 'table', text: 'desk drawers' }))[0]).toBe('table')
    const styles = findInStock(STOCK, { level: 'style', tags: ['harbour'] })
    expect([styles.length, styles[0]!.name]).toEqual([STYLES.length, 'harbour'])
    expect(namesOf(findInStock(STOCK, { text: 'Something for a camp' }))).toHaveLength(STOCK.length)
    expect(findInStock(STOCK, { role: 'throne' })).toEqual([])
    expect(findInStock(STOCK)).toEqual([...STOCK])
  })

  test.each([
    ['gnome', 'fairy-tale', 'toadstool'],
    ['midcentury', 'midcentury', 'scoopchair'],
    ['japanese', 'japanese', 'zaisu'],
  ])('takes the files of %s beside its own', async (look, tag, seat) => {
    const folder = `${root}/examples/${look}`
    const items = await Promise.all(
      readdirSync(folder)
        .filter((name) => /\.(prop\.ts|look\.json)$/.test(name))
        .map(async (name) => {
          const { item, problems } = await stockItem(name, readFileSync(`${folder}/${name}`, 'utf8'))
          expect([name, problems, item?.tags.filter((tag) => !known.includes(tag))]).toEqual([name, [], []])
          return item!
        }),
    )
    const [first] = findInStock([...STOCK, ...items], { role: 'armchair', tags: [tag] })
    expect(first!.name).toBe(seat + '.prop.ts')
  })
})

describe('what a file says about itself', () => {
  test('comes with its options', async () => {
    expect((await propOptions((await standardPiece('campchair'))!.text)).meta).toMatchObject({ roles: ['chair'] })
    expect((await styleOptions('harbour')).meta).toMatchObject({ roles: ['townhouse', 'warehouse', 'hall'] })
  })

  test('may be missing, and what is wrong with it is a warning with its line', async () => {
    const { schema, meta, problems } = await propOptions(
      PIECE("{\n  roles: ['chiar'],\n  tag: [],\n  tags: ['mid-century'] }"),
    )
    expect([schema !== undefined, meta]).toEqual([true, { about: '', roles: ['chiar'], tags: ['mid-century'] }])
    expect(problems.map(({ severity, line }) => [severity, line])).toEqual([
      ['warning', 3],
      ['warning', 2],
      ['warning', 4],
    ])
    expect(problems.map(({ message }) => message).join()).toMatch(/"tags".*"chair".*"midcentury"/)
    const checked = await checkProp(PIECE('3'))
    expect([checked.parts?.length, checked.problems.map(({ severity }) => severity)]).toEqual([1, ['warning']])
    expect((await stockItem('a.prop.ts', PIECE("{ about: '' }").split('\n').slice(1).join('\n'))).item).toBeUndefined()
    expect((await stockItem('a.look.json', '{')).problems).toEqual(['it is no JSON'])
    for (const text of ['[]', 'null', '7'])
      expect(await stockItem('a.look.json', text)).toEqual({ problems: [expect.stringContaining('a look is like')] })
    const room = `export const meta = { about: 'A hall' }\nconst tools = [thing, roomGrid, roomAreas]
      export default () => ({ things: [tools[0]('a', { from: 'sofa', place: {} })] })`
    expect(await stockItem('a.room.ts', room)).toMatchObject({ item: { about: 'A hall' }, problems: [] })
    expect((await stockItem('a.txt', '')).problems[0]).toContain('.prop.ts')
  })

  test('has its words once on each level', () => {
    for (const [level, groups] of Object.entries(ROLES)) {
      const all = Object.entries(groups).flatMap(([wide, narrow]) => [wide, ...narrow])
      expect(rolesOf(level as Level)).toEqual(all)
    }
    expect(new Set(known).size).toBe(known.length)
  })
})
