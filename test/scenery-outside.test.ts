import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildScenery, MaterialLibrary } from '../src/build/index.js'
import type { P2 } from '../src/index.js'
import { corners, farFrom, meet, onPlan } from '../src/scenery/box.js'
import { nearestOn } from '../src/scenery/ground.js'
import { footOf } from '../src/scenery/outside/foot.js'
import { Site } from '../src/scenery/outside/site.js'
import { signposts } from '../src/scenery/outside/things.js'
import { layoutOf } from '../src/scenery/layout.js'
import {
  checkScenery,
  checkStyledHouse,
  describeScenery,
  freezeScenery,
  GROUND_KINDS,
  type Grown,
  growScenery,
  type Scenery,
  SCENERY_SCHEMA,
  SceneryMemory,
  styleText,
} from '../src/scenery/index.js'

const lib = new MaterialLibrary()
const village = (more: Partial<Scenery> = {}): Scenery => ({
  seed: 7,
  style: 'fachwerk',
  ground: { size: 240, hills: 4 },
  village: { houses: 14, ways: ['Mill Lane', 'Church Way'] },
  ...more,
})
const growth = async (scenery: Scenery, read?: (name: string) => string | null) => {
  const { grown, problems, style } = await growScenery(scenery, read ? { read } : {})
  expect(style).toEqual([])
  return { grown: grown!, outside: grown!.outside!, said: problems.map(({ message }) => message) }
}
const grow = async (more?: Partial<Scenery>) => (await growth(village(more))).grown
/** Points along a line, close to each other. */
const pointsOn = (line: P2[]): P2[] =>
  line.slice(1).flatMap((b, i) => {
    const a = line[i]!
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3)
    return Array.from({ length: count + 1 }, (_, k): P2 => [
      a[0] + ((b[0] - a[0]) * k) / count,
      a[1] + ((b[1] - a[1]) * k) / count,
    ])
  })
const offWays = ({ ways }: Grown, p: P2) => Math.min(...ways.map(({ line, wide }) => nearestOn(line, p).far - wide / 2))

const full = await Promise.all(
  GROUND_KINDS.map(async (kind) => ({ kind, grown: await grow({ ground: { kind, size: 240, hills: 4 } }) })),
)

describe('what stands around the houses', () => {
  test('moves nothing that was there: only trees in its way are gone', async () => {
    for (const { kind, grown } of full) {
      const { outside, trees, ...bare } = await grow({ ground: { kind, size: 240, hills: 4 }, outside: 'none' })
      expect(outside).toEqual({ pieces: {}, things: [], gardens: [], fields: [] })
      const { outside: _, trees: now, ...rest } = grown
      expect(rest).toEqual(bare)
      const old = now.filter(({ way }) => !way)
      const known = trees.map((tree) => JSON.stringify(tree))
      expect(old.every((tree) => known.includes(JSON.stringify(tree)))).toBe(true)
      expect(trees.length - old.length).toBeLessThan(12)
    }
  })

  test('is there without a word about it, as it suits the ground', () => {
    for (const { kind, grown } of full) {
      const { things, gardens, fields, pieces } = grown.outside!
      const ids = things.map(({ id }) => id)
      expect(new Set(ids).size).toBe(ids.length)
      expect(ids).toEqual(
        expect.arrayContaining(['bench-1', 'mill-lane-signpost', 'church-way-lamp-1', 'square-lamp-1']),
      )
      expect(ids.some((id) => id === 'well' || id === 'fountain')).toBe(true)
      for (const { piece } of things) expect(pieces[piece]!.parts.length).toBeGreaterThan(3)
      expect(fields.length > 0).toBe(kind === 'meadow')
      expect(gardens.filter(({ path }) => path).length).toBeGreaterThan(6)
      expect(gardens.some(({ border }) => border)).toBe(kind !== 'desert')
      expect(new Set(grown.trees.filter(({ way }) => way).map((tree) => tree.kind)).size).toBe(1)
      // A lamp says where its light is, and only a lamp.
      for (const { id, light, height } of things) {
        expect(light !== undefined).toBe(/-lamp-\d+$/.test(id))
        if (light) expect(light[2] - height).toBeGreaterThan(2)
      }
    }
  })

  test('stands in no way, in no house and not in each other', () => {
    for (const { grown } of full) {
      const { things, gardens, fields, pieces } = grown.outside!
      // A signpost stands at one end of itself.
      for (const { piece, at, rotation } of things) {
        const [west, south, east, north] = footOf(pieces[piece]!.parts)
        const foot = onPlan({ at, rotation }, [(west + east) / 2, (south + north) / 2])
        if (east - west < 0.4) expect(offWays(grown, foot)).toBeGreaterThan(0.2)
        for (const house of grown.houses) expect(farFrom(house, foot)).toBeGreaterThan(0.3)
      }
      const avenue = grown.trees.filter(({ way }) => way).map(({ at }) => ({ at, rotation: 0, half: [0.2, 0.2] as P2 }))
      const all = [...things, ...avenue]
      for (const [i, thing] of all.entries()) {
        if (Math.min(...thing.half) < 0.5) expect(offWays(grown, thing.at)).toBeGreaterThan(0.2)
        for (const house of grown.houses) expect(farFrom(house, thing.at)).toBeGreaterThan(0.3)
        for (const other of all.slice(i + 1)) {
          // The arm of a signpost is above all heads.
          if (![thing, other].some((one) => 'id' in one && /signpost/.test(one.id as string)))
            expect(meet(thing, other)).toBe(false)
        }
      }
      for (const { id, border, path, gate, bed } of gardens) {
        // A gate is held by its border, and a bed lies inside it.
        if (gate) expect(Math.min(...border!.lines.map((line) => nearestOn(line, gate.at).far))).toBeLessThan(1.2)
        if (bed)
          for (const line of border?.lines ?? [])
            for (const p of pointsOn(line)) expect(farFrom(bed, p)).toBeGreaterThan(0.2)
        const own = grown.houses.find((house) => house.id === id)!
        for (const p of (border?.lines ?? []).flatMap(pointsOn)) {
          expect(offWays(grown, p)).toBeGreaterThan(0.35)
          for (const house of grown.houses) expect(house !== own && farFrom(house, p) === 0).toBe(false)
          for (const { at } of all) expect(Math.hypot(at[0] - p[0], at[1] - p[1])).toBeGreaterThan(0.2)
          if (path) expect(nearestOn(path.line, p).far).toBeGreaterThan(path.wide / 2)
        }
        // From the door to the way or the square, and through no other house.
        if (!path) continue
        expect(farFrom(own, path.line[0]!)).toBeLessThan(6)
        const end = path.line.at(-1)!
        expect(Math.min(offWays(grown, end), Math.hypot(...end) - 20)).toBeLessThan(0.5)
        for (const house of grown.houses)
          if (house !== own) for (const p of pointsOn(path.line)) expect(farFrom(house, p)).toBeGreaterThan(0)
      }
      for (const [i, field] of fields.entries()) {
        for (const p of corners(field)) expect(offWays(grown, p)).toBeGreaterThan(2)
        expect(grown.plots.some((plot) => meet(plot, field))).toBe(false)
        expect(fields.slice(i + 1).some((other) => meet(other, field))).toBe(false)
        for (const tree of grown.trees) {
          expect(farFrom(field, tree.at)).toBeGreaterThan(0.9)
          for (const hedge of field.hedges ?? []) expect(nearestOn(hedge, tree.at).far).toBeGreaterThan(0.55)
        }
      }
    }
  })

  test('leaves a plot free that is to stay empty', async () => {
    const { plots, outside } = await grow({ changes: { 'mill-lane-l1': 'none', 'square-2': 'none' } })
    for (const id of ['mill-lane-l1', 'square-2']) {
      const plot = plots.find((one) => one.id === id)!
      expect(outside!.gardens.some((garden) => garden.id === id)).toBe(false)
      for (const thing of outside!.things) expect(farFrom(plot, thing.at)).toBeGreaterThan(0)
    }
  })
})

describe('the file', () => {
  test('turns each of them off, or says which', async () => {
    const off = await grow({
      outside: {
        square: 'none',
        stalls: 0,
        lamps: false,
        signposts: false,
        avenue: 'none',
        gardens: 'none',
        fields: false,
      },
    })
    expect(off.outside).toEqual({ pieces: {}, things: [], gardens: [], fields: [] })
    expect(off).toEqual(await grow({ outside: 'none' }))

    const { outside, trees } = await grow({ outside: { square: 'well', stalls: 3, avenue: 'palm', gardens: 'wall' } })
    const ids = outside!.things.map(({ id }) => id)
    expect(ids).toEqual(expect.arrayContaining(['well', 'stall-1', 'stall-2', 'stall-3']))
    expect(ids).not.toContain('fountain')
    expect(new Set(outside!.gardens.flatMap(({ border }) => border?.kind ?? []))).toEqual(new Set(['wall']))
    // Asked for, they are along all ways.
    const avenue = trees.filter(({ way }) => way)
    expect(new Set(avenue.map(({ kind, way }) => `${kind} ${way}`))).toEqual(
      new Set(['palm mill-lane', 'palm church-way']),
    )
  })

  test('is stronger than a look, and that is stronger than the ground', async () => {
    const look = { values: { gardens: 'hedge', lamps: false, square: 'castle', wood: '#336699', metal: '#aa0000' } }
    const { outside } = await grow({ look, outside: { lamps: true } })
    expect(new Set(outside!.gardens.flatMap(({ border }) => border?.kind ?? []))).toEqual(new Set(['hedge']))
    expect(JSON.stringify(outside!.pieces.streetlamp)).toContain('#aa0000')
    expect(JSON.stringify(outside!.pieces.signpost)).toContain('#336699')
    // What doesn't fit is nobody's.
    expect(outside!.things.some(({ id }) => id === 'fountain' || id === 'well')).toBe(true)
    const fences = await grow({ look, outside: { gardens: 'fence' } })
    expect(new Set(fences.outside!.gardens.flatMap(({ border }) => border?.color ?? []))).toEqual(new Set(['#336699']))
  })

  test('is stronger than what a style proposes, and that is stronger than the ground', async () => {
    const own = async (proposed: string, more: Partial<Scenery> = {}) => {
      const text = `export const outside = ${proposed}\n${await styleText('coast')}`
      const { grown, style } = await growScenery(village({ style: 'mine', ...more }), { styleOf: () => text })
      return { outside: grown?.outside, said: style.map(({ message }) => message) }
    }
    const lamps = (found: Awaited<ReturnType<typeof own>>) =>
      found.outside!.things.filter(({ id }) => /-lamp-/.test(id)).length
    const kinds = ({ outside }: Awaited<ReturnType<typeof own>>) =>
      new Set(outside!.gardens.flatMap(({ border }) => border?.kind ?? []))
    const proposed = await own(`{ lamps: false, gardens: 'hedge', square: 'well' }`)
    expect(proposed.said).toEqual([])
    expect([lamps(proposed), [...kinds(proposed)]]).toEqual([0, ['hedge']])
    expect(proposed.outside!.things.some(({ id }) => id === 'well')).toBe(true)
    const asked = await own(`{ lamps: false, gardens: 'hedge' }`, {
      look: { values: { gardens: 'fence' } },
      outside: { lamps: true },
    })
    expect(lamps(asked)).toBeGreaterThan(0)
    expect([...kinds(asked)]).toEqual(['fence'])
    expect((await own(`{ lamp: false }`)).said[0]).toContain('no field is called "lamp"')
    expect((await own(`{ lamps: 'no' }`)).said[0]).toContain('lamps must be true or false')
  })

  test('says what is wrong with it', () => {
    const said = (outside: unknown) => checkScenery({ ...village(), outside }).map(({ message }) => message)
    expect(said('none')).toEqual([])
    expect(said({ square: 'pond', stalls: 9, lamps: 'yes', lamp: true })).toEqual([
      'outside: no field is called "lamp"; did you mean "lamps"?',
      'outside: square must be "fountain", "well" or "none", got "pond"',
      'outside: stalls must be a whole number from 0 to 5, got 9',
      'outside: lamps must be true or false, got "yes"',
    ])
    expect(said(false)).toEqual([
      'outside must be none, or what is there such as { square: well, lamps: false }, got false',
    ])
    const { properties } = SCENERY_SCHEMA as { properties: { outside: { properties: Record<string, object> } } }
    expect(properties.outside.properties.stalls).toMatchObject({ type: 'integer', minimum: 0, maximum: 5 })
  })
})

describe('changes by hand', () => {
  test('take a thing away or make it another one, and leave all others as they are', async () => {
    const before = await grow({ outside: { square: 'fountain', stalls: 1 } })
    const { outside, said } = await growth(
      village({
        outside: { square: 'fountain', stalls: 1 },
        changes: {
          'bench-1': 'none',
          fountain: { options: { bowls: 2, stone: '#998877' } },
          'mill-lane-lamp-1': { changes: { roof: { surface: '#00ff00' } } },
          'stall-1': { from: 'well' },
          'field-1': 'none',
          'mill-lane-l1': { garden: 'wall' },
        },
      }),
    )
    expect(said).toEqual([])
    const places = (of: Grown['outside'], but: string[]) =>
      of!.things.filter(({ id }) => !but.includes(id)).map(({ id, at }) => [id, at])
    expect(places(outside, [])).toEqual(places(before.outside, ['bench-1']))
    expect(JSON.stringify(outside.pieces.fountain)).toContain('#998877')
    const pieceOf = (id: string) => outside.pieces[outside.things.find((thing) => thing.id === id)!.piece]!
    expect(pieceOf('stall-1').name).toBe('Well')
    expect(pieceOf('mill-lane-lamp-1').parts.find(({ name }) => name === 'roof')!.surface).toBe('#00ff00')
    expect(pieceOf('square-lamp-1').parts.find(({ name }) => name === 'roof')!.surface).not.toBe('#00ff00')
    expect(outside.fields.map(({ id }) => id)).not.toContain('field-1')
    expect(outside.gardens.find(({ id }) => id === 'mill-lane-l1')!.border!.kind).toBe('wall')
  })

  test('may have a look or another piece, which hears nothing meant for the one before', async () => {
    const read = (name: string) => (name === 'empty.prop.ts' ? 'export default () => ({ parts: [] })' : null)
    const { outside, said } = await growth(
      village({
        outside: { square: 'fountain', stalls: 2 },
        changes: {
          'stall-1': { look: { values: { accent: '#ff0000' } } },
          'mill-lane-signpost': { from: 'well' },
          'church-way-signpost': { changes: { 'name 1': { text: 'Church' } } },
          fountain: { from: 'empty.prop.ts' },
          'field-1': { seed: 2 },
        },
      }),
      read,
    )
    const pieceOf = (id: string) => outside.pieces[outside.things.find((thing) => thing.id === id)!.piece]!
    expect(JSON.stringify(pieceOf('stall-1'))).toContain('#ff0000')
    expect(JSON.stringify(pieceOf('stall-2'))).not.toContain('#ff0000')
    expect(pieceOf('mill-lane-signpost').name).toBe('Well')
    expect(pieceOf('church-way-signpost').parts.flatMap(({ text }) => text ?? [])).toEqual(['Church', 'Church Way'])
    expect(pieceOf('fountain').name).toBe('Fountain')
    expect(said).toHaveLength(2)
    expect(said).toContain('changes "field-1": a field can only be none')
    expect(said.find((one) => one.startsWith('changes "fountain": '))).toBeDefined()
  })

  test('that do nothing or can not be done are told, and the thing is as it was', async () => {
    const changes: Scenery['changes'] = {
      'bench-9': 'none',
      fountain: { options: { bowls: 7 }, name: 'Old one' },
      'mill-lane-lamp-1': { from: 'nowhere.prop.ts' },
    }
    const scenery = village({ outside: { square: 'fountain' }, changes })
    // Nobody knows which there are before the houses stand.
    expect(checkScenery(scenery)).toEqual([])
    const { outside, said } = await growth(scenery)
    expect(said).toHaveLength(4)
    expect(said.some((one) => one.startsWith('changes "bench-9": there is no such thing outside; there is '))).toBe(
      true,
    )
    expect(said).toContain('changes "fountain": name is for a house, not for this')
    expect(said.some((one) => /^changes "fountain": .*bowls/.test(one))).toBe(true)
    expect(said.some((one) => /^changes "mill-lane-lamp-1": .*missing/.test(one))).toBe(true)
    const before = await grow({ outside: { square: 'fountain' } })
    expect(outside.things.map(({ id }) => id)).toEqual(before.outside!.things.map(({ id }) => id))
    expect(outside.pieces.fountain ?? outside.pieces).toBeDefined()
  })

  test('a look puts pieces of its own there', async () => {
    const own = `export default () => ({ name: 'Mushroom', parts: [
      part('stem', { shape: 'cylinder', size: [0.2, 0.2, 2], surface: '#eeeeee' }),
      part('cap', { shape: 'sphere', size: [0.8, 0.8, 0.5], at: [0, 0, 1.9], surface: '#cc3322', glow: true }),
    ] })`
    const look = { kinds: { streetlamp: 'mushroom.prop.ts' } }
    const { outside } = await growth(village({ look }), (name) => (name === 'mushroom.prop.ts' ? own : null))
    const lamp = outside.things.find(({ id }) => id === 'square-lamp-1')!
    expect(outside.pieces[lamp.piece]!.name).toBe('Mushroom')
    expect(lamp.light![2] - lamp.height).toBeCloseTo(2.15)
    // Without the file there are no lamps, which is told once for each.
    const { outside: dark, said } = await growth(village({ look }))
    expect(dark.things.some(({ id }) => id.includes('lamp'))).toBe(false)
    expect(said[0]).toContain("can't be made")
  })
})

test('a frozen house keeps its garden, and grown again all is the same', async () => {
  const scenery = village({ changes: { 'mill-lane-l1': { garden: 'wall' } } })
  const { grown } = await growth(scenery)
  expect((await growth(freezeScenery(scenery, grown))).grown.outside).toEqual(grown.outside)
  const memory = new SceneryMemory()
  for (const next of [scenery, village(), village({ changes: { 'square-2': { seed: 4 } } }), scenery]) {
    const { grown: again } = await growScenery(next, { memory })
    expect(again).toEqual((await growth(next)).grown)
  }
}, 30_000)

test('signposts have the names of the ways, and the words for a place mention what is there', async () => {
  const { grown, outside } = await growth(village({ outside: { square: 'well', stalls: 2 } }))
  const texts = Object.values(outside.pieces).flatMap(({ parts }) => parts.flatMap(({ text }) => text ?? []))
  expect(new Set(texts)).toEqual(new Set(['Mill Lane', 'Church Way']))
  const [line] = describeScenery(grown)
    .split('\n')
    .filter((one) => one.startsWith('Outside: '))
  expect(line).toMatch(
    /well; bench-1 to bench-3; stall-1 to stall-2; .*mill-lane-lamp-1 to .*an avenue of \d+ trees along /,
  )
  expect(line).toMatch(/around gardens; \d+ paths to a door; fields field-1 to field-\d\.$/)
  expect(describeScenery(await grow({ outside: 'none' }))).not.toContain('Outside')
})

describe('is drawn', () => {
  const meshes = (grown: Grown) => {
    const { group } = buildScenery(grown, lib)
    const found: THREE.Mesh[] = []
    group.traverse((node) => node instanceof THREE.Mesh && found.push(node))
    return { group, meshes: found }
  }
  const trianglesOf = (all: THREE.Mesh[]) =>
    all.reduce((sum, { geometry, ...mesh }) => {
      const count = (geometry.index ?? geometry.attributes.position!).count / 3
      return sum + count * (('count' in mesh ? (mesh.count as number) : undefined) ?? 1)
    }, 0)

  test('with few triangles and meshes for a village of 40 houses', async () => {
    const large = village({
      ground: { hills: 4 },
      village: { houses: 40, ways: ['Mill Lane', 'Church Way'] },
      trees: 120,
    })
    const [now, before] = await Promise.all(
      [large, { ...large, outside: 'none' as const }].map(async (one) => meshes((await growth(one)).grown)),
    )
    const more = trianglesOf(now!.meshes) - trianglesOf(before!.meshes)
    expect(more).toBeGreaterThan(20_000)
    expect(more).toBeLessThan(110_000)
    expect(now!.meshes.length - before!.meshes.length).toBeLessThan(20)
  }, 30_000)

  test('where it stands, on the ground', () => {
    for (const { grown } of full) {
      const { group } = meshes({ ...grown, houses: [], trees: [] })
      group.updateMatrixWorld(true)
      const topAt = ([x, y]: P2) =>
        new THREE.Raycaster(new THREE.Vector3(x, 60, -y), new THREE.Vector3(0, -1, 0)).intersectObject(group)[0]!.point
          .y
      for (const { id, at, height, light } of grown.outside!.things)
        if (light) expect([id, topAt(at) - height > 3]).toEqual([id, true])
      for (const field of grown.outside!.fields) expect(topAt(field.at)).toBeGreaterThan(-0.5)
    }
  })

  test('and a place from before there was such a thing still is', () => {
    const { outside: _, ...old } = full[0]!.grown
    expect(meshes(old).meshes.length).toBeGreaterThan(5)
  })
})

test('a house by itself has no garden to choose', () => {
  expect(checkStyledHouse({ from: 'timber', garden: 'wall' }).map(({ message }) => message)).toEqual([
    expect.stringContaining('no field is called "garden"') as string,
  ])
})

test('signposts share the place seed so runProps reuses pieces of the same length', () => {
  const scenery: Scenery = { seed: 2, style: 'fachwerk', layout: 'garden-suburb' }
  const layout = layoutOf(scenery, { wide: [7, 10], deep: 9, setback: [1, 3] })
  const site = new Site(
    layout,
    {
      seed: 2,
      ground: { size: layout.size, count: 1, heights: [0, 0, 0, 0] },
      square: layout.paving,
      ways: layout.ways,
    },
    [],
    [],
  )
  const made = [...signposts(site)]
  expect(made.length).toBeGreaterThan(10)
  expect(new Set(made.map(({ seed }) => seed))).toEqual(new Set(['2']))
})

test('Site checks indexed spots, lines, boxes, fronts and ways', () => {
  const scenery: Scenery = {
    seed: 1,
    style: 'fachwerk',
    village: { houses: 0, ways: ['Mill Lane'] },
    ground: { size: 160 },
  }
  const layout = layoutOf(scenery, { wide: [7, 10], deep: 9, setback: [1, 3] })
  const front = { at: [40, 40] as P2, rotation: 0, half: [3, 2] as P2 }
  // Its corner is at x = 47.999997, just before the next cell.
  const turned = { at: [42, 32] as P2, rotation: 30, half: [5.696151, 2.133976] as P2 }
  const site = new Site(
    layout,
    {
      seed: 1,
      ground: { size: layout.size, count: 1, heights: [0, 0, 0, 0] },
      square: layout.paving,
      ways: layout.ways,
      fronts: [front, turned],
    },
    [],
    [],
  )
  expect(site.isPaved([40, 40])).toBe(true)
  expect(farFrom(turned, [48, 33])).toBe(0)
  expect(site.isPaved([48, 33])).toBe(true)
  expect(site.isPaved([50, 50])).toBe(false)
  expect(site.isOnWay(layout.ways[0]!.line[2]!)).toBe(true)
  expect(site.isOnWay([60, -60])).toBe(false)
  site.take([50, 50], 0.5)
  expect(site.isFree([50, 50], 0.5)).toBe(false)
  expect(site.isFree([53, 50], 3)).toBe(false)
  expect(site.isFree([55, 50], 1)).toBe(true)
  site.takeLine(
    [
      [-50, -50],
      [-50, -30],
    ],
    0.4,
  )
  expect(site.isFree([-50, -40], 0.5)).toBe(false)
  expect(site.isFree([-47, -40], 3)).toBe(false)
  site.takeBox({ at: [-40, 40], rotation: 0, half: [2, 2] })
  expect(site.isFree([-40, 40], 0.5)).toBe(false)
  expect(site.isFree([-35.5, 40], 3)).toBe(false)
})
