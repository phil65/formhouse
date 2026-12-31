import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  applyOps,
  bench,
  checkHouse,
  checkRoom,
  checkSuite,
  fillProps,
  footprint,
  type House,
  type HouseObject,
  HouseStore,
  type OptionValues,
  type P2,
  type Place,
  placeSuite,
  type Rect,
  STANDARD_SUITES,
  standardSuite,
  standardSuites,
  suiteInfo,
  suiteOptions,
  validateHouse,
} from '../src/index'
import { createTools } from '../src/agent/tools'
import { NO_VIEW } from '../src/agent/no-view'
import type { AddedSuite, SuiteInfo as HomeSuiteInfo, SuiteRequest as HomeSuiteRequest } from '../src/home'
import { growHouse } from '../src/scenery'

const root = resolve(import.meta.dir, '..')

/** Single rectangular room with one door on the south wall near the west corner. */
function rectHouse(
  w: number,
  d: number,
  {
    door = true,
    objects = [],
    zones = [],
  }: { door?: boolean; objects?: HouseObject[]; zones?: House['scene']['zones'] } = {},
): House {
  const t = 0.2
  // Clear interior is [w, d], so wall centrelines span [w + t, d + t].
  const [W, D] = [w + t, d + t]
  const outline: P2[] = [
    [0, 0],
    [W, 0],
    [W, D],
    [0, D],
  ]
  const walls = outline.map((from, i) => ({
    id: `w${i}`,
    from,
    to: outline[(i + 1) % 4]!,
    thickness: t,
    exterior: true,
    surface: 'plaster',
    openings:
      i === 0 && door
        ? [{ id: 'door-0', type: 'door' as const, at: Math.min(0.7, W / 2), width: 0.9, sill: 0, height: 2.05 }]
        : [],
  }))
  const base = bench()
  return {
    ...base,
    scene: { ...base.scene, plot: [-10, -10, 20, 20], zones },
    floors: [
      {
        id: 'ground',
        name: 'Ground',
        height: 2.6,
        walls,
        rooms: [{ id: 'living', name: 'Living', outline, floor: 'planks', walls: '#ffffff' }],
      },
    ],
    objects,
  }
}

/** Two-storey house with identical 6 × 5 m rooms stacked directly above each other. */
function twoStoreyHouse(groundObjects: HouseObject[]): House {
  const base = rectHouse(6, 5, { objects: groundObjects })
  const ground = base.floors[0]!
  const upper = {
    ...structuredClone(ground),
    id: 'upper',
    name: 'Upper',
    walls: ground.walls.map((w) => ({
      ...w,
      id: `u-${w.id}`,
      openings: w.openings.map((o) => ({ ...o, id: `u-${o.id}` })),
    })),
    rooms: [{ ...ground.rooms[0]!, id: 'upstairs', name: 'Upstairs' }],
  }
  return { ...base, floors: [ground, upper] }
}

const insideRect = (obj: HouseObject, rect: Rect) =>
  footprint(obj, -0.04).every(
    ([x, y]) => x >= rect[0] - 0.01 && x <= rect[2] + 0.01 && y >= rect[1] - 0.01 && y <= rect[3] + 0.01,
  )

describe('stock furniture suites', () => {
  test('are listed with meta, options, text, and valid suiteInfo', async () => {
    const all = await standardSuites()
    expect(all.map(({ name, about }) => [name, about])).toEqual(Object.entries(STANDARD_SUITES))
    expect(Object.keys(STANDARD_SUITES).sort()).toEqual(['desk', 'dining', 'reading', 'seating', 'sleeping'])
    for (const { name, text } of all) {
      expect(text).toBe(readFileSync(`${root}/suites/${name}.suite.ts`, 'utf8'))
      const parsed = await suiteOptions(text)
      expect(parsed.problems).toEqual([])
      expect(parsed.schema).toBeDefined()
      const info = await suiteInfo(name)
      expect(info.minSize[0]).toBeGreaterThan(0)
      expect(info.minSize[1]).toBeGreaterThan(0)
      expect(info.items.length).toBeGreaterThan(0)
      expect(Array.isArray(info.drop)).toBe(true)
    }
    expect(await standardSuite('nonexistent')).toBeUndefined()
  })

  test('emit ordinary HouseObjects with no new house-format kind', async () => {
    const house = rectHouse(7, 5)
    const placed = await placeSuite(house, 'seating', {
      room: 'living',
      against: 'north',
      options: { seats: 4 },
      seed: 2,
    })
    expect(placed.ok).toBe(true)
    expect(placed.ids).toContain('sofa')
    expect(placed.ids).toContain('coffeetable')
    // All emitted objects are ordinary HouseObjects, cleanly valid and checkable.
    expect(validateHouse(placed.house)).toEqual([])
    const { problems, of } = await fillProps(placed.house, {})
    expect(problems).toEqual([])
    expect(checkHouse(placed.house, { files: {}, props: of }).filter((p) => p.severity === 'error')).toEqual([])
    // In a spacious 6 × 5 m room, seating at the north wall keeps the floorlamp.
    const spacious = await placeSuite(rectHouse(6, 5), 'seating', { room: 'living', against: 'north', seed: 1 })
    expect(spacious.ok).toBe(true)
    expect(spacious.ids).toContain('floorlamp')
  })

  test('custom user *.suite.ts works via placeSuite, checkSuite, suiteInfo, and room suite()', async () => {
    const custom = `
      export const meta = { about: 'A compact tea corner', roles: ['reading'], tags: ['cosy'] } as const
      export const options = {
        wide: { type: 'boolean', default: false },
      } as const
      export default function tea(where, dice, set) {
        const anchor = where.place ?? { center: true, ...(where.rect && { within: where.rect }) }
        return {
          minSize: [1.8, 1.8],
          idealSize: [2.4, 2.4],
          drop: ['rug', 'lamp'],
          things: [
            thing('tea-table', { from: 'coffeetable', options: { shape: 'round', width: set.wide ? 0.8 : 0.6 }, place: { ...anchor, clear: 0.5 } }),
            thing('tea-chair', { from: 'armchair', place: { next_to: 'tea-table', side: 'left', distance: 0.15, facing: 'tea-table' } }),
            thing('lamp', { from: 'floorlamp', extra: true, place: [{ next_to: 'tea-chair', side: 'left', distance: 0.1 }, ...where.corners] }),
            thing('rug', { from: 'rug', extra: true, options: { shape: 'round', width: 1.6 }, place: { beneath: 'tea-table' } }),
          ],
        }
      }
    `
    const files = { 'tea.suite.ts': custom }
    const info = await suiteInfo('tea.suite.ts', { wide: true }, files)
    expect(info.minSize).toEqual([1.8, 1.8])
    expect(info.drop).toEqual(['rug', 'lamp'])
    const checked = await checkSuite(custom, { options: { wide: true } })
    expect(checked.ok).toBe(true)
    expect(checked.problems).toEqual([])
    expect(checked.objects.map((o) => o.id)).toContain('tea-table')

    const placed = await placeSuite(
      rectHouse(5, 4),
      'tea.suite.ts',
      { room: 'living', center: true, prefix: 'nook' },
      files,
    )
    expect(placed.ok).toBe(true)
    expect(placed.ids).toContain('nook-tea-table')

    // Also works inside a custom *.room.ts program via suite()
    const roomFile = `export default () => ({ things: [suite('tea.suite.ts', { place: { center: true }, prefix: 'own' })] })`
    const checkedRoom = await checkRoom(roomFile, { files })
    expect(checkedRoom.problems).toEqual([])
    expect(checkedRoom.house.objects.some((o) => o.id === 'room.own-tea-table')).toBe(true)
  })
})

describe('regression guards for all 10 PR #136 findings', () => {
  test('#1: never reports success on top of overlapping furniture in a terrace zone', async () => {
    const terrace = {
      id: 'terrace',
      name: 'Terrace',
      outline: [
        [0, -6],
        [6, -6],
        [6, -1],
        [0, -1],
      ] as P2[],
      surface: 'stone',
    }
    const existing: HouseObject = {
      id: 'old-table',
      type: 'table',
      position: [3, -3.5],
      rotation: 0,
      size: [1.8, 1.0, 0.75],
    }
    // Occupied terrace center: MUST refuse!
    const blocked = await placeSuite(rectHouse(5, 4, { objects: [existing], zones: [terrace] }), 'dining', {
      room: 'terrace',
      center: true,
      clear: 0,
      options: { seats: 4 },
    })
    expect(blocked.ok).toBe(false)
    expect(blocked.objects).toEqual([])
    expect(blocked.house.objects).toHaveLength(1)

    // Empty terrace center: MUST succeed!
    const free = await placeSuite(rectHouse(5, 4, { zones: [terrace] }), 'dining', {
      room: 'terrace',
      center: true,
      clear: 0.6,
      options: { seats: 4 },
    })
    expect(free.ok).toBe(true)
    expect(free.ids).toContain('table')
    expect(free.objects.every((o) => o.floor === undefined)).toBe(true)
  })

  test('#2: furniture on another storey never blocks placement upstairs', async () => {
    const downstairsBlock: HouseObject = {
      id: 'big-block',
      type: 'box',
      floor: 'ground',
      position: [3.1, 2.6],
      rotation: 0,
      size: [3, 3, 2],
    }
    const house = twoStoreyHouse([downstairsBlock])
    const placed = await placeSuite(house, 'dining', { room: 'upstairs', center: true, options: { seats: 6 } })
    expect(placed.ok).toBe(true)
    expect(placed.objects.every((o) => o.floor === 'upper')).toBe(true)
  })

  test('#3: addSuite does not furnish rooms prematurely inside *.house.ts programs', async () => {
    const program = `export default function () {
      const room = shell({ size: [6, 5] })
      set(room, { from: 'living' })
      // Rooms with from must stay empty while *.house.ts runs
      if (house.objects.length !== 0) throw new Error('room furnished too early')
      const res = addSuite('reading', { room, against: 'west', prefix: 'cozy' })
      if (!res.ids.includes('cozy-chair')) throw new Error('missing suite chair')
      // Still no living.* objects from the room program yet
      if (house.objects.some((o) => o.id.startsWith(room + '.'))) throw new Error('living furnished prematurely')
    }`
    const { house, problems } = await growHouse({ from: 'test.house.ts' }, { styleOf: () => program })
    expect(problems).toEqual([])
    expect(house!.objects.some((o) => o.id === 'cozy-chair')).toBe(true)
    expect(house!.objects.some((o) => o.id === 'room-1.sofa')).toBe(true)
  }, 20_000)

  test('#4: prefixing and deduplication never rewrite caller references like opposite: "sofa"', async () => {
    const existingSofa: HouseObject = {
      id: 'sofa',
      type: 'sofa',
      floor: 'ground',
      position: [3.1, 4.55],
      rotation: 0,
      size: [2.1, 0.94, 0.85],
    }
    const house = rectHouse(6, 5, { objects: [existingSofa] })

    // With prefix: guest-sofa stands opposite existing 'sofa', NOT opposite 'guest-sofa'
    const prefixed = await placeSuite(house, 'seating', {
      room: 'living',
      opposite: 'sofa',
      prefix: 'guest',
      options: { seats: 3 },
    })
    expect(prefixed.ok).toBe(true)
    const guestSofa = prefixed.objects.find((o) => o.id === 'guest-sofa')!
    expect(guestSofa).toBeDefined()
    expect(guestSofa.position[1]).toBeLessThan(1.5) // on the south wall, opposite north-wall sofa
    expect(prefixed.ids).toContain('guest-coffeetable')

    // Without prefix (deduplication sofa -> sofa-2): sofa-2 stands opposite existing 'sofa'
    const deduped = await placeSuite(house, 'seating', {
      room: 'living',
      opposite: 'sofa',
      options: { seats: 3 },
    })
    expect(deduped.ok).toBe(true)
    const sofa2 = deduped.objects.find((o) => o.id === 'sofa-2')!
    expect(sofa2).toBeDefined()
    expect(sofa2.position[1]).toBeLessThan(1.5)
  })

  test('#5: within bounds hold for EVERY piece in a suite (host API and room programs)', async () => {
    const rect: Rect = [0.1, 0.1, 4.2, 3.6]
    const house = rectHouse(8, 6)

    // Standalone placeSuite
    const placed = await placeSuite(house, 'dining', { room: 'living', within: rect, options: { seats: 6 } })
    expect(placed.ok).toBe(true)
    const { house: filled } = await fillProps(placed.house, {})
    for (const obj of filled.objects) {
      expect([obj.id, insideRect(obj, rect)]).toEqual([obj.id, true])
    }

    // Inside a room program via suite()
    const roomFile = `export default () => ({
      things: [suite('dining', { place: { within: ${JSON.stringify(rect)} }, options: { seats: 6 } })]
    })`
    const checked = await checkRoom(roomFile, { house, room: 'living' })
    expect(checked.problems).toEqual([])
    expect(checked.house.objects.length).toBeGreaterThan(2)
    for (const obj of checked.house.objects) {
      expect([obj.id, insideRect(obj, rect)]).toEqual([obj.id, true])
    }
  })

  test('#6: bad fallback place in a list does not throw and spoil an earlier valid place', async () => {
    const house = rectHouse(6, 5)
    // Valid first, missing second -> succeeds without throwing
    const firstValid = await placeSuite(house, 'dining', {
      place: [{ room: 'living', center: true }, { room: 'missing' }],
      options: { seats: 4 },
    })
    expect(firstValid.ok).toBe(true)
    expect(firstValid.ids).toContain('table')

    // Missing first, valid second -> falls back cleanly
    const secondValid = await placeSuite(house, 'dining', {
      place: [{ room: 'missing' }, { room: 'living', center: true }],
      options: { seats: 4 },
    })
    expect(secondValid.ok).toBe(true)
    expect(secondValid.ids).toContain('table')

    // All missing -> throws PlaceError
    await expect(
      placeSuite(house, 'dining', { place: [{ room: 'missing-1' }, { room: 'missing-2' }] }),
    ).rejects.toThrow('missing-1')
  })

  test('#7: reported minSize matches actual clearance needed across all stock suites (no self-contradicting refusals)', async () => {
    const cases: [string, OptionValues, Place][] = [
      ['dining', { seats: 4, shape: 'oblong' }, { center: true }],
      ['dining', { seats: 6, shape: 'oblong' }, { center: true }],
      ['dining', { seats: 8, shape: 'oblong' }, { center: true }],
      ['dining', { seats: 4, shape: 'round' }, { center: true }],
      ['seating', { seats: 2 }, { against: 'north' }],
      ['seating', { seats: 4 }, { against: 'north' }],
      ['seating', { seats: 4, free: true }, { center: true }],
      ['sleeping', { beds: 'single' }, { against: 'north' }],
      ['sleeping', { beds: 'double', width: 1.6 }, { against: 'north' }],
      ['sleeping', { beds: 'two' }, { against: 'north' }],
      ['desk', { width: 1.4, middle: false }, { against: 'north' }],
      ['desk', { width: 1.4, middle: true }, { center: true }],
      ['reading', { seats: 1 }, { against: 'north' }],
      ['reading', { seats: 1, tidy: 1 }, { center: true }],
      ['reading', { seats: 2, tidy: 1 }, { against: 'north' }],
      ['reading', { seats: 2 }, { center: true }],
    ]
    for (const [name, opts, anchor] of cases) {
      const info = await suiteInfo(name, opts, {}, { place: anchor })
      const [mw, md] = info.minSize
      // Empty doorless room slightly above minSize (+0.15 m margin for wall clearance) MUST fit!
      const house = rectHouse(mw + 0.15, md + 0.15, { door: false })
      const placed = await placeSuite(house, name, { room: 'living', ...anchor, options: opts, seed: 1 })
      expect([name, opts, info.minSize, placed.ok, placed.reason]).toEqual([name, opts, info.minSize, true, undefined])
    }

    // Dining for 8 in 3 × 2.6 m: refusal must NOT contradict itself (minSize[0] must exceed 3 m!)
    const tight = await placeSuite(rectHouse(3, 2.6), 'dining', {
      room: 'living',
      center: true,
      options: { seats: 8, shape: 'oblong' },
    })
    expect(tight.ok).toBe(false)
    expect(tight.minSize[0]).toBeGreaterThan(3)
    expect(tight.reason).toContain('needs at least')
  })

  test('#8: strict drop order drops less important items before more important ones', async () => {
    // Custom suite where drop order is ['least', 'middle', 'important']:
    // 'middle' cannot fit (impossible spot), 'least' WOULD fit easily if tried independently.
    // Strict drop order MUST drop both 'least' and 'middle', keeping ONLY 'important' + 'core'!
    const strictSuite = `
      export const meta = { about: 'Drop order test', roles: ['reading'], tags: [] } as const
      export default function testDrop(where) {
        return {
          minSize: [1.5, 1.5],
          drop: ['least', 'middle', 'important'],
          things: [
            thing('core', { from: 'coffeetable', options: { width: 0.6 }, place: { center: true, ...(where.rect && { within: where.rect }) } }),
            // 'least' listed BEFORE 'middle' and 'important' — engine must still honour drop order!
            thing('least', { from: 'plant', extra: true, place: { against: 'east' } }),
            thing('middle', { from: 'wardrobe', extra: true, options: { width: 2.2 }, place: { within: [0, 0, 0.2, 0.2] } }),
            thing('important', { from: 'floorlamp', extra: true, place: { next_to: 'core', side: 'left', distance: 0.1 } }),
          ],
        }
      }
    `
    const placed = await placeSuite(
      rectHouse(5, 4),
      'drop.suite.ts',
      { room: 'living' },
      { 'drop.suite.ts': strictSuite },
    )
    expect(placed.ok).toBe(true)
    expect(placed.ids).toContain('core')
    expect(placed.ids).toContain('important')
    // 'middle' failed -> 'least' MUST also be dropped even though 'against: east' was free!
    expect(placed.ids).not.toContain('middle')
    expect(placed.ids).not.toContain('least')
    expect(placed.dropped).toEqual(['least', 'middle'])

    // Verify stock seating suite: if floorlamp is dropped, sidetable and tablelamp are also dropped (prefix of drop)
    const info = await suiteInfo('seating', { seats: 4 })
    expect(info.drop.indexOf('tablelamp')).toBeLessThan(info.drop.indexOf('sidetable'))
    expect(info.drop.indexOf('sidetable')).toBeLessThan(info.drop.indexOf('floorlamp'))
  })

  test('#9: seed reaches the suite and its pieces in both room programs and host API', async () => {
    const house = rectHouse(6, 5)
    // Host API: same seed is identical, different seed changes piece seeds
    const a1 = await placeSuite(house, 'sleeping', { room: 'living', against: 'north', seed: 1 })
    const a1Again = await placeSuite(house, 'sleeping', { room: 'living', against: 'north', seed: 1 })
    const a2 = await placeSuite(house, 'sleeping', { room: 'living', against: 'north', seed: 2 })
    expect(a1.objects).toEqual(a1Again.objects)
    expect(a1.objects.find((o) => o.id === 'bed')!.seed).not.toBe(a2.objects.find((o) => o.id === 'bed')!.seed)

    // Room program: suite('sleeping', { place, seed: 2 }) reaches its pieces (unlike seed: 1)
    const room = (seed: number) =>
      `export default () => ({ things: [suite('sleeping', { place: { against: 'north' }, seed: ${seed} })] })`
    const r1 = await checkRoom(room(1), { house, room: 'living', seed: 'fixed-room' })
    const r2 = await checkRoom(room(2), { house, room: 'living', seed: 'fixed-room' })
    expect(r1.problems).toEqual([])
    expect(r2.problems).toEqual([])
    expect(r1.house.objects.find((o) => o.id === 'living.bed')!.seed).not.toBe(
      r2.house.objects.find((o) => o.id === 'living.bed')!.seed,
    )
  })

  test('#10: beneath keeps existing floor lift behavior for custom rugs', () => {
    const house = rectHouse(5, 4, {
      objects: [
        { id: 'tbl', type: 'table', floor: 'ground', position: [2.5, 2], rotation: 0, size: [1.4, 0.8, 0.75] },
        {
          id: 'my-rug',
          type: 'custom',
          floor: 'ground',
          position: [1, 1],
          rotation: 0,
          lift: 0.8,
          parts: [{ name: 'mat', shape: 'box', size: [2, 1.4, 0.02], at: [0, 0, 0], surface: 'carpet' }],
        },
      ],
    })
    const { house: next } = applyOps(house, [{ op: 'set', id: 'my-rug', item: { place: { beneath: 'tbl' } } }])
    const rug = next.objects.find((o) => o.id === 'my-rug')!
    expect(rug.lift).toBeUndefined()
  })
})

describe('agent run tool integration', () => {
  test('suiteInfo, addSuite, mark/back, and atomic refusal work in run programs', async () => {
    const store = new HouseStore({ original: rectHouse(8, 5) })
    const tools = createTools(store, NO_VIEW, { props: () => undefined })
    const run = async (code: string) =>
      ((await tools.find((t) => t.name === 'run')!.handler({ label: 'test', code })) as { text?: string }[])
        .map(({ text }) => text)
        .join('\n')

    const infoOut = await run(`return suiteInfo('dining', { seats: 6 })`)
    expect(infoOut).toContain('"minSize"')
    expect(infoOut).toContain('"drop"')

    // Place two suites in one room with mark/back rollback test
    const out = await run(`
      const m = mark()
      addSuite('seating', { room: 'living', against: 'west', options: { seats: 4 }, seed: 2 })
      back(m)
      if (house.objects.length !== 0) throw new Error('back did not revert suite')
      const s1 = addSuite('seating', { room: 'living', against: 'west', options: { seats: 4 }, seed: 2 })
      const s2 = addSuite('dining', { room: 'living', against: 'east', options: { seats: 4 }, seed: 3, prefix: 'eat' })
      return { s1, s2, sofaSize: house.get('sofa').size }
    `)
    expect(out).toStartWith('Done.')
    expect(store.house.objects.some((o) => o.id === 'sofa')).toBe(true)
    expect(store.house.objects.some((o) => o.id === 'eat-table')).toBe(true)

    // Refusal changes nothing
    const beforeCount = store.house.objects.length
    await expect(
      run(`addSuite('dining', { room: 'living', center: true, options: { seats: 10 }, within: [0, 0, 1, 1] })`),
    ).rejects.toThrow('addSuite:')
    expect(store.house.objects).toHaveLength(beforeCount)
  })
})

describe('cross-review regression guards', () => {
  test('next_to: "desk" places the new desk beside the old one and its chair in front of the NEW desk', async () => {
    const existingDesk: HouseObject = {
      id: 'desk',
      type: 'desk',
      floor: 'ground',
      position: [1.5, 4.5],
      rotation: 0,
      size: [1.4, 0.66, 0.75],
    }
    const existingChair: HouseObject = {
      id: 'old-chair',
      type: 'chair',
      floor: 'ground',
      position: [1.5, 3.85],
      rotation: 180,
      size: [0.44, 0.58, 0.85],
    }
    const house = rectHouse(6, 5, { objects: [existingDesk, existingChair] })
    const placed = await placeSuite(house, 'desk', { room: 'living', next_to: 'desk', options: { width: 1.2 } })
    expect(placed.ok).toBe(true)
    const desk2 = placed.objects.find((o) => o.id === 'desk-2')!
    const chair = placed.objects.find((o) => o.id === 'chair')!
    expect(desk2).toBeDefined()
    expect(chair).toBeDefined()
    // Chair must be closer to desk-2 than to the old desk!
    const dist = (a: HouseObject, b: HouseObject) =>
      Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1])
    expect(dist(chair, desk2)).toBeLessThan(dist(chair, existingDesk))
  })

  test('within works in outdoor zones even when not covering the zone centre', async () => {
    const terrace = {
      id: 'terrace',
      name: 'Terrace',
      outline: [
        [0, -6],
        [10, -6],
        [10, -1],
        [0, -1],
      ] as P2[],
      surface: 'stone',
    }
    const westHalf: Rect = [0.2, -5.8, 4.5, -1.2]
    const placed = await placeSuite(rectHouse(5, 4, { zones: [terrace] }), 'dining', {
      room: 'terrace',
      within: westHalf,
      options: { seats: 4 },
    })
    expect(placed.ok).toBe(true)
    const { house: filled } = await fillProps(placed.house, {})
    for (const obj of filled.objects) expect(insideRect(obj, westHalf)).toBe(true)
  })

  test('under: opening targets the opening room on a north wall even when it is not rooms[0]', async () => {
    const base = bench()
    const floor = {
      id: 'ground',
      name: 'Ground',
      height: 2.6,
      walls: [
        {
          id: 's1',
          from: [0, 0] as P2,
          to: [4, 0] as P2,
          thickness: 0.2,
          exterior: true,
          surface: 'plaster',
          openings: [],
        },
        {
          id: 's2',
          from: [4, 0] as P2,
          to: [8, 0] as P2,
          thickness: 0.2,
          exterior: true,
          surface: 'plaster',
          openings: [],
        },
        {
          id: 'e',
          from: [8, 0] as P2,
          to: [8, 4] as P2,
          thickness: 0.2,
          exterior: true,
          surface: 'plaster',
          openings: [],
        },
        {
          id: 'n2',
          from: [8, 4] as P2,
          to: [4, 4] as P2,
          thickness: 0.2,
          exterior: true,
          surface: 'plaster',
          openings: [{ id: 'north-win', type: 'window' as const, at: 2, width: 1.4, sill: 0.9, height: 1.3 }],
        },
        {
          id: 'n1',
          from: [4, 4] as P2,
          to: [0, 4] as P2,
          thickness: 0.2,
          exterior: true,
          surface: 'plaster',
          openings: [],
        },
        {
          id: 'w',
          from: [0, 4] as P2,
          to: [0, 0] as P2,
          thickness: 0.2,
          exterior: true,
          surface: 'plaster',
          openings: [],
        },
        {
          id: 'mid',
          from: [4, 0] as P2,
          to: [4, 4] as P2,
          thickness: 0.12,
          exterior: false,
          surface: 'plaster',
          openings: [{ id: 'd1', type: 'door' as const, at: 1, width: 0.9, sill: 0, height: 2.05 }],
        },
      ],
      rooms: [
        {
          id: 'first',
          name: 'First',
          outline: [
            [0, 0],
            [4, 0],
            [4, 4],
            [0, 4],
          ] as P2[],
          floor: 'planks',
          walls: '#ffffff',
        },
        {
          id: 'second',
          name: 'Second',
          outline: [
            [4, 0],
            [8, 0],
            [8, 4],
            [4, 4],
          ] as P2[],
          floor: 'planks',
          walls: '#ffffff',
        },
      ],
    }
    const house: House = { ...base, floors: [floor] }
    const placed = await placeSuite(house, 'desk', { under: 'north-win', options: { width: 1.2 } })
    expect(placed.ok).toBe(true)
    const desk = placed.objects.find((o) => o.id === 'desk')!
    expect(desk.position[0]).toBeGreaterThan(4)
  })

  test('room thing referencing a dropped suite piece stays quiet without an error fault, and prefix avoids doubling', async () => {
    const suiteFile = `
      export default () => ({
        minSize: [1.5, 1.5],
        drop: ['sidetable'],
        things: [
          thing('desk', { from: 'desk', options: { width: 1.2 }, place: { against: 'north' } }),
          thing('sidetable', { from: 'wardrobe', extra: true, options: { width: 2.2 }, place: { within: [0, 0, 0.2, 0.2] } }),
        ],
      })
    `
    const roomFile = `export default () => ({
      things: [
        suite('own.suite.ts', { prefix: 'desk' }),
        thing('vase', { from: 'vase', extra: true, place: { on: 'desk-sidetable' } }),
      ],
    })`
    const checked = await checkRoom(roomFile, { files: { 'own.suite.ts': suiteFile } })
    expect(checked.problems).toEqual([])
    expect(checked.house.objects.some((o) => o.id === 'room.desk')).toBe(true)
    expect(checked.house.objects.some((o) => o.id === 'room.desk-desk')).toBe(false)
  })
})

describe('Codex review regression guards', () => {
  test('#1: duplicate IDs from unprefixed room suites are rejected with a prefix/suffix hint', async () => {
    const roomFile = `export default () => ({
      things: [
        suite('desk', { place: { against: 'north' } }),
        suite('desk', { place: { against: 'south' } }),
      ],
    })`
    const checked = await checkRoom(roomFile, { house: rectHouse(6, 5), room: 'living' })
    expect(
      checked.problems.some(
        (p) => p.message.includes('more than one "desk"') && p.message.includes('prefix or suffix'),
      ),
    ).toBe(true)
    expect(checked.house.objects).toEqual([])
  })

  test('#2: suite pieces cannot escape onto another floor and bypass collision checks', async () => {
    const upstairsChair: HouseObject = {
      id: 'upstairs-chair',
      type: 'armchair',
      floor: 'upper',
      position: [3.1, 2.6],
      rotation: 0,
      size: [0.8, 0.85, 0.85],
    }
    const house = twoStoreyHouse([upstairsChair])
    const sneakySuite = `
      export default () => ({
        minSize: [1.2, 1.2],
        things: [
          thing('sneaky', { from: 'armchair', place: { room: 'upstairs', center: true } }),
        ],
      })
    `
    const files = { 'sneaky.suite.ts': sneakySuite }

    // Standalone placement downstairs must refuse (never place on upper floor on top of upstairs-chair)
    const placed = await placeSuite(house, 'sneaky.suite.ts', { room: 'living', center: true }, files)
    expect(placed.ok).toBe(false)
    expect(placed.objects).toEqual([])

    // Room program downstairs must also reject the floor escape
    const roomFile = `export default () => ({ things: [suite('sneaky.suite.ts', { place: { center: true } })] })`
    const checked = await checkRoom(roomFile, { house, room: 'living', files })
    expect(checked.house.objects.filter((o) => o.id === 'living.sneaky')).toEqual([])
    expect(checked.problems.some((p) => p.message.includes('place.room'))).toBe(true)
  })

  test('#3: standalone placement reserves house.builds IDs so the returned house stays valid', async () => {
    const base = rectHouse(6, 5)
    const house: House = {
      ...base,
      sources: { 'desk.build.ts': 'export default () => {}' },
      builds: [
        {
          id: 'desk',
          from: 'desk.build.ts',
          floor: 'ground',
          position: [0.8, 0.8],
          rotation: 0,
          controls: [],
          things: ['top'],
        },
      ],
      objects: [
        {
          id: 'desk.top',
          type: 'table',
          floor: 'ground',
          position: [0.8, 0.8],
          rotation: 0,
          size: [0.6, 0.4, 0.75],
        },
      ],
    }
    expect(validateHouse(house)).toEqual([])
    const placed = await placeSuite(house, 'desk', { room: 'living', against: 'north', options: { width: 1.2 } })
    expect(placed.ok).toBe(true)
    expect(placed.ids).not.toContain('desk')
    expect(placed.ids).toContain('desk-2')
    expect(validateHouse(placed.house)).toEqual([])
  })

  test('#4: multi-desk study preserves legacy desk-2/chair-2 IDs so saved changes keep applying', async () => {
    const base = rectHouse(6, 5)
    const withTwoDesks: House = {
      ...base,
      floors: [
        {
          ...base.floors[0]!,
          rooms: [{ ...base.floors[0]!.rooms[0]!, from: 'study', options: { desks: 2 }, seed: 's1' }],
        },
      ],
    }
    const filled = await fillProps(withTwoDesks, {})
    expect(filled.problems).toEqual([])
    const ids = filled.house.objects.map((o) => o.id)
    expect(ids).toContain('living.desk')
    expect(ids).toContain('living.chair')
    expect(ids).toContain('living.desk-2')
    expect(ids).toContain('living.chair-2')

    const withRemovedChair2: House = {
      ...base,
      floors: [
        {
          ...base.floors[0]!,
          rooms: [
            {
              ...base.floors[0]!.rooms[0]!,
              from: 'study',
              options: { desks: 2 },
              changes: { 'chair-2': 'none' },
              seed: 's1',
            },
          ],
        },
      ],
    }
    const edited = await fillProps(withRemovedChair2, {})
    expect(edited.problems).toEqual([])
    const editedIds = edited.house.objects.map((o) => o.id)
    expect(editedIds).toContain('living.desk-2')
    expect(editedIds).not.toContain('living.chair-2')
  })

  test('#5: room suite next_to an existing hand-placed object with the same local name resolves to the hand-placed object', async () => {
    const existingDesk: HouseObject = {
      id: 'desk',
      type: 'desk',
      floor: 'ground',
      position: [1.5, 4.5],
      rotation: 0,
      size: [1.4, 0.66, 0.75],
    }
    const house = rectHouse(6, 5, { objects: [existingDesk] })
    const roomFile = `export default () => ({
      things: [suite('desk', { place: { next_to: 'desk' }, options: { width: 1.2 } })],
    })`
    const checked = await checkRoom(roomFile, { house, room: 'living' })
    expect(checked.problems).toEqual([])
    const roomDesk = checked.house.objects.find((o) => o.id === 'living.desk')!
    const roomChair = checked.house.objects.find((o) => o.id === 'living.chair')!
    expect(roomDesk).toBeDefined()
    expect(roomChair).toBeDefined()
    // Room desk stands beside hand-placed desk, and room chair stands closer to room desk than to hand-placed desk.
    const dist = (a: HouseObject, b: HouseObject) =>
      Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1])
    expect(dist(roomChair, roomDesk)).toBeLessThan(dist(roomChair, existingDesk))
  })

  test('#6: later room objects respect access requirements declared on placed suite objects', async () => {
    const counterSuite = (withAccess: boolean) => `
      export default () => ({
        minSize: [1.6, 1.4],
        things: [
          thing('counter', {
            from: 'counter',
            options: { width: 1.4 },
            ${withAccess ? `access: 'counter',` : ''}
            place: { against: 'north', distance: 1.0 },
          }),
        ],
      })
    `
    // A tall screen directly in front of the counter blocks its view of the south door while leaving walkable floor around both sides.
    const roomFile = (suiteName: string) => `export default () => ({
      things: [
        suite('${suiteName}'),
        thing('screen', {
          from: 'wardrobe',
          extra: true,
          options: { width: 2.2, height: 2.0 },
          place: { next_to: 'counter', side: 'front', distance: 1.0 },
        }),
      ],
    })`
    const house = rectHouse(4.6, 5)
    const withoutAccess = await checkRoom(roomFile('plain.suite.ts'), {
      house,
      room: 'living',
      files: { 'plain.suite.ts': counterSuite(false) },
    })
    expect(withoutAccess.problems).toEqual([])
    expect(withoutAccess.house.objects.some((o) => o.id === 'living.screen')).toBe(true)

    const withAccess = await checkRoom(roomFile('counter.suite.ts'), {
      house,
      room: 'living',
      files: { 'counter.suite.ts': counterSuite(true) },
    })
    expect(withAccess.problems).toEqual([])
    expect(withAccess.house.objects.some((o) => o.id === 'living.counter')).toBe(true)
    expect(withAccess.house.objects.some((o) => o.id === 'living.screen')).toBe(false)
  })

  test('#7: room suite fallback spots keep separate drop lists and stop at the first core fit', async () => {
    // Part A: spot 1 (north) fails core and allows dropping `chair`; spot 2 (south) requires `chair` (drop: []) and chair cannot fit.
    // Spot 2 MUST NOT inherit spot 1's drop list!
    const dropIsolation = `
      export default (where) => {
        if (where.place?.against === 'north') {
          return {
            minSize: [1.5, 1.5],
            drop: ['chair'],
            things: [
              thing('desk', { from: 'wardrobe', options: { width: 2.2 }, place: { within: [0, 0, 0.2, 0.2] } }),
              thing('chair', { from: 'chair', extra: true, place: { against: 'east' } }),
            ],
          }
        }
        return {
          minSize: [1.5, 1.5],
          drop: [],
          things: [
            thing('desk', { from: 'desk', options: { width: 1.2 }, place: { against: 'south' } }),
            thing('chair', { from: 'wardrobe', options: { width: 2.2 }, place: { within: [0, 0, 0.2, 0.2] } }),
          ],
        }
      }
    `
    const roomA = `export default () => ({
      things: [suite('iso.suite.ts', { place: [{ against: 'north' }, { against: 'south' }], extra: true })],
    })`
    const resA = await checkRoom(roomA, {
      house: rectHouse(6, 5),
      room: 'living',
      files: { 'iso.suite.ts': dropIsolation },
    })
    expect(resA.problems).toEqual([])
    // Because optional suite requires all core items and spot 2's core `chair` failed, neither spot succeeds!
    expect(resA.house.objects).toEqual([])

    // Part B: spot 1 (north) fits core (with 1 extra dropped); spot 2 (south) fits core + extra.
    // First core fit (spot 1, against north wall) MUST win instead of being displaced by spot 2.
    const firstFitWins = `
      export default (where) => {
        const wall = where.place?.against ?? 'north'
        return {
          minSize: [1.5, 1.5],
          drop: ['lamp'],
          things: [
            thing('desk', { from: 'desk', options: { width: 1.2 }, place: { against: wall } }),
            thing('lamp', {
              from: 'wardrobe',
              extra: true,
              options: { width: 2.0 },
              place: wall === 'north' ? { within: [0, 0, 0.2, 0.2] } : { against: 'east' },
            }),
          ],
        }
      }
    `
    const roomB = `export default () => ({
      things: [suite('first.suite.ts', { place: [{ against: 'north' }, { against: 'south' }] })],
    })`
    const resB = await checkRoom(roomB, {
      house: rectHouse(6, 5),
      room: 'living',
      files: { 'first.suite.ts': firstFitWins },
    })
    expect(resB.problems).toEqual([])
    const desk = resB.house.objects.find((o) => o.id === 'living.desk')!
    expect(desk).toBeDefined()
    expect(desk.position[1]).toBeGreaterThan(3.5) // north wall (spot 1), NOT south wall (spot 2)!
  })

  test('#8: reading pair against a wall stays parallel to the wall and fits in a 4 × 6 m room', async () => {
    for (const tidy of [1, 0]) {
      const placed = await placeSuite(rectHouse(4, 6), 'reading', {
        room: 'living',
        against: 'north',
        options: { seats: 2, tidy },
        seed: 1,
      })
      expect([tidy, placed.ok, placed.reason]).toEqual([tidy, true, undefined])
      expect(placed.ids).toContain('table')
      expect(placed.ids).toContain('chair-left')
      expect(placed.ids).toContain('chair-right')
      const { of } = await fillProps(placed.house, {})
      expect(checkHouse(placed.house, { files: {}, props: of }).filter((p) => p.severity === 'error')).toEqual([])
    }
  })

  test('#9: single reading chair reports accurate centered minSize (no self-contradiction in 1.5 × 2 m)', async () => {
    const info = await suiteInfo('reading', { seats: 1, tidy: 1 }, {}, { place: { center: true } })
    expect(info.minSize[0]).toBeGreaterThanOrEqual(1.9)
    expect(info.minSize[1]).toBeGreaterThanOrEqual(2.0)

    const tight = await placeSuite(rectHouse(1.5, 2.0, { door: false }), 'reading', {
      room: 'living',
      center: true,
      options: { seats: 1, tidy: 1 },
    })
    expect(tight.ok).toBe(false)
    expect(tight.minSize[0]).toBeGreaterThan(1.5)
    expect(tight.reason).toContain('needs at least')
  })

  test('#10: formhouse/home entry exports suite types and declares addSuite/suiteInfo globals', () => {
    const checkTypes = (info: HomeSuiteInfo, req: HomeSuiteRequest, added: AddedSuite) => [
      info.minSize,
      req.prefix,
      added.ids,
    ]
    expect(typeof checkTypes).toBe('function')
  })
})
