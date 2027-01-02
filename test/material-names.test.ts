import { expect, test } from 'bun:test'
import { bench, checkHouse, fillProps, onBench, propOptions, standardPiece, standardPieces } from '../src/index'

const oak = { from: 'wood', options: { kind: 'oak' } }

test('each color of each standard piece takes a material by name', async () => {
  const house = bench({ type: 'custom', from: 'table' })
  house.materials['my-oak'] = oak
  const base = onBench(house)!
  house.objects = (await standardPieces()).flatMap(({ name: from, options }) =>
    Object.entries(options.properties).flatMap(([key, option]) =>
      option.type === 'string' && !('enum' in option)
        ? [{ ...base, id: from + '-' + key, from, options: { [key]: 'my-oak' } }]
        : [],
    ),
  )
  const { of, problems } = await fillProps(house, {})
  expect(problems).toEqual([])
  expect(checkHouse(house, { props: of, placement: false })).toEqual([])
  for (const object of house.objects) {
    const prop = of(object)!
    expect(prop.parts?.length, object.id).toBeGreaterThan(0)
    expect(
      prop.controls.some(({ value }) => value === 'my-oak'),
      object.id,
    ).toBe(true)
  }
}, 30000)

test('the schema, a look and explicit settings see the same materials, even past 24 names', async () => {
  const house = bench({ type: 'custom', from: 'table' })
  house.materials = Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['board-' + i, { ...oak, seed: 1 }]))
  house.materials['my-oak'] = oak
  const { options, text } = (await standardPiece('table', house.materials))!
  const { schema } = await propOptions(text, house)
  expect(schema).toEqual(options)
  expect(schema!.properties.wood).toMatchObject({
    anyOf: [{ enum: expect.arrayContaining(['walnut', 'my-oak']) }, { format: 'color' }],
  })
  house.look = { values: { wood: 'board-29', soft: 'my-oak' } }
  const table = onBench(house)!
  table.options = { runner: true }
  const before = await fillProps(house, {})
  expect(before.problems).toEqual([])
  expect(new Set(before.of(table)!.parts!.map(({ surface }) => surface))).toEqual(new Set(['board-29', 'my-oak']))
  table.options.wood = 'my-oax'
  const { problems } = await fillProps(house, {}, { before })
  expect(problems[0]!.message).toContain('takes "my-oak",')
  expect(problems[0]!.path).toEqual(['objects', 0, 'options', 'wood'])
  table.options.wood = 'my-oak'
  const after = await fillProps(house, {}, { before })
  expect(after.of(table)!.parts!.every(({ surface }) => surface === 'my-oak')).toBe(true)
  delete house.materials['my-oak']
  expect((await fillProps(house, {}, { before: after })).problems[0]!.severity).toBe('error')
})
