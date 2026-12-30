import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { createTools } from '../src/agent/tools'
import {
  applyOps,
  bench,
  checkHouse,
  checkRoom,
  fillProps,
  HouseStore,
  isSuite,
  type Opening,
  type OptionValues,
  type P2,
  placeSuite,
  STANDARD_SUITES,
  stockItem,
  suiteInfo,
  suiteThings,
  type WrittenHouse,
} from '../src/index'
import { growHouse } from '../src/scenery'

setDefaultTimeout(30_000)

type Hole = [wall: number, type: 'door' | 'window', at: number, width: number]

/** A single rectangular room with doors and windows. Walls run south, east, north, west. */
function oneRoom(
  w: number,
  d: number,
  holes: Hole[] = [
    [0, 'door', 0.9, 0.9],
    [2, 'window', w / 2, 1.4],
  ],
): WrittenHouse {
  const outline: P2[] = [
    [0, 0],
    [w, 0],
    [w, d],
    [0, d],
  ]
  const walls = outline.map((from, i) => {
    const to = outline[(i + 1) % outline.length]!
    const openings: Opening[] = holes.flatMap(([wall, type, at, width], j) =>
      wall === i
        ? [
            {
              id: `${type}-${j}`,
              type,
              at,
              width,
              sill: type === 'door' ? 0 : 0.9,
              height: type === 'door' ? 2.05 : 1.3,
            },
          ]
        : [],
    )
    return { id: `w${i}`, from, to, thickness: 0.2, exterior: true, surface: 'plaster', openings }
  })
  return {
    ...bench(),
    floors: [
      {
        id: 'ground',
        name: 'Ground',
        height: 2.6,
        walls,
        rooms: [{ id: 'living', name: 'Living room', outline, floor: 'planks', walls: '#ffffff' }],
      },
    ],
  }
}

async function checkPlaced(house: WrittenHouse) {
  const { problems, of } = await fillProps(house, {})
  const all = [...problems, ...checkHouse(house, { files: {}, props: of })]
  return all.map(({ severity, message }) => `${severity}: ${message}`)
}

describe('suiteInfo and STANDARD_SUITES', () => {
  test('lists all three suites with sizes and spare order', () => {
    expect(Object.keys(STANDARD_SUITES)).toEqual(['seating', 'dining', 'sleeping'])
    expect(isSuite('seating')).toBe(true)
    expect(isSuite('unknown')).toBe(false)

    const list = suiteInfo()
    expect(list.map(({ name }) => name)).toEqual(['seating', 'dining', 'sleeping'])
    for (const item of list) {
      expect(item.about).toBe(STANDARD_SUITES[item.name])
      expect(item.size[0]).toBeGreaterThanOrEqual(item.minSize[0])
      expect(item.size[1]).toBeGreaterThanOrEqual(item.minSize[1])
    }
  })

  test('reports floor needs and spare order per option', () => {
    const smallSit = suiteInfo('seating', { seats: 2 })
    const largeSit = suiteInfo('seating', { seats: 7 })
    expect(largeSit.size[0]).toBeGreaterThan(smallSit.size[0])
    expect(largeSit.size[1]).toBeGreaterThan(smallSit.size[1])
    expect(largeSit.spare.map(({ drop }) => drop)).toEqual([
      ['sidetable', 'tablelamp'],
      ['floorlamp'],
      ['rug'],
      ['chair-3'],
      ['chair-2'],
      ['chair-1'],
    ])
    expect(largeSit.spare.at(-1)!.size).toEqual(largeSit.minSize)

    const eat6 = suiteInfo('dining', { seats: 6 })
    expect(eat6.spare.map(({ drop }) => drop)).toEqual([
      ['rug'],
      ['pendant'],
      ['chair-6'],
      ['chair-5'],
      ['chair-4'],
      ['chair-3'],
    ])
    expect(eat6.spare.at(-1)!.size).toEqual(eat6.minSize)
    const eatRound = suiteInfo('dining', { shape: 'round', seats: 6 })
    expect(eatRound.size[0]).toBe(eatRound.size[1])

    const doubleBed = suiteInfo('sleeping', { beds: 'double', width: 1.8 })
    expect(doubleBed.size[0]).toBe(3.1)
    expect(doubleBed.spare.map(({ drop }) => drop)).toEqual([
      ['rug'],
      ['nightstand-right', 'lamp-right'],
      ['nightstand-left', 'lamp-left'],
    ])
    expect(suiteInfo('sleeping', { beds: 'single' }).minSize).toEqual([1.4, 2.6])
    expect(suiteInfo('sleeping', { beds: 'two' }).spare.map(({ drop }) => drop)).toEqual([['lamp']])
  })

  test('validates suite names and options clearly', () => {
    expect(() => suiteInfo('seeting')).toThrow('did you mean "seating"')
    expect(() => suiteInfo('dining', { seats: 20 })).toThrow('seats')
    expect(() => suiteInfo('sleeping', { beds: 'bunk' })).toThrow('beds')
    expect(() => suiteThings('seating', { place: [] })).toThrow('place is missing')
  })
})

describe('placeSuite', () => {
  test('places seating, dining and sleeping cleanly in a spacious room', async () => {
    // 1. seating against the east wall (door is on south, window on north)
    const house1 = oneRoom(6, 5)
    const sit = await placeSuite(house1, 'seating', { room: 'living', against: 'east', options: { seats: 5 }, seed: 2 })
    expect(sit.fits).toBe(true)
    if (!sit.fits) return
    expect(sit.spared).toEqual([])
    expect(sit.ids).toEqual(['sofa', 'coffeetable', 'chair-1', 'chair-2', 'rug', 'floorlamp', 'sidetable', 'tablelamp'])
    const next1 = applyOps(house1, sit.ops).house
    expect(await checkPlaced(next1)).toEqual([])

    // 2. dining in the center, including pendant lamp above table
    const house2 = oneRoom(5.5, 4.8)
    const eat = await placeSuite(house2, 'dining', { room: 'living', center: true, options: { seats: 6 }, seed: 3 })
    expect(eat.fits).toBe(true)
    if (!eat.fits) return
    expect(eat.spared).toEqual([])
    expect(eat.ids).toContain('pendant')
    expect(eat.ids).toContain('chair-6')
    const next2 = applyOps(house2, eat.ops).house
    // Pendant stays without hardcoded lift in written house so ceiling height drives it.
    const pendant = next2.objects.find((o) => o.id === 'pendant')!
    expect(pendant.from).toBe('pendant')
    expect(pendant.lift).toBeUndefined()
    expect(await checkPlaced(next2)).toEqual([])

    // 3. sleeping: double, single and two
    const sleepOptions: OptionValues[] = [{ beds: 'double', width: 1.6 }, { beds: 'single' }, { beds: 'two' }]
    for (const options of sleepOptions) {
      const house3 = oneRoom(5, 4.5)
      const sleep = await placeSuite(house3, 'sleeping', { room: 'living', against: 'east', options, seed: 1 })
      expect(sleep.fits).toBe(true)
      if (!sleep.fits) continue
      expect(sleep.spared).toEqual([])
      const next3 = applyOps(house3, sleep.ops).house
      expect(await checkPlaced(next3)).toEqual([])
    }
  })

  test('spares optional items in order when space is tighter', async () => {
    // Narrow 3.1 x 3.2 room: seating core (sofa 2.1 + coffeetable) fits against north/east, but side armchairs/lamps get spared.
    const house = oneRoom(3.1, 3.4, [[0, 'door', 0.8, 0.9]])
    const sit = await placeSuite(house, 'seating', { room: 'living', against: 'north', options: { seats: 5 }, seed: 1 })
    expect(sit.fits).toBe(true)
    if (!sit.fits) return
    expect(sit.ids).toContain('sofa')
    expect(sit.ids).toContain('coffeetable')
    expect(sit.spared.length).toBeGreaterThan(0)
    const next = applyOps(house, sit.ops).house
    expect(await checkPlaced(next)).toEqual([])

    // Tight room for dining (seats: 6) against north wall: table + some chairs fit, extra chairs spared.
    const tight = oneRoom(3.6, 3.4, [[0, 'door', 0.8, 0.9]])
    const eat = await placeSuite(tight, 'dining', { room: 'living', against: 'north', options: { seats: 6 }, seed: 1 })
    expect(eat.fits).toBe(true)
    if (!eat.fits) return
    expect(eat.ids).toContain('table')
    expect(eat.ids).toContain('chair-1')
    expect(eat.ids).toContain('chair-2')
    expect(eat.spared.length).toBeGreaterThan(0)
    expect(await checkPlaced(applyOps(tight, eat.ops).house)).toEqual([])
  })

  test('when it does not fit, reports by how much and changes nothing', async () => {
    // Too narrow and too shallow for a double bed (minSize 2.1 x 2.7 m).
    const tiny = oneRoom(1.9, 2.3, [[0, 'door', 0.6, 0.8]])
    const res = await placeSuite(tiny, 'sleeping', {
      room: 'living',
      against: 'north',
      options: { beds: 'double', width: 1.6 },
    })
    expect(res.fits).toBe(false)
    if (res.fits) return
    expect(res.short.width).toBeGreaterThan(0)
    expect(res.short.depth).toBeGreaterThan(0)
    expect(res.reason).toContain('too narrow')
    expect(res.reason).toContain('too shallow')
    expect(tiny.objects).toEqual([])

    // Big enough room on paper, but filled with a large block in the middle so dining center does not fit.
    const cluttered = oneRoom(4.5, 4.5, [[0, 'door', 0.9, 0.9]])
    const filledBox = applyOps(cluttered, [
      {
        op: 'add',
        to: 'objects',
        item: {
          id: 'pillar',
          type: 'table',
          size: [2.8, 2.8, 1],
          floor: 'ground',
          position: [2.25, 2.25],
          rotation: 0,
        },
      },
    ]).house
    const blocked = await placeSuite(filledBox, 'dining', { room: 'living', center: true, options: { seats: 6 } })
    expect(blocked.fits).toBe(false)
    if (blocked.fits) return
    expect(blocked.reason).toContain('no clear place')
    expect(blocked.reason).toContain('widest free spot')
    expect(blocked.short.spot).toBeGreaterThan(0)
  })

  test('takes the first place in the given order that fits, never picking a roomier later one', async () => {
    // North wall is 2.8 m clear (tight: fits sofa + coffeetable, spares armchairs), east wall is 5.2 m clear (fits everything).
    // Passing [north, east] must keep north because it fits first.
    const house = oneRoom(3.0, 5.4, [[0, 'door', 0.8, 0.9]])
    const res = await placeSuite(house, 'seating', {
      place: [
        { room: 'living', against: 'north' },
        { room: 'living', against: 'east' },
      ],
      options: { seats: 5 },
      seed: 1,
    })
    expect(res.fits).toBe(true)
    if (!res.fits) return
    // Sofa facing south (rotation 0) means it stood on the north wall, not east (rotation 270).
    const sofa = res.objects.find((o) => o.id === 'sofa')!
    expect(sofa.rotation).toBe(0)
  })

  test('placed things are ordinary objects, moved and changed one by one afterwards, and two suites do not collide', async () => {
    const big = oneRoom(8, 5, [
      [0, 'door', 0.9, 0.9],
      [2, 'window', 2, 1.4],
      [2, 'window', 6, 1.4],
    ])
    const sit = await placeSuite(big, 'seating', {
      room: 'living',
      within: [0, 0, 4.2, 5],
      against: 'west',
      options: { seats: 4 },
      seed: 1,
    })
    expect(sit.fits).toBe(true)
    if (!sit.fits) return
    const afterSit = applyOps(big, sit.ops).house
    const eat = await placeSuite(afterSit, 'dining', {
      room: 'living',
      within: [4.2, 0, 8, 5],
      center: true,
      options: { seats: 4 },
      seed: 1,
    })
    expect(eat.fits).toBe(true)
    if (!eat.fits) return
    // Rugs get unique ids automatically (`rug` and `rug-2`).
    expect(eat.ids).toContain('rug-2')
    const both = applyOps(afterSit, eat.ops).house
    expect(await checkPlaced(both)).toEqual([])

    // Moving one piece or changing its options works as for any ordinary object.
    const moved = applyOps(both, [{ op: 'set', id: 'sofa', item: { options: { width: 2.3 } } }]).house
    expect(moved.objects.find((o) => o.id === 'sofa')!.options).toEqual({ width: 2.3 })

    // Moving a nightstand carries its lamp along via `stands`.
    const bedRoom = oneRoom(5, 4.5)
    const sleep = await placeSuite(bedRoom, 'sleeping', { room: 'living', against: 'east', prefix: 'guest' })
    expect(sleep.fits).toBe(true)
    if (!sleep.fits) return
    expect(sleep.ids).toContain('guest-bed')
    expect(sleep.ids).toContain('guest-nightstand-left')
    expect(sleep.ids).toContain('guest-lamp-left')
    const withBed = applyOps(bedRoom, sleep.ops).house
    const lampBefore = withBed.objects.find((o) => o.id === 'guest-lamp-left')!
    expect(lampBefore.stands).toBe('guest-nightstand-left')
    const standBefore = withBed.objects.find((o) => o.id === 'guest-nightstand-left')!
    const shifted = applyOps(withBed, [
      {
        op: 'set',
        id: 'guest-nightstand-left',
        item: { position: [standBefore.position[0], standBefore.position[1] + 0.1] },
      },
    ]).house
    const lampAfter = shifted.objects.find((o) => o.id === 'guest-lamp-left')!
    expect(lampAfter.position[1]).toBeCloseTo(lampBefore.position[1] + 0.1, 2)
  })

  test('supports under window placement', async () => {
    const house = oneRoom(5, 4.5, [
      [0, 'door', 0.9, 0.9],
      [2, 'window', 2.5, 1.6],
    ])
    const sit = await placeSuite(house, 'seating', { under: 'window-1', options: { seats: 3 }, seed: 1 })
    expect(sit.fits).toBe(true)
    if (!sit.fits) return
    const next = applyOps(house, sit.ops).house
    expect(await checkPlaced(next)).toEqual([])
  })
})

describe('suites inside a room file (*.room.ts)', () => {
  const ROOM_FILE = `
export const meta = { about: 'A combined living and dining room built from suites', roles: ['living'], tags: [] } as const
export default function combo(where, dice) {
  const [main] = where.zones
  const eatNeed = suiteInfo('dining', { seats: 4 })
  const [w, s, e, n] = main.rect
  const mid = (w + e) / 2
  return {
    things: [
      suite('seating', { place: { against: 'west', within: [w, s, mid, n] }, options: { seats: 4 } }),
      e - mid >= eatNeed.minSize[0] &&
        suite('dining', { place: { center: true, within: [mid, s, e, n] }, options: { seats: 4 } }),
    ],
  }
}
`

  test('room file uses suite() and suiteInfo() cleanly with default prefixes and stockItem', async () => {
    const item = await stockItem('combo.room.ts', ROOM_FILE)
    expect(item.problems).toEqual([])
    expect(item.item?.about).toContain('suites')

    const base = oneRoom(8, 4.8, [
      [0, 'door', 0.9, 0.9],
      [2, 'window', 2, 1.4],
      [2, 'window', 6, 1.4],
    ])
    const checked = await checkRoom(ROOM_FILE, { house: base, room: 'living', seed: 1 })
    expect(checked.problems.filter((p) => p.severity === 'error')).toEqual([])
    const ids = checked.house.objects.map((o) => o.id)
    expect(ids).toContain('living.seating-sofa')
    expect(ids).toContain('living.seating-rug')
    expect(ids).toContain('living.dining-table')
    expect(ids).toContain('living.dining-rug')
    expect(ids).toContain('living.dining-pendant')
  })

  test('refuses addSuite() inside a room file with a clear hint', async () => {
    const bad = `export default function () { addSuite('seating', { against: 'north' }); return { things: [] } }`
    const checked = await checkRoom(bad)
    expect(checked.problems[0]!.message).toContain('suite(')
  })
})

describe('agent run tool and *.house.ts programs', () => {
  function agentSetup(house: WrittenHouse) {
    const store = new HouseStore({ original: house })
    const [tool] = createTools(store, undefined, { props: () => undefined })
    const run = async (code: string) =>
      ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
    return { store, run }
  }

  test('agent program inspects suiteInfo, places suites, reads real sizes, edits a piece and catches shortfalls', async () => {
    const { store, run } = agentSetup(
      oneRoom(8, 5, [
        [0, 'door', 0.9, 0.9],
        [2, 'window', 2, 1.4],
        [2, 'window', 6, 1.4],
      ]),
    )
    const out = await run(`
      const info = suiteInfo("seating", { seats: 4 })
      const sit = addSuite("seating", { room: "living", within: [0, 0, 4.2, 5], against: "west", options: { seats: 4 }, seed: 2 })
      const eat = addSuite("dining", { room: "living", within: [4.2, 0, 8, 5], center: true, options: { seats: 6 }, seed: 1 })
      const sofaSize = house.get(sit.ids[0]).size
      set(sit.ids[0], { options: { width: 2.3 } })
      return { infoSize: info.size, sit, eat, sofaSize }
    `)
    expect(out).toStartWith('Done.')
    const jsonLine = out.split('\n').find((line) => line.startsWith('{'))!
    const data = JSON.parse(jsonLine) as {
      infoSize: P2
      sit: { ids: string[]; spared: string[] }
      eat: { ids: string[]; spared: string[] }
      sofaSize: number[]
    }
    expect(data.infoSize).toEqual(suiteInfo('seating', { seats: 4 }).size)
    expect(data.sit.ids).toContain('sofa')
    expect(data.eat.ids).toContain('table')
    // Real prop dimensions of the 2.1 m sofa (not the 0.5 m placeholder), proving multi-round consistency.
    expect(data.sofaSize[0]).toBeCloseTo(2.1, 1)
    expect(store.house.objects.find((o) => o.id === 'sofa')!.options).toEqual({ width: 2.3 })
  })

  test('agent program gets shortfall error and unchanged house when a suite does not fit, and can catch it', async () => {
    const { store, run } = agentSetup(oneRoom(2.0, 2.2, [[0, 'door', 0.6, 0.8]]))
    await expect(
      run(`addSuite("sleeping", { room: "living", against: "north", options: { beds: "double", width: 1.6 } })`),
    ).rejects.toThrow('too narrow')
    expect(store.isOriginal).toBe(true)

    const caught = await run(`
      let err
      try {
        addSuite("sleeping", { room: "living", against: "north", options: { beds: "double", width: 1.6 } })
      } catch (e) {
        err = e.message
      }
      return err
    `)
    expect(caught).toContain('too shallow')
    expect(store.isOriginal).toBe(true)
  })

  test('without props, suiteInfo and addSuite are absent just like tryRoom', async () => {
    const store = new HouseStore({ original: oneRoom(5, 4) })
    const [tool] = createTools(store)
    const out = (await tool!.handler({ label: 'x', code: 'return [typeof suiteInfo, typeof addSuite]' })) as {
      text?: string
    }[]
    expect(out[0]!.text).toBe('["undefined","undefined"]')
  })

  test('works deterministically inside a *.house.ts program', async () => {
    const program = `
export default function () {
  const room = shell({ size: [6, 5] })
  const info = suiteInfo('dining', { seats: 6 })
  if (info.size[0] <= 0) throw new Error('missing size')
  addSuite('dining', { room, center: true, options: { seats: 6 }, seed: 4 })
}
`
    const a = await growHouse({ from: 'eatery.house.ts', seed: 1 }, { styleOf: () => program })
    const b = await growHouse({ from: 'eatery.house.ts', seed: 1 }, { styleOf: () => program })
    expect(a.problems).toEqual([])
    expect(a.house).toEqual(b.house)
    expect(a.house!.objects.map((o) => o.id)).toContain('table')
    expect(a.house!.objects.map((o) => o.id)).toContain('pendant')
  })
})
