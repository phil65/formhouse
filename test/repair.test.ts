import { describe, expect, test } from 'bun:test'
import type { House } from '../src/house/schema'
import { shellHouse } from '../src/house/shell'
import { checkHouse, fillProps, growPlan } from '../src/index'
import {
  assetOf,
  checkScenery,
  DEFAULT_DIAGNOSE_SAMPLES,
  DEFAULT_MIN_DROP,
  type Decide,
  describeRoomGeometry,
  diagnoseWithDecide,
  type PlaceAnswer,
  repairLoop,
  repairRoom,
  repairScenery,
  type Scenery,
  styleText,
} from '../src/scenery/index'

const choice = (best: string, probabilities: Record<string, number>): PlaceAnswer => ({
  type: 'choice',
  choice: best,
  probabilities,
})

/** Deterministic PRNG in [0, 1) so stochastic-jitter tests are 100% reproducible without Math.random. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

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

describe('diagnoseWithDecide: multi-sampling, validation, and assets', () => {
  test('defaults to 3 parallel samples and averages probability distributions', async () => {
    let calls = 0
    const samples = [
      { empty_center: 0.27, bare_walls: 0.13, none: 0.6 },
      { empty_center: 0.31, bare_walls: 0.09, none: 0.6 },
      { empty_center: 0.29, bare_walls: 0.11, none: 0.6 },
    ]
    const decide: Decide = async () => {
      const probs = samples[calls++]!
      return { answers: { defect: choice('none', probs) } }
    }

    const diag = await diagnoseWithDecide({
      state: 'Room summary',
      instructions: 'Pick defect',
      criteria: { empty_center: 'empty', bare_walls: 'bare', none: 'ok' },
      decide,
    })

    expect(calls).toBe(DEFAULT_DIAGNOSE_SAMPLES)
    expect(diag.missing).toBeUndefined()
    expect(diag.issue).toBe('none')
    expect(diag.probabilities.empty_center).toBe(0.29)
    expect(diag.probabilities.bare_walls).toBe(0.11)
    expect(diag.probabilities.none).toBe(0.6)
    expect(diag.defectScore).toBe(0.4)
  })

  test('tolerates minority sample refusals (2/3 valid) and fails safe when fewer than half succeed (1/3 valid)', async () => {
    let c1 = 0
    const twoOfThree = await diagnoseWithDecide({
      state: 'Room',
      instructions: 'Defect?',
      criteria: { empty_center: 'empty', none: 'ok' },
      samples: 3,
      decide: async () => {
        c1++
        if (c1 === 2) return { answers: { defect: { type: 'refusal' } } }
        return { answers: { defect: choice('empty_center', { empty_center: 0.7, none: 0.3 }) } }
      },
    })
    expect(twoOfThree.missing).toBeUndefined()
    expect(twoOfThree.issue).toBe('empty_center')
    expect(twoOfThree.probability).toBe(0.7)

    let c2 = 0
    const oneOfThree = await diagnoseWithDecide({
      state: 'Room',
      instructions: 'Defect?',
      criteria: { empty_center: 'empty', none: 'ok' },
      samples: 3,
      decide: async () => {
        c2++
        if (c2 === 1) return { answers: { defect: choice('empty_center', { empty_center: 0.7, none: 0.3 }) } }
        return { answers: { defect: { type: 'refusal' } } }
      },
    })
    expect(oneOfThree.missing).toBe(true)

    for (const badSamples of [0, -1, 1.5, Number.NaN]) {
      await expect(
        diagnoseWithDecide({
          state: 'Room',
          instructions: 'Defect?',
          criteria: { a: 'a', none: 'ok' },
          samples: badSamples,
          decide: async () => ({ answers: {} }),
        }),
      ).rejects.toThrow('samples')
    }
  })

  test('rejects malformed probability distributions, supports choice-only fallback, and parses image assets', async () => {
    for (const bad of [
      { probabilities: { too_cramped: -1, none: 0 } },
      { probabilities: { none: 0 } },
      { probabilities: { too_cramped: 0.2 } },
      { probabilities: { too_cramped: 0.8, none: 0.8 } },
      { probabilities: { unknown_key: 1 } },
    ]) {
      const d = await diagnoseWithDecide({
        state: 'room',
        instructions: 'Defect?',
        criteria: { too_cramped: 'cramped', none: 'ok' },
        samples: 1,
        decide: async () => ({ answers: { defect: bad } }),
      })
      expect(d.missing).toBe(true)
    }

    const choiceOnly = await diagnoseWithDecide({
      state: 'room',
      instructions: 'Defect?',
      criteria: { too_cramped: 'cramped', none: 'ok' },
      samples: 1,
      decide: async () => ({ answers: { defect: { type: 'choice', choice: 'none' } } }),
    })
    expect(choiceOnly.missing).toBeUndefined()
    expect(choiceOnly.issue).toBe('none')

    expect(assetOf('data:image/png;base64,AAA=')).toEqual({ type: 'image', format: 'png', data_base64: 'AAA=' })
    expect(assetOf('data:image/jpeg;base64,BBB=')).toEqual({ type: 'image', format: 'jpeg', data_base64: 'BBB=' })
    expect(assetOf('data:image/jpg;base64,CCC=')).toEqual({ type: 'image', format: 'jpg', data_base64: 'CCC=' })
    expect(assetOf('data:image/webp;base64,DDD=')).toEqual({ type: 'image', format: 'webp', data_base64: 'DDD=' })
    expect(assetOf('  AQID  ')).toEqual({ type: 'image', format: 'png', data_base64: 'AQID' })
  })
})

describe('repairLoop: noise rejection, softmax redistribution, and core invariants', () => {
  type ToyState = { score: number; valid: boolean; tag: string }
  type ToyIssue = 'too_low' | 'wrong_tag'

  test('Finding 1: jittery mock (±0.04 stochastic noise) on no-op mutations has 0 false accepts across 40 runs', async () => {
    expect(DEFAULT_MIN_DROP).toBeGreaterThanOrEqual(0.08)

    // 1a. Raw repairLoop with single-sample ±0.04 jitter (max swing 0.08 < DEFAULT_MIN_DROP 0.1)
    let rawFalseAccepts = 0
    for (let run = 0; run < 40; run++) {
      const rand = mulberry32(1000 + run)
      const res = await repairLoop<{ id: number }, 'weak_landmark' | 'bare_square'>({
        initial: { id: run },
        maxSteps: 3,
        maxAttempts: 3,
        diagnose: async () => {
          const jitter = (rand() * 2 - 1) * 0.04
          const weak = Math.round((0.55 + jitter) * 10000) / 10000
          const bare = Math.round((0.25 - jitter * 0.5) * 10000) / 10000
          const none = Math.round((1 - weak - bare) * 10000) / 10000
          return {
            issue: 'weak_landmark',
            probability: weak,
            defectScore: Math.round((weak + bare) * 10000) / 10000,
            probabilities: { weak_landmark: weak, bare_square: bare, none },
          }
        },
        mutate: (state) => ({ label: 'no-op copy', state: { ...state } }),
        check: () => true,
      })
      if (res.improved) rawFalseAccepts++
    }
    expect(rawFalseAccepts).toBe(0)

    // 1b. repairLoop + diagnoseWithDecide (default samples=3) with ±0.04 jitter per call across 40 runs
    let decideFalseAccepts = 0
    for (let run = 0; run < 40; run++) {
      const rand = mulberry32(5000 + run)
      const noisyDecide: Decide = async () => {
        const j1 = (rand() * 2 - 1) * 0.04
        const j2 = (rand() * 2 - 1) * 0.02
        const weak = 0.55 + j1
        const bare = 0.25 + j2
        const none = 1 - weak - bare
        return {
          answers: {
            defect: choice('weak_landmark', { weak_landmark: weak, bare_square: bare, none }),
          },
        }
      }
      const res = await repairLoop<{ id: number }, 'weak_landmark' | 'bare_square'>({
        initial: { id: run },
        maxSteps: 3,
        maxAttempts: 3,
        diagnose: (state, { signal }) =>
          diagnoseWithDecide({
            state: `state-${state.id}`,
            instructions: 'Biggest defect?',
            criteria: { weak_landmark: 'weak', bare_square: 'bare', none: 'ok' },
            decide: noisyDecide,
            signal,
          }),
        mutate: (state) => ({ label: 'no-op copy', state: { ...state } }),
        check: () => true,
      })
      if (res.improved) decideFalseAccepts++
    }
    expect(decideFalseAccepts).toBe(0)
  })

  test('Finding 3: accepts decisive target drop (0.37 -> 0.05) despite slight softmax defectScore rise, but rejects real regressions', async () => {
    // Reproduces Claude's brownstone city landmark win: weak_landmark drops 0.37 -> 0.05 (-0.32),
    // while probability mass shifts to remaining categories so defectScore ticks up 0.75 -> 0.78 (+0.03).
    const accepted = await repairLoop<string, 'weak_landmark' | 'bare_square' | 'monotonous_street'>({
      initial: 'before',
      maxSteps: 1,
      diagnose: async (s) =>
        s === 'before'
          ? {
              issue: 'weak_landmark',
              probability: 0.37,
              defectScore: 0.75,
              probabilities: { weak_landmark: 0.37, bare_square: 0.2, monotonous_street: 0.18, none: 0.25 },
            }
          : {
              issue: 'bare_square',
              probability: 0.4,
              defectScore: 0.78,
              probabilities: { weak_landmark: 0.05, bare_square: 0.4, monotonous_street: 0.33, none: 0.22 },
            },
      mutate: (_s, _issue, attempt) => (attempt === 0 ? { label: 'add landmark', state: 'after' } : undefined),
      check: () => true,
    })
    expect(accepted.improved).toBe(true)
    expect(accepted.state).toBe('after')

    // Large overall regression (defectScore jumps +0.25 from 0.50 -> 0.75) must still be rejected!
    const regressed = await repairLoop<string, 'weak_landmark' | 'too_dense'>({
      initial: 'before',
      maxSteps: 1,
      diagnose: async (s) =>
        s === 'before'
          ? {
              issue: 'weak_landmark',
              probability: 0.4,
              defectScore: 0.5,
              probabilities: { weak_landmark: 0.4, too_dense: 0.1, none: 0.5 },
            }
          : {
              issue: 'too_dense',
              probability: 0.7,
              defectScore: 0.75,
              probabilities: { weak_landmark: 0.05, too_dense: 0.7, none: 0.25 },
            },
      mutate: (_s, _issue, attempt) => (attempt === 0 ? { label: 'crowded landmark', state: 'after' } : undefined),
      check: () => true,
    })
    expect(regressed.improved).toBe(false)
    expect(regressed.state).toBe('before')

    // Explicit maxDefectRise: 0 restores strict non-increasing defectScore behavior
    const strictRise = await repairLoop<string, 'weak_landmark' | 'bare_square'>({
      initial: 'before',
      maxSteps: 1,
      maxDefectRise: 0,
      diagnose: async (s) =>
        s === 'before'
          ? {
              issue: 'weak_landmark',
              probability: 0.37,
              defectScore: 0.75,
              probabilities: { weak_landmark: 0.37, bare_square: 0.38, none: 0.25 },
            }
          : {
              issue: 'bare_square',
              probability: 0.73,
              defectScore: 0.78,
              probabilities: { weak_landmark: 0.05, bare_square: 0.73, none: 0.22 },
            },
      mutate: (_s, _issue, attempt) => (attempt === 0 ? { label: 'add landmark', state: 'after' } : undefined),
      check: () => true,
    })
    expect(strictRise.improved).toBe(false)

    // Rejects candidate where after.issue === 'none' but diagnosed defect prob rose (0.30 -> 0.31)
    const badFlip = await repairLoop<number, 'cramped'>({
      initial: 0,
      diagnose: async (n) =>
        n === 0
          ? { issue: 'cramped', probability: 0.3, defectScore: 0.71, probabilities: { cramped: 0.3, none: 0.29 } }
          : { issue: 'none', probability: 0.32, defectScore: 0.68, probabilities: { cramped: 0.31, none: 0.32 } },
      mutate: (n, _issue, attempt) => (attempt === 0 ? { label: 'bad flip', state: n + 1 } : undefined),
      check: () => true,
    })
    expect(badFlip.improved).toBe(false)

    // Even with minDrop: 0, exact zero-drop no-op is rejected
    const zeroDrop = await repairLoop<number, 'bad'>({
      initial: 0,
      minDrop: 0,
      diagnose: async () => ({
        issue: 'bad',
        probability: 0.7,
        defectScore: 0.7,
        probabilities: { bad: 0.7, none: 0.3 },
      }),
      mutate: (n, _i, attempt) => (attempt === 0 ? { label: 'noop', state: n } : undefined),
      check: () => true,
    })
    expect(zeroDrop.improved).toBe(false)
  })

  test('stops on "none", skips diagnose on check failure, avoids redundant diagnoses, and honors maxSteps/AbortSignal', async () => {
    let mutated = 0
    const clean = await repairLoop<ToyState, ToyIssue>({
      initial: { score: 10, valid: true, tag: 'ok' },
      diagnose: async () => ({ issue: 'none', probability: 0.95, defectScore: 0.05, probabilities: { none: 0.95 } }),
      mutate: () => {
        mutated++
        return { label: 'should not run', state: { score: 11, valid: true, tag: 'ok' } }
      },
      check: () => true,
    })
    expect([clean.improved, clean.steps, mutated]).toEqual([false, 0, 0])

    let diagnoseCalls = 0
    const res = await repairLoop<ToyState, ToyIssue>({
      initial: { score: 2, valid: true, tag: 'raw' },
      diagnose: async (s) => {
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
      },
      mutate: (s, issue, attempt) => {
        if (issue === 'too_low') {
          if (attempt === 0) return { label: 'invalid jump', state: { ...s, score: 5, valid: false } }
          if (attempt === 1) return { label: 'no-op', state: { ...s, score: 2 } }
          if (attempt === 2) return { label: 'valid +3', state: { ...s, score: 5 } }
        }
        if (issue === 'wrong_tag' && attempt === 0) return { label: 'fix tag', state: { ...s, tag: 'fixed' } }
        return undefined
      },
      check: (s) => (s.valid ? { ok: true } : { ok: false, reason: 'invalid flag' }),
      maxSteps: 4,
      maxAttempts: 3,
    })
    expect(res.improved).toBe(true)
    expect(res.state).toEqual({ score: 5, valid: true, tag: 'fixed' })
    expect(res.steps).toBe(2)
    expect(diagnoseCalls).toBe(4) // attempt0 skipped diagnose; step 2 reused step 1's after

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

describe('repairRoom: no duplicate pieces, geometric diagnostics, and room repairs', () => {
  test('Finding 2: 6x6 m manual room with one chair never adds a second rug or duplicate pieces', async () => {
    const house = shellHouse('Sparse studio', { size: [6, 6] })
    const floor = house.floors[0]!
    const room = floor.rooms[0]!
    room.id = 'living'
    room.name = 'Living room'
    house.objects.push({ id: 'chair-1', type: 'chair', floor: floor.id, position: [1, 1], rotation: 0 })

    // Simulate a model that drops empty_center by 0.12 each time a new object is added, staying > 0.5 through 4 pieces
    const decide: Decide = async (req) => {
      const match = /Room geometry: [^,]+, (\d+) piece/.exec(req.state)
      const count = match ? Number(match[1]) : 1
      const empty = Math.round(Math.max(0.2, 0.95 - (count - 1) * 0.12) * 100) / 100
      return {
        answers: {
          defect: choice('empty_center', { empty_center: empty, none: Math.round((1 - empty) * 100) / 100 }),
        },
      }
    }

    const res = await repairRoom(house, 'living', decide, { maxSteps: 5, maxAttempts: 3, samples: 1 })
    expect(res.improved).toBe(true)

    const rugs = res.state.objects.filter((o) => o.type === 'rug')
    const tables = res.state.objects.filter((o) => o.type === 'coffeetable')
    const armchairs = res.state.objects.filter((o) => o.type === 'armchair')
    expect(rugs.length).toBeLessThanOrEqual(1)
    expect(tables.length).toBeLessThanOrEqual(1)
    expect(armchairs.length).toBeLessThanOrEqual(1)
    // All 3 distinct additions succeeded across 3 steps, and step 4 stopped cleanly with 0 attempts
    expect(rugs.length).toBe(1)
    expect(tables.length).toBe(1)
    expect(armchairs.length).toBe(1)
    expect(res.steps).toBe(4)
    expect(res.trace[3]!.attempts).toEqual([])
    expect(checkHouse(res.state).filter((p) => p.severity === 'error')).toEqual([])
  })

  test('Finding 2: bare_walls and poor_focal_point skip piece types already present in room', async () => {
    const house = bareLivingHouse()
    const floorId = house.floors[0]!.id
    // Pre-populate a custom rug (via `as`), a picture, and a floorlamp
    house.objects.push(
      {
        id: 'persian',
        type: 'custom',
        as: 'rug',
        floor: floorId,
        position: [2.5, 2.2],
        rotation: 0,
        parts: [{ shape: 'box', at: [0, 0, 0.01], size: [2, 1.4, 0.02], surface: '#a8514a' }],
      },
      { id: 'art-1', type: 'picture', floor: floorId, position: [2.5, 4.4], rotation: 0, lift: 1.3 },
      { id: 'lamp-1', type: 'floorlamp', floor: floorId, position: [4.2, 1.0], rotation: 0 },
    )

    // bare_walls should skip picture (already has art-1) and floorlamp (already has lamp-1), adding wallshelf first
    const wallDecide: Decide = async (req) =>
      req.state.includes('wallshelf')
        ? { answers: { defect: choice('none', { none: 0.9, bare_walls: 0.1 }) } }
        : { answers: { defect: choice('bare_walls', { bare_walls: 0.8, none: 0.2 }) } }

    const wallRes = await repairRoom(house, 'living', wallDecide, { maxSteps: 2, samples: 1 })
    expect(wallRes.improved).toBe(true)
    expect(wallRes.state.objects.filter((o) => o.type === 'picture')).toHaveLength(1)
    expect(wallRes.state.objects.filter((o) => o.type === 'floorlamp')).toHaveLength(1)
    expect(wallRes.state.objects.filter((o) => o.type === 'wallshelf')).toHaveLength(1)

    // poor_focal_point with seats already facing sofa should skip rug (persian) and floorlamp (lamp-1)
    const focalHouse = structuredClone(house)
    focalHouse.objects = focalHouse.objects.filter((o) => o.id !== 'chair-1')
    const focalRes = await repairRoom(
      focalHouse,
      'living',
      async () => ({ answers: { defect: choice('poor_focal_point', { poor_focal_point: 0.8, none: 0.2 }) } }),
      { maxSteps: 2, samples: 1 },
    )
    expect(focalRes.improved).toBe(false)
    expect(focalRes.trace[0]!.attempts).toEqual([])
  })

  test('Finding 4: repairRoom text summary includes concrete geometry metrics and sparse/crowded cues', async () => {
    // 6x6 sparse room
    const sparse = shellHouse('Sparse', { size: [6, 6] })
    sparse.floors[0]!.rooms[0]!.id = 'living'
    sparse.objects.push({ id: 'c1', type: 'chair', floor: sparse.floors[0]!.id, position: [1, 1], rotation: 0 })

    const seenStates: string[] = []
    await repairRoom(
      sparse,
      'living',
      async (req) => {
        seenStates.push(req.state)
        return { answers: { defect: choice('none', { none: 0.9, empty_center: 0.1 }) } }
      },
      { samples: 1 },
    )
    expect(seenStates[0]).toContain('Room geometry:')
    expect(seenStates[0]).toContain('m², 1 piece,')
    expect(seenStates[0]).toContain('free floor (freeFloor=')
    expect(seenStates[0]).toContain('largest empty circle (emptySpot=')
    expect(seenStates[0]).toContain('sparse (large empty floor area)')
    expect(seenStates[0]).toContain('wall decor: none')

    // 4x4 room stuffed with 10 pieces -> crowded cue
    const stuffed = shellHouse('Stuffed', { size: [4, 4] })
    stuffed.floors[0]!.rooms[0]!.id = 'living'
    const fId = stuffed.floors[0]!.id
    stuffed.objects.push(
      { id: 'o1', type: 'sofa', floor: fId, position: [2, 3.3], rotation: 0 },
      { id: 'o2', type: 'coffeetable', floor: fId, position: [2, 2.2], rotation: 0 },
      { id: 'o3', type: 'armchair', floor: fId, position: [0.8, 2.2], rotation: 90 },
      { id: 'o4', type: 'armchair', floor: fId, position: [3.2, 2.2], rotation: 270 },
      { id: 'o5', type: 'table', floor: fId, position: [2, 0.9], rotation: 0 },
      { id: 'o6', type: 'chair', floor: fId, position: [1.3, 0.9], rotation: 90 },
      { id: 'o7', type: 'chair', floor: fId, position: [2.7, 0.9], rotation: 270 },
      { id: 'o8', type: 'shelf', floor: fId, position: [0.4, 3.4], rotation: 90 },
      { id: 'o9', type: 'dresser', floor: fId, position: [3.5, 3.4], rotation: 270 },
      { id: 'o10', type: 'plant', floor: fId, position: [0.6, 0.6], rotation: 0 },
    )
    const filledStuffed = (await fillProps(stuffed, {})).house
    const crowdedText = describeRoomGeometry(filledStuffed, 'living')
    expect(crowdedText).toContain('10 pieces')
    expect(crowdedText).toContain('crowded (tight clearance and low free floor)')
  })

  test('repairs manual room defects without mutating input, forwards render image, and handles unknown room', async () => {
    const original = bareLivingHouse()
    const snapshot = structuredClone(original)
    const receivedAssets: unknown[] = []
    const renderedIds: string[] = []

    const decide: Decide = async (req) => {
      receivedAssets.push(req.assets)
      const hasPicture = req.state.includes('picture')
      const hasPlant = req.state.includes('plant-1')
      if (!hasPicture) {
        return { answers: { defect: choice('bare_walls', { bare_walls: 0.8, too_cramped: 0.1, none: 0.1 }) } }
      }
      if (hasPlant) {
        return { answers: { defect: choice('too_cramped', { too_cramped: 0.65, bare_walls: 0.05, none: 0.3 }) } }
      }
      return { answers: { defect: choice('none', { none: 0.9, bare_walls: 0.05, too_cramped: 0.05 }) } }
    }

    const res = await repairRoom(original, 'living', decide, {
      maxSteps: 3,
      render: async (_filled, roomId) => {
        renderedIds.push(roomId)
        return 'data:image/png;base64,iVBORw0KGgo='
      },
    })

    expect(original).toEqual(snapshot)
    expect(res.improved).toBe(true)
    expect(res.steps).toBe(2)
    expect(res.finalDiagnosis?.issue).toBe('none')
    expect(res.state.objects.some((o) => o.type === 'picture')).toBe(true)
    expect(res.state.objects.some((o) => o.id === 'plant-1')).toBe(false)
    expect(res.state.objects.some((o) => o.id === 'sofa')).toBe(true)
    expect(checkHouse(res.state).filter((p) => p.severity === 'error')).toEqual([])
    expect(renderedIds.every((id) => id === 'living')).toBe(true)
    expect(receivedAssets[0]).toEqual({ view: { type: 'image', format: 'png', data_base64: 'iVBORw0KGgo=' } })

    await expect(repairRoom(original, 'no-such-room', decide)).rejects.toThrow('no room "no-such-room"')
  })

  test('repairs procedural rooms, respects pinned/aliased options and file-backed looks', async () => {
    // 1. Procedural room mood update via room.look.values
    const { house } = growPlan({ bedrooms: 1, seed: 1 })
    const original = structuredClone(house!)
    const room = original.floors[0]!.rooms.find((r) => r.id === 'living')!
    room.from = 'living'
    room.seed = 1
    room.look = { values: { full: 0.3 } }
    const snapshot = structuredClone(original)

    let calls = 0
    const res = await repairRoom(
      original,
      'living',
      async () =>
        ++calls === 1
          ? { answers: { defect: choice('empty_center', { empty_center: 0.85, none: 0.15 }) } }
          : { answers: { defect: choice('none', { none: 0.9, empty_center: 0.1 }) } },
      { maxSteps: 2, samples: 1, propsOptions: { timeout: 30_000 } },
    )
    expect(original).toEqual(snapshot)
    expect(res.improved).toBe(true)
    const repairedRoom = res.state.floors[0]!.rooms.find((r) => r.id === 'living')!
    expect((repairedRoom.look as { values?: Record<string, unknown> })?.values?.full).toBe(0.6)

    // 2. Aliased room.options object across two rooms is not mutated on the sibling room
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
      { maxSteps: 1, samples: 1, propsOptions: { timeout: 30_000 } },
    )
    expect(unaliased.improved).toBe(true)
    expect(unaliased.state.floors[0]!.rooms.find((r) => r.id === 'bedroom')!.options?.full).toBe(0.6)
    expect(unaliased.state.floors[0]!.rooms.find((r) => r.id === 'children')!.options?.full).toBe(0.9)

    // 3. File-backed look with full=0.1 does not raise fullness to 0.3
    const fileLookHouse = structuredClone(house!)
    const bed = fileLookHouse.floors[0]!.rooms.find((r) => r.id === 'bedroom')!
    bed.from = 'bedroom'
    bed.seed = 1
    bed.look = 'minimal.look.json'
    let fCalls = 0
    const fileRes = await repairRoom(
      fileLookHouse,
      'bedroom',
      async () =>
        ++fCalls === 1
          ? { answers: { defect: choice('too_cramped', { too_cramped: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.9, too_cramped: 0.1 }) } },
      {
        maxSteps: 1,
        samples: 1,
        files: { 'minimal.look.json': JSON.stringify({ values: { full: 0.1 } }) },
        propsOptions: { timeout: 30_000 },
      },
    )
    expect(fileRes.improved).toBe(true)
    const repairedBed = fileRes.state.floors[0]!.rooms.find((r) => r.id === 'bedroom')!
    expect(repairedBed.options?.full ?? 0.1).toBeLessThanOrEqual(0.2)
  }, 60_000)
})

describe('repairScenery: targeted local settlement repairs and safety gates', () => {
  test('fixes bare_square and monotonous_street locally without mutating input or town seed, and forwards render image', async () => {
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
      if (!hasFountain) {
        return { answers: { defect: choice('bare_square', { bare_square: 0.8, monotonous_street: 0.1, none: 0.1 }) } }
      }
      // After fountain is added, report monotonous_street until a street plot seed is changed
      if (seenAssets.length <= 6) {
        return {
          answers: { defect: choice('monotonous_street', { monotonous_street: 0.6, bare_square: 0.05, none: 0.35 }) },
        }
      }
      return { answers: { defect: choice('none', { none: 0.92, bare_square: 0.04, monotonous_street: 0.04 }) } }
    }

    const res = await repairScenery(original, decide, {
      maxSteps: 3,
      render: async () => 'AQIDBA==',
    })

    expect(original).toEqual(snapshot)
    expect(res.improved).toBe(true)
    expect(res.steps).toBe(2)
    expect(res.state.seed).toBe(2)
    expect(res.state.outside).toMatchObject({ square: 'fountain', stalls: 2, lamps: true })
    expect(Object.keys(res.state.changes ?? {}).length).toBeGreaterThan(0)
    expect(checkScenery(res.state).filter((p) => p.severity === 'error')).toEqual([])
    expect(seenAssets[0]).toEqual({ view: { type: 'image', format: 'png', data_base64: 'AQIDBA==' } })
  }, 30_000)

  test('handles weak_landmark, too_sparse, too_dense, refusals, pinned changes, host styleOf, and landmark crowding gate', async () => {
    const village: Scenery = { style: 'fachwerk', seed: 1, village: { houses: 16 }, trees: 20 }

    // weak_landmark
    let calls = 0
    const withLandmark = await repairScenery(
      village,
      async () =>
        ++calls === 1
          ? { answers: { defect: choice('weak_landmark', { weak_landmark: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.95, weak_landmark: 0.05 }) } },
      { maxSteps: 2, samples: 1 },
    )
    expect(withLandmark.improved).toBe(true)
    expect(withLandmark.state.landmark).toBe('chapel')

    // too_sparse
    calls = 0
    const denser = await repairScenery(
      village,
      async () =>
        ++calls === 1
          ? { answers: { defect: choice('too_sparse', { too_sparse: 0.7, none: 0.3 }) } }
          : { answers: { defect: choice('none', { none: 0.9, too_sparse: 0.1 }) } },
      { maxSteps: 2, samples: 1 },
    )
    expect(denser.improved).toBe(true)
    expect((denser.state.trees as { count?: number }).count).toBe(45)

    // too_dense
    calls = 0
    const sparser = await repairScenery(
      village,
      async () =>
        ++calls === 1
          ? { answers: { defect: choice('too_dense', { too_dense: 0.75, none: 0.25 }) } }
          : { answers: { defect: choice('none', { none: 0.9, too_dense: 0.1 }) } },
      { maxSteps: 2, samples: 1 },
    )
    expect(sparser.improved).toBe(true)
    expect(sparser.state.village!.houses).toBe(11)

    // refusal
    const refused = await repairScenery(village, async () => ({ answers: { defect: { type: 'refusal' } } }))
    expect([refused.improved, refused.steps, refused.initialDiagnosis?.missing]).toEqual([false, 0, true])
    expect(refused.state).toEqual(village)

    // Pinned user plot fields preserved & runtime `only: 'layout'` stripped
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
      { maxSteps: 1, samples: 1, growOptions: { only: 'layout' } as never },
    )
    expect(repairedCity.improved).toBe(true)
    expect(repairedCity.state.changes?.['block-1-1-s1']).toEqual({ seed: 42, use: 'home' })

    // Host-supplied styleOf
    const customStyle = styleText('chalet')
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
        samples: 1,
        growOptions: { styleOf: (name) => (name === 'custom-cabins.style.ts' ? customStyle : undefined) },
      },
    )
    expect(customRes.improved).toBe(true)
    expect(customRes.state.outside).toMatchObject({ square: 'fountain' })

    // Crowding out an existing landmark is rejected by the landmark warning gate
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
      async () =>
        ++lCalls <= 2
          ? { answers: { defect: choice('too_sparse', { too_sparse: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.9, too_sparse: 0.1 }) } },
      { maxSteps: 1, maxAttempts: 3, samples: 1 },
    )
    const addHousesAttempt = crowdCheck.trace[0]?.attempts.find((a) => a.label.includes('add houses'))
    expect(addHousesAttempt?.checkOk).toBe(false)
    expect(crowdCheck.state.village!.houses).toBe(40)
  }, 60_000)

  test('cross-review regressions: partial sample errors, choice-only jitter, unrelated house error, way pins, layout.houses', async () => {
    // 1. 1 of 3 samples throws transient error while 2 succeed -> averages the 2 valid samples without aborting
    let call = 0
    const resilient = await diagnoseWithDecide({
      state: 'Room',
      instructions: 'Defect?',
      criteria: { empty_center: 'empty', none: 'ok' },
      samples: 3,
      decide: async () => {
        call++
        if (call === 2) throw new Error('429 rate limit')
        return { answers: { defect: choice('empty_center', { empty_center: 0.72, none: 0.28 }) } }
      },
    })
    expect(resilient.missing).toBeUndefined()
    expect(resilient.issue).toBe('empty_center')
    expect(resilient.probability).toBe(0.72)

    // All 3 samples rejecting still throws
    await expect(
      diagnoseWithDecide({
        state: 'Room',
        instructions: 'Defect?',
        criteria: { empty_center: 'empty', none: 'ok' },
        samples: 3,
        decide: async () => {
          throw new Error('401 unauthorized')
        },
      }),
    ).rejects.toThrow('401 unauthorized')

    // 2. Choice-only model 1-vote jitter (A,A,A -> A,A,B on samples=3, drop=0.33) is rejected, while 2-vote flip is accepted
    const choiceJitterVotes = [
      ['empty_center', 'empty_center', 'empty_center'],
      ['empty_center', 'empty_center', 'bare_walls'],
    ]
    let voteIdx = 0
    const noOpChoice = await repairLoop<number, 'empty_center' | 'bare_walls'>({
      initial: 0,
      maxSteps: 1,
      maxAttempts: 1,
      diagnose: async (_s, { signal }) => {
        const batch = choiceJitterVotes[voteIdx++]!
        let b = 0
        return diagnoseWithDecide({
          state: 'room',
          instructions: 'Defect?',
          criteria: { empty_center: 'empty', bare_walls: 'bare', none: 'ok' },
          samples: 3,
          decide: async () => ({ answers: { defect: { type: 'choice', choice: batch[b++]! } } }),
          signal,
        })
      },
      mutate: (n) => ({ label: 'noop', state: n }),
      check: () => true,
    })
    expect(noOpChoice.improved).toBe(false)

    // 3. Unrelated broken prop in another room does not block repairing living room
    const { house: planHouse } = growPlan({ bedrooms: 1, seed: 1 })
    const brokenOther = structuredClone(planHouse!)
    const kitchen = brokenOther.floors[0]!.rooms.find((r) => r.id === 'kitchen')!
    kitchen.from = 'nonexistent-room.room.ts'
    const livingRes = await repairRoom(
      brokenOther,
      'living',
      async (req) =>
        req.state.includes('picture')
          ? { answers: { defect: choice('none', { none: 0.9, bare_walls: 0.1 }) } }
          : { answers: { defect: choice('bare_walls', { bare_walls: 0.85, none: 0.15 }) } },
      { maxSteps: 1, samples: 1, propsOptions: { timeout: 30_000 } },
    )
    expect(livingRes.improved).toBe(true)
    expect(livingRes.state.objects.some((o) => o.type === 'picture')).toBe(true)

    // 4. Way-level pinned change is preserved on monotonous_street, and too_dense lowers layout.houses
    const layoutPlace: Scenery = {
      style: 'fachwerk',
      seed: 1,
      layout: { kind: 'medina', houses: 18 },
      trees: 12,
    }
    let lc = 0
    const layoutDense = await repairScenery(
      layoutPlace,
      async () =>
        ++lc === 1
          ? { answers: { defect: choice('too_dense', { too_dense: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.9, too_dense: 0.1 }) } },
      { maxSteps: 1, samples: 1 },
    )
    expect(layoutDense.improved).toBe(true)
    expect((layoutDense.state.layout as { houses?: number }).houses).toBe(13)

    // Pin an entire village way by seed; monotonous_street must not override plots on that way
    const wayPinnedVillage: Scenery = {
      style: 'fachwerk',
      seed: 1,
      village: { houses: 12 },
      trees: 10,
      changes: { 'mill-lane': { seed: 42 } },
    }
    let wc = 0
    const wayPinRes = await repairScenery(
      wayPinnedVillage,
      async () =>
        ++wc === 1
          ? { answers: { defect: choice('monotonous_street', { monotonous_street: 0.8, none: 0.2 }) } }
          : { answers: { defect: choice('none', { none: 0.9, monotonous_street: 0.1 }) } },
      { maxSteps: 1, samples: 1 },
    )
    expect(wayPinRes.state.changes?.['mill-lane']).toEqual({ seed: 42 })
    const millLanePlotKeys = Object.keys(wayPinRes.state.changes ?? {}).filter((k) => k.startsWith('mill-lane-'))
    expect(millLanePlotKeys).toEqual([])
  }, 60_000)
})
