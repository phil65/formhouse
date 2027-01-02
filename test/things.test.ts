import { describe, expect, test } from 'bun:test'
import { adjusted } from '../src/agent/carpentry'
import {
  bench,
  checkHouse,
  checkProp,
  checkRoom,
  checkSuite,
  type Files,
  fillProps,
  freezeHouse,
  type House,
  type HouseObject,
  packHouse,
  partsSize,
  propOptions,
  propText,
  resizeObject,
  restyleObject,
  standardPiece,
  unpackHouse,
  validateHouse,
} from '../src/index'

const TROPHY = `export const options = {
  height: { type: 'number', minimum: 0.12, maximum: 0.5, multipleOf: 0.02, default: 0.2 },
} as const
export default (_: unknown, _d: unknown, set: { height: number }) => ({
  name: 'Trophy',
  parts: [
    part('foot', { shape: 'box', size: [0.1, 0.1, 0.04], surface: 'wood' }),
    part('cup', { shape: 'cylinder', size: [0.12, 0.12, set.height - 0.04], at: [0, 0, 0.04], surface: 'gold' }),
  ],
})`

const TALL = `export const options = {
  width: { type: 'number', minimum: 0.15, maximum: 0.6, multipleOf: 0.05, default: 0.4 },
  depth: { type: 'number', minimum: 0.1, maximum: 0.4, multipleOf: 0.05, default: 0.15 },
  height: { type: 'number', minimum: 0.15, maximum: 0.6, multipleOf: 0.05, default: 0.45 },
} as const
export default (_: unknown, _d: unknown, set: { width: number; depth: number; height: number }) => ({
  parts: [part('block', { shape: 'box', size: [set.width, set.depth, set.height], surface: 'wood' })],
})`

const FIXED_RECT = `export default () => ({
  parts: [part('bar', { shape: 'box', size: [0.4, 0.14, 0.18], surface: 'wood' })],
})`

const HOLDER = `export const options = {
  things: { type: 'string', enum: ['none', 'vase', 'books'], default: 'none', means: 'piece' },
  top: { type: 'string', enum: ['none', 'vase'], default: 'none', means: 'piece' },
  width: { type: 'number', minimum: 0.6, maximum: 1.4, multipleOf: 0.1, default: 1.0 },
} as const
export default (_: unknown, _d: unknown, set: { things: unknown; top: unknown; width: number }) => ({
  parts: [
    part('board', { shape: 'box', size: [set.width, 0.3, 0.04], surface: 'wood' }),
    ...(set.things === 'none'
      ? []
      : Array.from({ length: 6 }, (_, i) =>
          put('spot ' + (i + 1), { from: set.things as never, at: [-0.4 + i * 0.16, 0, 0.04] }),
        )),
    ...(set.top === 'none' ? [] : [put('top', { from: set.top as never, at: [0, 0, 0.04] })]),
  ],
})`

function withThing(thing: Partial<HouseObject> & { id: string }, look?: House['look']): House {
  const house = bench()
  house.floors[0]!.rooms = [
    {
      id: 'room',
      name: 'Room',
      outline: [
        [0, 0],
        [6, 0],
        [6, 5],
        [0, 5],
      ],
      floor: 'planks',
      walls: '#ffffff',
    },
  ]
  house.objects = [{ type: 'custom', floor: 'bench', position: [3, 2.5], rotation: 0, ...thing }]
  if (look !== undefined) house.look = look
  return house
}

describe('options with means: "piece"', () => {
  test('declarations allow multiple piece options and show suggestions in controls', async () => {
    const { schema, problems } = await propOptions(HOLDER)
    expect(problems).toEqual([])
    expect(schema!.properties.things!.means).toBe('piece')
    expect(schema!.properties.top!.means).toBe('piece')

    const bad = await propOptions(
      `export const options = { a: { type: 'boolean', default: true, means: 'piece' } }\nexport default () => ({ parts: [part('x', { shape: 'box', size: [1, 1, 1], surface: 'wood' })] })`,
    )
    expect(bad.problems[0]!.message).toContain('only a list of texts can have means "piece"')

    const checked = await checkProp(HOLDER, {
      options: { things: { vase: 3, 'trophy.prop.ts': 1 } },
      files: { 'trophy.prop.ts': TROPHY },
    })
    expect(checked.problems).toEqual([])
    const ctrl = checked.controls.find((c) => c.name === 'things')!
    expect(ctrl).toEqual({
      name: 'things',
      kind: 'choice',
      means: 'piece',
      options: ['none', 'vase', 'books'],
      value: { vase: 3, 'trophy.prop.ts': 1 },
      initial: 'none',
    })

    // restyleObject still refuses "piece".
    const h = withThing({ id: 's', from: 'shelf' })
    await expect(restyleObject(h, 's', { piece: 'vase' } as never)).rejects.toThrow(
      'use color, material or era instead of "piece"',
    )
  })

  test('name, list, weights: same seed same thing, two spots differ, host files and look kinds work', async () => {
    const files: Files = { 'holder.prop.ts': HOLDER, 'trophy.prop.ts': TROPHY }
    const run = (options: HouseObject['options'], seed: number | string = 1, look?: House['look']) =>
      fillProps(withThing({ id: 'h', from: 'holder.prop.ts', options, seed }, look), files)

    // Single name
    const single = await run({ things: 'trophy.prop.ts' })
    expect(single.problems).toEqual([])
    expect(single.house.objects[0]!.parts!.filter((p) => p.name?.endsWith('.cup'))).toHaveLength(6)

    // List: deterministic by seed, two spots differ
    const listA = await run({ things: ['vase', 'trophy.prop.ts'] }, 7)
    const listB = await run({ things: ['vase', 'trophy.prop.ts'] }, 7)
    expect(listA.problems).toEqual([])
    expect(listA.house.objects[0]!.parts).toEqual(listB.house.objects[0]!.parts)
    const names = listA.house.objects[0]!.parts!.map((p) => p.name!)
    expect(names.some((n) => n.endsWith('.cup'))).toBe(true)
    expect(names.some((n) => n.endsWith('.vase'))).toBe(true)

    // Different piece seeds give different rolls even when the piece itself never calls dice.
    const seen = new Set<string>()
    for (let s = 1; s <= 12; s++) {
      const r = await run({ things: ['vase', 'trophy.prop.ts'] }, s)
      seen.add(
        r.house.objects[0]!.parts!.map((p) => p.name!)
          .filter((n) => n.startsWith('spot 1.'))
          .join(','),
      )
    }
    expect(seen.size).toBe(2)

    // Weights: zero weight never appears, positive weight always appears
    const onlyTrophy = await run({ things: { vase: 0, 'trophy.prop.ts': 5 } }, 3)
    expect(onlyTrophy.problems).toEqual([])
    expect(onlyTrophy.house.objects[0]!.parts!.filter((p) => p.name?.endsWith('.cup'))).toHaveLength(6)

    // Look kinds apply to piece options just like from.
    const viaKind = await run({ things: { award: 3, vase: 1 } }, 2, { kinds: { award: 'trophy.prop.ts' } })
    expect(viaKind.problems).toEqual([])
    expect(viaKind.house.objects[0]!.parts!.some((p) => p.name?.endsWith('.cup'))).toBe(true)
  })

  test('unknown piece name reports from error at that option; non-piece options refuse lists and weights', async () => {
    const house = withThing({ id: 's', from: 'shelf', options: { things: { vase: 2, nope: 1 } } })
    expect(validateHouse(house)).toEqual([])
    const { problems, of } = await fillProps(house, {})
    expect(problems).toHaveLength(1)
    expect(problems[0]!.message).toContain('the file "nope" is missing')
    expect(problems[0]!.path).toEqual(['objects', 0, 'options', 'things'])
    expect(checkHouse(house, { props: of })[0]).toMatchObject({
      path: ['objects', 0, 'options', 'things'],
      message: expect.stringContaining('the file "nope" is missing'),
    })

    // Missing host file is still reported in puts so two-pass hosts can read it.
    const hostMissing = withThing({ id: 's', from: 'shelf', options: { things: 'custom.prop.ts' } })
    const res = await fillProps(hostMissing, {})
    expect(res.problems[0]!.message).toContain('the file "custom.prop.ts" is missing')
    expect(res.puts).toContain('custom.prop.ts')

    // Lists and weights are rejected on regular options.
    const badCover = withThing({ id: 's', from: 'shelf', options: { covers: ['mixed', 'accent'] } })
    const coverRes = await fillProps(badCover, {})
    expect(coverRes.problems[0]!.path).toEqual(['objects', 0, 'options', 'covers'])
    expect(coverRes.problems[0]!.message).toContain('takes "mixed" or "accent" for covers')

    const badWeights = withThing({ id: 's', from: 'shelf', options: { covers: { mixed: 2 } } })
    expect((await fillProps(badWeights, {})).problems[0]!.path).toEqual(['objects', 0, 'options', 'covers'])

    // Invalid weights / empty lists fail validateHouse.
    expect(validateHouse(withThing({ id: 's', from: 'shelf', options: { things: [] } }))[0]).toContain(
      'options must be',
    )
    expect(validateHouse(withThing({ id: 's', from: 'shelf', options: { things: { vase: 0 } } }))[0]).toContain(
      'options must be',
    )
    expect(validateHouse(withThing({ id: 's', from: 'shelf', options: { things: { vase: -1 } } }))[0]).toContain(
      'options must be',
    )
  })

  test('circles and nesting depth stop as before', async () => {
    const self = await fillProps(withThing({ id: 's', from: 'shelf', options: { full: 0, things: 'shelf' } }), {})
    expect(self.problems.some((p) => p.message.includes('the file "shelf" would stand on itself'))).toBe(true)

    const nest = (next: string) => `export const options = {
      item: { type: 'string', enum: ['none', 'vase'], default: 'none', means: 'piece' },
    } as const
    export default (_: unknown, _d: unknown, set: { item: unknown }) => ({
      parts: [
        part('b', { shape: 'box', size: [0.2, 0.2, 0.2], surface: 'wood' }),
        put('child', { from: '${next}', options: set.item === 'none' ? {} : { item: set.item as never } }),
      ],
    })`
    const leaf = `export default () => ({ parts: [part('x', { shape: 'box', size: [0.1, 0.1, 0.1], surface: 'wood' })] })`
    const files: Files = {
      'a.prop.ts': nest('b.prop.ts'),
      'b.prop.ts': nest('c.prop.ts'),
      'c.prop.ts': nest('d.prop.ts'),
      'd.prop.ts': nest('e.prop.ts'),
      'e.prop.ts': leaf,
    }
    const tooDeep = await fillProps(withThing({ id: 'a', from: 'a.prop.ts' }), files)
    expect(tooDeep.problems.some((p) => p.message.includes('at most 3 pieces can stand on each other'))).toBe(true)
  })

  test('a look with weights hands piece options on unrolled while rolling normal options once', async () => {
    const look = { values: { things: { vase: 3, books: 2 }, covers: ['mixed', 'accent'] } }
    const house = withThing({ id: 's', from: 'shelf', options: { full: 0 }, seed: 2 }, look)
    const { house: full, problems, of } = await fillProps(house, {})
    expect(problems).toEqual([])
    const names = full.objects[0]!.parts!.map((p) => p.name!)
    // Both vases and books appear across spots on the same shelf.
    expect(names.some((n) => n.includes('.vase'))).toBe(true)
    expect(names.some((n) => n.includes('.cover'))).toBe(true)
    // Look on the prop keeps unrolled weights for things and a single rolled value for covers.
    const propLook = of(house.objects[0]!)!.look!
    expect(propLook.values!.things).toEqual({ vase: 3, books: 2 })
    expect(typeof propLook.values!.covers).toBe('string')
  })

  test('freezeHouse, adjusted, resizeObject and propText keep piece weights and bundled files', async () => {
    const files: Files = { 'trophy.prop.ts': TROPHY }
    const read = (name: string) => files[name] ?? null
    const house = withThing({
      id: 's',
      from: 'shelf',
      seed: 5,
      options: { full: 0, width: 0.9, things: { vase: 100, 'trophy.prop.ts': 1 } },
    })
    // Freeze bundles trophy.prop.ts even when low weight means it may not have been rolled yet.
    const { house: frozen, problems } = await freezeHouse(house, {}, { read })
    expect(problems).toEqual([])
    expect(checkHouse(frozen).filter((p) => p.severity === 'error')).toEqual([])
    const obj = frozen.objects[0]!
    expect(obj.recipe!.values.things).toEqual({ vase: 100, 'trophy.prop.ts': 1 })
    expect(obj.recipe!.file!.files!['trophy.prop.ts']).toBe(TROPHY)

    // Pack and unpack preserves the recipe cleanly.
    const unpacked = unpackHouse(packHouse({ name: 't', house: frozen, original: frozen }))
    expect(unpacked.house.objects[0]!.recipe).toEqual(obj.recipe!)

    // Moving a slider via adjusted keeps things intact.
    const wider = await adjusted(obj, { width: 1.4 }, undefined)
    expect(wider).toBeDefined()
    expect(wider!.recipe.values.things).toEqual({ vase: 100, 'trophy.prop.ts': 1 })
    expect(partsSize(wider!.parts)[0]).toBeCloseTo(1.4, 2)

    // resizeObject on both named and frozen keeps things intact.
    const resizedNamed = await resizeObject(house, 's', { width: 1.2 }, { read })
    expect(resizedNamed.house.objects[0]!.options!.things).toEqual({ vase: 100, 'trophy.prop.ts': 1 })
    expect(resizedNamed.size[0]).toBeCloseTo(1.2, 2)

    const resizedFrozen = await resizeObject(frozen, 's', { width: 1.2 }, { read })
    expect(resizedFrozen.house.objects[0]!.recipe!.values.things).toEqual({ vase: 100, 'trophy.prop.ts': 1 })
    expect(resizedFrozen.size[0]).toBeCloseTo(1.2, 2)

    // propText round-trips options and bundled files.
    const back = await propText(obj)
    if (back.problem !== undefined) throw new Error(back.problem)
    expect(back.options.things).toEqual({ vase: 100, 'trophy.prop.ts': 1 })
    expect(back.files!['trophy.prop.ts']).toBe(TROPHY)
  })
})

describe('put() with within: [width, depth, height]', () => {
  const frame = (putCall: string) => `export default () => ({
    parts: [
      part('base', { shape: 'box', size: [0.8, 0.4, 0.04], surface: 'wood' }),
      ${putCall},
    ],
  })`

  test('auto-sizes pieces with axis options to fit, leaves smaller ones alone, respects hand-given options', async () => {
    // Larger than room -> shrinks width and height via axis options (flooring to step 0.05).
    const shrunk = await checkProp(
      frame(`put('item', { from: 'tall.prop.ts', at: [0, 0, 0.04], within: [0.28, 0.2, 0.33] })`),
      { files: { 'tall.prop.ts': TALL } },
    )
    expect(shrunk.problems).toEqual([])
    const block = shrunk.parts!.find((p) => p.name === 'item.block')!
    // 0.28 floored to step 0.05 -> 0.25; depth 0.15 <= 0.2 stays 0.15; 0.33 floored to 0.05 -> 0.30.
    expect(block.size).toEqual([0.25, 0.15, 0.3])

    // Smaller than room -> stays at its default size.
    const kept = await checkProp(
      frame(`put('item', { from: 'tall.prop.ts', at: [0, 0, 0.04], within: [0.8, 0.4, 0.8] })`),
      { files: { 'tall.prop.ts': TALL } },
    )
    expect(kept.problems).toEqual([])
    expect(kept.parts!.find((p) => p.name === 'item.block')!.size).toEqual([0.4, 0.15, 0.45])

    // Hand-given option is stronger: not overridden, so item is left out with warning.
    const forced = await checkProp(
      frame(
        `put('item', { from: 'tall.prop.ts', options: { height: 0.45 }, at: [0, 0, 0.04], within: [0.5, 0.3, 0.3] })`,
      ),
      { files: { 'tall.prop.ts': TALL } },
    )
    expect(forced.parts!.some((p) => p.name === 'item.block')).toBe(false)
    expect(forced.problems).toEqual([
      expect.objectContaining({
        severity: 'warning',
        fit: true,
        message: 'item: tall.prop.ts is 0.45 m high, here are 0.30 m',
      }),
    ])
    expect(forced.problems[0]!.option).toBeUndefined()
  })

  test('omits pieces that still cannot fit with exact warning sizes, and counts turn', async () => {
    // Even at minimum height (0.15), width minimum 0.15 > 0.10 -> omitted with warning.
    const tooSmall = await checkProp(
      frame(`put('item', { from: 'tall.prop.ts', at: [0, 0, 0.04], within: [0.1, 0.2, 0.2] })`),
      { files: { 'tall.prop.ts': TALL } },
    )
    expect(tooSmall.parts!.some((p) => p.name === 'item.block')).toBe(false)
    expect(tooSmall.problems[0]!.message).toBe('item: tall.prop.ts is 0.15 m wide, here are 0.10 m')

    // Turn counts: 0.4 x 0.14 fits [0.45, 0.2, 0.3] at turn 0, fails at turn 90.
    const straight = await checkProp(
      frame(`put('item', { from: 'rect.prop.ts', at: [0, 0, 0.04], turn: 0, within: [0.45, 0.2, 0.3] })`),
      { files: { 'rect.prop.ts': FIXED_RECT } },
    )
    expect(straight.problems).toEqual([])
    expect(straight.parts!.some((p) => p.name === 'item.bar')).toBe(true)

    const turned = await checkProp(
      frame(`put('item', { from: 'rect.prop.ts', at: [0, 0, 0.04], turn: 90, within: [0.45, 0.2, 0.3] })`),
      { files: { 'rect.prop.ts': FIXED_RECT } },
    )
    expect(turned.parts!.some((p) => p.name === 'item.bar')).toBe(false)
    expect(turned.problems[0]!.message).toBe('item: rect.prop.ts is 0.40 m deep, here are 0.20 m')

    // With axis options, turn 90 shrinks width to fit room's depth.
    const turnedFit = await checkProp(
      frame(`put('item', { from: 'tall.prop.ts', at: [0, 0, 0.04], turn: 90, within: [0.3, 0.26, 0.5] })`),
      { files: { 'tall.prop.ts': TALL } },
    )
    expect(turnedFit.problems).toEqual([])
    expect(turnedFit.parts!.find((p) => p.name === 'item.block')!.size).toEqual([0.25, 0.15, 0.45])

    // Scales on a standard shelf: too tall and deep, omitted with warning in fillProps/checkHouse.
    const h = withThing({ id: 's', from: 'shelf', options: { full: 0, things: 'scales' } })
    const res = await fillProps(h, {})
    expect(res.problems.some((p) => p.severity === 'warning' && p.message.includes('scales is'))).toBe(true)
    expect(res.house.objects[0]!.parts!.some((p) => p.name?.startsWith('thing '))).toBe(false)
  })
})

describe('shelf, wallshelf and plinth with piece options', () => {
  test('keep exact default hashes', async () => {
    const expected = {
      shelf: '9a4a3c3ce63ba28c',
      wallshelf: '4dc5ec7d0673f26a',
      plinth: '119d8f70667ba751',
    }
    for (const [name, hash] of Object.entries(expected)) {
      const { text } = (await standardPiece(name))!
      const { parts, problems } = await checkProp(text, { seed: 1 })
      expect(problems).toEqual([])
      expect(Bun.hash(JSON.stringify(parts)).toString(16)).toBe(hash)
    }
  })

  test('shelf fills boards side by side at full: 0 and mixes with books at full: 0.4', async () => {
    const { text } = (await standardPiece('shelf'))!
    const allThings = await checkProp(text, { seed: 2, options: { full: 0, things: { vase: 2, books: 1 } } })
    expect(allThings.problems).toEqual([])
    const vases = allThings.parts!.filter((p) => p.name?.endsWith('.vase'))
    const books = allThings.parts!.filter((p) => p.name?.endsWith('.cover 1'))
    expect(vases.length).toBeGreaterThan(0)
    expect(books.length).toBeGreaterThan(0)
    // Nothing sticks past the shelf's outer bounds [0.9, 0.3, 1.9].
    expect(allThings.size).toEqual([0.9, 0.3, 1.9])

    const half = await checkProp(text, { seed: 2, options: { full: 0.4, things: 'vase' } })
    expect(half.problems).toEqual([])
    expect(half.parts!.some((p) => p.name?.startsWith('book '))).toBe(true)
    expect(half.parts!.some((p) => p.name?.endsWith('.vase'))).toBe(true)
  })

  test('things with a single outer measure get smaller as a whole, and every one of them stands on a shelf', async () => {
    const { text } = (await standardPiece('shelf'))!
    for (const things of ['jars', 'jug', 'globe', 'lantern', 'tablelamp']) {
      const { parts, problems, size } = await checkProp(text, { seed: 3, options: { full: 0, things } })
      expect([things, problems, size]).toEqual([things, [], [0.9, 0.3, 1.9]])
      expect(parts!.some((p) => p.name?.startsWith('thing 5.1.'))).toBe(true)
    }
  })

  test('wallshelf holds pieces and weights cleanly', async () => {
    const { text } = (await standardPiece('wallshelf'))!
    const res = await checkProp(text, { seed: 3, options: { width: 1.5, things: { vase: 1, lantern: 1 } } })
    expect(res.problems).toEqual([])
    expect(res.parts!.some((p) => p.name?.endsWith('.vase'))).toBe(true)
    expect(res.parts!.some((p) => p.name?.endsWith('.cap'))).toBe(true)
  })

  test('plinth displays any fitting piece under glass and warns on oversized ones', async () => {
    const { text } = (await standardPiece('plinth'))!
    const globe = await checkProp(text, { seed: 1, options: { case: true, form: 'globe' } })
    expect(globe.problems).toEqual([])
    expect(globe.parts!.some((p) => p.name === 'exhibit.sea')).toBe(true)
    expect(globe.parts!.some((p) => p.name === 'cover')).toBe(true)

    const sofa = await checkProp(text, { seed: 1, options: { case: true, form: 'sofa' } })
    expect(sofa.parts!.some((p) => p.name?.startsWith('exhibit.'))).toBe(false)
    expect(sofa.problems.some((p) => p.severity === 'warning' && p.message.includes('sofa is'))).toBe(true)
  })
})

describe('review fixes: edge cases across looks, caching, freezing, groups, rooms and schema', () => {
  test('fit warning has no option and frozen shelf keeps things across slider edits even with fit warnings', async () => {
    const house = withThing({
      id: 's',
      from: 'shelf',
      seed: 3,
      options: { full: 0, width: 0.9, things: { vase: 2, scales: 1 } },
    })
    const { house: frozen, problems } = await freezeHouse(house, {})
    expect(problems).toEqual([])
    const obj = frozen.objects[0]!
    expect(obj.recipe!.values.things).toEqual({ vase: 2, scales: 1 })
    const wider = await adjusted(obj, { width: 1.2 }, undefined)
    expect(wider).toBeDefined()
    expect(wider!.recipe.values.things).toEqual({ vase: 2, scales: 1 })
    expect(wider!.parts.some((p) => p.name?.endsWith('.vase'))).toBe(true)
  })

  test('self-handled enum words work in look lists and mixed lists with real pieces', async () => {
    const lookList = await fillProps(
      withThing({ id: 'p', from: 'plinth', seed: 1 }, { values: { form: ['loop', 'twist'] } }),
      {},
    )
    expect(lookList.problems).toEqual([])
    expect(lookList.house.objects[0]!.parts!.some((p) => p.name === 'loop' || p.name === 'plate 0')).toBe(true)

    const seen = new Set<string>()
    for (let seed = 1; seed <= 12; seed++) {
      const mixed = await fillProps(
        withThing({ id: 'p', from: 'plinth', seed, options: { case: true, form: ['loop', 'globe'] } }),
        {},
      )
      expect(mixed.problems).toEqual([])
      const names = mixed.house.objects[0]!.parts!.map((p) => p.name!)
      seen.add(names.includes('loop') ? 'loop' : names.includes('exhibit.sea') ? 'globe' : 'other')
    }
    expect(seen).toEqual(new Set(['loop', 'globe']))
  })

  test('within retries keep earlier dependency texts so cache invalidates when first try changes', async () => {
    const cap = (h: number) =>
      `export default () => ({ parts: [part('cap', { shape: 'box', size: [0.1, 0.1, ${h}], surface: 'wood' })] })`
    const boxWithCap = `export const options = {
      height: { type: 'number', minimum: 0.2, maximum: 0.4, multipleOf: 0.05, default: 0.35 },
    } as const
    export default (_: unknown, _d: unknown, set: { height: number }) => ({
      parts: [
        part('body', { shape: 'box', size: [0.15, 0.15, set.height], surface: 'wood' }),
        set.height > 0.3 && put('top', { from: 'cap.prop.ts', at: [0, 0, set.height] }),
      ],
    })`
    const holder = `export default () => ({
      parts: [
        part('base', { shape: 'box', size: [0.4, 0.4, 0.04], surface: 'wood' }),
        put('item', { from: 'box.prop.ts', at: [0, 0, 0.04], within: [0.3, 0.3, 0.38] }),
      ],
    })`
    const house = withThing({ id: 'h', from: 'holder.prop.ts' })
    const first = await fillProps(house, {
      'holder.prop.ts': holder,
      'box.prop.ts': boxWithCap,
      'cap.prop.ts': cap(0.1),
    })
    expect(first.problems).toEqual([])
    // With 0.10 m cap, 0.35 + 0.10 = 0.45 > 0.38 -> shrunk to height 0.25 (no cap).
    expect(first.house.objects[0]!.parts!.some((p) => p.name === 'item.top.cap')).toBe(false)

    // Now cap shrinks to 0.02 m -> 0.35 + 0.02 = 0.37 <= 0.38! Re-filling with `before` must invalidate cache.
    const second = await fillProps(
      house,
      { 'holder.prop.ts': holder, 'box.prop.ts': boxWithCap, 'cap.prop.ts': cap(0.02) },
      { before: first },
    )
    expect(second.problems).toEqual([])
    expect(second.house.objects[0]!.parts!.some((p) => p.name === 'item.top.cap')).toBe(true)
  })

  test('freezing a parent piece preserves look weights heard by a nested piece', async () => {
    const cabinet = `export const options = {
      width: { type: 'number', minimum: 0.9, maximum: 1.4, multipleOf: 0.1, default: 1.0 },
    } as const
    export default (_: unknown, _d: unknown, set: { width: number }) => ({
      parts: [
        part('plinth', { shape: 'box', size: [set.width, 0.32, 0.05], surface: 'wood' }),
        put('rack', { from: 'shelf', options: { full: 0 }, at: [0, 0, 0.05] }),
      ],
    })`
    const house = withThing(
      { id: 'c', from: 'cabinet.prop.ts', seed: 2 },
      { values: { things: { vase: 3, books: 2 } } },
    )
    const { house: frozen, problems } = await freezeHouse(house, { 'cabinet.prop.ts': cabinet })
    expect(problems).toEqual([])
    const obj = frozen.objects[0]!
    expect(obj.recipe!.file!.look!.values!.things).toEqual({ vase: 3, books: 2 })
    const wider = await adjusted(obj, { width: 1.2 }, undefined)
    expect(wider).toBeDefined()
    const names = wider!.parts.map((p) => p.name!)
    expect(names.some((n) => n.endsWith('.vase'))).toBe(true)
    expect(names.some((n) => n.endsWith('.cover 1'))).toBe(true)
  })

  test('rooms and suites with means: "piece" hear unrolled look lists and accept weights in options', async () => {
    const roomFile = `export const options = {
      decor: { type: 'string', enum: ['vase', 'books'], default: 'vase', means: 'piece' },
    } as const
    export default (_: unknown, _d: unknown, set: { decor: unknown }) => ({
      things: [
        thing('rack', { from: 'shelf', options: { full: 0, things: set.decor as never }, place: { center: true } }),
      ],
    })`
    const base = withThing({ id: 'keep', from: 'vase' })
    base.objects = []
    base.look = { values: { decor: { vase: 3, books: 2 } } }
    const roomRes = await checkRoom(roomFile, { house: base, room: 'room' })
    expect(roomRes.problems).toEqual([])
    const rack = roomRes.house.objects.find((o) => o.id === 'room.rack')!
    const rackNames = rack.parts!.map((p) => p.name!)
    expect(rackNames.some((n) => n.endsWith('.vase'))).toBe(true)
    expect(rackNames.some((n) => n.endsWith('.cover 1'))).toBe(true)

    const suiteFile = `export const options = {
      decor: { type: 'string', enum: ['vase', 'books'], default: 'vase', means: 'piece' },
    } as const
    export default (_: unknown, _d: unknown, set: { decor: unknown }) => ({
      minSize: [1.0, 0.5],
      things: [
        thing('rack', { from: 'shelf', options: { full: 0, things: set.decor as never }, place: { center: true } }),
      ],
    })`
    const suiteRes = await checkSuite(suiteFile, { house: base, place: { room: 'room' } })
    expect(suiteRes.ok).toBe(true)
    expect(suiteRes.problems).toEqual([])
    const suiteRack = suiteRes.house.objects.find((o) => o.id === 'rack')!
    const suiteNames = suiteRack.parts!.map((p) => p.name!)
    expect(suiteNames.some((n) => n.endsWith('.vase'))).toBe(true)
    expect(suiteNames.some((n) => n.endsWith('.cover 1'))).toBe(true)
  })

  test('within counts parts starting below z = 0 in the measured height', async () => {
    const dipped = `export default () => ({
      parts: [part('stem', { shape: 'box', size: [0.1, 0.1, 0.4], at: [0, 0, -0.2], surface: 'wood' })],
    })`
    const hanging = `export default () => ({
      parts: [part('drop', { shape: 'box', size: [0.1, 0.1, 0.3], at: [0, 0, -0.35], surface: 'wood' })],
    })`
    const holder = (from: string) => `export default () => ({
      parts: [
        part('base', { shape: 'box', size: [0.4, 0.4, 0.04], surface: 'wood' }),
        put('item', { from: '${from}', at: [0, 0, 0.04], within: [0.3, 0.3, 0.3] }),
      ],
    })`
    const res1 = await checkProp(holder('dipped.prop.ts'), { files: { 'dipped.prop.ts': dipped } })
    expect(res1.parts!.some((p) => p.name === 'item.stem')).toBe(false)
    expect(res1.problems[0]!.message).toBe('item: dipped.prop.ts is 0.40 m high, here are 0.30 m')

    const res2 = await checkProp(holder('hanging.prop.ts'), { files: { 'hanging.prop.ts': hanging } })
    expect(res2.parts!.some((p) => p.name === 'item.drop')).toBe(false)
    expect(res2.problems[0]!.message).toBe('item: hanging.prop.ts is 0.35 m high, here are 0.30 m')
  })

  test('group() rotates within with the group at any oblique angle', async () => {
    const angled = (turn: number) => `export default () => ({
      parts: [
        group('wing', {
          rotate: 30,
          parts: [
            part('board', { shape: 'box', size: [0.5, 0.2, 0.02], surface: 'wood' }),
            put('item', { from: 'rect.prop.ts', at: [0, 0, 0.02], turn: ${turn}, within: [0.45, 0.2, 0.3] }),
          ],
        }),
      ],
    })`
    const ok = await checkProp(angled(0), { files: { 'rect.prop.ts': FIXED_RECT } })
    expect(ok.problems).toEqual([])
    expect(ok.parts!.some((p) => p.name === 'wing item.bar')).toBe(true)

    const bad = await checkProp(angled(90), { files: { 'rect.prop.ts': FIXED_RECT } })
    expect(bad.parts!.some((p) => p.name === 'wing item.bar')).toBe(false)
    expect(bad.problems[0]!.message).toBe('wing item: rect.prop.ts is 0.40 m deep, here are 0.20 m')
  })

  test('a spot change look with kinds resolves a piece option name where the spot is made', async () => {
    const house = withThing({
      id: 'p',
      from: 'plinth',
      options: { case: true, form: 'award' },
      changes: { exhibit: { look: { kinds: { award: 'trophy.prop.ts' } } } },
    })
    const { house: full, problems } = await fillProps(house, { 'trophy.prop.ts': TROPHY })
    expect(problems).toEqual([])
    expect(full.objects[0]!.parts!.some((p) => p.name === 'exhibit.cup')).toBe(true)
  })

  test('nested fit warnings propagate outside and oversized children still report their own errors', async () => {
    const cabinet = `export default () => ({
      parts: [
        part('base', { shape: 'box', size: [1, 0.35, 0.04], surface: 'wood' }),
        put('rack', { from: 'shelf', options: { full: 0, things: 'scales' }, at: [0, 0, 0.04] }),
      ],
    })`
    const nested = await fillProps(withThing({ id: 'c', from: 'cabinet.prop.ts' }), { 'cabinet.prop.ts': cabinet })
    expect(nested.problems.some((p) => p.severity === 'warning' && p.message.includes('rack: thing'))).toBe(true)

    const brokenTall = `export default () => ({
      parts: [
        part('big', { shape: 'box', size: [0.5, 0.5, 0.5], surface: 'wood' }),
        put('missing', { from: 'does-not-exist.prop.ts', at: [0, 0, 0.5] }),
      ],
    })`
    const holder = `export default () => ({
      parts: [
        part('base', { shape: 'box', size: [0.4, 0.4, 0.04], surface: 'wood' }),
        put('item', { from: 'broken.prop.ts', at: [0, 0, 0.04], within: [0.3, 0.3, 0.3] }),
      ],
    })`
    const res = await checkProp(holder, { files: { 'broken.prop.ts': brokenTall } })
    expect(res.parts!.some((p) => p.name === 'item.big')).toBe(false)
    expect(res.problems.some((p) => p.severity === 'error' && p.message.includes('does-not-exist.prop.ts'))).toBe(true)
    expect(res.problems.some((p) => p.severity === 'warning' && p.message.includes('broken.prop.ts is'))).toBe(true)
  })

  test('propOptions schema opens means: "piece" to any name, list or weights while keeping suggestions', async () => {
    const { schema, problems } = await propOptions(HOLDER)
    expect(problems).toEqual([])
    const things = schema!.properties.things!
    expect('enum' in things).toBe(false)
    expect(things).toMatchObject({
      means: 'piece',
      default: 'none',
      anyOf: [
        { type: 'string', enum: ['none', 'vase', 'books'] },
        { type: 'string', pattern: '\\S' },
        { type: 'array', items: { type: 'string', pattern: '\\S' }, minItems: 1, maxItems: 24 },
        {
          type: 'object',
          minProperties: 1,
          maxProperties: 24,
          additionalProperties: { type: 'number', minimum: 0, maximum: 1_000_000 },
        },
      ],
    })
  })
})
