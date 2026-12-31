/**
 * Concrete Pattern 4 adapter for a settlement (`Scenery`): diagnoses place weaknesses from `describeScenery` +
 * `measureLayout` (plus an optional host-supplied `render` picture), applies targeted local mutations (`changes`,
 * `outside`, `landmark`, `trees`, house counts — never throwing away the whole town), and gates every candidate on
 * `checkScenery` + `growScenery` + strict defect probability reduction.
 */
import { describeScenery } from '../describe.js'
import { MOST_TREES } from '../foliage.js'
import { type GrowOptions, growScenery, SceneryMemory } from '../grow.js'
import { measureLayout, measureLine } from '../measure.js'
import { type Grown, MOST_HOUSES, type PlotChange, type Scenery } from '../schema.js'
import { SHIPPED } from '../styles/index.js'
import type { UseName } from '../uses.js'
import type { Decide, Stop } from '../sentence/answers.js'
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
  /** Options forwarded to `growScenery` (e.g. `styleOf`, `read`, `memory`, `usePriors`). */
  growOptions?: GrowOptions
  /** Optional host renderer returning a base64 PNG/JPEG or data URL of the grown place for visual diagnosis. */
  render?: (grown: Grown, scenery: Scenery) => Promise<string>
  /** Maximum repair steps. Default `4`. */
  maxSteps?: number
  /** Maximum local mutation attempts per step. Default `3`. */
  maxAttempts?: number
  /** Minimum probability drop to accept a mutation. Default `0.02`. */
  minDrop?: number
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
  return trees?.count ?? grown.trees.length
}

const hasOwnChange = (scenery: Scenery, id: string): boolean =>
  scenery.changes !== undefined && Object.hasOwn(scenery.changes, id)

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
): MutationCandidate<Scenery> | undefined {
  const candidate = structuredClone(scenery)
  const hearsUse = styleHearsUse(candidate.style)
  const nonSitePlots = grown.plots.filter((plot) => !plot.site && grown.houses.some((h) => h.id === plot.id))
  const squarePlots = nonSitePlots.filter((plot) => !plot.way || plot.id.startsWith('square-'))
  const streetPlots = nonSitePlots.filter((plot) => plot.way !== undefined)

  if (issue === 'bare_square') {
    if (attempt === 0) {
      const currentStalls = candidate.outside && candidate.outside !== 'none' ? (candidate.outside.stalls ?? 0) : 0
      editOutside(candidate, {
        square: 'fountain',
        stalls: Math.min(5, Math.max(2, currentStalls + 2)),
        lamps: true,
        signposts: true,
      })
      return { label: 'add fountain, market stalls and lamps on square', state: candidate }
    }
    if (attempt === 1) {
      const targets = (squarePlots.length ? squarePlots : nonSitePlots).slice(0, 3)
      if (!targets.length) return undefined
      for (const [i, plot] of targets.entries()) {
        editPlot(candidate, plot.id, (prev) => ({
          ...prev,
          ...(hearsUse ? { use: SQUARE_USES[i % SQUARE_USES.length] } : { seed: (prev.seed ?? 1) + i + 2 }),
        }))
      }
      editOutside(candidate, { square: 'fountain', stalls: 3 })
      return {
        label: hearsUse
          ? `assign lively square uses (${targets.map((p) => p.id).join(', ')})`
          : `vary square fronts (${targets.map((p) => p.id).join(', ')}) with stalls`,
        state: candidate,
      }
    }
    if (attempt === 2) {
      setTrees(candidate, { square: 'oak' })
      editOutside(candidate, { square: 'well', stalls: 3, lamps: true })
      return { label: 'plant square oak with well and stalls', state: candidate }
    }
    return undefined
  }

  if (issue === 'monotonous_street') {
    const targets = (streetPlots.length ? streetPlots : nonSitePlots).filter((_, i) => i % 2 === 0).slice(0, 4)
    if (!targets.length) return undefined
    if (attempt === 0) {
      for (const [i, plot] of targets.entries()) {
        editPlot(candidate, plot.id, (prev) => ({ ...prev, seed: (prev.seed ?? 1) + 7 + i * 3 }))
      }
      return {
        label: `swap seeds on ${targets.length} street plots (${targets.map((p) => p.id).join(', ')})`,
        state: candidate,
      }
    }
    if (attempt === 1) {
      for (const [i, plot] of targets.entries()) {
        editPlot(candidate, plot.id, (prev) => ({
          ...prev,
          seed: (prev.seed ?? 1) + 13 + i * 5,
          ...(hearsUse ? { use: STREET_USES[i % STREET_USES.length] } : { garden: GARDENS[i % GARDENS.length] }),
        }))
      }
      return {
        label: hearsUse
          ? `vary street uses and seeds on ${targets.length} plots`
          : `vary street gardens and seeds on ${targets.length} plots`,
        state: candidate,
      }
    }
    if (attempt === 2) {
      editOutside(candidate, { avenue: 'round' })
      for (const [i, plot] of targets.entries()) {
        editPlot(candidate, plot.id, (prev) => ({ ...prev, seed: (prev.seed ?? 1) + 23 + i * 2 }))
      }
      return { label: 'add street avenue trees and vary street plot seeds', state: candidate }
    }
    return undefined
  }

  if (issue === 'weak_landmark') {
    const picks = candidateLandmarks(candidate)
    if (!picks.length) return undefined
    if (attempt === 0 || attempt === 1) {
      const landmark = picks[attempt] ?? picks[0]!
      candidate.landmark = landmark
      if (candidate.city && !Object.values(candidate.changes ?? {}).includes('none')) {
        const parkBlock = grown.city?.blocks.find(
          (b) => b.id && b.is !== 'square' && !hasOwnChange(candidate, b.id),
        )?.id
        if (parkBlock) candidate.changes = { ...candidate.changes, [parkBlock]: 'none' }
      }
      return { label: `set landmark to "${landmark}"`, state: candidate }
    }
    if (attempt === 2) {
      const landmark = picks[0]!
      const target = squarePlots[0] ?? nonSitePlots[0]
      if (!target) return undefined
      editPlot(candidate, target.id, (prev) => ({ ...prev, from: landmark }))
      return { label: `place "${landmark}" on prominent plot "${target.id}"`, state: candidate }
    }
    return undefined
  }

  if (issue === 'too_sparse') {
    const trees = treeCount(candidate.trees, grown)
    if (attempt === 0) {
      setTrees(candidate, { count: Math.min(MOST_TREES, trees + 25) })
      if (candidate.outside === 'none') editOutside(candidate, { lamps: true, gardens: 'mixed' })
      return { label: `increase trees to ${Math.min(MOST_TREES, trees + 25)}`, state: candidate }
    }
    if (attempt === 1) {
      if (candidate.village) {
        candidate.village.houses = Math.min(MOST_HOUSES, candidate.village.houses + 6)
      } else if (candidate.city?.houses !== undefined) {
        candidate.city.houses = Math.min(MOST_HOUSES, candidate.city.houses + 6)
      } else if (candidate.layout && typeof candidate.layout === 'object' && 'houses' in candidate.layout) {
        const current = candidate.layout.houses ?? grown.houses.length
        candidate.layout.houses = Math.min(MOST_HOUSES, current + 6)
      }
      setTrees(candidate, { count: Math.min(MOST_TREES, trees + 20) })
      return { label: 'add houses and 20 trees to reduce sparsity', state: candidate }
    }
    if (attempt === 2) {
      editOutside(candidate, { avenue: 'round', gardens: 'mixed', lamps: true })
      setTrees(candidate, { count: Math.min(MOST_TREES, trees + 35) })
      return { label: 'add street avenue trees, mixed gardens, and +35 trees', state: candidate }
    }
    return undefined
  }

  // too_dense
  if (attempt === 0) {
    if (candidate.village && candidate.village.houses > 6) {
      const next = Math.max(4, candidate.village.houses - 5)
      candidate.village.houses = next
      return { label: `reduce village houses to ${next} for breathing room`, state: candidate }
    }
    if (candidate.city) {
      const openBlock = grown.city?.blocks.find(
        (b) => b.id && b.is !== 'square' && b.is !== 'park' && !hasOwnChange(candidate, b.id),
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
    const outer = nonSitePlots.filter((plot) => !hasOwnChange(candidate, plot.id)).slice(-2)
    if (outer.length) {
      for (const plot of outer) candidate.changes = { ...candidate.changes, [plot.id]: 'none' }
      return { label: `clear outer plots (${outer.map((p) => p.id).join(', ')}) for open space`, state: candidate }
    }
    return undefined
  }
  if (attempt === 1) {
    const current = treeCount(candidate.trees, grown)
    const nextTrees = Math.max(0, Math.round(current * 0.7))
    if (nextTrees < current) setTrees(candidate, { count: nextTrees })
    editOutside(candidate, { gardens: 'open' })
    return {
      label: nextTrees < current ? `open gardens and thin trees to ${nextTrees}` : 'open gardens for breathing room',
      state: candidate,
    }
  }
  if (attempt === 2) {
    if (candidate.village && candidate.village.houses > 6) {
      candidate.village.houses = Math.max(4, candidate.village.houses - 8)
    } else if (candidate.city?.houses !== undefined && candidate.city.houses > 6) {
      candidate.city.houses = Math.max(4, candidate.city.houses - 8)
    }
    editOutside(candidate, { gardens: 'open', stalls: 0 })
    return { label: 'reduce house count and open gardens to relieve density', state: candidate }
  }
  return undefined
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
  const { growOptions, render, maxSteps, maxAttempts, minDrop, accept, signal } = options
  const memory = growOptions?.memory ?? new SceneryMemory()
  const cache = new WeakMap<Scenery, { grown?: Grown; error?: string }>()

  async function grow(candidate: Scenery, isCandidate = false): Promise<{ grown?: Grown; error?: string }> {
    const cached = cache.get(candidate)
    if (cached) return cached
    // Let `growScenery` validate (supporting host-supplied `growOptions.styleOf`) and build in one pass.
    const { grown, problems, style } = await growScenery(candidate, {
      ...growOptions,
      memory,
      ...(signal && { signal }),
    })
    const growErr = problems.find(({ severity }) => severity === 'error')
    const styleErr = style.find(({ severity }) => severity === 'error')
    const landmarkWarn =
      isCandidate && candidate.landmark !== scenery.landmark
        ? problems.find(({ path }) => path[0] === 'landmark')
        : undefined
    const error = growErr?.message ?? styleErr?.message ?? landmarkWarn?.message
    const res = !grown || error ? { error: error ?? 'could not grow scenery' } : { grown }
    cache.set(candidate, res)
    return res
  }

  return repairLoop<Scenery, SceneryDefect>({
    initial: scenery,
    maxSteps,
    maxAttempts,
    minDrop,
    accept,
    signal,
    diagnose: async (state, { signal: s }) => {
      const { grown, error } = await grow(state, state !== scenery)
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
        signal: s,
      })
    },
    mutate: async (state, issue, attempt) => {
      const { grown } = await grow(state, state !== scenery)
      if (!grown) return undefined
      return mutateScenery(state, grown, issue, attempt)
    },
    check: async (candidate) => {
      const { grown, error } = await grow(candidate, true)
      return grown ? { ok: true } : { ok: false, reason: error }
    },
  })
}
