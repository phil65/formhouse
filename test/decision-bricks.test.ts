import { describe, expect, test } from 'bun:test'
import type { AcpClient } from 'acp-web'
import { checkHouse, fillProps, growPlan } from '../src/index'
import type { House } from '../src/house/schema'
import { shellHouse } from '../src/house/shell'
import {
  boxMetrics,
  type BoxQuestion,
  checkScenery,
  type ChoiceQuestion,
  classify,
  compilePlanPriors,
  compileUsePriors,
  type Decide,
  type DecisionQuestion,
  diagnoseWithDecide,
  type EstimateQuestion,
  estimate,
  extract,
  extractMany,
  type ExtractNumberQuestion,
  forecast,
  growScenery,
  isUsePriors,
  locate,
  type MultiChoiceQuestion,
  multiClassify,
  type MultiExtractNumberQuestion,
  type PlaceAnswer,
  type PlaceQuestion,
  type PlanAssignment,
  planLayout,
  type PlanPriors,
  planPriorsQuestions,
  planRooms,
  PLOT_CONTEXTS,
  plotContext,
  type PredicateQuestion,
  rate,
  repairLoop,
  repairRoom,
  repairScenery,
  type Scenery,
  scorePlan,
  type ScoreQuestion,
  type StylePlot,
  usePriorsQuestions,
  usesAt,
  type ValueQuestion,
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

describe('Pattern 2: Compiled Spatial-Use Priors (compileUsePriors)', () => {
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
        busy_square: { noul: 1 },
        use_square: choice('cafe', { cafe: 1 }),
        busy_lane: { noul: 1 },
        use_lane: choice('workshop', { workshop: 1 }),
        busy_edge: { noul: 0 },
        use_edge: choice('hardware', { hardware: 1 }),
      },
    }))

    const squareUses = Array.from(
      { length: 20 },
      (_, i) => usesAt('mixed', { ...squarePlot, id: `square-${i + 1}`, number: i + 1 }, 1, priors)[0],
    )
    const laneUses = Array.from(
      { length: 20 },
      (_, i) => usesAt('mixed', { ...lanePlot, id: `lane-l${i + 1}`, number: i + 1 }, 1, priors)[0],
    )
    const edgeUses = Array.from({ length: 20 }, (_, i) =>
      usesAt('mixed', { ...edgePlot, id: `edge-l${i + 1}`, number: i + 1 }, 1, priors),
    )

    expect(squareUses.every((u) => u === 'cafe')).toBe(true)
    expect(laneUses.every((u) => u === 'workshop')).toBe(true)
    expect(edgeUses.flat()).toEqual([])
  })

  test('handles refusals, missing answers, AbortSignal, and keeps omitted priors bit-for-bit backwards compatible', async () => {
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

    // Backwards compatibility: omitting priors gives exact same results as before
    const plots = Array.from({ length: 40 }, (_, i) =>
      makePlot({ id: `way-l${i + 1}`, number: i + 1, central: (i % 10) / 10 }),
    )
    for (const p of plots) {
      expect(usesAt('mixed', p, 7, undefined)).toEqual(usesAt('mixed', p, 7))
      expect(usesAt({ cafe: 3, bakery: 1 }, p, 7, undefined)).toEqual(usesAt({ cafe: 3, bakery: 1 }, p, 7))
    }

    // Integration with growScenery({ usePriors })
    const city: Scenery = {
      style: 'brownstone',
      seed: 3,
      city: { avenues: 2, streets: 3, outskirts: 0, houses: 6 },
      trees: 0,
      outside: 'none',
    }
    const base = await growScenery({ ...city, uses: 'mixed' })
    const baseUndefined = await growScenery({ ...city, uses: 'mixed' }, { usePriors: undefined })
    expect(baseUndefined.grown).toEqual(base.grown)

    const onlyGallery = await growScenery(city, {
      usePriors: {
        contexts: {
          square: { busy: 1, uses: { gallery: 100 } },
          corner: { busy: 1, uses: { gallery: 100 } },
          main: { busy: 1, uses: { gallery: 100 } },
          lane: { busy: 1, uses: { gallery: 100 } },
          edge: { busy: 1, uses: { gallery: 100 } },
        },
      },
    })
    const grownUses = onlyGallery.grown!.houses.flatMap(({ house }) =>
      house.floors[0]!.rooms.flatMap(({ use }) => use ?? []),
    )
    expect(grownUses.length).toBeGreaterThan(0)
    expect(grownUses.every((u) => u === 'gallery')).toBe(true)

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
})

describe('Pattern 2: Compiled Floor-Plan Priors (compilePlanPriors)', () => {
  test('asks one batched request and synthesizes adjacency, orientation, and sizeEmphasis priors', async () => {
    const requests: { state: string; questions: Record<string, PlaceQuestion> }[] = []
    const decide: Decide = async (req) => {
      requests.push(req)
      return {
        answers: {
          adj_kitchen_dining: choice('near', { near: 0.9, neutral: 0.08, away: 0.02 }),
          adj_kitchen_living: choice('near', { near: 0.75, neutral: 0.2, away: 0.05 }),
          adj_study_living: choice('away', { away: 0.85, neutral: 0.1, near: 0.05 }),
          adj_study_bedroom: choice('neutral', { neutral: 0.8, near: 0.1, away: 0.1 }),
          orient_living: choice('garden', { garden: 0.7, sun: 0.2, street: 0.05, any: 0.05 }),
          orient_study: choice('sun', { sun: 0.65, garden: 0.2, street: 0.1, any: 0.05 }),
          size_kitchen: choice('generous', { generous: 0.85, usual: 0.1, compact: 0.05 }),
          size_bedroom: choice('compact', { compact: 0.75, usual: 0.2, generous: 0.05 }),
        },
      }
    }

    expect(Object.keys(planPriorsQuestions())).toHaveLength(18)
    const { priors, weights, missing } = await compilePlanPriors('musician couple who cook and host dinners', decide)

    expect(requests).toHaveLength(1)
    expect(priors.adjacency).toEqual([
      { pair: ['kitchen', 'living'], weight: 70 },
      { pair: ['kitchen', 'dining'], weight: 90 },
      { pair: ['study', 'living'], weight: -80 },
    ])
    expect(priors.orientation).toEqual([
      { kind: 'living', side: 'garden', weight: 70 },
      { kind: 'study', side: 'sun', weight: 65 },
    ])
    expect(priors.sizeEmphasis).toEqual({ kitchen: 1.2, bedroom: 0.83 })
    expect(weights.adj_kitchen_dining).toEqual({ near: 90, neutral: 8 })
    expect(missing.length).toBeGreaterThan(0) // unanswered questions are reported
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

    // Invalid priors fail validation clearly
    expect(() =>
      planLayout({ ...wishes, priors: { adjacency: [{ pair: ['kitchen', 'living'], weight: 999 }] } }),
    ).toThrow('priors')
  })
})

describe('Pattern 4: Generic repairLoop', () => {
  type ToyState = { score: number; valid: boolean; tag: string }
  type ToyIssue = 'too_low' | 'wrong_tag'

  test('stops immediately on "none" without running mutations', async () => {
    let mutated = 0
    const res = await repairLoop<ToyState, ToyIssue>({
      initial: { score: 10, valid: true, tag: 'ok' },
      diagnose: async () => ({ issue: 'none', probability: 0.95, defectScore: 0.05, probabilities: { none: 0.95 } }),
      mutate: () => {
        mutated++
        return { label: 'should not run', state: { score: 11, valid: true, tag: 'ok' } }
      },
      check: () => true,
    })
    expect(res.improved).toBe(false)
    expect(res.steps).toBe(0)
    expect(res.trace).toEqual([])
    expect(res.initialDiagnosis?.issue).toBe('none')
    expect(mutated).toBe(0)
  })

  test('rejects hard-check failures and non-improving edits, accepts improving ones, and avoids redundant diagnoses', async () => {
    let diagnoseCalls = 0
    const diagnose = async (s: ToyState) => {
      diagnoseCalls++
      if (s.score < 5) {
        const p = Math.max(0, (5 - s.score) / 5)
        return {
          issue: 'too_low' as const,
          probability: p,
          defectScore: p,
          probabilities: { too_low: p, none: 1 - p },
        }
      }
      if (s.tag !== 'fixed') {
        return {
          issue: 'wrong_tag' as const,
          probability: 0.6,
          defectScore: 0.6,
          probabilities: { wrong_tag: 0.6, none: 0.4 },
        }
      }
      return { issue: 'none' as const, probability: 0.95, defectScore: 0.05, probabilities: { none: 0.95 } }
    }

    const res = await repairLoop<ToyState, ToyIssue>({
      initial: { score: 2, valid: true, tag: 'raw' },
      diagnose,
      mutate: (s, issue, attempt) => {
        if (issue === 'too_low') {
          if (attempt === 0) return { label: 'invalid jump', state: { ...s, score: 5, valid: false } }
          if (attempt === 1) return { label: 'no-op', state: { ...s, score: 2 } }
          if (attempt === 2) return { label: 'valid +3', state: { ...s, score: 5 } }
        }
        if (issue === 'wrong_tag' && attempt === 0) {
          return { label: 'fix tag', state: { ...s, tag: 'fixed' } }
        }
        return undefined
      },
      check: (s) => (s.valid ? { ok: true } : { ok: false, reason: 'invalid flag' }),
      maxSteps: 4,
      maxAttempts: 3,
    })

    expect(res.improved).toBe(true)
    expect(res.state).toEqual({ score: 5, valid: true, tag: 'fixed' })
    expect(res.steps).toBe(2)
    expect(res.finalDiagnosis?.issue).toBe('none')
    // Calls: initial(1) + step1-attempt1-noop(2) + step1-attempt2-valid(3) + step2-attempt0-fix(4).
    // Note: attempt0 failed hard check (no diagnose call), and step 2 reused step 1's `after`!
    expect(diagnoseCalls).toBe(4)
    expect(res.trace[0]!.attempts.map((a) => [a.label, a.checkOk, a.accepted])).toEqual([
      ['invalid jump', false, false],
      ['no-op', true, false],
      ['valid +3', true, true],
    ])
    expect(res.trace[0]!.attempts[0]!.reason).toBe('invalid flag')
    expect(res.trace[1]!.accepted?.label).toBe('fix tag')
  })

  test('honors maxSteps, missing diagnoses, and AbortSignal', async () => {
    const capped = await repairLoop<number, 'low'>({
      initial: 0,
      diagnose: async (n) => ({
        issue: 'low',
        probability: Math.max(0.1, 1 - n * 0.1),
        defectScore: Math.max(0.1, 1 - n * 0.1),
        probabilities: { low: Math.max(0.1, 1 - n * 0.1), none: Math.min(0.9, n * 0.1) },
      }),
      mutate: (n) => ({ label: '+1', state: n + 1 }),
      check: () => true,
      maxSteps: 2,
    })
    expect([capped.state, capped.steps, capped.improved]).toEqual([2, 2, true])

    // Refusal / missing diagnosis stops cleanly
    const refused = await diagnoseWithDecide({
      state: 'anything',
      instructions: 'Pick defect',
      criteria: { bad: 'bad', none: 'ok' },
      decide: async () => ({ answers: { defect: { type: 'refusal' } } }),
    })
    expect(refused.missing).toBe(true)

    const ctrl = new AbortController()
    ctrl.abort(new Error('stop now'))
    await expect(
      repairLoop({
        initial: 0,
        diagnose: async () => ({ issue: 'none', probability: 1, defectScore: 0, probabilities: { none: 1 } }),
        mutate: () => undefined,
        check: () => true,
        signal: ctrl.signal,
      }),
    ).rejects.toThrow('stop now')
  })
})

describe('Pattern 4: Concrete room & scenery repair adapters', () => {
  function bareLivingHouse(): House {
    const house = shellHouse('Studio', { size: [5, 4.5] })
    const floor = house.floors[0]!
    const room = floor.rooms[0]!
    room.id = 'living'
    room.name = 'Living room'
    house.objects.push(
      { id: 'sofa', type: 'sofa', floor: floor.id, position: [2.5, 3.8], rotation: 0 },
      { id: 'chair-1', type: 'armchair', floor: floor.id, position: [1.0, 2.2], rotation: 180 },
      { id: 'plant-1', type: 'plant', floor: floor.id, position: [4.2, 3.8], rotation: 0 },
    )
    return house
  }

  test('repairRoom fixes bare_walls and too_cramped on a manual room without mutating input, and forwards render image', async () => {
    const original = bareLivingHouse()
    const snapshot = structuredClone(original)
    const receivedAssets: unknown[] = []
    const renderedIds: string[] = []

    const decide: Decide = async (req) => {
      receivedAssets.push(req.assets)
      const hasPicture = req.state.includes('picture')
      const hasPlant = req.state.includes('plant-1')
      if (!hasPicture) {
        return {
          answers: {
            defect: choice('bare_walls', { bare_walls: 0.8, too_cramped: 0.1, none: 0.1 }),
          },
        }
      }
      if (hasPlant) {
        return {
          answers: {
            defect: choice('too_cramped', { too_cramped: 0.65, bare_walls: 0.05, none: 0.3 }),
          },
        }
      }
      return {
        answers: {
          defect: choice('none', { none: 0.9, bare_walls: 0.05, too_cramped: 0.05 }),
        },
      }
    }

    const res = await repairRoom(original, 'living', decide, {
      maxSteps: 3,
      render: async (_filled, roomId) => {
        renderedIds.push(roomId)
        return 'data:image/png;base64,iVBORw0KGgo='
      },
    })

    expect(original).toEqual(snapshot) // input never mutated
    expect(res.improved).toBe(true)
    expect(res.steps).toBe(2)
    expect(res.finalDiagnosis?.issue).toBe('none')
    expect(res.state.objects.some((o) => o.type === 'picture')).toBe(true)
    expect(res.state.objects.some((o) => o.id === 'plant-1')).toBe(false)
    expect(res.state.objects.some((o) => o.id === 'sofa')).toBe(true) // anchor preserved
    expect(checkHouse(res.state).filter((p) => p.severity === 'error')).toEqual([])
    expect(renderedIds.every((id) => id === 'living')).toBe(true)
    expect(receivedAssets[0]).toEqual({ view: { type: 'image', format: 'png', data_base64: 'iVBORw0KGgo=' } })

    await expect(repairRoom(original, 'no-such-room', decide)).rejects.toThrow('no room "no-such-room"')
  })

  test('repairRoom repairs a procedural room (room.from) by tuning mood/seed options', async () => {
    const { house } = growPlan({ bedrooms: 1, seed: 1 })
    const original = structuredClone(house!)
    const room = original.floors[0]!.rooms.find((r) => r.id === 'living')!
    room.from = 'living'
    room.seed = 1
    room.look = { values: { full: 0.3 } }
    const snapshot = structuredClone(original)

    // First fill confirms baseline works
    const filledInit = await fillProps(original, {}, { timeout: 30_000 })
    expect(filledInit.problems.filter((p) => p.severity === 'error')).toEqual([])

    let calls = 0
    const decide: Decide = async () => {
      calls++
      if (calls === 1) {
        return { answers: { defect: choice('empty_center', { empty_center: 0.85, none: 0.15 }) } }
      }
      return { answers: { defect: choice('none', { none: 0.9, empty_center: 0.1 }) } }
    }

    const res = await repairRoom(original, 'living', decide, {
      maxSteps: 2,
      propsOptions: { timeout: 30_000 },
    })

    expect(original).toEqual(snapshot)
    expect(res.improved).toBe(true)
    expect(res.steps).toBe(1)
    const repairedRoom = res.state.floors[0]!.rooms.find((r) => r.id === 'living')!
    expect((repairedRoom.look as { values?: Record<string, unknown> })?.values?.full).toBe(0.6)
  }, 30_000)

  test('repairScenery fixes bare_square and monotonous_street locally without mutating input or changing town seed', async () => {
    const original: Scenery = {
      style: 'fachwerk',
      seed: 2,
      village: { houses: 12 },
      trees: 20,
      outside: { square: 'none', stalls: 0, lamps: false },
    }
    const snapshot = structuredClone(original)
    const seenAssets: unknown[] = []

    const decide: Decide = async (req) => {
      seenAssets.push(req.assets)
      const hasFountain = req.state.includes('fountain')
      const hasStreetVariation = req.state.includes('Layout measures:') && seenAssets.length >= 3
      if (!hasFountain) {
        return {
          answers: {
            defect: choice('bare_square', { bare_square: 0.8, monotonous_street: 0.1, none: 0.1 }),
          },
        }
      }
      if (!hasStreetVariation) {
        return {
          answers: {
            defect: choice('monotonous_street', { monotonous_street: 0.6, bare_square: 0.05, none: 0.35 }),
          },
        }
      }
      return {
        answers: {
          defect: choice('none', { none: 0.92, bare_square: 0.04, monotonous_street: 0.04 }),
        },
      }
    }

    const res = await repairScenery(original, decide, {
      maxSteps: 3,
      render: async () => 'AQIDBA==',
    })

    expect(original).toEqual(snapshot) // input never mutated
    expect(res.improved).toBe(true)
    expect(res.steps).toBe(2)
    expect(res.state.seed).toBe(2) // town seed preserved — local edits only!
    expect(res.state.outside).toMatchObject({ square: 'fountain', stalls: 2, lamps: true })
    expect(Object.keys(res.state.changes ?? {}).length).toBeGreaterThan(0)
    expect(checkScenery(res.state).filter((p) => p.severity === 'error')).toEqual([])
    expect(seenAssets[0]).toEqual({ view: { type: 'image', format: 'png', data_base64: 'AQIDBA==' } })
  }, 30_000)

  test('repairRoom handles empty_center and poor_focal_point on manual rooms', async () => {
    const house = bareLivingHouse()
    let step = 0
    const decide: Decide = async (req) => {
      step++
      if (step === 1) {
        return {
          answers: { defect: choice('empty_center', { empty_center: 0.75, poor_focal_point: 0.15, none: 0.1 }) },
        }
      }
      if (req.state.includes('coffeetable') && step === 2) {
        return {
          answers: { defect: choice('poor_focal_point', { poor_focal_point: 0.6, empty_center: 0.05, none: 0.35 }) },
        }
      }
      return { answers: { defect: choice('none', { none: 0.9, empty_center: 0.05, poor_focal_point: 0.05 }) } }
    }

    const res = await repairRoom(house, 'living', decide, { maxSteps: 3 })
    expect(res.improved).toBe(true)
    expect(res.steps).toBe(2)
    expect(res.state.objects.some((o) => o.type === 'coffeetable')).toBe(true)
    // chair-1 originally faced 180 (north, away from sofa at [2.5, 3.8]?) — check it was rotated toward sofa
    const chair = res.state.objects.find((o) => o.id === 'chair-1')!
    expect(chair.rotation).not.toBe(180)
    expect(checkHouse(res.state).filter((p) => p.severity === 'error')).toEqual([])
  })

  test('repairScenery handles weak_landmark, too_sparse, too_dense, and refusals gracefully', async () => {
    const village: Scenery = {
      style: 'fachwerk',
      seed: 1,
      village: { houses: 16 },
      trees: 20,
    }

    // weak_landmark -> sets landmark
    let calls = 0
    const withLandmark = await repairScenery(
      village,
      async () => {
        calls++
        return calls === 1
          ? { answers: { defect: choice('weak_landmark', { weak_landmark: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.95, weak_landmark: 0.05 }) } }
      },
      { maxSteps: 2 },
    )
    expect(withLandmark.improved).toBe(true)
    expect(withLandmark.state.landmark).toBe('chapel')
    expect(checkScenery(withLandmark.state).filter((p) => p.severity === 'error')).toEqual([])

    // too_sparse -> increases trees
    calls = 0
    const denser = await repairScenery(
      village,
      async () => {
        calls++
        return calls === 1
          ? { answers: { defect: choice('too_sparse', { too_sparse: 0.7, none: 0.3 }) } }
          : { answers: { defect: choice('none', { none: 0.9, too_sparse: 0.1 }) } }
      },
      { maxSteps: 2 },
    )
    expect(denser.improved).toBe(true)
    expect((denser.state.trees as { count?: number }).count).toBe(45)

    // too_dense -> reduces houses cleanly
    calls = 0
    const sparser = await repairScenery(
      village,
      async () => {
        calls++
        return calls === 1
          ? { answers: { defect: choice('too_dense', { too_dense: 0.75, none: 0.25 }) } }
          : { answers: { defect: choice('none', { none: 0.9, too_dense: 0.1 }) } }
      },
      { maxSteps: 2 },
    )
    expect(sparser.improved).toBe(true)
    expect(sparser.state.village!.houses).toBe(11)
    expect(checkScenery(sparser.state).filter((p) => p.severity === 'error')).toEqual([])

    // refusal -> stops immediately without changing scenery
    const refused = await repairScenery(village, async () => ({ answers: { defect: { type: 'refusal' } } }))
    expect(refused.improved).toBe(false)
    expect(refused.steps).toBe(0)
    expect(refused.initialDiagnosis?.missing).toBe(true)
    expect(refused.state).toEqual(village)
  }, 30_000)

  test('review regressions: strict defaultAccept, room options precedence, host styleOf, and non-clobbering changes', async () => {
    // 1. defaultAccept rejects a candidate where after.issue === 'none' but diagnosed defect prob rose
    const strict = await repairLoop<number, 'cramped'>({
      initial: 0,
      diagnose: async (n) =>
        n === 0
          ? { issue: 'cramped', probability: 0.3, defectScore: 0.71, probabilities: { cramped: 0.3, none: 0.29 } }
          : { issue: 'none', probability: 0.32, defectScore: 0.68, probabilities: { cramped: 0.31, none: 0.32 } },
      mutate: (n, _issue, attempt) => (attempt === 0 ? { label: 'bad flip', state: n + 1 } : undefined),
      check: () => true,
    })
    expect(strict.improved).toBe(false)
    expect(strict.state).toBe(0)

    // 2. repairRoom updates room.options.full when pinned there (not shadowed by room.look), snapped to 0.1
    const { house } = growPlan({ bedrooms: 1, seed: 1 })
    const pinned = structuredClone(house!)
    const living = pinned.floors[0]!.rooms.find((r) => r.id === 'living')!
    living.from = 'living'
    living.seed = 1
    living.options = { full: 0.9 }
    let rCalls = 0
    const uncramped = await repairRoom(
      pinned,
      'living',
      async () =>
        ++rCalls === 1
          ? { answers: { defect: choice('too_cramped', { too_cramped: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.9, too_cramped: 0.1 }) } },
      { maxSteps: 1, propsOptions: { timeout: 30_000 } },
    )
    expect(uncramped.improved).toBe(true)
    const afterLiving = uncramped.state.floors[0]!.rooms.find((r) => r.id === 'living')!
    expect(afterLiving.options?.full).toBe(0.6)

    // 3. repairScenery supports host-supplied styleOf and preserves desert tree count baseline
    const customStyle = await import('../src/scenery/index').then(({ styleText }) => styleText('chalet'))
    let sCalls = 0
    const desert: Scenery = {
      style: 'custom-cabins.style.ts',
      seed: 1,
      ground: { kind: 'desert' },
      village: { houses: 8 },
      outside: { square: 'none', stalls: 0, lamps: false },
    }
    const customRes = await repairScenery(
      desert,
      async () =>
        ++sCalls === 1
          ? { answers: { defect: choice('bare_square', { bare_square: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.95, bare_square: 0.05 }) } },
      {
        maxSteps: 1,
        growOptions: { styleOf: (name) => (name === 'custom-cabins.style.ts' ? customStyle : undefined) },
      },
    )
    expect(customRes.improved).toBe(true)
    expect(customRes.state.outside).toMatchObject({ square: 'fountain' })
  }, 30_000)

  test('Codex review regressions (findings 1-10)', async () => {
    // Finding 1: malformed probability distributions are rejected as missing, while choice-only still works
    for (const bad of [
      { probabilities: { too_cramped: -1, none: 0 } },
      { probabilities: { none: 0 } },
      { probabilities: { too_cramped: 0.2 } },
      { probabilities: { too_cramped: 0.8, none: 0.8 } },
    ]) {
      const d = await diagnoseWithDecide({
        state: 'room',
        instructions: 'Defect?',
        criteria: { too_cramped: 'cramped', none: 'ok' },
        decide: async () => ({ answers: { defect: bad } }),
      })
      expect(d.missing).toBe(true)
    }
    const choiceOnly = await diagnoseWithDecide({
      state: 'room',
      instructions: 'Defect?',
      criteria: { too_cramped: 'cramped', none: 'ok' },
      decide: async () => ({ answers: { defect: { type: 'choice', choice: 'none' } } }),
    })
    expect(choiceOnly.missing).toBeUndefined()
    expect(choiceOnly.issue).toBe('none')

    // Finding 4: isUsePriors rejects malformed contexts / null uses / bad weights
    expect(isUsePriors({ contexts: { main: { busy: 1, uses: null } } })).toBe(false)
    expect(isUsePriors({ contexts: { main: { busy: 1.5, uses: {} } } })).toBe(false)
    expect(isUsePriors({ contexts: { bogus: { uses: { cafe: 10 } } } })).toBe(false)
    expect(isUsePriors({ contexts: {}, fallback: { cafe: -5 } })).toBe(false)
    expect(isUsePriors({ contexts: { main: { busy: 0.8, uses: { cafe: 50 } } }, fallback: { bakery: 10 } })).toBe(true)

    // Finding 7: defaultAccept requires strict decrease even with minDrop: 0, and accepts exact 0.70 -> 0.68 at minDrop: 0.02
    const noOp = await repairLoop<number, 'bad'>({
      initial: 0,
      minDrop: 0,
      diagnose: async () => ({
        issue: 'bad',
        probability: 0.7,
        defectScore: 0.7,
        probabilities: { bad: 0.7, none: 0.3 },
      }),
      mutate: (n, _issue, attempt) => (attempt === 0 ? { label: 'noop', state: n + 1 } : undefined),
      check: () => true,
    })
    expect(noOp.improved).toBe(false)

    const exactBoundary = await repairLoop<number, 'bad'>({
      initial: 0,
      minDrop: 0.02,
      maxSteps: 1,
      diagnose: async (n) =>
        n === 0
          ? { issue: 'bad', probability: 0.7, defectScore: 0.7, probabilities: { bad: 0.7, none: 0.3 } }
          : { issue: 'bad', probability: 0.68, defectScore: 0.68, probabilities: { bad: 0.68, none: 0.32 } },
      mutate: (n, _issue, attempt) => (attempt === 0 ? { label: 'exact 0.02', state: n + 1 } : undefined),
      check: () => true,
    })
    expect(exactBoundary.improved).toBe(true)
    expect(exactBoundary.state).toBe(1)

    // Finding 3: aliased room.options across two rooms is not mutated on the sibling room
    const { house: twoBed } = growPlan({ bedrooms: 2, seed: 1 })
    const aliased = structuredClone(twoBed!)
    const sharedOpts = { full: 0.9 }
    const bedA = aliased.floors[0]!.rooms.find((r) => r.id === 'bedroom')!
    const bedB = aliased.floors[0]!.rooms.find((r) => r.id === 'children')!
    bedA.from = 'bedroom'
    bedB.from = 'children'
    bedA.options = sharedOpts
    bedB.options = sharedOpts
    let aCalls = 0
    const unaliased = await repairRoom(
      aliased,
      'bedroom',
      async () =>
        ++aCalls === 1
          ? { answers: { defect: choice('too_cramped', { too_cramped: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.9, too_cramped: 0.1 }) } },
      { maxSteps: 1, propsOptions: { timeout: 30_000 } },
    )
    expect(unaliased.improved).toBe(true)
    expect(unaliased.state.floors[0]!.rooms.find((r) => r.id === 'bedroom')!.options?.full).toBe(0.6)
    expect(unaliased.state.floors[0]!.rooms.find((r) => r.id === 'children')!.options?.full).toBe(0.9)

    // Finding 8 & 10: file-backed look with full=0.1 does not raise fullness to 0.3, and skips unavailable steps to reach reseed
    const { house: oneBed } = growPlan({ bedrooms: 1, seed: 1 })
    const fileLookHouse = structuredClone(oneBed!)
    const bed = fileLookHouse.floors[0]!.rooms.find((r) => r.id === 'bedroom')!
    bed.from = 'bedroom'
    bed.seed = 1
    bed.look = 'minimal.look.json'
    let fCalls = 0
    const fileRes = await repairRoom(
      fileLookHouse,
      'bedroom',
      async () => {
        fCalls++
        // Accept only on re-seed (reject prune if any)
        return fCalls === 1
          ? { answers: { defect: choice('too_cramped', { too_cramped: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.9, too_cramped: 0.1 }) } }
      },
      {
        maxSteps: 1,
        files: { 'minimal.look.json': JSON.stringify({ values: { full: 0.1 } }) },
        propsOptions: { timeout: 30_000 },
      },
    )
    expect(fileRes.improved).toBe(true)
    const repairedBed = fileRes.state.floors[0]!.rooms.find((r) => r.id === 'bedroom')!
    // Must never have increased fullness from 0.1 to 0.3!
    expect(repairedBed.options?.full ?? 0.1).toBeLessThanOrEqual(0.2)

    // Finding 2 & 5: street repairs preserve pinned user plot fields, and runtime `only: 'layout'` is overridden
    const city: Scenery = {
      style: 'brownstone',
      seed: 3,
      city: { avenues: 2, streets: 3, outskirts: 0, houses: 8 },
      trees: 0,
      outside: 'none',
      changes: { 'block-1-1-s1': { seed: 42, use: 'home' } },
    }
    let mCalls = 0
    const repairedCity = await repairScenery(
      city,
      async () =>
        ++mCalls === 1
          ? { answers: { defect: choice('monotonous_street', { monotonous_street: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.9, monotonous_street: 0.1 }) } },
      {
        maxSteps: 1,
        growOptions: { only: 'layout' } as never,
      },
    )
    expect(repairedCity.improved).toBe(true)
    expect(repairedCity.state.changes?.['block-1-1-s1']).toEqual({ seed: 42, use: 'home' })

    // Finding 6: density edit that crowds out an existing landmark is rejected by the landmark warning gate
    const alpineWithChapel: Scenery = {
      style: 'chalet',
      seed: 1,
      village: { houses: 40 },
      water: 'river',
      landmark: 'chapel',
    }
    let lCalls = 0
    const crowdCheck = await repairScenery(
      alpineWithChapel,
      async () => {
        lCalls++
        // Reject attempt 0 (trees) so loop reaches attempt 1 (+6 houses -> 46 houses, which loses the chapel site!)
        if (lCalls <= 2) return { answers: { defect: choice('too_sparse', { too_sparse: 0.8, none: 0.2 }) } }
        return { answers: { defect: choice('none', { none: 0.9, too_sparse: 0.1 }) } }
      },
      { maxSteps: 1, maxAttempts: 3 },
    )
    // Attempt 1 (+6 houses) must have been rejected by check (landmark warning or room error), never accepted without chapel
    const addHousesAttempt = crowdCheck.trace[0]?.attempts.find((a) => a.label.includes('add houses'))
    expect(addHousesAttempt?.checkOk).toBe(false)
    expect(crowdCheck.state.village!.houses).toBe(40)

    // Finding 9: multi-storey plan with repeated room kinds evaluates priors.adjacency consistently
    const multiWishes = {
      storeys: 2,
      area: 150,
      bedrooms: 4,
      baths: 2,
      seed: 1,
      priors: { adjacency: [{ pair: ['children', 'bath'] as ['children', 'bath'], weight: 100 }] },
    }
    const multiGrown = growPlan(multiWishes)
    expect(multiGrown.house).toBeDefined()
    expect(checkHouse(multiGrown.house!).filter((p) => p.severity === 'error')).toEqual([])
  }, 60_000)
})

describe('Decision-model primitive bricks (choice, multi_choice, score, box, extract/estimate/forecast)', () => {
  test('acp-web client.decide is structurally assignable to every Decide<Q> specialization', () => {
    // Compile-time parity check against installed acp-web types (never executes network).
    const wrap = (client: AcpClient) => {
      const place: Decide = (req, opts) => client.decide(req, opts)
      const all: Decide<DecisionQuestion> = (req, opts) => client.decide(req, opts)
      const c: Decide<ChoiceQuestion> = (req, opts) => client.decide(req, opts)
      const mc: Decide<MultiChoiceQuestion> = (req, opts) => client.decide(req, opts)
      const sc: Decide<ScoreQuestion> = (req, opts) => client.decide(req, opts)
      const bx: Decide<BoxQuestion> = (req, opts) => client.decide(req, opts)
      const val: Decide<ValueQuestion> = (req, opts) => client.decide(req, opts)
      return { place, all, c, mc, sc, bx, val }
    }
    expect(typeof wrap).toBe('function')
  })

  test('classify validates choice distributions, tie-breaks by choice, and rejects malformed answers', async () => {
    const res = await classify({
      state: 'A stone lighthouse on a cliff',
      image: 'data:image/jpeg;base64,AAAA',
      instructions: 'What kind of building?',
      criteria: { lighthouse: 'lighthouse', cottage: 'cottage' },
      decide: async (req) => {
        expect(req.assets).toEqual({ view: { type: 'image', format: 'jpeg', data_base64: 'AAAA' } })
        return {
          answers: {
            label: {
              type: 'choice',
              choice: 'lighthouse',
              probabilities: { lighthouse: 0.5, cottage: 0.5 },
              confidence: 0.8,
            },
          },
        }
      },
    })
    expect(res).toEqual({
      choice: 'lighthouse',
      probability: 0.5,
      probabilities: { lighthouse: 0.5, cottage: 0.5 },
      confidence: 0.8,
    })

    // Choice-only answer works
    const choiceOnly = await classify({
      state: 'A cottage',
      instructions: 'Kind?',
      criteria: { lighthouse: 'lighthouse', cottage: 'cottage' },
      decide: async () => ({ answers: { label: { type: 'choice', choice: 'cottage' } } }),
    })
    expect(choiceOnly).toEqual({ choice: 'cottage', probability: 1, probabilities: { cottage: 1 } })

    // Malformed mass / negative / wrong type / refusal -> missing: true
    for (const bad of [
      { type: 'refusal' },
      { type: 'score', score: 1 },
      { type: 'choice', choice: 'cottage', probabilities: { cottage: -0.1, lighthouse: 1 } },
      { type: 'choice', choice: 'cottage', probabilities: { cottage: 0.3 } },
      { type: 'choice', choice: 'cottage', probabilities: { castle: 1 } },
      { type: 'choice', choice: 'cottage', probabilities: { cottage: 1 }, confidence: 2 },
    ]) {
      const r = await classify({
        state: 'x',
        instructions: 'Kind?',
        criteria: { lighthouse: 'lighthouse', cottage: 'cottage' },
        decide: async () => ({ answers: { label: bad as PlaceAnswer } }),
      })
      expect(r.missing).toBe(true)
      expect(r.choice).toBeUndefined()
    }

    await expect(
      classify({ state: 'x', instructions: 'Kind?', criteria: {}, decide: async () => ({ answers: {} }) }),
    ).rejects.toThrow('at least one option')
  })

  test('multiClassify handles independent probabilities, empty selections, thresholds, and malformed answers', async () => {
    // Independent probabilities (sum > 1 is completely valid in multi_choice!)
    const multi = await multiClassify({
      state: 'Timber cottage with shutters and flower boxes',
      instructions: 'Which features apply?',
      criteria: { timber: 'timber', shutters: 'shutters', pool: 'pool' },
      threshold: 0.7,
      decide: async () => ({
        answers: {
          labels: {
            type: 'multi_choice',
            choices: ['timber'],
            probabilities: { timber: 0.92, shutters: 0.75, pool: 0.05 },
            confidence: 0.9,
          },
        },
      }),
    })
    expect(multi).toEqual({
      choices: ['timber', 'shutters'],
      probabilities: { timber: 0.92, shutters: 0.75, pool: 0.05 },
      confidence: 0.9,
    })

    // Legitimate empty selection (none apply) is NOT missing
    const noneApply = await multiClassify({
      state: 'Empty lot',
      instructions: 'Which features apply?',
      criteria: { timber: 'timber', shutters: 'shutters' },
      decide: async () => ({
        answers: { labels: { type: 'multi_choice', choices: [], probabilities: { timber: 0.05, shutters: 0.02 } } },
      }),
    })
    expect(noneApply.missing).toBeUndefined()
    expect(noneApply.choices).toEqual([])

    // Deduplicates model choices when no threshold is passed
    const dedup = await multiClassify({
      state: 'Timber',
      instructions: 'Features?',
      criteria: { timber: 'timber', shutters: 'shutters' },
      decide: async () => ({ answers: { labels: { type: 'multi_choice', choices: ['timber', 'timber'] } } }),
    })
    expect(dedup.choices).toEqual(['timber'])

    // Rejects unknown choice, bad probability, refusal, or threshold without probabilities
    for (const bad of [
      { type: 'refusal' },
      { type: 'multi_choice', choices: ['unknown'] },
      { type: 'multi_choice', choices: ['timber'], probabilities: { timber: 1.5 } },
      { type: 'multi_choice', choices: ['timber'] }, // missing probabilities when threshold is set below
    ]) {
      const r = await multiClassify({
        state: 'x',
        instructions: 'Features?',
        criteria: { timber: 'timber', shutters: 'shutters' },
        threshold: 0.5,
        decide: async () => ({ answers: { labels: bad as PlaceAnswer } }),
      })
      expect(r.missing).toBe(true)
    }
  })

  test('rate validates ordinal score bounds, normalized values, level probabilities, and refusals', async () => {
    const levels = ['bare', 'sparse', 'balanced', 'inviting'] as const
    const ok = await rate({
      state: 'Warm living room with rug and lamps',
      instructions: 'How inviting?',
      levels,
      decide: async (req) => {
        expect(req.questions.rating!.type).toBe('score')
        expect(req.questions.rating!.criteria).toEqual(levels)
        return {
          answers: {
            rating: {
              type: 'score',
              score: 2.4,
              probabilities: { '0': 0.02, '1': 0.08, '2': 0.4, '3': 0.5 },
              confidence: 0.85,
            },
          },
        }
      },
    })
    expect(ok).toEqual({
      score: 2.4,
      normalized: 0.8,
      level: 'balanced',
      levels,
      probabilities: { '0': 0.02, '1': 0.08, '2': 0.4, '3': 0.5 },
      confidence: 0.85,
    })

    for (const bad of [
      { type: 'refusal' },
      { type: 'score', score: -0.1 },
      { type: 'score', score: 3.1 },
      { type: 'score', score: Number.NaN },
      { type: 'score', score: 2, probabilities: { '4': 1 } },
      { type: 'score', score: 2, probabilities: { '0': 0.2, '1': 0.2 } },
    ]) {
      const r = await rate({
        state: 'x',
        instructions: 'Rate?',
        levels,
        decide: async () => ({ answers: { rating: bad as PlaceAnswer } }),
      })
      expect(r.missing).toBe(true)
      expect(r.score).toBeUndefined()
    }

    await expect(
      rate({ state: 'x', instructions: 'Rate?', levels: ['only-one'], decide: async () => ({ answers: {} }) }),
    ).rejects.toThrow('at least 2 levels')
  })

  test('locate and boxMetrics validate normalized bounding boxes and compute rect/center/area', async () => {
    const res = await locate({
      image: 'iVBORw0KGgo=',
      instructions: 'The emptiest floor region',
      decide: async (req) => {
        expect(req.questions.region).toEqual({ type: 'box', instructions: 'The emptiest floor region' })
        expect(req.assets?.view).toEqual({ type: 'image', format: 'png', data_base64: 'iVBORw0KGgo=' })
        return {
          answers: {
            region: { type: 'box', box: { top: 0.2, bottom: 0.6, left: 0.25, right: 0.75 }, confidence: 0.88 },
          },
        }
      },
    })
    expect(res).toEqual({
      box: {
        top: 0.2,
        bottom: 0.6,
        left: 0.25,
        right: 0.75,
        rect: [0.25, 0.2, 0.75, 0.6],
        center: [0.5, 0.4],
        width: 0.5,
        height: 0.4,
        area: 0.2,
      },
      boxes: [
        {
          top: 0.2,
          bottom: 0.6,
          left: 0.25,
          right: 0.75,
          rect: [0.25, 0.2, 0.75, 0.6],
          center: [0.5, 0.4],
          width: 0.5,
          height: 0.4,
          area: 0.2,
        },
      ],
      confidence: 0.88,
    })

    // Multiple boxes array also supported
    const multiBox = await locate({
      image: 'iVBORw0KGgo=',
      instructions: 'Bare walls',
      decide: async () => ({
        answers: {
          region: {
            type: 'box',
            boxes: [
              { top: 0, bottom: 0.5, left: 0, right: 0.5 },
              { top: 0.5, bottom: 1, left: 0.5, right: 1 },
            ],
          },
        },
      }),
    })
    expect(multiBox.boxes).toHaveLength(2)
    expect(multiBox.box?.area).toBe(0.25)

    // Out-of-range, inverted, zero-area, or refused boxes are rejected
    expect(boxMetrics({ top: 0.6, bottom: 0.2, left: 0.1, right: 0.5 })).toBeUndefined()
    expect(boxMetrics({ top: 0.2, bottom: 0.2, left: 0.1, right: 0.5 })).toBeUndefined()
    expect(boxMetrics({ top: -0.1, bottom: 0.5, left: 0.1, right: 0.5 })).toBeUndefined()
    expect(boxMetrics({ top: 0.1, bottom: 1.2, left: 0.1, right: 0.5 })).toBeUndefined()
    const refused = await locate({
      image: 'iVBORw0KGgo=',
      instructions: 'Empty floor',
      decide: async () => ({ answers: { region: { type: 'refusal' } } }),
    })
    expect(refused).toEqual({ boxes: [], missing: true })

    await expect(locate({ image: '  ', instructions: 'x', decide: async () => ({ answers: {} }) })).rejects.toThrow(
      'non-empty image',
    )
  })

  test('extract, extractMany, estimate, and forecast validate values, nulls, distributions, and errors', async () => {
    // extract_number
    const num = await extract({
      type: 'extract_number',
      state: 'Floor area is 142 m²',
      instructions: 'Floor area',
      criteria: { unit: 'm2', integer: true },
      decide: async () => ({
        answers: { item: { type: 'extract_number', value: 142, p_null: 0.01, confidence: 0.96, span: [14, 17] } },
      }),
    })
    expect(num).toEqual({ value: 142, p_null: 0.01, confidence: 0.96, span: [14, 17] })

    // extract_date with legitimate null + guess + reference_date + PDF asset
    const absent = await extract({
      type: 'extract_date',
      state: 'No renovation date listed',
      reference_date: '2026-12-31',
      asset: { type: 'document', format: 'pdf', data_base64: 'JVBERi0=' },
      decide: async (req) => {
        expect(req.reference_date).toBe('2026-12-31')
        expect(req.assets?.view).toEqual({ type: 'document', format: 'pdf', data_base64: 'JVBERi0=' })
        return {
          answers: {
            item: { type: 'extract_date', value: null, guess: '2020-01-01', p_null: 0.92, source: 'document' },
          },
        }
      },
    })
    expect(absent.missing).toBeUndefined()
    expect(absent).toEqual({ value: null, guess: '2020-01-01', p_null: 0.92, source: 'document' })

    // Wrong type / NaN rejected as missing
    const badNum = await extract({
      type: 'extract_number',
      state: 'x',
      decide: async () => ({ answers: { item: { type: 'extract_number', value: '142' as unknown as number } } }),
    })
    expect(badNum).toEqual({ value: null, missing: true })

    // multi_extract_number
    const many = await extractMany({
      type: 'multi_extract_number',
      state: 'Rooms: 12, 18, 24 m²',
      decide: async () => ({
        answers: {
          items: { type: 'multi_extract_number', value: [12, 18, 24], p_null: 0.02, confidences: [0.9, 0.95, 0.92] },
        },
      }),
    })
    expect(many).toEqual({ value: [12, 18, 24], p_null: 0.02, confidences: [0.9, 0.95, 0.92] })

    const badMany = await extractMany({
      type: 'multi_extract_number',
      state: 'x',
      decide: async () => ({
        answers: { items: { type: 'multi_extract_number', value: [12, Number.NaN] } },
      }),
    })
    expect(badMany).toEqual({ value: null, missing: true })

    // extract_estimate (numeric)
    const est = await estimate({
      state: 'Small alpine timber cabin',
      instructions: 'Estimated floor area',
      criteria: { min: 20, max: 250, unit: 'm2' },
      decide: async () => ({
        answers: {
          est: {
            type: 'extract_estimate',
            value: 68,
            mean: 72,
            median: 68,
            p10: 45,
            p90: 105,
            p_below: 0.01,
            p_above: 0.02,
            p_null: 0.0,
          },
        },
      }),
    })
    expect(est).toEqual({
      value: 68,
      mean: 72,
      median: 68,
      p10: 45,
      p90: 105,
      p_below: 0.01,
      p_above: 0.02,
      p_null: 0,
    })

    // Inverted p10 > p90 rejected as missing
    const invertedEst = await estimate({
      state: 'x',
      criteria: { min: 0, max: 100 },
      decide: async () => ({
        answers: { est: { type: 'extract_estimate', value: 50, p10: 80, p90: 20 } },
      }),
    })
    expect(invertedEst).toEqual({ value: null, missing: true })

    // extract_forecast (horizon = 3)
    const fc = await forecast({
      state: 'Monthly energy use in kWh',
      criteria: { min: 0, max: 2000, horizon: 3, interval: 'month' },
      decide: async () => ({
        answers: {
          fc: {
            type: 'extract_forecast',
            value: [410, 390, 350],
            p10: [350, 330, 300],
            p90: [470, 450, 410],
            steps: [
              { value: 410, p10: 350, p90: 470 },
              { value: 390, p10: 330, p90: 450 },
              { value: 350, p10: 300, p90: 410 },
            ],
            p_null: 0.03,
          },
        },
      }),
    })
    expect(fc.missing).toBeUndefined()
    expect(fc.value).toEqual([410, 390, 350])
    expect(fc.steps).toHaveLength(3)

    // Wrong horizon length rejected as missing
    const shortFc = await forecast({
      state: 'x',
      criteria: { min: 0, max: 100, horizon: 3, interval: 'month' },
      decide: async () => ({
        answers: { fc: { type: 'extract_forecast', value: [10, 20] } },
      }),
    })
    expect(shortFc).toEqual({ value: null, missing: true })

    // Invalid criteria bounds throw RangeError
    await expect(
      estimate({ state: 'x', criteria: { min: 100, max: 50 }, decide: async () => ({ answers: {} }) }),
    ).rejects.toThrow('min < max')
    await expect(
      forecast({
        state: 'x',
        criteria: { min: 0, max: 100, horizon: 0, interval: 'month' },
        decide: async () => ({ answers: {} }),
      }),
    ).rejects.toThrow('positive integer horizon')
  })

  test('Codex round-2 review regressions (findings 1-10)', async () => {
    // Finding 1: default Decide preserves direct property access on answers (answers.fits?.noul)
    const legacyDecide: Decide = async () => ({ answers: { fits: { noul: 0.85 } } })
    const { answers: legacyAnswers } = await legacyDecide(
      { state: 'test', questions: { fits: { type: 'noul', instructions: 'Fits?' } } },
      {},
    )
    expect(legacyAnswers.fits?.noul).toBe(0.85)

    // Finding 5: near-tie unrounded probabilities pick true winner (`b` > `a` despite both rounding to 0.5)
    const nearTie = await classify({
      state: 'x',
      instructions: 'Pick',
      criteria: { a: 'A', b: 'B' },
      decide: async () => ({ answers: { label: { type: 'choice', probabilities: { a: 0.49999, b: 0.50001 } } } }),
    })
    expect(nearTie.choice).toBe('b')

    // Finding 6: malformed explicit choice is rejected even when probabilities are valid
    const badChoice = await classify({
      state: 'x',
      instructions: 'Pick',
      criteria: { a: 'A', b: 'B' },
      decide: async () => ({
        answers: { label: { type: 'choice', choice: 'unknown', probabilities: { a: 0.9, b: 0.1 } } },
      }),
    })
    expect(badChoice.missing).toBe(true)

    // Finding 7: rounding consistency & small positive box area in boxMetrics
    expect(boxMetrics({ left: 0.10006, right: 0.10014, top: 0, bottom: 1 })).toBeUndefined()
    const tiny = boxMetrics({ left: 0.1, right: 0.101, top: 0.2, bottom: 0.201 })
    expect(tiny).toBeDefined()
    expect(tiny!.area).toBe(0.000001)
    expect(tiny!.area).toBeGreaterThan(0)

    // Finding 8: specialized Decide<ExtractNumberQuestion> and Decide<MultiExtractNumberQuestion> accepted directly
    const numOnlyDecide: Decide<ExtractNumberQuestion> = async () => ({
      answers: { item: { type: 'extract_number', value: 42 } },
    })
    const manyNumDecide: Decide<MultiExtractNumberQuestion> = async () => ({
      answers: { items: { type: 'multi_extract_number', value: [1, 2] } },
    })
    expect((await extract({ type: 'extract_number', state: '42', decide: numOnlyDecide })).value).toBe(42)
    expect((await extractMany({ type: 'multi_extract_number', state: '1, 2', decide: manyNumDecide })).value).toEqual([
      1, 2,
    ])

    // Finding 9: PredicateQuestion & structured DecisionText levels are valid DecisionQuestions
    const pred: PredicateQuestion = { type: 'predicate', instructions: 'Is this occupied?' }
    const structuredScore: ScoreQuestion = {
      type: 'score',
      instructions: { rubric: 'warmth' },
      criteria: [{ level: 0 }, { level: 1 }],
    }
    const estQ: EstimateQuestion = { type: 'extract_estimate', criteria: { min: 0, max: 10 } }
    const allQ: DecisionQuestion[] = [pred, structuredScore, estQ]
    expect(allQ).toHaveLength(3)

    // Finding 3: ISO date/time validation and date bounds ordering
    await expect(
      estimate({
        state: 'x',
        criteria: { min: '2027-01-01', max: '2026-01-01' },
        decide: async () => ({ answers: {} }),
      }),
    ).rejects.toThrow('min < max')
    const badDate = await extract({
      type: 'extract_date',
      state: 'yesterday',
      decide: async () => ({ answers: { item: { type: 'extract_date', value: 'yesterday' } } }),
    })
    expect(badDate.missing).toBe(true)
    const badDateDist = await estimate({
      state: 'x',
      criteria: { min: '2025-01-01', max: '2027-01-01' },
      decide: async () => ({
        answers: {
          est: { type: 'extract_estimate', value: '2026-06-01', p10: '2026-09-01', p90: '2026-03-01' },
        },
      }),
    })
    expect(badDateDist.missing).toBe(true)

    // Finding 4: impossible numeric distribution (median > p90 or p_below + p_above > 1) rejected
    const badMedian = await estimate({
      state: 'x',
      criteria: { min: 0, max: 100 },
      decide: async () => ({
        answers: { est: { type: 'extract_estimate', value: 50, p10: 20, median: 90, p90: 70 } },
      }),
    })
    expect(badMedian.missing).toBe(true)
    const badTails = await estimate({
      state: 'x',
      criteria: { min: 0, max: 100 },
      decide: async () => ({
        answers: { est: { type: 'extract_estimate', value: 50, p_below: 0.8, p_above: 0.8 } },
      }),
    })
    expect(badTails.missing).toBe(true)

    // Finding 10: sparse arrays rejected across forecast, extractMany, and multiClassify
    const sparseForecast = await forecast({
      state: 'x',
      criteria: { min: 0, max: 100, horizon: 3, interval: 'month' },
      decide: async () => ({ answers: { fc: { type: 'extract_forecast', value: Array(3) as number[] } } }),
    })
    expect(sparseForecast.missing).toBe(true)

    const sparseMulti = await multiClassify({
      state: 'x',
      instructions: 'Pick',
      criteria: { a: 'A', b: 'B' },
      decide: async () => ({ answers: { labels: { type: 'multi_choice', choices: Array(2) as string[] } } }),
    })
    expect(sparseMulti.missing).toBe(true)
  })
})
