import { describe, expect, test } from 'bun:test'
import { createTools } from '../src/agent/tools'
import { openingRooms, outerSide } from '../src/house/place'
import { blankHouse, bounds, checkHouse, HouseStore, roomArea, sideOf, wallDirection } from '../src'
import {
  drawPlan,
  growHouse,
  type PlanAssignment,
  type PlanLayout,
  planLayout,
  planRooms,
  type PlanWishes,
  scorePlan,
} from '../src/scenery'

/** Compass sides on which a room has an exterior window in the drawn house. */
function windowSides(house: NonNullable<ReturnType<typeof drawPlan>['house']>, roomId: string) {
  for (const floor of house.floors) {
    const room = floor.rooms.find((r) => r.id === roomId)
    if (!room) continue
    const sides = floor.walls.flatMap((wall) => {
      if (!wall.exterior) return []
      const has = wall.openings.some((o) => o.type === 'window' && openingRooms(floor, wall, o).includes(room))
      if (!has) return []
      const [dx, dy] = wallDirection(wall)
      const left = outerSide(floor, wall)
      return [sideOf([-dy * left, dx * left])]
    })
    return [...new Set(sides)]
  }
  return []
}

/** Assign rooms on each floor by sorting both rooms and spaces by size. */
function bySize(layout: PlanLayout, wishes: PlanWishes): PlanAssignment {
  const all = planRooms(wishes)
  const assign: PlanAssignment = {}
  for (const floor of layout.floors) {
    const rooms = all.filter((r) => r.floor === floor.id).sort((a, b) => b.usual - a.usual)
    const spaces = floor.spaces.toSorted((a, b) => b.area - a.area)
    for (let i = 0; i < spaces.length; i++) assign[spaces[i]!.id] = rooms[i]!.id
  }
  return assign
}

describe('planRooms', () => {
  test('lists rooms with usual, least and largest sizes, reflecting wishes', () => {
    const wishes: PlanWishes = {
      people: 4,
      area: 130,
      storeys: 2,
      rooms: ['study'],
      sizes: { study: 12, living: [20, 26] },
    }
    const rooms = planRooms(wishes)
    expect(rooms.map((r) => r.id)).toContain('study')
    expect(rooms.filter((r) => r.sleeps)).toHaveLength(3)
    const study = rooms.find((r) => r.id === 'study')!
    expect(study).toMatchObject({ kind: 'study', least: 10.8, usual: 12, most: 13.2, light: true, day: false })
    const living = rooms.find((r) => r.id === 'living')!
    expect(living).toMatchObject({ floor: 'ground', least: 20, usual: 23, most: 26, day: true, light: true })
    const bath = rooms.find((r) => r.kind === 'bath')!
    expect(bath).toMatchObject({ wet: true, light: false, day: false, sleeps: false })
    expect(() => planRooms({ area: 5 })).toThrow('area')
  })
})

describe('planLayout', () => {
  test('gives one deterministic layout per seed in world metres and compass sides', () => {
    const cases: PlanWishes[] = [
      { street: 'south', seed: 1 },
      { people: 4, area: 130, storeys: 2, rooms: ['study'], street: 'north', garden: 'south', seed: 3 },
      {
        shape: 'L',
        type: 'open',
        area: 112,
        bedrooms: 2,
        rooms: ['study', 'dining'],
        baths: 1,
        street: 'west',
        garden: 'east',
        seed: 2,
      },
      {
        shape: 'courtyard',
        area: 168,
        bedrooms: 3,
        rooms: ['study', 'dining', 'guestroom'],
        baths: 2,
        street: 'north',
        seed: 4,
      },
      {
        shape: 'long',
        type: 'corridor',
        area: 124,
        bedrooms: 3,
        rooms: ['study', 'dining'],
        baths: 2,
        street: 'east',
        seed: 5,
      },
      { type: 'shotgun', area: 73, bedrooms: 1, rooms: ['dining'], street: 'east', seed: 6 },
      { type: 'flat', size: [9.6, 7.6], bedrooms: 2, street: 'east', seed: 7 },
      { storeys: 3, area: 200, bedrooms: 4, baths: 2, rooms: ['dining', 'study'], street: 'west', seed: 8 },
    ]
    for (const w of cases) {
      const a = planLayout(w)
      expect(planLayout(w)).toEqual(a)
      expect(a.street).toBe(w.street ?? 'south')
      expect(a.floors).toHaveLength(w.storeys ?? 1)
      if ((w.storeys ?? 1) > 1) {
        expect(a.stairs).toBeDefined()
        for (const fl of a.floors) expect(fl.hall[0]).toEqual(a.stairs!)
      } else {
        expect(a.stairs).toBeUndefined()
      }
      const assign = bySize(a, w)
      const { house } = drawPlan(a, assign, w)
      expect(house).toBeDefined()
      // Every space's rectangle and compass sides match the drawn house.
      for (const [j, fl] of a.floors.entries()) {
        const floor = house!.floors[j]!
        for (const sp of fl.spaces) {
          const room = floor.rooms.find((r) => r.id === assign[sp.id])!
          expect(bounds(room.outline)).toEqual(sp.rect)
          expect(Math.abs(roomArea(house!, floor, room) - sp.area)).toBeLessThan(0.15)
          if (w.type !== 'flat') expect(windowSides(house!, room.id).sort()).toEqual([...sp.sides].sort())
        }
      }
    }
    // Different seeds produce different layouts.
    expect(planLayout({ area: 120, storeys: 2, seed: 1 })).not.toEqual(planLayout({ area: 120, storeys: 2, seed: 2 }))
  })
})

describe('scorePlan and drawPlan', () => {
  test('custom rule: all bedrooms on the garden side, with finite named taste scores', () => {
    const wishes: PlanWishes = {
      bedrooms: 3,
      baths: 1,
      area: 125,
      rooms: ['study'],
      street: 'north',
      garden: 'south',
    }
    const rooms = planRooms(wishes)
    let chosen: { seed: number; layout: PlanLayout; assign: PlanAssignment } | undefined
    for (let seed = 1; seed <= 30; seed++) {
      const layout = planLayout({ ...wishes, seed })
      const spaces = layout.floors[0]!.spaces
      const gardenSpaces = spaces.filter((s) => s.sides.includes('south'))
      const sleeping = rooms.filter((r) => r.sleeps)
      if (gardenSpaces.length < sleeping.length) continue
      const restSpaces = spaces.filter((s) => !gardenSpaces.slice(0, sleeping.length).includes(s))
      const restRooms = rooms.filter((r) => !r.sleeps).sort((a, b) => b.usual - a.usual)
      const assign: PlanAssignment = {}
      const sortedGarden = gardenSpaces.slice(0, sleeping.length).sort((a, b) => b.area - a.area)
      const sortedBeds = sleeping.toSorted((a, b) => b.usual - a.usual)
      for (let i = 0; i < sortedBeds.length; i++) assign[sortedGarden[i]!.id] = sortedBeds[i]!.id
      const sortedRest = restSpaces.toSorted((a, b) => b.area - a.area)
      for (let i = 0; i < restRooms.length; i++) assign[sortedRest[i]!.id] = restRooms[i]!.id
      const score = scorePlan(layout, assign, wishes)
      if (!score.unreachable.length && !score.dark.length && !score.narrow.length) {
        chosen = { seed, layout, assign }
        break
      }
    }
    expect(chosen).toBeDefined()
    const score = scorePlan(chosen!.layout, chosen!.assign, wishes)
    for (const v of [score.sizes, score.shape, score.light, score.ways, score.neighbours, score.stack, score.hallShare])
      expect(Number.isFinite(v)).toBe(true)
    // Living room was pushed off the garden side, so our taste's light score is non-zero.
    expect(score.light).toBeGreaterThan(0)
    const { house, problems } = drawPlan(chosen!.layout, chosen!.assign, wishes)
    expect(house).toBeDefined()
    expect(checkHouse(house!).filter((p) => p.severity === 'error')).toEqual([])
    for (const id of rooms.filter((r) => r.sleeps).map((r) => r.id)) {
      expect(windowSides(house!, id)).toContain('south')
    }
    // Missed living-garden wish is reported as a warning, not an error.
    expect(problems.every((p) => p.severity === 'warning')).toBe(true)
  })

  test('usability issues (unreachable, dark, too small) come back as warnings, still drawing a house', () => {
    // Find a layout with a space that does not touch the hall, so we can block access with a non-day room.
    let found: { layout: PlanLayout; offHall: string; blocker: string } | undefined
    for (let seed = 1; seed <= 30; seed++) {
      const layout = planLayout({ area: 140, bedrooms: 4, baths: 1, rooms: ['dining', 'study'], seed })
      const spaces = layout.floors[0]!.spaces
      const off = spaces.find((s) => !s.hall && s.doors.length > 0)
      if (!off) continue
      // Only use a space whose every door-neighbour can be filled with non-day rooms.
      const nonDayCount = 6 // bedroom, children, children-2, children-3, bath, study
      if (off.doors.length <= nonDayCount - 1) {
        found = { layout, offHall: off.id, blocker: off.doors[0]! }
        break
      }
    }
    expect(found).toBeDefined()
    const spaces = found!.layout.floors[0]!.spaces
    const offSpace = spaces.find((s) => s.id === found!.offHall)!
    const nonDayIds = ['bath', 'bedroom', 'children', 'children-2', 'children-3', 'study']
    const dayIds = ['living', 'kitchen', 'dining']
    const assign: PlanAssignment = { [offSpace.id]: nonDayIds.shift()! }
    for (const doorId of offSpace.doors) assign[doorId] = nonDayIds.shift()!
    const remaining = [...nonDayIds, ...dayIds]
    for (const sp of spaces) if (!assign[sp.id]) assign[sp.id] = remaining.shift()!
    const score = scorePlan(found!.layout, assign)
    expect(score.unreachable).toContain('bath')
    const { house, problems } = drawPlan(found!.layout, assign)
    expect(house).toBeDefined()
    expect(problems.some((p) => p.severity === 'warning' && p.message.includes('no way into bath'))).toBe(true)

    // Dark room: find a layout with a space not touching east/west edges, or create an interior room inside a wide space.
    const base = planLayout({ area: 140, bedrooms: 3, baths: 1, rooms: ['dining', 'study'], seed: 2 })
    const back = base.floors[0]!.spaces.find(
      (s) => s.rect[0] > 0 && s.rect[2] < base.size[0] && s.rect[3] === base.size[1],
    )
    expect(back).toBeDefined()
    const darkLayout = structuredClone(base)
    const sp = darkLayout.floors[0]!.spaces.find((s) => s.id === back!.id)!
    const [x, y, u, v] = sp.rect
    const mid = Math.round(((y + v) / 2) * 100) / 100
    sp.rect = [x, mid, u, v]
    darkLayout.floors[0]!.spaces.push({ ...sp, id: 'g-inner', rect: [x, y, u, mid] })
    const darkAssign = {
      ...bySize(base, { area: 140, bedrooms: 3, baths: 1, rooms: ['dining', 'study'], seed: 2 }),
      'g-inner': 'study-2',
    }
    const darkScore = scorePlan(darkLayout, darkAssign)
    expect(darkScore.dark).toContain('study-2')
    const { house: darkHouse, problems: darkProblems } = drawPlan(darkLayout, darkAssign)
    expect(darkHouse).toBeDefined()
    expect(darkProblems.some((p) => p.severity === 'warning' && p.message === 'study-2 has no window')).toBe(true)

    // Too-small room: put living room into the smallest space.
    const simple = planLayout({ area: 90, bedrooms: 2, baths: 1, seed: 1 })
    const g = simple.floors[0]!
    const smallest = g.spaces.toSorted((a, b) => a.area - b.area)[0]!
    const largest = g.spaces.toSorted((a, b) => b.area - a.area)[0]!
    const tight: PlanAssignment = bySize(simple, { area: 90, bedrooms: 2, baths: 1, seed: 1 })
    const wasSmallest = tight[smallest.id]!
    tight[smallest.id] = 'living'
    tight[largest.id] = wasSmallest
    const { house: tightHouse, problems: tightProblems } = drawPlan(simple, tight)
    expect(tightHouse).toBeDefined()
    expect(tightProblems.some((p) => p.severity === 'warning' && p.message.includes('living'))).toBe(true)
  })

  test('allows swapping rooms across storeys and using extra KINDS like library and toilet', () => {
    const wishes: PlanWishes = { area: 120, storeys: 2, bedrooms: 2, baths: 1, rooms: ['study'], seed: 1 }
    const layout = planLayout(wishes)
    const assign: PlanAssignment = {}
    const pool = ['living', 'kitchen', 'bedroom', 'library', 'children', 'bath', 'toilet', 'dressing']
    let k = 0
    for (const fl of layout.floors) for (const sp of fl.spaces) assign[sp.id] = pool[k++]!
    const { house, problems } = drawPlan(layout, assign)
    expect(house).toBeDefined()
    expect(checkHouse(house!).filter((p) => p.severity === 'error')).toEqual([])
    expect(house!.floors[0]!.rooms.some((r) => r.id === 'bedroom')).toBe(true)
    expect(house!.floors[1]!.rooms.some((r) => r.id === 'library')).toBe(true)
    expect(problems.every((p) => p.severity === 'warning')).toBe(true)
  })
})

describe('editing layout rectangles and validating input', () => {
  test('sliding a shared interior wall updates areas and draws a valid house', () => {
    const wishes: PlanWishes = { area: 100, bedrooms: 2, baths: 1, seed: 1 }
    const layout = planLayout(wishes)
    const spaces = layout.floors[0]!.spaces
    // Find two spaces that share a full vertical or horizontal interior edge.
    let pair: { a: (typeof spaces)[number]; b: (typeof spaces)[number]; axis: 0 | 1 } | undefined
    for (const a of spaces)
      for (const b of spaces) {
        if (a === b) continue
        if (a.rect[2] === b.rect[0] && a.rect[1] === b.rect[1] && a.rect[3] === b.rect[3]) pair = { a, b, axis: 0 }
        else if (a.rect[3] === b.rect[1] && a.rect[0] === b.rect[0] && a.rect[2] === b.rect[2]) pair = { a, b, axis: 1 }
      }
    expect(pair).toBeDefined()
    const { a, b, axis } = pair!
    const beforeA = a.area
    const edited = structuredClone(layout)
    const ea = edited.floors[0]!.spaces.find((s) => s.id === a.id)!
    const eb = edited.floors[0]!.spaces.find((s) => s.id === b.id)!
    // Move the shared wall by 0.4 m.
    ea.rect[axis + 2] = Math.round((ea.rect[axis + 2]! + 0.4) * 100) / 100
    eb.rect[axis] = ea.rect[axis + 2]!
    const assign = bySize(layout, wishes)
    const { house, problems } = drawPlan(edited, assign)
    expect(house).toBeDefined()
    expect(checkHouse(house!).filter((p) => p.severity === 'error')).toEqual([])
    const roomA = house!.floors[0]!.rooms.find((r) => r.id === assign[a.id])!
    expect(roomArea(house!, house!.floors[0]!, roomA)).toBeGreaterThan(beforeA + 0.5)
    expect(problems.every((p) => p.severity === 'warning')).toBe(true)
  })

  test('splitting one space into two draws a valid house with the new room', () => {
    const wishes: PlanWishes = { area: 100, bedrooms: 2, baths: 1, seed: 1 }
    const layout = planLayout(wishes)
    const assign = bySize(layout, wishes)
    const edited = structuredClone(layout)
    const biggest = edited.floors[0]!.spaces.toSorted((a, b) => b.area - a.area)[0]!
    const [x, y, u, v] = biggest.rect
    const wide = u - x > v - y
    const mid = Math.round(((wide ? x + u : y + v) / 2) * 100) / 100
    const extraRect: [number, number, number, number] = wide ? [mid, y, u, v] : [x, mid, u, v]
    biggest.rect = wide ? [x, y, mid, v] : [x, y, u, mid]
    edited.floors[0]!.spaces.push({ ...biggest, id: 'g-extra', rect: extraRect })
    assign['g-extra'] = 'storeroom'
    const { house } = drawPlan(edited, assign)
    expect(house).toBeDefined()
    expect(checkHouse(house!).filter((p) => p.severity === 'error')).toEqual([])
    expect(house!.floors[0]!.rooms.some((r) => r.id === 'storeroom')).toBe(true)
  })

  test('reports clear errors for overlaps, gaps, bad halls, bad entry, and bad assignments', () => {
    const wishes: PlanWishes = { area: 100, bedrooms: 2, baths: 1, seed: 1 }
    const base = planLayout(wishes)
    const baseAssign = bySize(base, wishes)

    // Overlap: push one space into its neighbour without moving the neighbour.
    const overlapped = structuredClone(base)
    const s0 = overlapped.floors[0]!.spaces[0]!
    const [x, y, u, v] = s0.rect
    if (u < overlapped.size[0]) s0.rect = [x, y, u + 0.5, v]
    else s0.rect = [x - 0.5, y, u, v]
    const rOverlap = drawPlan(overlapped, baseAssign)
    expect(rOverlap.house).toBeUndefined()
    expect(rOverlap.problems[0]!.message).toContain('overlap')

    // Gap: shrink one space without growing its neighbour.
    const gapped = structuredClone(base)
    gapped.floors[0]!.spaces[0]!.rect[2] -= 0.5
    const rGap = drawPlan(gapped, baseAssign)
    expect(rGap.house).toBeUndefined()
    expect(rGap.problems[0]!.message).toContain('gap')

    // Outside house size.
    const outside = structuredClone(base)
    outside.floors[0]!.spaces[0]!.rect[2] = outside.size[0] + 1
    expect(drawPlan(outside, baseAssign).problems[0]!.message).toContain('outside')

    // Front door moved off the street wall.
    const badEntry = structuredClone(base)
    badEntry.entry = [badEntry.size[0] / 2, badEntry.size[1] / 2]
    expect(drawPlan(badEntry, baseAssign).problems[0]!.message).toContain('front door')

    // Missing room assignment.
    const missing = { ...baseAssign }
    delete missing['g-1']
    expect(drawPlan(base, missing).problems[0]!.message).toContain('g-1')

    // Unknown space id in assignment.
    expect(drawPlan(base, { ...baseAssign, 'g-99': 'study' }).problems[0]!.message).toContain('g-99')

    // Duplicate room id.
    const dup = { ...baseAssign, 'g-2': baseAssign['g-1']! }
    expect(drawPlan(base, dup).problems[0]!.message).toContain('more than one space')

    // Unknown room kind.
    expect(drawPlan(base, { ...baseAssign, 'g-1': 'ballroom' }).problems[0]!.message).toContain('ballroom')

    // Multi-storey stairs mismatch.
    const two = planLayout({ area: 130, storeys: 2, bedrooms: 3, seed: 1 })
    const twoAssign = bySize(two, { area: 130, storeys: 2, bedrooms: 3, seed: 1 })
    const badStairs = structuredClone(two)
    badStairs.stairs = undefined
    expect(drawPlan(badStairs, twoAssign).problems[0]!.message).toContain('stairs')

    // Disconnected hall: turn the far-back half of a back space into a second hall rectangle that doesn't touch the hall.
    const splitHall = structuredClone(base)
    const sp = splitHall.floors[0]!.spaces.find((s) => s.rect[3] === splitHall.size[1])!
    const [sx, sy, su, sv] = sp.rect
    const sym = Math.round(((sy + sv) / 2) * 100) / 100
    sp.rect = [sx, sy, su, sym]
    splitHall.floors[0]!.hall.push([sx, sym, su, sv])
    expect(drawPlan(splitHall, baseAssign).problems[0]!.message).toContain('hall rectangles')

    // Space reaching into a courtyard cutout.
    const courtWishes: PlanWishes = {
      shape: 'courtyard',
      area: 168,
      bedrooms: 3,
      rooms: ['study', 'dining', 'guestroom'],
      baths: 2,
      seed: 1,
    }
    const court = planLayout(courtWishes)
    const courtAssign = bySize(court, courtWishes)
    const badCourt = structuredClone(court)
    badCourt.floors[0]!.spaces[0]!.rect = [0, 0, badCourt.size[0], badCourt.size[1]]
    expect(drawPlan(badCourt, courtAssign).problems[0]!.message).toContain('cutout')

    // scorePlan throws with the same clear error messages.
    expect(() => scorePlan(gapped, baseAssign)).toThrow('gap')
  })
})

describe('agent run tool and *.house.ts integration', () => {
  test('agent program builds a custom plan, keeps house name, and can undo', async () => {
    const original = blankHouse('Garden Home', { floor: 'Ground', room: 'Room' })
    const store = new HouseStore({ original })
    const [tool] = createTools(store)
    const run = async (code: string) =>
      ((await tool!.handler({ label: 'Custom plan', code })) as { text?: string }[]).map(({ text }) => text).join('\n')

    const text = await run(`
      const wishes = { bedrooms: 2, baths: 1, area: 95, street: 'north', garden: 'south', seed: 1 }
      const rooms = planRooms(wishes)
      const layout = planLayout(wishes)
      const spaces = layout.floors[0].spaces
      const garden = spaces.filter((s) => s.sides.includes('south'))
      const beds = rooms.filter((r) => r.sleeps)
      const restRooms = rooms.filter((r) => !r.sleeps).sort((a, b) => b.usual - a.usual)
      const assign = {}
      const used = new Set()
      for (let i = 0; i < beds.length; i++) {
        const sp = garden[i] ?? spaces.find((s) => !used.has(s.id))
        assign[sp.id] = beds[i].id
        used.add(sp.id)
      }
      const restSpaces = spaces.filter((s) => !used.has(s.id)).sort((a, b) => b.area - a.area)
      for (let i = 0; i < restRooms.length; i++) assign[restSpaces[i].id] = restRooms[i].id
      const score = scorePlan(layout, assign, wishes)
      const drawn = drawPlan(layout, assign, wishes)
      return { score, drawn }
    `)
    expect(store.house.name).toBe('Garden Home')
    expect(text).toContain('"rooms"')
    expect(text).toContain('"sizes"')
    expect(checkHouse(store.house).filter((p) => p.severity === 'error')).toEqual([])
    store.undo()
    expect(store.house).toEqual(original)
  })

  test('drawPlan errors are catchable in a program and loop respects timeout', async () => {
    const store = new HouseStore({ original: blankHouse('Test', { floor: 'Ground', room: 'Room' }) })
    const [tool] = createTools(store, undefined, { timeout: 400 })
    const run = async (code: string) =>
      ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')

    const caught = await run(`
      const l = planLayout({ area: 80, seed: 1 })
      try { drawPlan(l, {}) } catch (e) { return e.message }
    `)
    expect(caught).toContain('no room id assigned')

    const began = performance.now()
    await expect(
      run(`
        const w = { area: 110, bedrooms: 2, baths: 1 }
        const rooms = planRooms(w).sort((a, b) => b.usual - a.usual)
        for (let seed = 1; seed < 500; seed++) {
          const l = planLayout({ ...w, seed })
          const assign = {}
          const spaces = l.floors[0].spaces.toSorted((a, b) => b.area - a.area)
          for (let i = 0; i < spaces.length; i++) assign[spaces[i].id] = rooms[i].id
          drawPlan(l, assign, w)
        }
      `),
    ).rejects.toThrow('stopped')
    expect(performance.now() - began).toBeLessThan(10_000)
  })

  test('works in *.house.ts programs deterministically', async () => {
    const program = `
export const options = {
  area: { type: 'number', minimum: 70, maximum: 150, default: 100 },
} as const
export default function ({ area }: { area: number }, dice: { between: (k: string, a: number, b: number) => number }) {
  const seed = Math.floor(dice.between('seed', 1, 20))
  const wishes = { area, bedrooms: 2, baths: 1, street: 'north' as const, garden: 'south' as const, seed }
  const rooms = planRooms(wishes).sort((a, b) => b.usual - a.usual)
  const layout = planLayout(wishes)
  const spaces = layout.floors[0]!.spaces.toSorted((a, b) => b.area - a.area)
  const assign: Record<string, string> = {}
  for (let i = 0; i < spaces.length; i++) assign[spaces[i]!.id] = rooms[i]!.id
  const s = scorePlan(layout, assign, wishes)
  if (!Number.isFinite(s.sizes)) throw new Error('bad score')
  drawPlan(layout, assign, wishes)
}
`
    const a = await growHouse({ from: 'custom.house.ts', seed: 3, inside: false }, { styleOf: () => program })
    const b = await growHouse({ from: 'custom.house.ts', seed: 3, inside: false }, { styleOf: () => program })
    expect(a.house).toBeDefined()
    expect(a.house).toEqual(b.house)
    expect(checkHouse(a.house!).filter((p) => p.severity === 'error')).toEqual([])
  })

  test('drawPlan is stable across multi-round prop runs in agent programs', async () => {
    const box = `export default function () { return { parts: [part('box', { shape: 'box', size: [1, 1, 1], at: [0, 0, 0], surface: 'wood' })] } }`
    const store = new HouseStore({ original: blankHouse('Prop Home', { floor: 'Ground', room: 'Room' }) })
    const [tool] = createTools(store, undefined, { props: (name) => (name === 'box.prop.ts' ? box : undefined) })
    const text = (
      (await tool!.handler({
        label: 'Plan with prop',
        code: `
          const w = { area: 95, bedrooms: 2, baths: 1, seed: 1 }
          const rooms = planRooms(w).sort((a, b) => b.usual - a.usual)
          const layout = planLayout(w)
          const spaces = layout.floors[0].spaces.toSorted((a, b) => b.area - a.area)
          const assign = {}
          for (let i = 0; i < spaces.length; i++) assign[spaces[i].id] = rooms[i].id
          const drawn = drawPlan(layout, assign, w)
          add('custom', { from: 'box.prop.ts', id: 'my-box', room: 'living', against: 'north' })
          return { drawn, size: house.get('my-box').size }
        `,
      })) as { text?: string }[]
    )
      .map(({ text: t }) => t)
      .join('\n')
    expect(text).toContain('"size":[1,1,1]')
    expect(store.house.objects.some((o) => o.id === 'my-box')).toBe(true)
  })
})
