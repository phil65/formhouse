import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { corners, farFrom, meet, onPlan } from '../src/scenery/box.js'
import { nearestOn } from '../src/scenery/ground.js'
import { depthAt, freezeLayout, growScenery, heightAt, type Scenery } from '../src/scenery/index.js'
import { betweenGardens, neighbours } from '../src/scenery/layouts/bends.js'
import { clearOf } from '../src/scenery/layouts/plots.js'

const only = { only: 'layout' } as const

for (const [kind, is] of [
  ['old-town', 'axis'],
  ['hill-town', 'hilltop'],
  ['canals', 'quay'],
  ['garden-suburb', 'green'],
  ['medina', 'court'],
] as const)
  test(
    kind + ' keeps a planted site facing a way, even with a way of the same name',
    async () => {
      const file = { style: 'fachwerk', seed: 3, layout: { kind, houses: 8, names: [is] }, water: 'river' }
      const { grown, problems } = await growScenery(file)
      expect(problems).toEqual([])
      const { layout, plots, ways, trees } = grown!
      const site = layout!.sites!.find((s) => s.is === is)!
      expect(site.id).not.toBe(ways[0]!.id)
      expect(site.half[0]).toBeGreaterThanOrEqual(9)
      expect(site.half[1]).toBeGreaterThanOrEqual(6)
      expect(clearOf({ ...layout!, sites: layout!.sites!.filter((s) => s !== site) })(site)).toBe(true)
      expect(plots.some((p) => meet(site, p))).toBe(false)
      expect(corners(site).every((p) => depthAt(grown!, p) === 0)).toBe(true)
      const front = onPlan(site, [0, -site.half[1]])
      expect(ways.some((w) => nearestOn(w.line, front).far - w.wide / 2 < 1.5)).toBe(true)
      expect(trees.some((t) => farFrom(site, t.at) === 0)).toBe(true)
      if (is === 'hilltop') expect(heightAt(grown!, site.at)).toBeGreaterThan(heightAt(grown!, [0, 0]) - 1)
      const kept = await growScenery({ ...file, layout: freezeLayout(grown!) })
      expect(kept.grown).toEqual(grown)
    },
    20000,
  )

for (const [kind, style, seed, spot] of [
  ['garden-suburb', 'suburb', 2, 'green'],
  ['canals', 'harbour', 1, 'quay'],
] as const)
  test(kind + ' leaves room for the beach beyond the park and the last crossing', async () => {
    const file = { style, seed, water: 'sea', ground: { size: 220 }, layout: { kind, houses: 20 } }
    const { grown, problems } = await growScenery(file, only)
    expect(problems).toEqual([])
    expect(grown!.layout!.sites!.some((site) => site.is === spot)).toBe(true)
    expect(grown!.water!.waters.some((w) => w.kind === 'sea')).toBe(true)
  })

for (let seed = 1; seed <= 12; seed++)
  test('the seaside hill has room for a town and settles both the summit and the gate, seed ' + seed, async () => {
    const file = { style: 'coast', seed, water: 'sea', layout: { kind: 'hill-town', houses: 105 } }
    const { grown, used, problems } = await growScenery(file, only)
    expect(problems).toEqual([])
    expect(used).toHaveLength(105)
    const first = grown!.plots.slice(0, 20)
    expect(first.some((p) => p.height <= 6)).toBe(true)
    expect(first.some((p) => p.height > 20)).toBe(true)
  })

test('garden borders meet across the wide ends of bends', async () => {
  const { grown } = await growScenery({ seed: 3, style: 'suburb', layout: 'garden-suburb' })
  const gardens = new Map(grown!.outside!.gardens.map((g) => [g.id, g.border?.lines]))
  const joined = [...neighbours(grown!.plots.slice(0, 90))].filter(([a, b]) => {
    const back = betweenGardens(a, b, 1)
    return (
      back.half[0] > 5 && [a, b].every((p) => gardens.get(p.id)?.some((line) => nearestOn(line, back.at).far < 0.03))
    )
  })
  expect(joined.length).toBeGreaterThan(0)
}, 20000)

test('a small harbour has a promenade past the last house', async () => {
  const { grown } = await growScenery({ style: 'harbour', seed: 1, layout: { kind: 'canals', houses: 20 } })
  const outer = grown!.layout!.canals!.find((c) => c.id === 'outer-canal')!
  const trees = grown!.trees.filter((t) => Math.abs(nearestOn(outer.line, t.at).far - outer.wide / 2 - 9) < 0.01)
  expect(trees.length).toBeGreaterThan(15)
  expect(trees.every((t) => depthAt(grown!, t.at) === 0)).toBe(true)
}, 20000)

test('the post town has two rows of adjoining plots on Kiso Road', async () => {
  const text = readFileSync(new URL('../examples/post-town.scenery.yaml', import.meta.url), 'utf8')
  const file = Bun.YAML.parse(text) as Scenery
  const { grown, problems } = await growScenery({ ...file, look: undefined }, only)
  expect(problems).toEqual([])
  expect(grown!.ways).toHaveLength(1)
  for (const side of [-1, 1]) {
    const row = grown!.plots
      .slice(0, 46)
      .filter((p) => Math.sign(p.at[0]) === side)
      .sort((a, b) => a.at[1] - b.at[1])
    expect(row).toHaveLength(23)
    for (const [i, p] of row.entries()) {
      expect(p.way).toBe('kiso-road')
      if (!i) continue
      const previous = row[i - 1]!
      expect(p.at[0]).toBe(previous.at[0])
      expect(p.at[1] - previous.at[1] - p.half[0] - previous.half[0]).toBeLessThan(0.01)
    }
  }
})
