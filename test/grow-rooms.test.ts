import { describe, expect, test } from 'bun:test'
import { skills } from '../src/agent/guides'
import { createTools } from '../src/agent/tools'
import { blankHouse, checkHouse, type House, HouseStore, type Room } from '../src/index'
import { growHouse } from '../src/scenery'
import { growRooms } from '../src/scenery/insides/grow-rooms'
import { liesAt } from '../src/scenery/insides/wishes'
import { atOnce, Turns } from '../src/steps'
import { shellHouse, wrongHomes, wrongInside } from './homes'

const wrong = (house: House) => [
  ...wrongInside(house),
  ...wrongHomes(house),
  ...checkHouse(house).flatMap(({ severity, message }) => (severity === 'error' ? [message] : [])),
]
const idsOf = ({ floors }: House) => floors.map(({ rooms }) => rooms.map(({ id }) => id))
/** A small house, and programs in it. */
function home() {
  const store = new HouseStore({ original: blankHouse('Home', { floor: 'Ground', room: 'Room' }) })
  const [tool, undo] = createTools(store)
  const run = async (code: string) =>
    ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
  return { store, run, undo: () => undo!.handler({}) }
}

describe('growRooms', () => {
  test.each([
    [6, 5, 1],
    [10, 8, 1],
    [10, 8, 2],
    [12, 9, 3],
  ])(
    'divides an empty house of %d x %d m on %d storeys, by its seed',
    (wide, deep, storeys) => {
      const shell = shellHouse(wide, deep, storeys)
      const [one, again, other] = [1, 1, 2].map((seed) => atOnce(growRooms(shell, { seed })).house)
      expect(one!).toEqual(again!)
      expect(one!.floors).not.toEqual(other!.floors)
      for (const house of [one!, other!]) {
        expect(wrong(house)).toEqual([])
        expect(house.objects.map(({ type }) => type)).toEqual(
          Array.from({ length: storeys - 1 }, () => 'windingstairs'),
        )
        // The outside is what it was.
        for (const [i, { walls }] of shell.floors.entries())
          expect(house.floors[i]!.walls.filter(({ exterior }) => exterior)).toEqual(walls)
      }
    },
    60_000,
  )

  test('as the guide shows it, a step to undo; another way is undone first', async () => {
    const { store, run, undo } = home()
    const [, example] = /an empty house divided:\n([^]*?)\n\n?Example/.exec(skills().find(({ name }) => name === 'rooms')!.body)! // prettier-ignore
    const [shell, call] = example!.split('return ')
    await run(shell!)
    const empty = store.house
    expect(await run(`return ${call}`)).toContain('"living"')
    const first = store.house
    expect(wrong(first)).toEqual([])
    expect(first.floors).toHaveLength(2)
    expect(first.roofs).toEqual(empty.roofs)

    await expect(run('growRooms({seed: 3})')).rejects.toThrow(/are rooms already.*undo.*another seed.*split.*growPlan/)
    expect(store.house).toBe(first)
    await undo()
    expect(store.house).toEqual(empty)
    await run('growRooms({seed: 3})')
    expect(idsOf(store.house)).not.toEqual(idsOf(first))
  }, 60_000)

  test('leaves what the person has put there, and tells what is in the way', async () => {
    const { store, run } = home()
    await run(`add("sofa", {id: "sofa", room: "room-1", at: [5, 4]}); add("tree", {id: "tree", at: [-4, -4]})
      set("room-1", {walls: "#aabbcc", floor: "planks", note: "Warm in summer"}); set("g-south", {surface: "brick"})`)
    const before = store.house
    const told = await run('growRooms()')
    const { floors, objects, scene } = store.house
    expect(told).toMatch(/Check these:\n- sofa /)
    expect([objects, scene]).toEqual([before.objects, before.scene])
    expect(floors[0]!.walls.slice(0, 4)).toEqual(before.floors[0]!.walls)
    for (const room of floors[0]!.rooms) expect(room).toMatchObject({ walls: '#aabbcc', floor: 'planks' })
    expect(floors[0]!.rooms.filter(({ note }) => note)).toHaveLength(1)
  })

  test('leaves a cellar and a balcony as they are', () => {
    const [house, below] = [shellHouse(10, 8), shellHouse(10, 8)]
    const cellar = structuredClone(below.floors[0]!)
    cellar.walls.forEach((wall) => Object.assign(wall, { id: `c-${wall.id}`, openings: [] }))
    const [room] = cellar.rooms
    cellar.rooms = ['coal', 'wine'].map((id, i) => ({
      ...{ ...room!, id, note: `Of the ${id}` },
      outline: [[5 * i, 0], [5 * i + 5, 0], [5 * i + 5, 8], [5 * i, 8]],
    })) // prettier-ignore
    const balcony = { ...room!, id: 'balcony', open: true, note: 'Sunny', outline: [[2, 8], [6, 8], [6, 9.5], [2, 9.5]] } as Room // prettier-ignore
    house.floors[0]!.rooms.push(balcony)
    house.floors.unshift({ ...cellar, id: 'cellar', elevation: -2.6, height: 2.3 })
    const made = atOnce(growRooms(house)).house
    expect(made.floors[0]).toBe(house.floors[0]!)
    expect(made.floors[1]!.rooms).toContainEqual(balcony)
    expect(made.floors[1]!.rooms.length).toBeGreaterThan(4)
  })

  test('puts its stairs in the place of those between the storeys', async () => {
    const { store, run } = home()
    await run('addStorey()')
    const [straight] = store.house.objects
    await run('growRooms({seed: 2})')
    expect(store.house.objects.map(({ id }) => id)).toEqual(['stairs'])
    expect(store.house.objects[0]!.position).not.toEqual(straight!.position)
    expect(wrong(store.house)).toEqual([])
  }, 30_000)

  test('begins at the front door, on whichever side it is', () => {
    const shell = shellHouse(11, 9)
    const turned = structuredClone(shell)
    const [south, , north] = turned.floors[0]!.walls
    const door = south!.openings.find(({ type }) => type === 'door')!
    Object.assign(door, { id: 'garden-door' })
    Object.assign(north!.openings[2]!, { id: 'front-door', type: 'door', height: 2.1, sill: 0 })
    for (const [house, side] of [
      [shell, 3],
      [turned, 1],
    ] as const) {
      const { house: made, notes } = atOnce(growRooms(house, { kitchen: 'back', seed: 4 }))
      const [floor] = made.floors
      expect(notes).toEqual([])
      expect(
        liesAt(
          floor!,
          floor!.rooms.find(({ from }) => from === 'kitchen')!,
          side,
        ),
      ).toBe(true)
      expect(wrong(made)).toEqual([])
    }
  }, 30_000)

  test('tells which wishes have no place', async () => {
    const told = await home().run('shell({size: [6, 4]}); growRooms({bedrooms: 5, rooms: ["study"]})')
    expect(told).toContain('growRooms: 5 bedrooms wished, but the house has')
    expect(told).toContain('growRooms: no windows in "ground"')
    expect(told).not.toContain('style')
  })

  test.each([
    ['growRooms({bedroom: 2})', 'did you mean "bedrooms"?'],
    ['growRooms({seed: 1.5})', 'seed must be a whole number'],
    ['set("room-1", {from: "living"}); growRooms()', 'set("room-1", {from: null})'],
    ['remove("front-door"); growRooms()', 'add("door"'],
    ['remove("room-1"); growRooms()', 'add("room"'],
    ['add("wall", {id: "screen", from: [4, 0], to: [4, 3], exterior: false}, "ground"); growRooms()', '"screen" stand'],
    ['shell({size: [3.5, 3]}); addStorey(); growRooms()', 'no place for stairs up to "storey-2"'],
    ['shell({size: [2, 2]}); growRooms()', 'no way to divide "ground"'],
  ])('%s: refused, and nothing changed', async (code, why) => {
    const { store, run } = home()
    const before = store.house
    await expect(run(code)).rejects.toThrow(why)
    expect(store.house).toBe(before)
  })

  test('works in the program of a house, with furniture in all rooms afterwards', async () => {
    const text = `export default function () {
      shell({ size: [10, 8] })
      for (const at of [2, 8]) add('window', { at }, 'g-north')
      if (!growRooms({ bedrooms: 1 }).includes('living')) throw new Error('no living room')
    }`
    const { house, problems } = await growHouse({ from: 'my.house.ts' }, { styleOf: () => text })
    expect(problems.filter(({ severity }) => severity === 'error')).toEqual([])
    expect(house!.objects.some(({ id }) => /^(bedroom|children)\.bed/.test(id))).toBe(true)
  }, 60_000)

  test('lets others have their turn while it plans', async () => {
    let turns = 0
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      turns++
      port2.postMessage(null)
    }
    port2.postMessage(null)
    await new Turns().run(growRooms(shellHouse(10, 8, 2)))
    port1.close()
    expect(turns).toBeGreaterThan(5)
  }, 30_000)

  test('keeps stairs on the top or only storey instead of deleting them', () => {
    const house = shellHouse(10, 8, 1)
    house.objects.push({
      id: 'spiral',
      type: 'spiralstairs',
      floor: house.floors[0]!.id,
      position: [8, 6],
      rotation: 0,
      size: [1.5, 1.5, 2.75],
    })
    const made = atOnce(growRooms(house, { seed: 1 })).house
    expect(made.objects.map(({ id }) => id)).toContain('spiral')

    // On a two-storey house, ground-floor stairs are replaced while top-storey stairs stay.
    const two = shellHouse(10, 8, 2)
    two.objects.push(
      { id: 'old-up', type: 'stairs', floor: two.floors[0]!.id, position: [5, 4], rotation: 0, size: [1, 3, 2.75] },
      {
        id: 'roof-up',
        type: 'spiralstairs',
        floor: two.floors[1]!.id,
        position: [8, 6],
        rotation: 0,
        size: [1.5, 1.5, 2.75],
      },
    )
    const madeTwo = atOnce(growRooms(two, { seed: 1 })).house
    expect(madeTwo.objects.map(({ id }) => id)).not.toContain('old-up')
    expect(madeTwo.objects.map(({ id }) => id)).toContain('roof-up')
    expect(madeTwo.objects.some(({ type, floor }) => type === 'windingstairs' && floor === two.floors[0]!.id)).toBe(
      true,
    )
  }, 30_000)

  test('refuses a plan whose roof is too low for interior doors', () => {
    const house = shellHouse(10, 8, 1)
    house.roofs = [
      { id: 'low', type: 'flat', rect: [0, 0, 10, 8], eaves: 2.1, pitch: 0, overhang: 0, surface: 'roof', items: [] },
    ]
    expect(() => atOnce(growRooms(house, { seed: 1 }))).toThrow(/could not put doors into/)
  })

  test('avoids room ids whose dotted prefix is already taken by an existing object', () => {
    const house = shellHouse(10, 8, 1)
    house.objects.push({ id: 'living.sofa', type: 'sofa', position: [-4, -4], rotation: 0 })
    const made = atOnce(growRooms(house, { seed: 1 })).house
    const roomIds = made.floors[0]!.rooms.map(({ id }) => id)
    expect(roomIds).not.toContain('living')
    expect(roomIds.some((id) => id.startsWith('living-'))).toBe(true)
    expect(wrong(made)).toEqual([])
  })

  test('plans upstairs even when a cellar has interior doors and furnished rooms, and ignores cellar rooms in unmet wishes', () => {
    const [house, below] = [shellHouse(10, 8, 1), shellHouse(10, 8, 1)]
    const cellar = structuredClone(below.floors[0]!)
    cellar.walls.forEach((wall) => Object.assign(wall, { id: `c-${wall.id}`, openings: [] }))
    cellar.walls.push({
      id: 'c-inner',
      from: [5, 0],
      to: [5, 8],
      thickness: 0.12,
      exterior: false,
      openings: [{ id: 'c-door', type: 'door', at: 4, width: 0.9, height: 2.1, sill: 0 }],
    })
    const [room] = cellar.rooms
    cellar.rooms = [
      {
        ...room!,
        id: 'cellar-bath',
        from: 'bath',
        outline: [
          [0, 0],
          [5, 0],
          [5, 8],
          [0, 8],
        ],
      },
      {
        ...room!,
        id: 'cellar-bed',
        from: 'bedroom',
        outline: [
          [5, 0],
          [10, 0],
          [10, 8],
          [5, 8],
        ],
      },
    ]
    house.floors.unshift({ ...cellar, id: 'cellar', elevation: -2.6, height: 2.3 })
    const { house: made, notes } = atOnce(growRooms(house, { bedrooms: 4, baths: 3, seed: 1 }))
    expect(made.floors[0]).toBe(house.floors[0]!)
    expect(made.floors[1]!.rooms.length).toBeGreaterThan(3)
    // Cellar bath/bedroom must not be counted toward the planned storeys' wishes.
    expect(notes.join('\n')).toMatch(/4 bedrooms wished, but the house has 3:.*on 1 storey/)
    expect(notes.join('\n')).not.toContain('cellar-')
  })

  test('refuses oversized shells immediately instead of hanging in frame search', () => {
    const huge = shellHouse(400, 400, 1)
    const began = performance.now()
    expect(() => atOnce(growRooms(huge))).toThrow(/larger than the 35 m/)
    expect(performance.now() - began).toBeLessThan(1_000)
  })

  test('refuses broken room files on replay, preserves untouched objects, validates null after cache, and composes with mark/back', async () => {
    const store = new HouseStore({ original: blankHouse('Home', { floor: 'Ground', room: 'Room' }) })
    const [tool] = createTools(store, undefined, { props: () => null })
    const run = async (code: string) =>
      ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')

    // 1. Broken room file mapped via house.look must be refused (never committed silently).
    const beforeBroken = store.house
    await expect(run('set("house", {look: {kinds: {living: "missing.room.ts"}}}); growRooms()')).rejects.toThrow(
      /missing\.room\.ts/,
    )
    expect(store.house).toBe(beforeBroken)

    // 2. Cache hit after replay must not mark untouched sockets as changed (no spurious cable warning).
    const withSock = structuredClone(blankHouse('Home', { floor: 'Ground', room: 'Room' }))
    withSock.objects.push({ id: 'sock', type: 'socket', floor: 'ground', position: [0.2, 4], rotation: 0 })
    const sockStore = new HouseStore({ original: withSock })
    const [sockTool] = createTools(sockStore, undefined, { props: () => null })
    const runSock = async (code: string) =>
      ((await sockTool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
    const afterGrow = await runSock('set("room-1", {note: "Bright"}); growRooms()')
    expect(afterGrow).not.toContain('No cable goes to sock')

    // 3. Cached growRooms() must not allow a subsequent growRooms(null) on the same shell.
    await expect(
      run('const m = mark(); shell({size: [10, 8]}); growRooms(); shell({size: [10, 8]}); growRooms(null); back(m)'),
    ).rejects.toThrow(/give fields/)

    // 4. Composes with mark() / back() and furnish() to compare seeds cleanly.
    const compared = JSON.parse(
      await run(`
        const start = mark()
        shell({size: [10, 8]})
        for (const wall of ["g-south", "g-north"]) for (const at of [2, 7]) add("window", {at}, wall)
        const empty = mark()
        const out = []
        for (const seed of [1, 2]) {
          growRooms({seed})
          furnish("living")
          out.push({seed, free: freeFloor("living"), rooms: house.rooms.length})
          back(empty)
        }
        back(start)
        return out
      `),
    ) as { seed: number; free: number; rooms: number }[]
    expect(compared).toHaveLength(2)
    for (const one of compared) {
      expect(one.rooms).toBeGreaterThan(3)
      expect(one.free).toBeGreaterThan(0)
      expect(one.free).toBeLessThan(1)
    }
  }, 60_000)

  test('refuses broken room files even after a later edit changes room keys, and exposes unmet wishes in problems()', async () => {
    const store = new HouseStore({ original: blankHouse('Home', { floor: 'Ground', room: 'Room' }) })
    const [tool] = createTools(store, undefined, { props: () => null })
    const run = async (code: string) =>
      ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')

    // Later edit changes room keys so growRooms' mid-program check misses it; final gate must still refuse.
    const before = store.house
    await expect(
      run('set("house", {look: {kinds: {living: "missing.room.ts"}}}); growRooms(); add("window", {at: 3}, "g-south")'),
    ).rejects.toThrow(/missing\.room\.ts/)
    expect(store.house).toBe(before)

    // Unmet wishes are visible via problems({kind: "plan"}).
    const planWarnings = JSON.parse(
      await run(
        'const m = mark(); shell({size: [6, 4]}); growRooms({bedrooms: 5}); const p = problems({kind: "plan"}); back(m); return p',
      ),
    ) as string[]
    expect(planWarnings.join('\n')).toContain('5 bedrooms wished')
  }, 30_000)

  test('keeps solid:false floor openings, handles subdivided outlines, furnished balconies, high sills, and seeded room hints', async () => {
    // 1. solid: false floor opening on ground floor is preserved alongside new stairs.
    const two = shellHouse(10, 8, 2)
    two.objects.push({
      id: 'gallery-hole',
      type: 'stairs',
      solid: false,
      floor: two.floors[0]!.id,
      position: [8, 6],
      rotation: 0,
      size: [1, 3, 0.05],
    })
    const madeTwo = atOnce(growRooms(two, { seed: 1 })).house
    expect(madeTwo.objects.map(({ id }) => id)).toContain('gallery-hole')

    // 2. Subdivided rectangular outline (400 collinear points) simplifies cleanly and finishes fast.
    const sub = shellHouse(10, 8, 1)
    const pts: [number, number][] = []
    for (let i = 0; i < 100; i++) pts.push([(10 * i) / 100, 0])
    for (let i = 0; i < 100; i++) pts.push([10, (8 * i) / 100])
    for (let i = 0; i < 100; i++) pts.push([10 - (10 * i) / 100, 8])
    for (let i = 0; i < 100; i++) pts.push([0, 8 - (8 * i) / 100])
    sub.floors[0]!.rooms[0]!.outline = pts
    const t0 = performance.now()
    const madeSub = atOnce(growRooms(sub, { seed: 1 })).house
    expect(madeSub.floors[0]!.rooms.length).toBeGreaterThan(3)
    expect(performance.now() - t0).toBeLessThan(5_000)

    // 3. Furnished open balcony does not block planning and stays intact.
    const withBalcony = shellHouse(10, 8, 1)
    const balcony: Room = {
      id: 'balcony',
      name: 'Balcony',
      open: true,
      from: 'living',
      seed: 2,
      outline: [
        [2, 8],
        [6, 8],
        [6, 9.5],
        [2, 9.5],
      ],
      floor: 'stone',
      walls: '#fff',
    }
    withBalcony.floors[0]!.rooms.push(balcony)
    const madeBalc = atOnce(growRooms(withBalcony, { seed: 1 })).house
    expect(madeBalc.floors[0]!.rooms).toContainEqual(balcony)
    expect(madeBalc.floors[0]!.rooms.length).toBeGreaterThan(4)

    // 4. Exterior door with sill >= 0.3 is not accepted as a passable entrance.
    const highSill = shellHouse(10, 8, 1)
    for (const wall of highSill.floors[0]!.walls)
      for (const opening of wall.openings) if (opening.type === 'door') opening.sill = 0.4
    expect(() => atOnce(growRooms(highSill))).toThrow(/sill below 0\.3/)

    // 5. Refusal message for a seeded furnished room includes seed: null so the suggested set() succeeds.
    const seeded = shellHouse(10, 8, 1)
    Object.assign(seeded.floors[0]!.rooms[0]!, { from: 'living', seed: 3 })
    expect(() => atOnce(growRooms(seeded))).toThrow(/from: null, seed: null/)
  }, 30_000)
})
