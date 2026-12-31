import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildScenery, type BuiltScenery, MaterialLibrary, SceneryBuilder } from '../src/build/index.js'
import { thingOf } from '../src/build/scenery/merge.js'
import { shellSteps } from '../src/build/scenery/shell.js'
import { Kept } from '../src/kept.js'
import { atOnce, type Steps, Turns } from '../src/steps.js'
import { type GrowOptions, growScenery, type Scenery, SceneryMemory } from '../src/scenery/index.js'
import type { House } from '../src/index.js'

/** Two bodies, so that it is built whole, and a tree with baubles, which stay copies. Its text is `before` and this. */
const style = (before = '', change = '') => `${before}
export const options = { roofs: { type: 'string', enum: ['rooftiles', 'copper'], default: 'rooftiles' } }
export default function house(plot, dice, set) {
  const [w, s, e, n] = [1, 1, plot.wide - 1, 1 + dice.between('deep', 6, 9)]
  const outline = [[w, s], [e, s], [e, n], [w, n]]
  const roof = (id, rect, eaves) => ({ id, type: 'gable', rect, eaves, pitch: 35, ridge: 'x', overhang: 0.3, surface: set.roofs, items: [] })
  const house = {
    version: 1, name: 'Box', materials: {},
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [0, 0, plot.wide, plot.deep], zones: [] },
    floors: [{
      id: 'ground', name: 'Ground', height: 3,
      walls: outline.map((from, i) => ({ id: 'wall-' + i, from, to: outline[(i + 1) % 4], thickness: 0.3, exterior: true, surface: 'brick', openings: [] })),
      rooms: [{ id: 'room', name: 'Room', outline, floor: 'planks', walls: '#ffffff' }],
    }],
    roofs: dice.chance('two', 0.5) ? [roof('low', [w, s, e, n], 3)] : [roof('left', [w, s, w + 5, n], 3), roof('right', [w + 5, s, e, n], 3.5)],
    objects: dice.chance('tree', 0.3) ? [{ id: 'tree', type: 'christmastree', position: [w + 1, n + 2], rotation: 30, on: true }] : [],
  }
  ${change}
  return house
}`
const PLACE: Scenery = { seed: 5, style: 'box', ground: { size: 160 }, village: { houses: 8 }, trees: 12 }
const grow = async (scenery: Scenery, options: GrowOptions = {}, text = style()) => {
  const { grown, ...problems } = await growScenery(scenery, { styleOf: () => text, timeout: 60_000, ...options })
  if (!grown) throw new Error(JSON.stringify(problems))
  return grown
}
const lib = new MaterialLibrary()
const meshes = ({ group }: BuiltScenery) => {
  const found: THREE.Mesh[] = []
  group.traverse((node) => node instanceof THREE.Mesh && found.push(node))
  return found
}

/** All that is drawn, down to the last bit. */
const drawn = (built: BuiltScenery) => {
  built.group.updateMatrixWorld(true)
  return meshes(built).map((mesh) => {
    const copies = mesh instanceof THREE.InstancedMesh ? [mesh.instanceMatrix, mesh.instanceColor] : []
    const lists = [...Object.values(mesh.geometry.attributes), mesh.geometry.index, ...copies]
    return {
      surface: (mesh.material as THREE.Material).name,
      shadow: [mesh.castShadow, mesh.receiveShadow],
      at: mesh.matrixWorld.elements,
      sphere: { ...mesh.geometry.boundingSphere },
      lists: lists.map((list) => list && Bun.hash(new Uint8Array(new Float32Array(list.array).buffer)).toString()),
    }
  })
}

describe('the next version of a place', () => {
  for (const name of ['box', 'fachwerk']) {
    test(`is as from scratch, whatever was there before: ${name}`, async () => {
      const place = { ...PLACE, style: name }
      const options: Scenery['options'] = name === 'box' ? { roofs: 'copper' } : { walls: 'white' }
      const changes: [what: string, scenery: Scenery, built: number][] = [
        ['first', place, 8],
        ['another house', { ...place, changes: { 'square-3': { seed: 9 } } }, 1],
        ['back again', place, 0],
        ['one more', { ...place, village: { houses: 9 } }, 1],
        ['fewer', { ...place, village: { houses: 5 } }, 0],
        ['other trees', { ...place, trees: 40, village: { houses: 5 } }, 0],
        // Dice know the plot, not how high it is: the same houses stand elsewhere.
        ['moved', { ...place, ground: { size: 160, hills: 3 } }, 3],
        ['an option', { ...place, options }, 8],
        ['another seed', { ...place, seed: 6 }, 8],
        ['long ago', place, 8],
      ]
      const [memory, builder] = [new SceneryMemory(), new SceneryBuilder(lib)]
      let last: BuiltScenery | undefined
      for (const [what, scenery, built] of changes) {
        const before = builder.count.made
        const grown = await grow(scenery, { memory })
        expect(grown, what).toEqual(await grow(scenery))
        const next = await builder.build(grown)
        const fresh = buildScenery(grown, lib)
        expect(drawn(next), what).toEqual(drawn(fresh))
        if (what !== 'moved') expect(builder.count.made - before, what).toBe(built)
        else expect(builder.count.made - before).toBeLessThanOrEqual(built)
        last?.dispose()
        last = next
      }
    }, 60_000)
  }

  test('comes with another style, and back', async () => {
    const [memory, builder] = [new SceneryMemory(), new SceneryBuilder(lib)]
    const other = style('', "house.roofs[0].surface = 'planks'")
    for (const [text, made] of [
      [style(), 8],
      [other, 16],
      [style(), 16],
    ] as const) {
      const grown = await grow(PLACE, { memory }, text)
      expect(grown).toEqual(await grow(PLACE, {}, text))
      expect(drawn(await builder.build(grown))).toEqual(drawn(buildScenery(grown, lib)))
      expect([memory.count.made, builder.count.made]).toEqual([made, made])
    }
  }, 60_000)
})

test('the land is made anew when the same streets become others', async () => {
  const streets = {
    square: [[-8, -8], [8, -8], [8, 8], [-8, 8]] as [number, number][],
    ways: [{ name: 'Mill Lane', line: [[8, 0], [70, 0]] as [number, number][], is: 'street' as const }],
  } // prettier-ignore
  const builder = new SceneryBuilder(lib)
  for (const frontage of ['garden', 'row', 'garden'] as const) {
    const { village: _, ...place } = PLACE
    const grown = await grow({ ...place, layout: { ...streets, frontage } })
    expect(drawn(await builder.build(grown)), frontage).toEqual(drawn(buildScenery(grown, lib)))
  }
}, 30_000)

describe('houses built apart', () => {
  test('are kept, too, and no place shares them with another one', async () => {
    const builder = new SceneryBuilder(lib)
    const grown = await grow(PLACE)
    const [a, b] = grown.houses.map(({ id }) => id) as [string, string]
    const first = await builder.build(grown, { apart: [a] })
    expect(drawn(first)).toEqual(drawn(buildScenery(grown, lib, { apart: [a] })))
    expect(builder.count).toEqual({ made: 8, kept: 0 })
    // Whoever has it takes the roof off and turns a wall.
    const taken = first.apart.get(a)!
    for (const part of taken.children) part.position.y += 5
    const next = await builder.build(grown, { apart: [a, b] })
    expect(builder.count).toEqual({ made: 9, kept: 7 })
    expect(drawn(next)).toEqual(drawn(buildScenery(grown, lib, { apart: [a, b] })))
    const own = new Set(meshes(next).map(({ geometry }) => geometry))
    expect(meshes(first).filter(({ geometry }) => own.has(geometry))).toEqual([])
    first.dispose()
    // Merged again, as if nothing had been.
    expect(drawn(await builder.build(grown))).toEqual(drawn(buildScenery(grown, lib)))
    expect(builder.count.made).toBe(10)
    expect(builder.held).toBeGreaterThan(0)
  }, 30_000)
})

describe('growing with a memory', () => {
  test('is sound: no house of a style knows of another one', async () => {
    const before = `let houses = 0
      const seen = []
      const known = new Map()`
    const change = `houses++
      seen.push(plot.id)
      known.set(plot.id, true)
      Array.prototype.houses = (Array.prototype.houses ?? 0) + 1
      Math.houses = (Math.houses ?? 0) + 1
      house.name = [houses, seen.length, known.size, [].houses, Math.houses, plot.touched, set.touched].join()
      plot.touched = set.touched = 1`
    const text = style(before, change)
    const { houses } = await grow(PLACE, {}, text)
    expect(new Set(houses.map(({ house }) => house.name))).toEqual(new Set(['1,1,1,1,1,,']))
  })

  test('runs the style only for what is new', async () => {
    const memory = new SceneryMemory()
    const made = async (more: Partial<Scenery>) => {
      const before = memory.count.made
      await grow({ ...PLACE, ...more }, { memory })
      return memory.count.made - before
    }
    expect(await made({})).toBe(8)
    expect(await made({ changes: { 'square-3': { seed: 2 } } })).toBe(1)
    expect(await made({})).toBe(0)
    expect(await made({ village: { houses: 11 } })).toBe(3)
    expect(await made({ trees: 3 })).toBe(0)
    expect(await made({ options: { roofs: 'copper' } })).toBe(8)
    memory.clear()
    expect(await made({ options: { roofs: 'copper' } })).toBe(8)
  })

  test('says again what is wrong with houses that were made before', async () => {
    const text = style(
      '',
      `if (plot.number < 4) throw new Error('no idea')
      if (plot.number === 4) house.roofs[0].overhang = 9
      if (plot.number === 5) house.floors[0].walls[0].surface = 'nothing'`,
    )
    const memory = new SceneryMemory()
    const options = { styleOf: () => text, memory }
    const first = await growScenery(PLACE, options)
    expect(new Set(first.style.map(({ severity }) => severity))).toEqual(new Set(['error', 'warning']))
    expect(first.style.find(({ message }) => message.includes('no idea'))!.plots.length).toBeGreaterThan(1)
    expect(await growScenery(PLACE, options)).toEqual(first)
    expect(memory.count).toEqual({ made: 8, kept: 8 })
  })

  test('gives houses one may change', async () => {
    const memory = new SceneryMemory()
    const grown = await grow(PLACE, { memory })
    const before = structuredClone(grown)
    for (const { house } of grown.houses) house.roofs = []
    expect(await grow(PLACE, { memory })).toEqual(before)
  })
})

describe('stopped in the middle', () => {
  test('growing keeps the houses it has, for the next try', async () => {
    const memory = new SceneryMemory()
    const place = { ...PLACE, village: { houses: 24, ways: ['A', 'B', 'C', 'D', 'E'] } }
    // By houses, not by time: a fast machine has all of them before somebody else gets a turn.
    const controller = new AbortController()
    let made = 0
    Object.defineProperty(memory.count, 'made', {
      get: () => made,
      set(count: number) {
        made = count
        if (made === 2) controller.abort(new Error('another text'))
      },
    })
    await expect(grow(place, { memory, signal: controller.signal })).rejects.toThrow('another text')
    expect(memory.count.made).toBe(2)
    expect(await grow(place, { memory })).toEqual(await grow(place))
    expect(memory.count.made).toBe(24)
  }, 30_000)

  test('building leaves the place before as it is', async () => {
    const builder = new SceneryBuilder(lib)
    const shown = await builder.build(await grow(PLACE))
    const before = drawn(shown)
    let gone = 0
    for (const { geometry } of meshes(shown)) geometry.addEventListener('dispose', () => gone++)
    const next = await grow({ ...PLACE, seed: 6 })
    // Asked before each break and after it.
    let asked = 0
    const signal = {
      get aborted() {
        return builder.count.made >= 11 && ++asked > 0
      },
      throwIfAborted() {
        if (this.aborted) throw new Error('something else')
      },
    }
    const building = builder.build(next, { signal })
    await expect(building).rejects.toThrow('something else')
    expect(builder.count.made).toBe(11)
    expect(gone).toBe(0)
    expect(drawn(shown)).toEqual(before)
    // Three of the eight are there.
    const done = await builder.build(next)
    expect(builder.count.made).toBe(16)
    // Nothing of a place goes with another one.
    const own = new Set(meshes(done).map(({ geometry }) => geometry))
    expect(meshes(shown).filter(({ geometry }) => own.has(geometry))).toEqual([])
    shown.dispose()
    expect(gone).toBe(meshes(shown).length)
    expect(drawn(done)).toEqual(drawn(buildScenery(next, lib)))
  }, 30_000)
})

test('others have their turn while a place is built', async () => {
  const grown = await grow({ ...PLACE, village: { houses: 12 } })
  let turns = 0
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = () => {
    turns++
    port2.postMessage(0)
  }
  port2.postMessage(0)
  await new SceneryBuilder(lib).build(grown)
  port1.close()
  expect(turns).toBeGreaterThan(2)
}, 30_000)

test('work that is stopped before it begins does nothing', async () => {
  const stop = new AbortController()
  stop.abort()
  let steps = 0
  // eslint-disable-next-line require-yield
  const work = function* (): Steps {
    steps++
  }
  await expect(new Turns(stop.signal).run(work())).rejects.toThrow()
  expect(steps).toBe(0)
})

describe('what is kept', () => {
  test('never gets more than the latest place and the one before it need', async () => {
    const builder = new SceneryBuilder(lib)
    const alone = async (seed: number) => {
      const one = new SceneryBuilder(lib)
      await one.build(await grow({ ...PLACE, seed }))
      return one.held
    }
    for (const seed of [1, 2, 3, 4]) await builder.build(await grow({ ...PLACE, seed }))
    expect(builder.held).toBeLessThanOrEqual((await alone(3)) + (await alone(4)))
    builder.dispose()
    expect(builder.held).toBe(0)
  }, 30_000)

  test('is as much as the host allows', async () => {
    const most = 400_000
    const builder = new SceneryBuilder(lib, { most })
    const grown = await grow(PLACE)
    await builder.build(grown)
    expect(builder.held).toBeGreaterThan(0)
    expect(builder.held).toBeLessThanOrEqual(most)
    expect(drawn(await builder.build(grown))).toEqual(drawn(buildScenery(grown, lib)))
    expect(builder.count.kept).toBeGreaterThan(0)
  }, 30_000)

  test('is nothing of what a house was built from', async () => {
    const tree = "house.objects = [{ id: 'tree', type: 'christmastree', position: [2, 10], rotation: 0, on: true }]"
    const [{ house }] = (await grow(PLACE, {}, style('', tree))).houses as unknown as [{ house: House }]
    const { copies } = atOnce(thingOf(atOnce(shellSteps(house, lib)), lib))
    expect(copies.length).toBeGreaterThan(0)
    expect(copies.map(({ parent }) => parent)).toEqual(copies.map(() => null))
  })

  /** Takes or makes what a place of these names needs; says what was there. */
  const need = (kept: Kept<string>, names: string) => {
    const round = kept.round()
    const there = [...names].filter((name) => round.get(name) ?? (round.set(name, name), false))
    return { round, there: there.join('') }
  }
  const letters = () => {
    const kept = new Kept<string>((one) => one.length)
    const place = (names: string, end: 'done' | 'stop' = 'done') => {
      const { round, there } = need(kept, names)
      round[end]()
      return there
    }
    return { kept, place }
  }

  test('is there for a round that begins before the one before it has noticed its end', () => {
    const { kept, place } = letters()
    place('ab')
    const first = need(kept, 'xyz')
    expect(place('xy')).toBe('xy')
    // Too late: nobody needs that any more.
    first.round.stop()
    expect(kept.weight).toBe(4)
    expect(place('ab')).toBe('ab')
  })

  test('is of the round that began last, whichever is done first', () => {
    const { kept, place } = letters()
    place('ab')
    const [first, second] = [need(kept, 'cd'), need(kept, 'ef')]
    second.round.done()
    first.round.done()
    expect(kept.weight).toBe(4)
    // The first one is the place before.
    place('g')
    expect(place('efcdab')).toBe('ef')
    // Of three the second one is before the last, in whatever order they end.
    const three = letters()
    const [a, b, c] = [need(three.kept, 'ab'), need(three.kept, 'cd'), need(three.kept, 'ef')]
    for (const { round } of [c, b, a]) round.done()
    expect(three.place('abcdef')).toBe('cdef')
  })

  test('is not lost when an older round makes something later or is done meanwhile', () => {
    const { kept, place } = letters()
    const older = kept.round()
    const stopped = need(kept, 'xyz')
    older.set('a', 'a')
    older.done()
    stopped.round.stop()
    expect(place('axyz')).toBe('axyz')
  })

  test('is not lost when the next one is stopped at once, too', () => {
    const { place } = letters()
    place('uvwxyz', 'stop')
    expect(place('', 'stop')).toBe('')
    expect(place('uv', 'stop')).toBe('uv')
    expect(place('uvwxyz')).toBe('uvwxyz')
  })

  test('is gone when it was cleared, also what is still being made', () => {
    const { kept, place } = letters()
    place('ab')
    const { round } = need(kept, 'cd')
    const other = need(kept, 'e')
    kept.clear()
    round.stop()
    other.round.set('f', 'f')
    other.round.done()
    expect(kept.weight).toBe(0)
    expect(place('abcdef')).toBe('')
  })

  test('is of the latest place, the last different one, and one that was stopped', () => {
    const { kept, place } = letters()
    expect(place('abc')).toBe('')
    expect(place('abd')).toBe('ab')
    // The same once more: going back is still possible.
    expect(place('abd')).toBe('abd')
    expect(kept.weight).toBe(4)
    expect(place('xy', 'stop')).toBe('')
    expect(kept.weight).toBe(6)
    expect(place('abc')).toBe('abc')
    // Now what was stopped is gone.
    expect(place('xd')).toBe('d')
    expect(place('q')).toBe('')
    expect(kept.weight).toBe(3)
  })
})

test('an older growth that ends last takes nothing from the newer one, nor does one from before clear()', async () => {
  const memory = new SceneryMemory()
  const place = (houses: number): Scenery => ({ ...PLACE, village: { houses } })
  // Things outside are pieces of their own, so each place has some to remember.
  const older = grow(place(8), { memory })
  await grow(place(1), { memory })
  const newer = memory.things
  expect(newer).toBeDefined()
  await older
  expect(memory.things).toBe(newer)
  // Also while it still waits for its style.
  for (const wait of [0, 5]) {
    const stopped = grow(place(2), { memory })
    if (wait) await Bun.sleep(wait)
    memory.clear()
    await stopped
    expect(memory.things).toBeUndefined()
  }
  const slow = growScenery(place(8), { memory, styleOf: () => Bun.sleep(200).then(() => style()) })
  await grow(place(1), { memory })
  const later = memory.things
  await slow
  expect(memory.things).toBe(later)
  await grow(place(2), { memory })
  expect(memory.things).toBeDefined()
})
