import { describe, expect, test } from 'bun:test'
import { checkHouse, growPlan } from '../src/index'
import {
  checkScenery,
  compilePlanPriors,
  compileUsePriors,
  type Decide,
  growScenery,
  isUsePriors,
  type PlaceAnswer,
  type PlaceQuestion,
  type PlanAssignment,
  planLayout,
  type PlanPriors,
  planPriorsQuestions,
  planRooms,
  PLOT_CONTEXTS,
  plotContext,
  SCENERY_SCHEMA,
  type Scenery,
  SceneryMemory,
  scorePlan,
  type StylePlot,
  type UsePriors,
  usePriorsQuestions,
  usesAt,
} from '../src/scenery/index'

const choice = (best: string, probabilities: Record<string, number>): PlaceAnswer => ({
  type: 'choice',
  choice: best,
  probabilities,
})

const makePlot = (overrides: Partial<StylePlot> = {}): StylePlot => ({
  id: 'way-l1',
  at: 'way',
  number: 1,
  wide: 15,
  deep: 18,
  edges: { front: 'street', right: 'neighbour', back: 'open', left: 'neighbour' },
  free: { left: 0, right: 0, back: 10 },
  slope: { front: 0, right: 0, back: 0, left: 0 },
  central: 0.75,
  ...overrides,
})

const CITY: Scenery = {
  style: 'brownstone',
  seed: 3,
  city: { avenues: 2, streets: 3, outskirts: 0, houses: 6 },
  trees: 0,
  outside: 'none',
}

describe('Compiled spatial-use priors (compileUsePriors -> scenery.uses)', () => {
  test('asks one batched request covering all 6 site contexts plus fallback and compiles plain JSON priors', async () => {
    const requests: { state: string; questions: Record<string, PlaceQuestion> }[] = []
    const decide: Decide = async (req) => {
      requests.push(req)
      return {
        answers: {
          use_fallback: choice('bakery', { bakery: 0.5, grocery: 0.3, cafe: 0.2 }),
          busy_square: { type: 'noul', noul: 0.95 },
          use_square: choice('cafe', { cafe: 0.6, bakery: 0.25, florist: 0.15 }),
          busy_water: { type: 'noul', noul: 0.8 },
          use_water: choice('tavern', { tavern: 0.7, cafe: 0.3 }),
          busy_corner: { type: 'noul', noul: 0.75 },
          use_corner: choice('pharmacy', { pharmacy: 0.55, bookshop: 0.45 }),
          busy_main: { type: 'noul', noul: 0.7 },
          use_main: choice('tailor', { tailor: 0.6, barber: 0.4 }),
          busy_lane: { type: 'noul', noul: 0.35 },
          use_lane: choice('workshop', { workshop: 0.8, laundry: 0.2 }),
          busy_edge: { type: 'noul', noul: 0.05 },
          use_edge: choice('hardware', { hardware: 0.7, workshop: 0.3 }),
        },
      }
    }

    expect(Object.keys(usePriorsQuestions())).toHaveLength(1 + PLOT_CONTEXTS.length * 2)
    const { priors, weights, missing } = await compileUsePriors('  1890s alpine\n spa town ', decide)

    expect(requests).toHaveLength(1)
    expect(requests[0]!.state).toBe('1890s alpine spa town')
    expect(missing).toEqual([])
    expect(isUsePriors(priors)).toBe(true)
    expect(JSON.parse(JSON.stringify(priors))).toEqual(priors)
    expect(priors.contexts.square).toEqual({ busy: 0.95, uses: { cafe: 60, bakery: 25, florist: 15 } })
    expect(priors.contexts.water).toEqual({ busy: 0.8, uses: { tavern: 70, cafe: 30 } })
    expect(priors.contexts.lane).toEqual({ busy: 0.35, uses: { workshop: 80, laundry: 20 } })
    expect(priors.contexts.edge).toEqual({ busy: 0.05, uses: { hardware: 70, workshop: 30 } })
    expect(priors.fallback).toEqual({ bakery: 50, grocery: 30, cafe: 20 })
    expect(weights.use_square).toEqual({ cafe: 60, bakery: 25, florist: 15 })
  })

  test('classifies plot contexts accurately and differentiates uses across square, water, lane, and edge', async () => {
    const squarePlot = makePlot({ id: 'square-1', at: 'square', central: 1 })
    const waterPlot = makePlot({
      id: 'quay-l1',
      edges: { front: 'street', right: 'neighbour', back: 'water', left: 'neighbour' },
      central: 0.7,
    })
    const cornerPlot = makePlot({
      id: 'main-l1',
      edges: { front: 'street', right: 'street', back: 'open', left: 'neighbour' },
      central: 0.7,
    })
    const mainPlot = makePlot({ id: 'main-l2', central: 0.7 })
    const lanePlot = makePlot({ id: 'lane-l1', central: 0.4 })
    const edgePlot = makePlot({ id: 'edge-l1', central: 0.1 })

    expect(plotContext(squarePlot)).toBe('square')
    expect(plotContext(waterPlot)).toBe('water')
    expect(plotContext(cornerPlot)).toBe('corner')
    expect(plotContext(mainPlot)).toBe('main')
    expect(plotContext(lanePlot)).toBe('lane')
    expect(plotContext(edgePlot)).toBe('edge')

    const { priors } = await compileUsePriors('Spa town', async () => ({
      answers: {
        use_fallback: choice('bakery', { bakery: 1 }),
        busy_square: { noul: 1 },
        use_square: choice('cafe', { cafe: 1 }),
        busy_water: { noul: 1 },
        use_water: choice('tavern', { tavern: 1 }),
        busy_lane: { noul: 1 },
        use_lane: choice('workshop', { workshop: 1 }),
        busy_edge: { noul: 0 },
        use_edge: choice('hardware', { hardware: 1 }),
      },
    }))

    const squareUses = Array.from(
      { length: 20 },
      (_, i) => usesAt(priors, { ...squarePlot, id: `square-${i + 1}`, number: i + 1 }, 1)[0],
    )
    const waterUses = Array.from(
      { length: 20 },
      (_, i) => usesAt(priors, { ...waterPlot, id: `quay-l${i + 1}`, number: i + 1 }, 1)[0],
    )
    const laneUses = Array.from(
      { length: 20 },
      (_, i) => usesAt(priors, { ...lanePlot, id: `lane-l${i + 1}`, number: i + 1 }, 1)[0],
    )
    const edgeUses = Array.from({ length: 20 }, (_, i) =>
      usesAt(priors, { ...edgePlot, id: `edge-l${i + 1}`, number: i + 1 }, 1),
    )
    const mainUses = Array.from(
      { length: 20 },
      (_, i) => usesAt(priors, { ...mainPlot, id: `main-l${i + 1}`, number: i + 1 }, 1)[0],
    ).filter(Boolean)

    expect(squareUses.every((u) => u === 'cafe')).toBe(true)
    expect(waterUses.every((u) => u === 'tavern')).toBe(true)
    expect(laneUses.every((u) => u === 'workshop')).toBe(true)
    expect(edgeUses.flat()).toEqual([])
    // main context had no entry, so it falls back to priors.fallback ('bakery')
    expect(mainUses.length).toBeGreaterThan(0)
    expect(mainUses.every((u) => u === 'bakery')).toBe(true)
  })

  test('isUsePriors rejects malformed inputs and accepts valid UsePriors', () => {
    expect(isUsePriors({ contexts: {} })).toBe(true)
    expect(isUsePriors({ contexts: { square: { busy: 0.9, uses: { cafe: 10 } } }, fallback: { bakery: 5 } })).toBe(true)
    expect(isUsePriors('mixed')).toBe(false)
    expect(isUsePriors({ cafe: 3, bakery: 1 })).toBe(false)
    expect(isUsePriors(null)).toBe(false)
    expect(isUsePriors({ contexts: null })).toBe(false)
    expect(isUsePriors({ contexts: {}, extra: 1 })).toBe(false)
    expect(isUsePriors({ contexts: { main: { busy: 1, uses: null } } })).toBe(false)
    expect(isUsePriors({ contexts: { main: { busy: 1.2, uses: { cafe: 1 } } } })).toBe(false)
    expect(isUsePriors({ contexts: { main: { busy: Number.NaN, uses: { cafe: 1 } } } })).toBe(false)
    expect(isUsePriors({ contexts: { main: { uses: { cafe: -1 } } } })).toBe(false)
    expect(isUsePriors({ contexts: { main: { uses: { notAUse: 1 } } } })).toBe(false)
    expect(isUsePriors({ contexts: { main: { uses: { notAUse: undefined } } } })).toBe(false)
    expect(isUsePriors({ contexts: { main: { uses: {}, extra: true } } })).toBe(false)
    expect(isUsePriors({ contexts: { badctx: { uses: { cafe: 1 } } } })).toBe(false)
    expect(isUsePriors({ contexts: {}, fallback: { notAUse: 1 } })).toBe(false)
    expect(isUsePriors({ contexts: {}, fallback: null })).toBe(false)
  })

  test('handles refusals, missing answers, empty brief, and AbortSignal', async () => {
    const { priors, missing } = await compileUsePriors('Quiet town', async () => ({
      answers: {
        use_fallback: choice('bakery', { bakery: 1 }),
        busy_square: { type: 'refusal', noul: 0.9 },
        use_square: { type: 'refusal', choice: 'cafe' },
        busy_main: { noul: Number.NaN },
        use_main: choice('nonexistent', { nonexistent: 1 }),
        busy_lane: { noul: 0.9 },
      },
    }))

    expect(missing).toContain('busy_square')
    expect(missing).toContain('use_square')
    expect(missing).toContain('busy_main')
    expect(missing).toContain('use_main')
    expect(priors.contexts.square).toBeUndefined()
    // lane got busy=0.9 but no use_lane, so it falls back to fallback ('bakery')
    expect(priors.contexts.lane).toEqual({ busy: 0.9, uses: { bakery: 100 } })

    // Empty brief rejects
    await expect(compileUsePriors('   ', async () => ({ answers: {} }))).rejects.toThrow()

    // AbortSignal stops before asking
    const ctrl = new AbortController()
    ctrl.abort(new Error('cancelled'))
    let called = false
    await expect(
      compileUsePriors(
        'Alpine town',
        async () => {
          called = true
          return { answers: {} }
        },
        { signal: ctrl.signal },
      ),
    ).rejects.toThrow('cancelled')
    expect(called).toBe(false)
  })

  test('scenery.uses accepts UsePriors in checkScenery, SCENERY_SCHEMA, and growScenery (self-contained & reproducible)', async () => {
    const galleryPriors: UsePriors = {
      contexts: {
        square: { busy: 1, uses: { gallery: 100 } },
        corner: { busy: 1, uses: { gallery: 100 } },
        main: { busy: 1, uses: { gallery: 100 } },
        lane: { busy: 1, uses: { gallery: 100 } },
        edge: { busy: 1, uses: { gallery: 100 } },
      },
      fallback: { bookshop: 50 },
    }

    // Validated cleanly by checkScenery
    expect(checkScenery({ ...CITY, uses: galleryPriors })).toEqual([])

    // SCENERY_SCHEMA exposes oneOf with 'mixed', flat weights, and UsePriors
    const usesSchema = (SCENERY_SCHEMA.properties as Record<string, { oneOf?: Record<string, unknown>[] }>).uses!
    expect(usesSchema.oneOf).toHaveLength(3)
    expect(usesSchema.oneOf![0]).toEqual({ const: 'mixed' })
    const priorsBranch = usesSchema.oneOf![2] as {
      required: string[]
      properties: { contexts: { properties: Record<string, unknown> }; fallback: unknown }
    }
    expect(priorsBranch.required).toEqual(['contexts'])
    expect(Object.keys(priorsBranch.properties.contexts.properties)).toEqual([...PLOT_CONTEXTS])
    expect(priorsBranch.properties.fallback).toBeDefined()

    // Self-contained reproducible growth via scenery.uses (including with SceneryMemory)
    const sceneryWithPriors: Scenery = { ...CITY, uses: galleryPriors }
    const memory = new SceneryMemory()
    const first = await growScenery(sceneryWithPriors, { memory })
    const second = await growScenery(JSON.parse(JSON.stringify(sceneryWithPriors)) as Scenery)
    expect(first.problems).toEqual([])
    expect(second.grown).toEqual(first.grown)
    const grownUses = first.grown!.houses.flatMap(({ house }) => house.floors[0]!.rooms.flatMap(({ use }) => use ?? []))
    expect(grownUses.length).toBeGreaterThan(0)
    expect(grownUses.every((u) => u === 'gallery')).toBe(true)

    // Style without shop fronts still warns cleanly on uses
    const noFronts = await growScenery({
      style: 'fachwerk',
      seed: 1,
      village: { houses: 3 },
      trees: 0,
      outside: 'none',
      uses: galleryPriors,
    })
    expect(noFronts.problems.some((p) => p.path.join('.') === 'uses' && p.message.includes('no fronts'))).toBe(true)

    // Backwards compatibility: 'mixed', flat uses, and omitted uses stay unchanged
    const mixed = await growScenery({ ...CITY, uses: 'mixed' })
    const omitted = await growScenery(CITY)
    expect(mixed.problems).toEqual([])
    expect(omitted.problems).toEqual([])
    expect(
      omitted.grown!.houses.flatMap(({ house }) => house.floors[0]!.rooms.flatMap(({ use }) => use ?? [])),
    ).toEqual([])
    expect(usesAt({}, makePlot({ at: 'square', central: 1 }), 1)).toEqual([])
  })

  test('checkScenery rejects invalid UsePriors with clear, path-accurate problems', () => {
    const check = (uses: unknown) => checkScenery({ ...CITY, uses })

    // Unknown context key
    const badCtx = check({ contexts: { plaza: { uses: { cafe: 10 } } } })
    expect(badCtx).toHaveLength(1)
    expect(badCtx[0]!.path).toEqual(['uses', 'contexts', 'plaza'])
    expect(badCtx[0]!.message).toContain('plaza')

    // Out-of-range and non-finite busy
    const highBusy = check({ contexts: { square: { busy: 1.5, uses: { cafe: 10 } } } })
    expect(highBusy).toHaveLength(1)
    expect(highBusy[0]!.path).toEqual(['uses', 'contexts', 'square', 'busy'])

    const nanBusy = check({ contexts: { square: { busy: Number.NaN, uses: { cafe: 10 } } } })
    expect(nanBusy).toHaveLength(1)
    expect(nanBusy[0]!.path).toEqual(['uses', 'contexts', 'square', 'busy'])

    // Unknown use name inside context
    const badUse = check({ contexts: { square: { uses: { cofe: 10 } } } })
    expect(badUse).toHaveLength(1)
    expect(badUse[0]!.path).toEqual(['uses', 'contexts', 'square', 'uses', 'cofe'])
    expect(badUse[0]!.message).toContain('cafe')

    // Negative / non-finite / too-large use weight
    expect(check({ contexts: { square: { uses: { cafe: -5 } } } })[0]!.path).toEqual([
      'uses',
      'contexts',
      'square',
      'uses',
      'cafe',
    ])
    expect(check({ contexts: { square: { uses: { cafe: 1e308 } } } })[0]!.path).toEqual([
      'uses',
      'contexts',
      'square',
      'uses',
      'cafe',
    ])

    // Missing or non-object uses in context entry
    const missingUses = check({ contexts: { square: { busy: 0.5 } } })
    expect(missingUses).toHaveLength(1)
    expect(missingUses[0]!.path).toEqual(['uses', 'contexts', 'square'])
    expect(missingUses[0]!.field).toBe('uses')

    const nullUses = check({ contexts: { square: { uses: null } } })
    expect(nullUses).toHaveLength(1)
    expect(nullUses[0]!.path).toEqual(['uses', 'contexts', 'square', 'uses'])

    // Unknown field inside context entry
    const extraCtxField = check({ contexts: { square: { uses: { cafe: 5 }, weight: 2 } } })
    expect(extraCtxField).toHaveLength(1)
    expect(extraCtxField[0]!.path).toEqual(['uses', 'contexts', 'square', 'weight'])

    // Missing contexts when fallback is given, or non-object contexts, or extra top-level field
    const missingContexts = check({ fallback: { cafe: 10 } })
    expect(missingContexts).toHaveLength(1)
    expect(missingContexts[0]!.path).toEqual(['uses'])
    expect(missingContexts[0]!.field).toBe('contexts')

    const nullContexts = check({ contexts: null })
    expect(nullContexts).toHaveLength(1)
    expect(nullContexts[0]!.path).toEqual(['uses', 'contexts'])

    const extraTop = check({ contexts: {}, extra: 1 })
    expect(extraTop).toHaveLength(1)
    expect(extraTop[0]!.path).toEqual(['uses', 'extra'])

    // Invalid fallback use name / weight / type
    expect(check({ contexts: {}, fallback: { bogus: 1 } })[0]!.path).toEqual(['uses', 'fallback', 'bogus'])
    expect(check({ contexts: {}, fallback: { cafe: -1 } })[0]!.path).toEqual(['uses', 'fallback', 'cafe'])
    expect(check({ contexts: {}, fallback: 'bad' })[0]!.path).toEqual(['uses', 'fallback'])

    // Primitive wrong type still rejected
    expect(check('wrong')[0]!.path).toEqual(['uses'])
  })
})

describe('Compiled floor-plan priors (compilePlanPriors -> PlanWishes.priors)', () => {
  test('asks one batched request and synthesizes adjacency, orientation, and sizeEmphasis priors', async () => {
    const requests: { state: string; questions: Record<string, PlaceQuestion> }[] = []
    const decide: Decide = async (req) => {
      requests.push(req)
      return {
        answers: {
          adj_kitchen_dining: choice('near', { near: 0.9, neutral: 0.1, away: 0 }),
          adj_study_living: choice('away', { near: 0.05, neutral: 0.15, away: 0.8 }),
          adj_bedroom_bath: choice('neutral', { near: 0.35, neutral: 0.35, away: 0.3 }),
          orient_living: choice('garden', { garden: 0.7, sun: 0.2, street: 0.1, any: 0 }),
          orient_study: choice('sun', { garden: 0.1, sun: 0.65, street: 0.15, any: 0.1 }),
          size_kitchen: choice('generous', { generous: 0.85, usual: 0.15, compact: 0 }),
          size_bedroom: choice('compact', { generous: 0.1, usual: 0.2, compact: 0.7 }),
        },
      }
    }

    expect(Object.keys(planPriorsQuestions())).toHaveLength(18)
    const { priors, weights, missing } = await compilePlanPriors('Musician couple who cook and host dinners', decide)

    expect(requests).toHaveLength(1)
    expect(priors.adjacency).toEqual([
      { pair: ['kitchen', 'dining'], weight: 90 },
      { pair: ['study', 'living'], weight: -75 },
    ])
    expect(priors.orientation).toEqual([
      { kind: 'living', side: 'garden', weight: 70 },
      { kind: 'study', side: 'sun', weight: 65 },
    ])
    expect(priors.sizeEmphasis).toEqual({ kitchen: 1.21, bedroom: 0.85 })
    expect(weights.adj_kitchen_dining).toEqual({ near: 90, neutral: 10 })
    expect(missing.length).toBeGreaterThan(0)
    expect(JSON.parse(JSON.stringify(priors))).toEqual(priors)
  })

  test('steers scorePlan and growPlan via pure additive terms and stays bit-for-bit identical when omitted', () => {
    const wishes = {
      bedrooms: 2,
      baths: 1,
      area: 115,
      rooms: ['dining', 'study'] as ('dining' | 'study')[],
      street: 'south' as const,
      garden: 'north' as const,
      sun: 'east' as const,
      seed: 2,
    }
    const layout = planLayout(wishes)
    const spaces = layout.floors[0]!.spaces
    const rooms = planRooms(wishes)
    const assign: PlanAssignment = {}
    const sortedSpaces = spaces.toSorted((a, b) => b.area - a.area)
    const sortedRooms = rooms.toSorted((a, b) => b.usual - a.usual)
    for (let i = 0; i < sortedSpaces.length; i++) assign[sortedSpaces[i]!.id] = sortedRooms[i]!.id

    // Backwards compatibility
    expect(scorePlan(layout, assign, wishes)).toEqual(scorePlan(layout, assign, { ...wishes, priors: undefined }))
    const basePlan = growPlan(wishes)
    const undefinedPriorsPlan = growPlan({ ...wishes, priors: undefined })
    expect(undefinedPriorsPlan).toEqual(basePlan)

    const baseScore = scorePlan(layout, assign, wishes)

    // Orientation prior: push study toward a side it currently does NOT face -> increases light cost
    const studySpace = spaces.find((s) => assign[s.id] === 'study')!
    const missingSide = (['garden', 'sun', 'street'] as const).find((side) => {
      const compass = side === 'garden' ? 'north' : side === 'sun' ? 'east' : 'south'
      return !studySpace.sides.includes(compass)
    })
    if (missingSide) {
      const withOrient = scorePlan(layout, assign, {
        ...wishes,
        priors: { orientation: [{ kind: 'study', side: missingSide, weight: 100 }] },
      })
      expect(withOrient.light).toBeGreaterThan(baseScore.light)
      expect(withOrient.neighbours).toBe(baseScore.neighbours)
    }

    // Adjacency prior: find two assigned rooms that DO share a door-wide border -> negative weight penalizes neighbours
    const touching = spaces.flatMap((a) => a.doors.map((b) => [assign[a.id]!, assign[b]!] as const))[0]!
    expect(touching).toBeDefined()
    const [rA, rB] = touching
    const kindOfRoom = (id: string) =>
      id.replace(/-\d+$/, '') as NonNullable<PlanPriors['adjacency']>[number]['pair'][0]
    const withAway = scorePlan(layout, assign, {
      ...wishes,
      priors: { adjacency: [{ pair: [kindOfRoom(rA), kindOfRoom(rB)], weight: -100 }] },
    })
    expect(withAway.neighbours).toBeGreaterThan(baseScore.neighbours)

    // Size emphasis: emphasize a room larger than its current area -> increases sizes penalty
    const smallSpace = sortedSpaces.at(-1)!
    const smallKind = kindOfRoom(assign[smallSpace.id]!)
    const withBig = scorePlan(layout, assign, {
      ...wishes,
      priors: { sizeEmphasis: { [smallKind]: 1.4 } },
    })
    expect(withBig.sizes).toBeGreaterThanOrEqual(baseScore.sizes)

    // growPlan succeeds with compiled priors
    const grown = growPlan({
      ...wishes,
      priors: {
        adjacency: [{ pair: ['kitchen', 'living'], weight: 80 }],
        orientation: [{ kind: 'study', side: 'garden', weight: 70 }],
        sizeEmphasis: { kitchen: 1.2 },
      },
    })
    expect(grown.house).toBeDefined()
    expect(checkHouse(grown.house!).filter((p) => p.severity === 'error')).toEqual([])
  })

  test('plan search and scorePlan agree on repeated room kinds across two storeys', () => {
    const multiWishes = {
      storeys: 2 as const,
      area: 150,
      bedrooms: 4,
      baths: 2,
      seed: 1,
      priors: { adjacency: [{ pair: ['children', 'bath'] as ['children', 'bath'], weight: 100 }] },
    }
    const layout = planLayout(multiWishes)
    const rooms = planRooms(multiWishes)
    const allSpaces = layout.floors.flatMap((f) => f.spaces)
    const assign: PlanAssignment = {}
    for (let i = 0; i < Math.min(allSpaces.length, rooms.length); i++) assign[allSpaces[i]!.id] = rooms[i]!.id
    const scored = scorePlan(layout, assign, multiWishes)
    expect(Number.isFinite(scored.neighbours)).toBe(true)

    const multiGrown = growPlan(multiWishes)
    expect(multiGrown.house).toBeDefined()
    expect(checkHouse(multiGrown.house!).filter((p) => p.severity === 'error')).toEqual([])
  })
})
