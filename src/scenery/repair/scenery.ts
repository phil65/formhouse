/**
 * Concrete Critique-Guided Local Repair adapter for a settlement (`Scenery`): diagnoses place weaknesses from
 * `describeScenery` + `measureLayout` (plus an optional host-supplied `render` picture), applies targeted local
 * mutations (`changes`, `outside`, `landmark`, `trees`, house counts — never throwing away the whole town), and gates
 * every candidate on `checkScenery` + `growScenery` + defect probability reduction.
 */
import { describeScenery } from '../describe.js'
import { MOST_TREES } from '../foliage.js'
import { type GrowOptions, growScenery, SceneryMemory } from '../grow.js'
import { measureLayout, measureLine } from '../measure.js'
import { type Grown, MOST_HOUSES, type PlotChange, type Scenery } from '../schema.js'
import type { Decide, Stop } from '../sentence/answers.js'
import { SHIPPED } from '../styles/index.js'
import type { UseName } from '../uses.js'
import { diagnoseWithDecide } from './diagnose.js'
import { type MutationCandidate, repairLoop, type RepairLoopOptions, type RepairResult } from './loop.js'

export const SCENERY_DEFECTS = ['bare_square', 'monotonous_street', 'weak_landmark', 'too_sparse', 'too_dense'] as const
export type SceneryDefect = (typeof SCENERY_DEFECTS)[number]

const SCENERY_DEFECT_CRITERIA: Record<SceneryDefect | 'none', string> = {
  bare_square: 'The central square feels bare or lifeless, lacking a focal feature, market activity, or lively fronts.',
  monotonous_street: 'The streets look repetitive or monotonous, with too many similar houses in a row.',
  weak_landmark: 'The place lacks a distinct landmark or focal building to anchor its skyline and orientation.',
  too_sparse: 'The settlement feels too sparse, empty, or scattered with too few houses or trees.',
  too_dense: 'The settlement feels overcrowded or overly dense with too little open space or breathing room.',
  none: 'No major urban or scenery defect stands out; the place feels balanced and varied.',
}

const SQUARE_USES: readonly UseName[] = ['cafe', 'bakery', 'tavern']
const STREET_USES: readonly UseName[] = ['bookshop', 'florist', 'cafe', 'grocery']
const GARDENS = ['hedge', 'fence', 'wall'] as const

export interface RepairSceneryOptions {
  /** Options forwarded to `growScenery` (e.g. `styleOf`, `read`, `memory`). Full growth is always run. */
  growOptions?: Omit<GrowOptions, 'only'>
  /** Optional host renderer returning a base64 PNG/JPEG or data URL of the grown place for visual diagnosis. */
  render?: (grown: Grown, scenery: Scenery) => Promise<string>
  /** Parallel `decide` calls averaged per diagnosis to dampen jitter. Default `3`. */
  samples?: number
  /** Maximum repair steps. Default `4`. */
  maxSteps?: number
  /** Maximum local mutation attempts per step. Default `3`. */
  maxAttempts?: number
  /** Minimum probability drop to accept a mutation. Default `0.1`. */
  minDrop?: number
  /** Maximum tolerated rise in overall `defectScore` when accepting a targeted drop. */
  maxDefectRise?: number
  /** Custom acceptance predicate overriding the default drop check. */
  accept?: RepairLoopOptions<Scenery, SceneryDefect>['accept']
  signal?: Stop
}

function styleHearsUse(style: string): boolean {
  return SHIPPED[style]?.hears?.includes('use') ?? false
}

function editPlot(scenery: Scenery, id: string, patch: (prev: PlotChange) => PlotChange): void {
  const prev = scenery.changes?.[id]
  const base: PlotChange = prev && prev !== 'none' ? { ...prev } : {}
  scenery.changes = { ...scenery.changes, [id]: patch(base) }
}

function editOutside(scenery: Scenery, patch: Partial<NonNullable<Exclude<Scenery['outside'], 'none'>>>): void {
  const base = scenery.outside && scenery.outside !== 'none' ? { ...scenery.outside } : {}
  scenery.outside = { ...base, ...patch }
}

function treeCount(trees: Scenery['trees'], grown: Grown): number {
  if (typeof trees === 'number') return trees
  // `trees.count` controls non-avenue trees; avenue trees carry `way`.
  return trees?.count ?? grown.trees.filter((tree) => tree.way === undefined).length
}

const hasOwnChange = (scenery: Scenery, id: string): boolean =>
  scenery.changes !== undefined && Object.hasOwn(scenery.changes, id)

function isPinnedEntry(entry: PlotChange | 'none' | undefined, fields: (keyof PlotChange)[]): boolean {
  if (entry === undefined) return false
  if (entry === 'none') return true
  if (entry.house !== undefined) return true
  if (!fields.length) return true
  return fields.some((field) => entry[field] !== undefined)
}

/** Whether the caller's original scenery pinned this plot (or its way/block) as `'none'`, a finished `house`, or a field. */
function isPinned(
  pinned: Scenery['changes'] | undefined,
  target: string | { id: string; way?: string; block?: string },
  ...fields: (keyof PlotChange)[]
): boolean {
  if (!pinned) return false
  if (typeof target === 'string') return isPinnedEntry(pinned[target], fields)
  return [target.id, target.way, target.block].some((key) => key !== undefined && isPinnedEntry(pinned[key], fields))
}

function nthCandidate<T>(
  attempt: number,
  factories: readonly (() => MutationCandidate<T> | undefined)[],
): MutationCandidate<T> | undefined {
  let seen = 0
  for (const make of factories) {
    const next = make()
    if (!next) continue
    if (seen === attempt) return next
    seen++
  }
  return undefined
}

function setTrees(scenery: Scenery, patch: { count?: number; square?: 'oak' | 'birch' | 'none' }): void {
  const base = typeof scenery.trees === 'number' ? { count: scenery.trees } : { ...scenery.trees }
  scenery.trees = { ...base, ...patch }
}

function candidateLandmarks(scenery: Scenery): string[] {
  const water = scenery.water
  const hasSea = water === 'sea' || (typeof water === 'object' && Boolean(water.sea))
  const ordered = hasSea
    ? ['lighthouse', 'chapel', 'windmill', 'domechurch', 'station']
    : scenery.city
      ? ['domechurch', 'station', 'playground', 'chapel']
      : ['chapel', 'windmill', 'domechurch', 'station', 'playground']
  return ordered.filter((name) => name !== scenery.landmark && Object.hasOwn(SHIPPED, name))
}

function mutateScenery(
  scenery: Scenery,
  grown: Grown,
  issue: SceneryDefect,
  attempt: number,
  pinned: Scenery['changes'],
): MutationCandidate<Scenery> | undefined {
  const hearsUse = styleHearsUse(scenery.style)
  const nonSitePlots = grown.plots.filter((plot) => !plot.site && grown.houses.some((h) => h.id === plot.id))
  const squarePlots = nonSitePlots.filter((plot) => !plot.way || plot.id.startsWith('square-'))
  const streetPlots = nonSitePlots.filter((plot) => plot.way !== undefined)
  const fresh = () => structuredClone(scenery)

  if (issue === 'bare_square') {
    return nthCandidate(attempt, [
      () => {
        const out = scenery.outside && scenery.outside !== 'none' ? scenery.outside : undefined
        const currentStalls = out?.stalls ?? 0
        const nextStalls = Math.min(5, Math.max(2, currentStalls + 2))
        if (
          out?.square === 'fountain' &&
          out.lamps === true &&
          out.signposts === true &&
          nextStalls === currentStalls
        ) {
          return undefined
        }
        const candidate = fresh()
        editOutside(candidate, {
          square: 'fountain',
          stalls: nextStalls,
          lamps: true,
          signposts: true,
        })
        return { label: 'add fountain, market stalls and lamps on square', state: candidate }
      },
      () => {
        const field = hearsUse ? 'use' : 'seed'
        const pool = (squarePlots.length ? squarePlots : nonSitePlots).filter((p) => !isPinned(pinned, p, field))
        const targets = pool.slice(0, 3)
        if (!targets.length) return undefined
        const candidate = fresh()
        let changed = false
        for (const [i, plot] of targets.entries()) {
          editPlot(candidate, plot.id, (prev) => {
            if (hearsUse) {
              const nextUse = SQUARE_USES[i % SQUARE_USES.length]
              if (prev.use !== nextUse) changed = true
              return { ...prev, use: nextUse }
            }
            changed = true
            return { ...prev, seed: (prev.seed ?? 1) + i + 2 }
          })
        }
        const out = scenery.outside && scenery.outside !== 'none' ? scenery.outside : undefined
        if (!changed && out?.square === 'fountain' && (out.stalls ?? 0) >= 3) return undefined
        editOutside(candidate, { square: 'fountain', stalls: Math.max(3, out?.stalls ?? 0) })
        return {
          label: hearsUse
            ? `assign lively square uses (${targets.map((p) => p.id).join(', ')})`
            : `vary square fronts (${targets.map((p) => p.id).join(', ')}) with stalls`,
          state: candidate,
        }
      },
      () => {
        const out = scenery.outside && scenery.outside !== 'none' ? scenery.outside : undefined
        const squareTree = typeof scenery.trees === 'object' ? scenery.trees.square : undefined
        if (squareTree === 'oak' && out?.square === 'well' && (out.stalls ?? 0) >= 3 && out.lamps === true) {
          return undefined
        }
        const candidate = fresh()
        setTrees(candidate, { square: 'oak' })
        editOutside(candidate, { square: 'well', stalls: Math.max(3, out?.stalls ?? 0), lamps: true })
        return { label: 'plant square oak with well and stalls', state: candidate }
      },
    ])
  }

  if (issue === 'monotonous_street') {
    const basePool = streetPlots.length ? streetPlots : nonSitePlots
    const seedTargets = basePool
      .filter((p) => !isPinned(pinned, p, 'seed'))
      .filter((_, i) => i % 2 === 0)
      .slice(0, 4)
    const styleField = hearsUse ? 'use' : 'garden'
    const styleTargets = basePool
      .filter((p) => !isPinned(pinned, p, 'seed', styleField))
      .filter((_, i) => i % 2 === 0)
      .slice(0, 4)

    return nthCandidate(attempt, [
      () => {
        if (!seedTargets.length) return undefined
        const candidate = fresh()
        for (const [i, plot] of seedTargets.entries()) {
          editPlot(candidate, plot.id, (prev) => ({ ...prev, seed: (prev.seed ?? 1) + 7 + i * 3 }))
        }
        return {
          label: `swap seeds on ${seedTargets.length} street plots (${seedTargets.map((p) => p.id).join(', ')})`,
          state: candidate,
        }
      },
      () => {
        if (!styleTargets.length) return undefined
        const candidate = fresh()
        for (const [i, plot] of styleTargets.entries()) {
          editPlot(candidate, plot.id, (prev) => ({
            ...prev,
            seed: (prev.seed ?? 1) + 13 + i * 5,
            ...(hearsUse ? { use: STREET_USES[i % STREET_USES.length] } : { garden: GARDENS[i % GARDENS.length] }),
          }))
        }
        return {
          label: hearsUse
            ? `vary street uses and seeds on ${styleTargets.length} plots`
            : `vary street gardens and seeds on ${styleTargets.length} plots`,
          state: candidate,
        }
      },
      () => {
        const out = scenery.outside && scenery.outside !== 'none' ? scenery.outside : undefined
        if (!seedTargets.length && out?.avenue === 'round') return undefined
        const candidate = fresh()
        editOutside(candidate, { avenue: 'round' })
        for (const [i, plot] of seedTargets.entries()) {
          editPlot(candidate, plot.id, (prev) => ({ ...prev, seed: (prev.seed ?? 1) + 23 + i * 2 }))
        }
        return { label: 'add street avenue trees and vary street plot seeds', state: candidate }
      },
    ])
  }

  if (issue === 'weak_landmark') {
    const picks = candidateLandmarks(scenery)
    if (!picks.length) return undefined
    const withLandmark = (landmark: string): MutationCandidate<Scenery> => {
      const candidate = fresh()
      candidate.landmark = landmark
      if (candidate.city && !Object.values(candidate.changes ?? {}).includes('none')) {
        const parkBlock = grown.city?.blocks.find(
          (b) => b.id && b.is !== 'square' && !hasOwnChange(candidate, b.id) && !isPinned(pinned, b.id),
        )?.id
        if (parkBlock) candidate.changes = { ...candidate.changes, [parkBlock]: 'none' }
      }
      return { label: `set landmark to "${landmark}"`, state: candidate }
    }
    return nthCandidate(attempt, [
      () => withLandmark(picks[0]!),
      () => (picks[1] ? withLandmark(picks[1]) : undefined),
      () => {
        const target = [...squarePlots, ...nonSitePlots].find(
          (plot) => !isPinned(pinned, plot) && !hasOwnChange(scenery, plot.id),
        )
        if (!target) return undefined
        const candidate = fresh()
        const landmark = picks[0]!
        editPlot(candidate, target.id, (prev) => ({ ...prev, from: landmark }))
        return { label: `place "${landmark}" on prominent plot "${target.id}"`, state: candidate }
      },
    ])
  }

  if (issue === 'too_sparse') {
    const trees = treeCount(scenery.trees, grown)
    return nthCandidate(attempt, [
      () => {
        const next = Math.min(MOST_TREES, trees + 25)
        if (next <= trees && scenery.outside !== 'none') return undefined
        const candidate = fresh()
        setTrees(candidate, { count: next })
        if (candidate.outside === 'none') editOutside(candidate, { lamps: true, gardens: 'mixed' })
        return { label: `increase trees to ${next}`, state: candidate }
      },
      () => {
        const candidate = fresh()
        let changed = false
        if (candidate.village && candidate.village.houses < MOST_HOUSES) {
          candidate.village.houses = Math.min(MOST_HOUSES, candidate.village.houses + 6)
          changed = true
        } else if (candidate.city?.houses !== undefined && candidate.city.houses < MOST_HOUSES) {
          candidate.city.houses = Math.min(MOST_HOUSES, candidate.city.houses + 6)
          changed = true
        } else if (candidate.layout && typeof candidate.layout === 'object' && 'houses' in candidate.layout) {
          const current = candidate.layout.houses ?? grown.houses.length
          if (current < MOST_HOUSES) {
            candidate.layout.houses = Math.min(MOST_HOUSES, current + 6)
            changed = true
          }
        }
        const nextTrees = Math.min(MOST_TREES, trees + 20)
        if (nextTrees > trees) {
          setTrees(candidate, { count: nextTrees })
          changed = true
        }
        return changed ? { label: 'add houses and 20 trees to reduce sparsity', state: candidate } : undefined
      },
      () => {
        const out = scenery.outside && scenery.outside !== 'none' ? scenery.outside : undefined
        const nextTrees = Math.min(MOST_TREES, trees + 35)
        if (nextTrees <= trees && out?.avenue === 'round' && out.gardens === 'mixed' && out.lamps === true) {
          return undefined
        }
        const candidate = fresh()
        editOutside(candidate, { avenue: 'round', gardens: 'mixed', lamps: true })
        setTrees(candidate, { count: nextTrees })
        return { label: 'add street avenue trees, mixed gardens, and +35 trees', state: candidate }
      },
    ])
  }

  // too_dense
  return nthCandidate(attempt, [
    () => {
      const candidate = fresh()
      if (candidate.village && candidate.village.houses > 6) {
        const next = Math.max(4, candidate.village.houses - 5)
        candidate.village.houses = next
        return { label: `reduce village houses to ${next} for breathing room`, state: candidate }
      }
      if (candidate.city) {
        const openBlock = grown.city?.blocks.find(
          (b) =>
            b.id && b.is !== 'square' && b.is !== 'park' && !hasOwnChange(candidate, b.id) && !isPinned(pinned, b.id),
        )
        if (openBlock?.id) {
          candidate.changes = { ...candidate.changes, [openBlock.id]: 'none' }
          return { label: `open block "${openBlock.id}" as a park`, state: candidate }
        }
        if (candidate.city.houses !== undefined && candidate.city.houses > 6) {
          candidate.city.houses = Math.max(4, candidate.city.houses - 5)
          return { label: `reduce city houses to ${candidate.city.houses}`, state: candidate }
        }
      }
      if (candidate.layout && typeof candidate.layout === 'object' && 'houses' in candidate.layout) {
        const current = candidate.layout.houses ?? grown.houses.length
        if (current > 6) {
          candidate.layout.houses = Math.max(4, current - 5)
          return { label: `reduce layout houses to ${candidate.layout.houses} for breathing room`, state: candidate }
        }
      }
      const outer = nonSitePlots
        .filter((plot) => !hasOwnChange(candidate, plot.id) && !isPinned(pinned, plot))
        .slice(-2)
      if (!outer.length) return undefined
      for (const plot of outer) candidate.changes = { ...candidate.changes, [plot.id]: 'none' }
      return { label: `clear outer plots (${outer.map((p) => p.id).join(', ')}) for open space`, state: candidate }
    },
    () => {
      const current = treeCount(scenery.trees, grown)
      const nextTrees = Math.max(0, Math.round(current * 0.7))
      const out = scenery.outside && scenery.outside !== 'none' ? scenery.outside : undefined
      if (nextTrees >= current && out?.gardens === 'open') return undefined
      const candidate = fresh()
      if (nextTrees < current) setTrees(candidate, { count: nextTrees })
      editOutside(candidate, { gardens: 'open' })
      return {
        label: nextTrees < current ? `open gardens and thin trees to ${nextTrees}` : 'open gardens for breathing room',
        state: candidate,
      }
    },
    () => {
      const candidate = fresh()
      let changed = false
      if (candidate.village && candidate.village.houses > 6) {
        candidate.village.houses = Math.max(4, candidate.village.houses - 8)
        changed = true
      } else if (candidate.city?.houses !== undefined && candidate.city.houses > 6) {
        candidate.city.houses = Math.max(4, candidate.city.houses - 8)
        changed = true
      } else if (candidate.layout && typeof candidate.layout === 'object' && 'houses' in candidate.layout) {
        const current = candidate.layout.houses ?? grown.houses.length
        if (current > 6) {
          candidate.layout.houses = Math.max(4, current - 8)
          changed = true
        }
      }
      const out = scenery.outside && scenery.outside !== 'none' ? scenery.outside : undefined
      if (!changed && out?.gardens === 'open' && (out.stalls ?? 0) === 0) return undefined
      editOutside(candidate, { gardens: 'open', stalls: 0 })
      return { label: 'reduce house count and open gardens to relieve density', state: candidate }
    },
  ])
}

/**
 * Critique-guided local repair for a settlement (`Scenery`).
 * Never mutates the input `scenery`; returns the repaired `Scenery` and full step trace.
 */
export async function repairScenery(
  scenery: Scenery,
  decide: Decide,
  options: RepairSceneryOptions = {},
): Promise<RepairResult<Scenery, SceneryDefect>> {
  const { growOptions, render, samples, maxSteps, maxAttempts, minDrop, maxDefectRise, accept, signal } = options
  // Strip `only` at runtime too so layout-only growth can never bypass full scenery checks.
  const { only: _ignored, ...safeGrowOptions } = (growOptions ?? {}) as GrowOptions
  const memory = safeGrowOptions.memory ?? new SceneryMemory()
  const pinnedChanges = scenery.changes

  interface GrownEntry {
    grown?: Grown
    error?: string
    landmarkWarnings: Set<string>
    styleErrors: Set<string>
  }
  const cache = new WeakMap<Scenery, GrownEntry>()

  async function grow(candidate: Scenery): Promise<GrownEntry> {
    const cached = cache.get(candidate)
    if (cached) return cached
    const { grown, problems, style } = await growScenery(candidate, {
      ...safeGrowOptions,
      memory,
      ...(signal && { signal }),
    })
    const growErr = problems.find(({ severity }) => severity === 'error')
    const landmarkWarnings = new Set(
      problems.filter(({ path }) => path[0] === 'landmark').map(({ message }) => message),
    )
    const styleErrors = new Set(
      style
        .filter(({ severity }) => severity === 'error')
        .flatMap(({ message, plots }) => (plots.length ? plots.map((plot) => `${message}|${plot}`) : [message])),
    )
    const error = growErr?.message ?? (!grown ? style.find(({ severity }) => severity === 'error')?.message : undefined)
    const res: GrownEntry =
      !grown || error
        ? { error: error ?? 'could not grow scenery', landmarkWarnings, styleErrors }
        : { grown, landmarkWarnings, styleErrors }
    cache.set(candidate, res)
    return res
  }

  let currentLandmarkWarnings = new Set<string>()
  let currentStyleErrors = new Set<string>()

  return repairLoop<Scenery, SceneryDefect>({
    initial: scenery,
    maxSteps,
    maxAttempts,
    minDrop,
    maxDefectRise,
    accept,
    signal,
    diagnose: async (state, { signal: s }) => {
      const { grown, error } = await grow(state)
      if (!grown) throw new Error(`cannot diagnose invalid scenery: ${error}`)
      const summary = describeScenery(grown)
      const builtIds = new Set(grown.houses.map(({ id }) => id))
      const measures = measureLine(measureLayout(grown, builtIds))
      const text = `${summary}\nLayout measures: ${measures}.`
      const image = render ? await render(grown, state) : undefined
      return diagnoseWithDecide<SceneryDefect>({
        state: text,
        image,
        instructions:
          'Inspect this settlement. What is the single biggest scenery or urban composition defect, if any?',
        criteria: SCENERY_DEFECT_CRITERIA,
        decide,
        samples,
        signal: s,
      })
    },
    mutate: async (state, issue, attempt) => {
      const { grown, landmarkWarnings, styleErrors } = await grow(state)
      if (!grown) return undefined
      currentLandmarkWarnings = landmarkWarnings
      currentStyleErrors = styleErrors
      return mutateScenery(state, grown, issue, attempt, pinnedChanges)
    },
    check: async (candidate) => {
      const { grown, error, landmarkWarnings, styleErrors } = await grow(candidate)
      if (!grown) return { ok: false, reason: error }
      const addedStyle = [...styleErrors].filter((msg) => !currentStyleErrors.has(msg))
      if (addedStyle.length) return { ok: false, reason: `introduced style error: ${addedStyle[0]!.split('|')[0]}` }
      const added = [...landmarkWarnings].filter((msg) => !currentLandmarkWarnings.has(msg))
      if (added.length) return { ok: false, reason: `introduced landmark warning: ${added[0]}` }
      return { ok: true }
    },
  })
}
