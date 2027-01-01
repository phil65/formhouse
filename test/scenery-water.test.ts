import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildScenery, type BuiltScenery, MaterialLibrary, SceneryBuilder, surfaceColor } from '../src/build/index.js'
import { TEXTURES } from '../src/house/surface.js'
import { corners, onPlan } from '../src/scenery/box.js'
import {
  checkScenery,
  type Deck,
  depthAt,
  describeScenery,
  freezeScenery,
  GROUND_KINDS,
  type Grown,
  growScenery,
  heightAt,
  type Scenery,
  SCENERY_SCHEMA,
  SceneryMemory,
  standAt,
  type WaterSaid,
} from '../src/scenery/index.js'
import type { P2 } from '../src/index.js'
import { toShore } from '../src/scenery/water/crossings.js'

/** No houses but plain ones, which are quick, or another text of a style. */
const PLAIN = `export default () => { throw new Error('none') }`
const file = (more: Partial<Scenery> = {}): Scenery => ({
  seed: 5,
  style: 'own.style.ts',
  ground: { size: 260, hills: 6 },
  village: { houses: 8, ways: ['Mill Lane', 'Church Way', 'High Street'] },
  ...more,
})
const growth = (scenery: Scenery, text = PLAIN, memory?: SceneryMemory) =>
  growScenery(scenery, { styleOf: () => text, timeout: 60_000, ...(memory && { memory }) })
const grow = async (more: Partial<Scenery> = {}, text = PLAIN): Promise<Grown> => {
  const { grown, problems } = await growth(file(more), text)
  if (!grown) throw new Error(problems.map(({ message }) => message).join('\n'))
  return grown
}
const kindsIn = ({ water }: Grown) => (water?.waters ?? []).map(({ id }) => id)
const messages = (scenery: unknown) => checkScenery(scenery).map(({ message }) => message)
const lib = new MaterialLibrary()
const meshesIn = ({ group }: BuiltScenery) => {
  const found: THREE.Mesh[] = []
  group.traverse((node) => node instanceof THREE.Mesh && found.push(node))
  return found
}

const ALL: WaterSaid = { sea: 'south', river: 'Mill Brook', lake: 'Swan Lake' }
const wet = await grow({ water: ALL })

describe('who says which water there is', () => {
  test('the file, then the look, then the style, and last the ground', async () => {
    const own = `export const water = { river: true }\n${PLAIN}`
    const look = { values: { water: 'lake' } }
    const beach = { kind: 'beach', size: 260 } as const
    expect(kindsIn(await grow())).toEqual([])
    expect((await grow()).water).toBeUndefined()
    expect(kindsIn(await grow({ ground: beach }))).toEqual(['sea'])
    expect(kindsIn(await grow({ ground: beach }, own))).toEqual(['river'])
    expect(kindsIn(await grow({ ground: beach, look }, own))).toEqual(['lake'])
    expect(kindsIn(await grow({ ground: beach, look, water: { sea: 'east' } }, own))).toEqual(['sea'])
    expect(kindsIn(await grow({ ground: beach, look, water: 'none' }, own))).toEqual([])
    // A look that means something else by the word does nothing, and a color is that of the water.
    expect(kindsIn(await grow({ look: { values: { water: 'fizzy' } } }, own))).toEqual(['river'])
    const { water } = await grow({ look: { values: { water: '#336655' } } }, own)
    expect(water!.waters[0]).toMatchObject({ id: 'river', surface: 'water:#336655' })
  })

  test('a style that says it wrong is told so, with the line', async () => {
    const { style } = await growth(file(), `\nexport const water = 'pond'\n${PLAIN}`)
    expect(style).toMatchObject([{ line: 2, message: expect.stringMatching(/^water must be sea, river.*got "pond"$/) }])
    const { style: side } = await growth(file(), `export const water = { sea: 'up' }\n${PLAIN}`)
    expect(side[0]!.message).toBe(
      'water: sea must be true, "north", "east", "south" or "west"; leave it out for none, got "up"',
    )
  })

  test('the file hears what is wrong, and what to write instead', () => {
    const said = (water: unknown) => messages({ ...file(), style: 'timber', water })
    expect(said('none')).toEqual([])
    expect(said({ sea: 'south', river: 'Mill Brook', lake: true })).toEqual([])
    expect(said('pond')).toEqual([
      'water must be sea, river, lake or none, or what there is such as { sea: south, river: Mill Brook }, got "pond"',
    ])
    expect(said({ rivers: true, lake: '' })).toEqual([
      'water: no field is called "rivers"; did you mean "river"?',
      'water: lake must be true or a name like "Swan Lake" of up to 60 letters; leave it out for none, got ""',
    ])
    expect(messages({ ...file(), style: 'timber', lake: true })).toEqual([
      'no field is called "lake": beside style and village write water: { lake: true }',
    ])
    const { properties } = SCENERY_SCHEMA as { properties: { water: { properties: Record<string, object> } } }
    expect(properties.water.properties.sea).toMatchObject({ enum: [true, 'north', 'east', 'south', 'west'] })
  })

  test('without room for it the file hears so, but what only the ground has is left out', async () => {
    const small = { size: 110 }
    const { grown, problems } = await growth(file({ ground: small, water: 'river', village: { houses: 3 } }))
    expect(grown).toBeUndefined()
    expect(problems[0]!.message).toMatch(
      /^water: there is no room for a river .*: a larger ground.size than 110, .*leave river out$/,
    )
    expect((await grow({ ground: { ...small, kind: 'beach' }, village: { houses: 3 } })).water).toBeUndefined()
    const crowded = file({ ground: { size: 160 }, water: 'sea', village: { houses: 60 } })
    const { problems: full } = await growth(crowded)
    expect(full[0]!.message).toMatch(/have room for \d+: .*water: none/)
    // A look that can't be read could have said that there is none.
    const { problems: both } = await growth({ ...crowded, look: 'dry.look.json' })
    expect(both.some(({ message }) => message.includes('dry.look.json'))).toBe(true)
  })
})

test('a place without water is what it was', async () => {
  for (const kind of GROUND_KINDS) {
    const one = await grow({ ground: { kind, size: 200, hills: 5 }, water: 'none' })
    expect('water' in one).toBe(false)
    expect(one.ways.some((way) => 'until' in way)).toBe(false)
    if (kind !== 'beach') expect(await grow({ ground: { kind, size: 200, hills: 5 } })).toEqual(one)
  }
})

describe('the water of a place', () => {
  test('is plain data: a level, an outline, of a river its line and its widths', () => {
    const { waters, bridges, jetties } = wet.water!
    expect(waters.map(({ id, kind, name }) => [id, kind, name])).toEqual([
      ['sea', 'sea', undefined],
      ['river', 'river', 'Mill Brook'],
      ['lake', 'lake', 'Swan Lake'],
    ])
    expect(structuredClone(wet.water)).toEqual(JSON.parse(JSON.stringify(wet.water)))
    expect(new Set(waters.map(({ level }) => level)).size).toBe(1)
    const [sea, river, lake] = waters
    expect(sea!.side).toBe('south')
    expect(river!.wide).toHaveLength(river!.line!.length)
    for (const { outline } of waters) {
      const area = outline.reduce((sum, [x, y], i) => {
        const [u, v] = outline[(i + 1) % outline.length]!
        return sum + (x * v - u * y) / 2
      }, 0)
      expect(area).toBeGreaterThan(400)
    }
    const across = (axis: 0 | 1) => {
      const all = lake!.outline.map((p) => p[axis])
      return Math.max(...all) - Math.min(...all)
    }
    for (const axis of [0, 1] as const) {
      expect(across(axis)).toBeGreaterThan(20)
      expect(across(axis)).toBeLessThan(48)
    }
    // It flows into the sea.
    expect(depthAt(wet, river!.line!.at(-1)!)).toBeGreaterThan(0)
    for (const { water, way } of [...bridges, ...jetties]) {
      expect(kindsIn(wet)).toContain(water)
      expect(wet.ways.map(({ id }) => id)).toContain(way)
    }
  })

  test('is deep where it is, and dry at the square; the sea goes on beyond the edge', () => {
    const [sea, river] = wet.water!.waters
    expect(depthAt(wet, [0, 0])).toBe(0)
    for (const p of river!.line!.filter((at) => Math.max(...at.map(Math.abs)) < 125)) {
      expect(depthAt(wet, p)).toBeGreaterThan(0.5)
      expect(heightAt(wet, p)).toBeCloseTo(river!.level - depthAt(wet, p), 6)
    }
    for (const y of [-129, -200, -390]) for (const x of [-100, 0, 100]) expect(depthAt(wet, [x, y])).toBeGreaterThan(1)
    expect(sea!.outline.some(([, y]) => y < -400)).toBe(true)
  })

  for (const water of ['sea', 'river', 'lake', ALL] as const) {
    test(`takes no house, tree, garden or thing: ${JSON.stringify(water)}`, async () => {
      for (const seed of [1, 2, 3, 5]) {
        const kind = GROUND_KINDS[seed % GROUND_KINDS.length]!
        const grown = await grow({ seed, water, ground: { kind, size: 240, hills: seed * 4 } })
        const { plots, trees, outside, square, ways } = grown
        const dry = (what: string, points: readonly P2[]) => {
          const deep = Math.max(...points.map((p) => depthAt(grown, p)))
          expect({ seed, what, deep }).toEqual({ seed, what, deep: 0 })
        }
        dry('square', square)
        for (const plot of plots) dry(plot.id, [...corners(plot), plot.at])
        for (const { at } of trees) dry('tree', [at])
        for (const field of outside!.fields) dry('field', corners(field))
        for (const { id, border } of outside!.gardens) dry(`garden ${id}`, border?.lines.flat() ?? [[0, 0]])
        for (const { id, at } of outside!.things) if (!/bridge|jetty|rowboat/.test(id)) dry(id, [at])
        // Whoever walks along a way stays dry, and meets no step.
        for (const { id, line } of ways) {
          let last: number | undefined
          for (const [i, b] of line.entries()) {
            const a = line[i - 1]
            if (!a) continue
            const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25)
            for (let k = 0; k <= count; k++) {
              const p: P2 = [a[0] + ((b[0] - a[0]) * k) / count, a[1] + ((b[1] - a[1]) * k) / count]
              const high = standAt(grown, p)
              if (high < grown.water!.waters[0]!.level) throw new Error(`${id} is under water at ${p.join()}`)
              if (last !== undefined && Math.abs(high - last) > 0.2) throw new Error(`${id} has a step at ${p.join()}`)
              last = high
            }
          }
        }
      }
    })
  }

  test('has bridges and jetties one stands on', () => {
    const { bridges, jetties } = wet.water!
    expect(bridges.length).toBeGreaterThan(0)
    expect(jetties.length).toBeGreaterThan(0)
    const on = (deck: Deck, share: number) => standAt(wet, onPlan(deck, [deck.half[0] * share, 0]))
    for (const bridge of bridges) {
      expect(on(bridge, 0)).toBeCloseTo(bridge.height + bridge.rise, 3)
      for (const end of [-1, 1]) {
        expect(on(bridge, end * 0.999)).toBeCloseTo(bridge.height, 1)
        expect(Math.abs(on(bridge, end * 0.999) - on(bridge, end * 1.001))).toBeLessThan(0.05)
      }
      expect(depthAt(wet, bridge.at)).toBeGreaterThan(0.5)
    }
    for (const jetty of jetties) {
      expect(Math.abs(on(jetty, -0.999) - on(jetty, -1.001))).toBeLessThan(0.05)
      expect(on(jetty, 0.99)).toBe(jetty.height)
      expect(on(jetty, 1.01)).toBeLessThan(-1.5)
      expect(wet.ways.find(({ id }) => id === jetty.way)!.until).toBe('sea')
    }
    for (const { id, at, rotation } of [...bridges, ...jetties])
      expect(wet.outside!.things.find((thing) => thing.id === id)).toMatchObject({ at, rotation })
  })

  test('leaves alone a way that never gets to the sea, whatever its length is', async () => {
    const city = { avenues: 3, streets: 3, houses: 0 }
    const { grown } = await growth({ seed: 1, style: 'own.style.ts', city, water: 'sea', ground: { size: 400 }, trees: 0, outside: 'none' }) // prettier-ignore
    expect(kindsIn(grown!)).toEqual(['sea'])
  })

  test('has bridges only on level ground, also beside a beach, and no jetty in the mouth of a river', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const grown = await grow({
        seed,
        ground: { size: 220 },
        water: { sea: 'south', river: true },
        outside: { boats: false },
      })
      const { bridges, jetties, waters } = grown.water!
      for (const bridge of bridges)
        for (const end of [-1, 1]) {
          const before = standAt(grown, onPlan(bridge, [end * (bridge.half[0] + 0.1), 0]))
          expect(Math.abs(before - bridge.height)).toBeLessThan(0.05)
        }
      for (const { at, half } of jetties) {
        const river = waters.find(({ kind }) => kind === 'river')!
        const near = river.line!.map(([x, y], i) => Math.hypot(x - at[0], y - at[1]) - river.wide![i]! / 2)
        expect(Math.min(...near)).toBeGreaterThan(1)
        expect(2 * half[0]).toBeLessThan(34)
      }
    }
  })

  test('goes on to the horizon on all sides of the sea, also where other ground has hills', async () => {
    const beach = await grow({ ground: { kind: 'beach', size: 200 }, water: { sea: 'south' } })
    for (const x of [-900, -500, 0, 500, 900]) expect(depthAt(beach, [x, -700])).toBeGreaterThan(1)
  })

  test('is known to the houses beside it', async () => {
    const known: Record<string, string[]> = {}
    const names = ['street', 'square', 'neighbour', 'open', 'water']
    for (const edge of names) {
      const text = `export default ({ edges }) => {
        throw new Error('sides ' + Object.keys(edges).filter((side) => edges[side] === '${edge}'))
      }`
      const { style } = await growth(file({ water: ALL, village: { ...file().village, houses: 20 } }), text)
      known[edge] = style.flatMap(({ message }) => /sides ([\w,]+)/.exec(message)?.[1]!.split(',') ?? [])
    }
    expect(known.water!.length).toBeGreaterThan(0)
    // The front is where one comes from.
    expect(known.water).not.toContain('front')
  })

  test('is frozen in winter where it stands still', async () => {
    const winter = await grow({ ground: { kind: 'snow', size: 260 }, water: { river: true, lake: true } })
    const [river, lake] = winter.water!.waters
    expect([river!.frozen, lake!.frozen]).toEqual([undefined, true])
    const middle = lake!.outline.reduce(([x, y], p) => [x + p[0] / lake!.outline.length, y + p[1] / lake!.outline.length], [0, 0]) as P2 // prettier-ignore
    expect(standAt(winter, middle)).toBe(lake!.level)
    expect(depthAt(winter, middle)).toBeGreaterThan(0.5)
    expect(winter.outside!.things.some(({ id }) => id.startsWith('rowboat'))).toBe(false)
  })

  test('is told in words, with its ids', () => {
    const text = describeScenery(wet)
    expect(text).toContain('a sea (sea) in the south; Mill Brook, a river (river) from north to the sea')
    expect(text).toMatch(/Swan Lake, a lake \(lake\) around \[-?\d+, -?\d+\], \d+ x \d+ m\./)
    for (const { id } of [...wet.water!.bridges, ...wet.water!.jetties]) expect(text).toContain(`${id} at [`)
    expect(text).toMatch(/leads \w+ to the shore at/)
    expect(text.split('\n').length).toBeLessThan(26)
  })
})

describe('what stands at the water', () => {
  test('can be taken away, but for a bridge', async () => {
    const [bridge] = wet.water!.bridges
    const [jetty] = wet.water!.jetties
    const { grown, problems } = await growth(
      file({ water: ALL, changes: { [jetty!.id]: 'none', 'rowboat-1': 'none', [bridge!.id]: 'none' } }),
    )
    const ids = grown!.outside!.things.map(({ id }) => id)
    expect(ids).not.toContain(jetty!.id)
    expect(ids).not.toContain('rowboat-1')
    expect(ids).toContain(bridge!.id)
    expect(grown!.water!.jetties.map(({ id }) => id)).not.toContain(jetty!.id)
    expect(problems.map(({ message }) => message)).toEqual([expect.stringContaining(bridge!.id)])
    // What stands elsewhere stays.
    const others = (one: Grown) => one.outside!.things.filter(({ id }) => ![jetty!.id, 'rowboat-1'].includes(id))
    expect(others(grown!).map(({ id, at }) => [id, at])).toEqual(others(wet).map(({ id, at }) => [id, at]))
  })

  test('may look otherwise', async () => {
    const [bridge] = wet.water!.bridges
    const { grown, problems } = await growth(
      file({ water: ALL, changes: { [bridge!.id]: { options: { stuff: 'stone', stone: '#998877' } }, 'rowboat-1': { options: { hull: '#112233' } } } }), // prettier-ignore
    )
    expect(problems).toEqual([])
    const textOf = (id: string) => {
      const { piece } = grown!.outside!.things.find((thing) => thing.id === id)!
      return JSON.stringify(grown!.outside!.pieces[piece]!.parts)
    }
    expect(textOf(bridge!.id)).toContain('#998877')
    expect(textOf('rowboat-1')).toContain('#112233')
  })

  test('is not there with nothing outside: only the bridges stay', async () => {
    const { water, outside } = await grow({ water: ALL, outside: 'none' })
    expect(water!.jetties).toEqual([])
    expect(outside!.things.map(({ id }) => id)).toEqual(water!.bridges.map(({ id }) => id))
    const calm = await grow({ water: ALL, outside: { boats: false } })
    expect(calm.outside!.things.some(({ id }) => id.startsWith('rowboat'))).toBe(false)
    expect(calm.water).toEqual(wet.water)
  })
})

describe('is drawn', () => {
  test('as one mesh for each, named by its id, at its level', () => {
    const built = buildScenery(wet, lib)
    built.group.updateMatrixWorld(true)
    const { waters } = wet.water!
    const meshes = meshesIn(built).filter(({ userData }) => userData.kind === 'water')
    expect(meshes.map(({ name }) => name)).toEqual(waters.map(({ id }) => id))
    for (const [i, mesh] of meshes.entries()) {
      const box = new THREE.Box3().setFromObject(mesh)
      expect([box.min.y, box.max.y]).toEqual([waters[i]!.level, waters[i]!.level].map((n) => Math.fround(n)))
      expect((mesh.material as THREE.Material).name).toBe(waters[i]!.surface)
    }
    expect(Object.keys(TEXTURES)).toContain('water')
    // The sea goes to the horizon.
    const sea = new THREE.Box3().setFromObject(meshes[0]!)
    expect(sea.max.z).toBeGreaterThan(400)
    // Where it is drawn there is water, and above the bed.
    const ray = (x: number, y: number) =>
      new THREE.Raycaster(new THREE.Vector3(x, 100, -y), new THREE.Vector3(0, -1, 0)).intersectObjects(meshes, false)
    for (let x = -125; x <= 125; x += 12.5)
      for (let y = -125; y <= 125; y += 12.5) {
        const deep = depthAt(wet, [x, y])
        if (deep > 0.1) expect(ray(x, y).length).toBeGreaterThan(0)
      }
  })

  test('the bed fades with depth, red before blue, and ice stays opaque', async () => {
    const winter = await grow({ ground: { kind: 'snow', size: 260 }, water: { river: true, lake: true } })
    const built = buildScenery(winter, lib)
    const meshes = meshesIn(built).filter(({ userData }) => userData.kind === 'water')
    const colors = (id: string) => meshes.find((mesh) => mesh.name === id)!.geometry.getAttribute('color')
    const river = colors('river')
    let bank = 0
    let deep = 0
    for (let i = 1; i < river.count; i++) {
      if (river.getW(i) < river.getW(bank)) bank = i
      if (river.getW(i) > river.getW(deep)) deep = i
    }
    expect(river.getW(bank)).toBeLessThan(0.4)
    expect(river.getW(deep)).toBeGreaterThan(0.8)
    expect(river.getX(deep)).toBeLessThan(river.getY(deep))
    expect(river.getY(deep)).toBeLessThan(river.getZ(deep))
    expect(river.getZ(deep)).toBeLessThan(river.getZ(bank))
    const ice = colors('lake')
    expect(ice.array.every((value, i) => i % 4 !== 3 || value === 1)).toBe(true)
    built.dispose()
  })

  test('for a host with plain materials, too', () => {
    const plain = {
      get: (name: string) => Object.assign(new THREE.MeshBasicMaterial(), { name }),
      glass: () => new THREE.Material(),
      glow: () => new THREE.Material(),
    }
    const names = meshesIn(buildScenery(wet, plain)).map(({ name }) => name)
    expect(names).toEqual(expect.arrayContaining(['sea', 'river', 'lake']))
    expect(surfaceColor('water').getHexString()).not.toBe(surfaceColor('grass').getHexString())
  })

  test('with a boat of its own for a host that moves it', () => {
    const { apart, group } = buildScenery(wet, lib, { apart: ['rowboat-1'] })
    const boat = apart.get('rowboat-1')!
    const { at, height } = wet.outside!.things.find(({ id }) => id === 'rowboat-1')!
    expect(group.children).toContain(boat)
    expect(boat.position.toArray()).toEqual([at[0], height, -at[1]])
    expect(boat.userData).toEqual({ id: 'rowboat-1', kind: 'thing' })
    const box = new THREE.Box3().setFromObject(boat)
    expect(box.max.x - box.min.x).toBeLessThan(6)
    const count = (built: BuiltScenery) =>
      meshesIn(built).reduce((sum, { geometry }) => sum + geometry.attributes.position!.count, 0)
    const own = count({ group: boat, apart, dispose: () => {} })
    const rest = count({ group, apart, dispose: () => {} }) - own
    // By itself it is exact, among the others only as fine as one can see.
    expect(count(buildScenery(wet, lib))).toBeGreaterThan(rest)
    expect(count(buildScenery(wet, lib))).toBeLessThanOrEqual(rest + own)
  })
})

test('a way that turns back where it is cut at the shore has no point twice', () => {
  const water = { id: 'sea', kind: 'sea' as const, outline: [] }
  const sea = { into: ([x]: P2) => x - 80, cut: () => 0, water, bank: 26, clear: 9 }
  // The first look at which it is near enough is 20 cm behind the bend, on the point before it.
  const line: P2[] = [[-3.65, 0], [71.45, 0], [71.65, 0], [71.25, 0], [172, 0]] // prettier-ignore
  const { way, jetties } = toShore({ id: 'broad', name: 'Broad', wide: 4, is: 'lane', line }, sea, [1, 0])
  expect(way.line).toEqual([[-3.65, 0], [71.45, 0]]) // prettier-ignore
  expect(jetties[0]!.at.every(Number.isFinite)).toBe(true)
})

test('a cut at the very last point keeps the full last leg', () => {
  const water = { id: 'sea', kind: 'sea' as const, outline: [] }
  const sea = { into: ([x]: P2) => x - 80, cut: () => 0, water, bank: 26, clear: 9 }
  const line: P2[] = [[175, -90], [55, -40], [71.55, -40]] // prettier-ignore
  const broad = { id: 'broad', name: 'Broad', wide: 4, line, through: true, is: 'lane' } as const
  const { way, jetties } = toShore(broad, sea, [1, 0], true)
  expect(way.line.slice(-2)).toEqual(line.slice(-2))
  expect(jetties[0]!.at[0]).toBeGreaterThan(80)
})

test('cutting both ends preserves the bends in between, even a dip into the sea', () => {
  const water = { id: 'sea', kind: 'sea' as const, outline: [] }
  const sea = { into: ([x]: P2) => x - 80, cut: () => 0, water, bank: 26, clear: 9 }
  const line: P2[] = [[172, -40], [0, -40], [90, 0], [0, 40], [172, 40]] // prettier-ignore
  const broad = { id: 'broad', name: 'Broad', wide: 4, line, through: true, is: 'lane' } as const
  const { way } = toShore(broad, sea, [1, 0], true)
  expect(way.line).toEqual([[71.5, -40], ...line.slice(1, -1), [71.5, 40]]) // prettier-ignore
})

test('grown and built again it is as from scratch, also with other water', async () => {
  const [memory, builder] = [new SceneryMemory(), new SceneryBuilder(lib)]
  const shape = (built: BuiltScenery) =>
    meshesIn(built).map(({ name, material, geometry }) => {
      const lists = Object.values(geometry.attributes).map(({ array }) =>
        Bun.hash(new Uint8Array(array.buffer)).toString(),
      )
      return [name, (material as THREE.Material).name, ...lists]
    })
  for (const water of [ALL, 'none', 'river', { river: 'Other Name' }, 'sea', ALL] as const) {
    const { grown } = await growth(file({ water }), PLAIN, memory)
    expect(grown).toEqual(await grow({ water }))
    expect(shape(await builder.build(grown!))).toEqual(shape(buildScenery(grown!, lib)))
  }
}, 60_000)

test('the styles that come along stand at the water, and frozen houses stay there', async () => {
  for (const style of ['fachwerk', 'coast', 'harbour', 'timber']) {
    const scenery: Scenery = { ...file({ water: ALL }), style, village: { houses: 14 } }
    const { grown, problems, style: wrong } = await growScenery(scenery, { timeout: 60_000 })
    expect({ style, problems, wrong }).toEqual({ style, problems: [], wrong: [] })
    if (style === 'timber') expect((await growScenery(freezeScenery(scenery, grown!))).grown).toEqual(grown!)
  }
  const { grown } = await growScenery({ ...file(), style: 'harbour', village: { houses: 3 } })
  expect(kindsIn(grown!)).toEqual(['sea'])
}, 60_000)
