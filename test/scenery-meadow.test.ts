import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { BladeMaterial } from '../src/build/blades.js'
import { buildScenery, MaterialLibrary, type Materials, SceneryBuilder } from '../src/build/index.js'
import type { P2 } from '../src/house/schema.js'
import { cutsOf, nearestOn } from '../src/scenery/ground.js'
import { patchesOf } from '../src/scenery/kinds.js'
import { growScenery, type Grown, type Scenery } from '../src/scenery/index.js'

const lib = new MaterialLibrary()
const grow = async (scenery: Omit<Scenery, 'style'>): Promise<Grown> => {
  const { grown, problems } = await growScenery({ seed: 3, style: 'fachwerk', trees: 0, ...scenery })
  if (!grown) throw new Error(problems.map(({ message }) => message).join('\n'))
  return grown
}
const meshesOf = (group: THREE.Object3D) => {
  const all: THREE.Mesh[] = []
  group.traverse((node) => node instanceof THREE.Mesh && all.push(node))
  return all
}
const bladesOf = (group: THREE.Object3D) =>
  meshesOf(group).filter(
    (one): one is THREE.Mesh<THREE.BufferGeometry, BladeMaterial> => one.material instanceof BladeMaterial,
  )
const edgesOf = (group: THREE.Object3D, surface = 'grass') =>
  meshesOf(group).filter(({ material }) => material === lib.creeping(surface))

/** What the card reads there, in metres into the grass. */
function fieldAt({ field, place }: BladeMaterial, [x, y]: P2): number {
  const { data, width, height } = field!.image as { data: Uint8Array; width: number; height: number }
  const i = Math.floor(((x - place.x) / place.z) * width)
  const j = Math.floor(((place.y + y) / place.w) * height)
  return ((data[j * width + i]! - 128) / 127) * 0.5
}

const village = await grow({ ground: { size: 160, hills: 6 }, village: { houses: 6 } })
const city = await grow({ city: { avenues: 2, streets: 3, outskirts: 40 } } as Omit<Scenery, 'style'>)
const heath = await grow({ ground: { size: 160, kind: 'heath' }, village: { houses: 3 } })
const beach = await grow({ ground: { size: 200, kind: 'beach' }, village: { houses: 3 } })

describe('the grass of a place', () => {
  for (const [name, grown] of Object.entries({ village, city }))
    test(`grows where one sees the meadow from above, and nowhere else: ${name}`, () => {
      const { group } = buildScenery(grown, lib)
      group.updateMatrixWorld(true)
      const [blades] = bladesOf(group)
      const all = meshesOf(group)
      const wrong: string[] = []
      const seen = { grass: 0, other: 0 }
      const half = grown.ground.size / 2 - 5
      for (let i = 1; i <= 300; i++) {
        // Spread evenly, without chance.
        const p: P2 = [((i * 0.754877666) % 1) * 2 * half - half, ((i * 0.569840291) % 1) * 2 * half - half]
        const into = fieldAt(blades!.material, p)
        // At an edge either is right.
        if (Math.abs(into) < 0.3) continue
        const [hit] = new THREE.Raycaster(
          new THREE.Vector3(p[0], 90, -p[1]),
          new THREE.Vector3(0, -1, 0),
        ).intersectObjects(all)
        const ground = hit!.object === group.children[0]
        seen[ground ? 'grass' : 'other']++
        // Under a roof, a bench or a hedge there may be some.
        const { x, z } = hit!.point
        const above = new THREE.Vector3(x, 90, z)
        const [low] = ground
          ? [hit!]
          : new THREE.Raycaster(above, new THREE.Vector3(0, -1, 0)).intersectObject(group.children[0]!)
        const over = hit!.point.y - low!.point.y
        if (ground ? into < 0 && !isInHouse(grown, p) : into > 0 && over < 0.25)
          wrong.push(
            `${p.map((n) => n.toFixed(1))} ${(hit!.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.name} ${over.toFixed(2)} ${into.toFixed(2)}`,
          )
      }
      expect(wrong).toEqual([])
      expect(seen.grass).toBeGreaterThan(60)
      expect(seen.other).toBeGreaterThan(25)
    })

  test('stands on the ground as it is drawn', () => {
    const { group } = buildScenery(village, lib)
    const { land, lie, top } = bladesOf(group)[0]!.material
    const { size, count, heights } = village.ground
    expect([lie.x, lie.y]).toEqual([size, count])
    expect(top).toBeCloseTo(Math.max(...heights), 2)
    const points = land!.image.data as unknown as Float32Array
    const ground = group.children[0] as THREE.Mesh
    group.updateMatrixWorld(true)
    const cuts = cutsOf(village.ground)
    expect(points).toHaveLength(cuts.length ** 2 * 2)
    // Also beyond the edge, where its cells are larger.
    for (const [i, j] of [
      [3, 40],
      [20, 30],
      [50, 60],
      [cuts.length - 4, 44],
    ] as const) {
      const above = new THREE.Vector3(cuts[i]! + 1e-4, 90, -cuts[j]! - 1e-4)
      const [hit] = new THREE.Raycaster(above, new THREE.Vector3(0, -1, 0)).intersectObject(ground)
      expect(points[(j * cuts.length + i) * 2]).toBeCloseTo(hit!.point.y, 2)
    }
  })

  test('is also around the houses beyond the edge of a city', async () => {
    const wide = await grow({ city: {} })
    const { lots } = wide.city!.outskirts!
    const far = Math.max(...lots.flatMap(({ at }) => at.map(Math.abs)))
    expect(far).toBeGreaterThan(wide.ground.size / 2)
    const { place } = bladesOf(buildScenery(wide, lib).group)[0]!.material
    expect(place.z / 2).toBeGreaterThan(far + 20)
  })

  test('is that of the ground or of its patches, and not there in snow or in a desert', async () => {
    const nameOf = (grown: Grown) => bladesOf(buildScenery(grown, lib).group).map(({ material }) => material.name)
    expect(nameOf(heath)).toEqual(['grass:#e2bf88'])
    expect(nameOf(beach)).toEqual(['grass:#efdba0'])
    for (const kind of ['snow', 'desert'] as const)
      expect(nameOf(await grow({ ground: { size: 160, kind }, village: { houses: 1 } }))).toEqual([])
  })

  test('where a heath is bare there is none, and on a beach only in the patches', () => {
    const shares = (grown: Grown) => {
      const { data } = bladesOf(buildScenery(grown, lib).group)[0]!.material.land!.image as unknown as {
        data: Float32Array
      }
      const all = data.filter((_, i) => i % 2)
      return all.filter((share) => share > 0.25).length / all.length
    }
    expect(shares(village)).toBe(1)
    expect(shares(heath)).toBeWithin(0.3, 0.95)
    expect(shares(beach)).toBeWithin(0.05, 0.7)
  })

  test('begins above the water', async () => {
    const wet = await grow({ ground: { size: 200 }, village: { houses: 3 }, water: 'lake' } as Omit<Scenery, 'style'>)
    const { level } = wet.water!.waters[0]!
    expect(bladesOf(buildScenery(wet, lib).group)[0]!.material.lie.z).toBeCloseTo(level + 0.2)
  })

  test('grows over the edges of ways and the square, but not over kerbs', () => {
    expect(edgesOf(buildScenery(village, lib).group)).toHaveLength(1)
    expect(edgesOf(buildScenery(heath, lib).group, 'grass:#e2bf88')).toHaveLength(1)
    expect(edgesOf(buildScenery(city, lib).group)).toEqual([])
  })

  test('does not hang over the edge of a way from bare earth, nor over paths to the square', () => {
    for (const grown of [heath, village]) {
      const { group } = buildScenery(grown, lib)
      const [edge] = edgesOf(group, grown === heath ? 'grass:#e2bf88' : 'grass')
      const cover = patchesOf(grown)
      const { position, color } = edge!.geometry.attributes as Record<string, THREE.BufferAttribute>
      const paths = grown.outside?.gardens.flatMap(({ path }) => path ?? []) ?? []
      const wrong: P2[] = []
      for (let i = 0; i < position!.count; i += 3) {
        const [x, y] = [0, 1, 2].reduce(([a, b], k): P2 => [a + position!.getX(i + k) / 3, b - position!.getZ(i + k) / 3], [0, 0] as P2) // prettier-ignore
        const isBare = cover !== undefined && cover([x, y]) > 0.45
        // Those on the ground, not what hangs over the way.
        const isFoot = [0, 1, 2].every((k) => color!.getW(i + k) === 1)
        const isOnPath = paths.some(({ line, wide }) => nearestOn(line, [x, y]).far < wide / 2 - 0.15)
        if (isFoot && (isBare || isOnPath)) wrong.push([x, y])
      }
      expect(wrong).toEqual([])
    }
  })

  test.each(['alone', 'among trees'])('leaves nothing behind when somebody stops the work: %s', async (where) => {
    const stop = new AbortController()
    const made: string[] = []
    class Watched extends MaterialLibrary {
      override blades(...said: Parameters<MaterialLibrary['blades']>) {
        const one = super.blades(...said)
        made.push('made')
        stop.abort()
        return { ...one, dispose: () => (made.push('gone'), one.dispose()) }
      }
    }
    const place = where === 'alone' ? village : await grow({ climate: 'temperate', village: { houses: 3 }, trees: 20 })
    const building = new SceneryBuilder(new Watched()).build(place, { signal: stop.signal })
    await expect(building).rejects.toThrow()
    expect(made).toEqual(['made', 'gone'])
  })

  test('is made again only when something stands elsewhere, and goes with its place', async () => {
    const builder = new SceneryBuilder(lib)
    const [first, again] = [await builder.build(village), await builder.build({ ...village, trees: [] })]
    const [one, other] = [first, again].map(({ group }) => bladesOf(group)[0]!.material)
    expect(other!.field!.image.data).toEqual(one!.field!.image.data)
    const gone: string[] = []
    one!.addEventListener('dispose', () => gone.push('surface'))
    one!.field!.addEventListener('dispose', () => gone.push('field'))
    one!.land!.addEventListener('dispose', () => gone.push('land'))
    other!.addEventListener('dispose', () => gone.push('other'))
    first.dispose()
    expect(gone.sort()).toEqual(['field', 'land', 'surface'])
    const { group } = await builder.build({ ...village, houses: village.houses.slice(1) })
    const { at } = village.houses[0]!
    expect(fieldAt(one!, at)).toBeLessThan(0)
    expect(fieldAt(bladesOf(group)[0]!.material, at)).toBeGreaterThan(0)
  })

  test('blades() compiles cleanly on a plain color surface without a pattern', () => {
    const field = {
      rect: [0, 0, 4, 4] as [number, number, number, number],
      columns: 4,
      rows: 4,
      values: new Float32Array(16),
    }
    const { material, dispose } = lib.blades('#4f7a32', field)
    try {
      expect(material.patches).toBe(0)
      expect(material.map).toBeNull()
      const shader = {
        uniforms: {} as Record<string, { value: unknown }>,
        vertexShader: '#include <common>\n#include <begin_vertex>',
        fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>',
      } as THREE.WebGLProgramParametersWithUniforms
      expect(() => material.onBeforeCompile(shader)).not.toThrow()
      expect(shader.vertexShader).not.toContain('mapTransform')
      expect(shader.fragmentShader).not.toContain('tone')
    } finally {
      dispose()
    }
  })

  test('needs a library that knows blades', () => {
    const plain: Materials = {
      get: (one) => lib.get(one),
      glass: (lit) => lib.glass(lit),
      glow: (one) => lib.glow(one),
    }
    expect(
      meshesOf(buildScenery(village, plain).group).filter(({ geometry }) => geometry.hasAttribute('tuft')),
    ).toEqual([])
  })
})

/** Shells have no floors: through a gap in one sees the meadow. */
const isInHouse = ({ houses }: Grown, [x, y]: P2) =>
  houses.some(({ at, half }) => Math.abs(x - at[0]) < half[0] + half[1] && Math.abs(y - at[1]) < half[0] + half[1])
