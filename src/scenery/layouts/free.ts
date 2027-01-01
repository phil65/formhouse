import { changedHouse } from '../../house/changes.js'
import { checkHouse } from '../../house/check.js'
import { entries } from '../../house/find.js'
import type { Fault } from '../../house/problem.js'
import type { Changes, House } from '../../house/schema.js'
import { forOthers } from '../insides/changes.js'
import { inChanges } from '../household.js'
import type { Layout } from '../layout.js'
import { deepOverlap, groundOf, inWater, occupies, through } from '../regions.js'
import type { Plot, PlotChange, Region, Scenery } from '../schema.js'
import type { Drawn } from './types.js'

/** What can move the ground is known before any files are read. Only looks and future interiors wait. */
function prepare(plot: Plot, change: PlotChange, house: House, faults: Fault[]): PlotChange {
  if (!change.changes) return change
  const known = new Set(entries(house).map((item) => item.id))
  const now: Changes = {},
    later: Changes = {}
  for (const [id, own] of Object.entries(change.changes)) {
    if (!known.has(id)) later[id] = own
    else if (own === 'none') now[id] = own
    else {
      const { look, ...rest } = own
      if (look !== undefined) later[id] = { look }
      if (Object.keys(rest).length) now[id] = rest
    }
  }
  const done = changedHouse(
    forOthers(house, now),
    now,
    (next) => checkHouse(next, { placement: false }).find((f) => f.severity === 'error')?.message,
  )
  for (const { change: path, message } of done.faults)
    faults.push({
      code: 'free-change',
      id: plot.id,
      item: change.changes,
      key: path[0],
      severity: 'warning',
      message: inChanges(plot.id, `"${path.join('.')}": ${message}`),
    })
  return { ...change, house: done.house, changes: later }
}

export function freePlots(plots: Plot[], scenery: Scenery) {
  const free = plots.filter((p) => p.free)
  if (!free.length) return
  const used: Plot[] = [],
    regions: Region[] = [],
    faults: Fault[] = []
  const prepared = new Map<string, PlotChange>()
  for (const plot of free) {
    const { id } = plot
    const change = scenery.changes?.[id]
    if (change === 'none') continue
    if (!change?.house || !change.inPlot) {
      faults.push({
        code: 'free-house',
        id,
        item: plot,
        key: 'free',
        message: `layout: give "${id}" a finished house with inPlot: true in changes`,
      })
      continue
    }
    const ready = prepare(plot, change, change.house, faults)
    const region = groundOf(plot, ready.house!)
    if (!region) {
      faults.push({
        code: 'free-ground',
        id,
        item: change,
        key: 'house',
        message: `changes "${id}": give it a ground room, outside wall or shell part touching the ground`,
      })
      continue
    }
    prepared.set(id, ready)
    used.push(plot)
    regions.push(region)
  }
  regions.sort((a, b) => a.area - b.area || (a.id < b.id ? -1 : 1))
  return { used, regions, prepared, faults }
}

export function freeFaults(drawing: Drawn, { free, ways, water, size, streets }: Layout): Fault[] {
  if (!free) return []
  const { regions } = free
  const faults = [...free.faults]
  const lines = [...ways, ...(streets?.rails ?? []), ...(streets?.canals ?? [])]
  for (const [i, region] of regions.entries()) {
    const { id } = region
    const item = drawing.plots!.find((p) => p.id === id)!
    const fault = (code: string, message: string, other?: string, severity: 'error' | 'warning' = 'error') =>
      faults.push({ code, id, other, item, key: 'at', severity, message: 'layout: ' + message })
    if (region.bounds.some((v) => Math.abs(v) >= size / 2))
      fault('bounds', `keep the ground of "${id}" within the place`)
    for (const { id: other, line } of lines)
      if (through(region, line))
        fault('free-crossing', `the centre line of "${other}" goes through "${id}"`, other, 'warning')
    for (const other of regions.slice(0, i))
      if (deepOverlap(region, other))
        fault('free-overlap', `"${id}" and "${other.id}" overlap by more than 0.5 m`, other.id, 'warning')
    for (const body of water?.waters ?? [])
      if (body.kind !== 'canal' && inWater(region, body.outline))
        fault('free-water', `keep "${id}" clear of "${body.id}" or leave that water out`, body.id)
    for (const deck of water?.bridges ?? [])
      if (occupies(region, deck))
        faults.push({
          code: 'bridge-space',
          id: deck.way,
          other: id,
          item: drawing.ways[ways.findIndex((w) => w.id === deck.way)],
          key: 'line',
          message: `layout: keep the bridge of "${deck.way}" clear of "${id}"`,
        })
  }
  return faults
}
