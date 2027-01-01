#!/usr/bin/env bun
/**
 * Run the curated real-world geo evaluation suite with local Overpass caching, recall scorecards,
 * regression diffs against `demo/eval-history.json`, and optional milestone recording.
 *
 * Usage:
 *   bun scripts/geo-eval.ts                          # run all 16 places (cached in out/geo-eval/cache/)
 *   bun scripts/geo-eval.ts --slope                  # same places on a synthetic 4% east, 2% north grade
 *   bun scripts/geo-eval.ts --only cologne-dom       # run one or more comma-separated place ids
 *   bun scripts/geo-eval.ts --refresh                # re-fetch Overpass JSON instead of using cache
 *   bun scripts/geo-eval.ts --record "Milestone"     # append/update milestone in demo/eval-history.json
 *   bun scripts/geo-eval.ts --save-scenery           # write out/geo-eval/scenery/<id>.scenery.json for formshot
 */
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  diffMetrics,
  EVAL_PLACES,
  evaluateScene,
  OVERPASS_ENDPOINTS,
  totalErrorsOf,
  type EvalHistory,
  type EvalMetrics,
  type EvalMilestone,
  type EvalPlace,
} from '../demo/geo-eval-core.js'
import { bboxFromCenter, overpassRequest, parseOverpass, type OverpassResponse } from '../src/geo/index.js'

const ROOT = resolve(import.meta.dir, '..')
const HISTORY_PATH = resolve(ROOT, 'demo/eval-history.json')
const CACHE_DIR = resolve(ROOT, 'out/geo-eval/cache')
const SCENERY_DIR = resolve(ROOT, 'out/geo-eval/scenery')

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(name)
const opt = (name: string) => {
  const i = args.indexOf(name)
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined
}

const slope = flag('--slope')
const refresh = flag('--refresh')
const saveScenery = flag('--save-scenery')
const recordNote = opt('--record')
const onlyRaw = opt('--only')
const onlyIds = onlyRaw ? new Set(onlyRaw.split(',').map((s) => s.trim())) : undefined

function loadHistory(): EvalHistory {
  if (!existsSync(HISTORY_PATH)) return { version: 1, milestones: [] }
  return JSON.parse(readFileSync(HISTORY_PATH, 'utf8')) as EvalHistory
}

function currentCommit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim()
  } catch {
    return 'local'
  }
}

async function fetchOverpassCached(place: EvalPlace): Promise<OverpassResponse> {
  mkdirSync(CACHE_DIR, { recursive: true })
  const cacheFile = resolve(CACHE_DIR, `${place.id}.json`)
  if (!refresh && existsSync(cacheFile)) {
    return JSON.parse(readFileSync(cacheFile, 'utf8')) as OverpassResponse
  }
  const bbox = bboxFromCenter(place.coords, Math.round(place.size * 0.56))
  const req = overpassRequest(bbox, { timeout: 25 })
  let lastError = 'Overpass request failed'
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, { method: req.method, headers: req.headers, body: req.body })
      if (!res.ok) {
        lastError = `${new URL(endpoint).host} HTTP ${res.status}`
        continue
      }
      const data = (await res.json()) as OverpassResponse
      if (Array.isArray(data?.elements)) {
        writeFileSync(cacheFile, JSON.stringify(data))
        // Polite spacing between live Overpass requests.
        await new Promise((r) => setTimeout(r, 1100))
        return data
      }
      lastError = `${new URL(endpoint).host} invalid payload`
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
    }
  }
  throw new Error(lastError)
}

function fmtDelta(d: number | null, suffix = '%'): string {
  if (d === null || d === 0) return ''
  return ` (${d > 0 ? '+' : ''}${d}${suffix})`
}

function pad(text: string, width: number): string {
  return text.length >= width ? text.slice(0, width) : text + ' '.repeat(width - text.length)
}

async function main(): Promise<void> {
  const places = onlyIds ? EVAL_PLACES.filter((p) => onlyIds.has(p.id)) : [...EVAL_PLACES]
  if (!places.length) {
    console.error('No matching places found.')
    process.exit(1)
  }

  const history = loadHistory()
  const baseline = slope ? undefined : history.milestones.at(-1)
  const results: Record<string, EvalMetrics> = {}
  let regressions = 0
  let failures = 0

  console.log(
    `\nRunning geo-eval on ${places.length} place(s)${baseline ? ` vs baseline ${baseline.commit} (${baseline.date})` : ''}:\n`,
  )
  console.log(
    `${pad('Place', 28)} ${pad('Grown', 10)} ${pad('Area %', 14)} ${pad('Road %', 14)} ${pad('Park %', 13)} ${pad('Rail %', 11)} ${pad('POI', 5)} ${pad('Tree', 5)} ${pad('Err', 5)} ms`,
  )
  console.log('-'.repeat(104))

  if (saveScenery) mkdirSync(SCENERY_DIR, { recursive: true })

  for (const place of places) {
    try {
      const raw = await fetchOverpassCached(place)
      const origin = { lon: place.coords[0], lat: place.coords[1], elevation: 0 }
      const t0 = performance.now()
      const scene = parseOverpass(raw, { origin })
      const { result, metrics, grown } = await evaluateScene(place, scene, undefined, t0, slope)
      if (slope && !grown?.ways.some((w) => w.levels?.some((z) => z !== w.levels![0])))
        throw Error('No relief survived the import')
      results[place.id] = metrics
      if (saveScenery) {
        writeFileSync(resolve(SCENERY_DIR, `${place.id}.scenery.json`), `${JSON.stringify(result.scenery, null, 2)}\n`)
      }

      const prev = baseline?.places[place.id]
      const delta = prev ? diffMetrics(metrics, prev) : undefined
      if (delta?.hasRegression) regressions++
      const errs = totalErrorsOf(metrics)
      if (errs > 0) failures++

      const bldg = `${metrics.buildingAreaRecallPct}%${delta ? fmtDelta(delta.buildingAreaRecallPct) : ''}`
      const road = `${metrics.streetRecallPct}%${delta ? fmtDelta(delta.streetRecallPct) : ''}`
      const park =
        metrics.sourceOpenAreaM2 > 100 ? `${metrics.openRecallPct}%${delta ? fmtDelta(delta.openRecallPct) : ''}` : '—'
      const rail =
        metrics.railRecallPct !== null ? `${metrics.railRecallPct}%${delta ? fmtDelta(delta.railRecallPct) : ''}` : '—'
      const mark = delta?.hasRegression ? ' !' : ''
      console.log(
        `${pad(place.id, 28)} ${pad(metrics.placedBuildings + '/' + metrics.sourceBuildingsInBounds, 10)} ${pad(bldg, 14)} ${pad(road, 14)} ${pad(park, 13)} ${pad(rail, 11)} ${pad(String(metrics.placedThings), 5)} ${pad(String(metrics.placedTrees), 5)} ${pad(String(errs), 5)} ${metrics.elapsedMs}${mark}`,
      )
      const eligible = metrics.eligibleBuildings!
      console.log(
        `  ${metrics.placedBuildings}/${eligible} eligible${metrics.placedBuildings < eligible * 0.95 ? ' BELOW 95%' : ''}`,
      )
      for (const b of metrics.missingBuildings ?? []) console.log(`    ${b.sourceId}: ${b.reason}`)
    } catch (err) {
      failures++
      console.log(`${pad(place.id, 28)} ERROR: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const all = Object.values(results)
  if (all.length) {
    const total = all.reduce((n, m) => n + m.sourceBuildingsInBounds, 0)
    const grown = all.reduce((n, m) => n + m.placedBuildings, 0)
    console.log(`Grown ${grown}/${total} (${((100 * grown) / total).toFixed(1)}%)`)
    const avg = (fn: (m: EvalMetrics) => number) => Math.round(all.reduce((s, m) => s + fn(m), 0) / all.length)
    console.log('-'.repeat(104))
    console.log(
      `Summary: ${all.length}/${places.length} succeeded · avg bldg ${avg((m) => m.buildingAreaRecallPct)}% · avg road ${avg((m) => m.streetRecallPct)}% · ${failures} error(s) · ${regressions} regression(s)\n`,
    )
  }

  if (recordNote !== undefined) {
    if (slope || failures || all.length !== EVAL_PLACES.length) {
      console.error('Only a complete flat evaluation without errors can be recorded.')
      process.exit(1)
    }
    const commit = currentCommit()
    const date = new Date().toISOString().slice(0, 10)
    const milestone: EvalMilestone = {
      id: `${date}-${commit}`,
      commit,
      date,
      note: recordNote || `Eval snapshot ${commit}`,
      places: results,
    }
    const idx = history.milestones.findIndex((m) => m.commit === commit)
    if (idx >= 0) history.milestones[idx] = milestone
    else history.milestones.push(milestone)
    writeFileSync(HISTORY_PATH, `${JSON.stringify(history, null, 2)}\n`)
    console.log(`Recorded milestone ${milestone.id} (${Object.keys(results).length} places) -> demo/eval-history.json`)
  }
}

void main()
