/** A grown scenery as three.js objects. */
import * as THREE from 'three'
import { Kept, type Round } from '../../kept.js'
import type { Signal } from '../../sandbox/code.js'
import type { Grown, GrownHouse } from '../../scenery/schema.js'
import { atOnce, type Steps, Turns } from '../../steps.js'
import { paintSteps } from '../textures.js'
import type { Materials } from '../types.js'
import { landSteps } from './land.js'
import { bytesOf, joined, type Thing, thingOf } from './merge.js'
import { shellSteps } from './shell.js'
import { buildTrees, lindensOf } from './trees.js'

export interface BuiltScenery {
  group: THREE.Group
  /** Frees its shapes, and only these. */
  dispose: () => void
}

/** What is made for a place, or was there already. */
interface Stock {
  things: Round<Thing>
  land: Round<THREE.Mesh[]>
  count: { made: number; kept: number }
}

/** Where a house is on its plot: turned about the middle of its walls. */
function onPlot({ walls, at, rotation, height }: GrownHouse): THREE.Matrix4 {
  const turned = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(rotation))
  const middle = new THREE.Matrix4().makeTranslation(-(walls[0] + walls[2]) / 2, 0, (walls[1] + walls[3]) / 2)
  return turned.setPosition(at[0], height, -at[1]).multiply(middle)
}

/** The same shapes once more, for a place that is disposed of by itself. */
function copyOf(mesh: THREE.Mesh): THREE.Mesh {
  const copy = mesh.clone()
  copy.geometry = mesh.geometry.clone()
  return copy
}

function* scenerySteps(grown: Grown, lib: Materials, { things, land, count }: Stock): Steps<BuiltScenery> {
  // Surfaces that got other materials since are other surfaces.
  const named = (key: string) => `${lib.revision ?? 0} ${key}`
  const all: { thing: Thing; at: THREE.Matrix4 }[] = []
  for (const one of grown.houses) {
    const key = named(JSON.stringify(one.house))
    let thing = things.get(key)
    if (thing) count.kept++
    else {
      thing = yield* thingOf(yield* shellSteps(one.house, lib), lib)
      things.set(key, thing)
      count.made++
    }
    all.push({ thing, at: onPlot(one) })
    yield
  }
  for (const { key: tree, build, at } of lindensOf(grown, lib)) {
    const key = named(tree)
    let thing = things.get(key)
    if (!thing) things.set(key, (thing = yield* thingOf(build(), lib)))
    all.push({ thing, at })
    yield
  }
  const place = named(JSON.stringify([grown.ground, grown.square, grown.ways]))
  let ground = land.get(place)
  if (!ground) land.set(place, (ground = yield* landSteps(grown, lib)))
  const group = new THREE.Group()
  group.name = 'scenery'
  group.add(...ground.map(copyOf), ...(yield* joined(all)), ...buildTrees(grown, lib))
  const meshes = group.children.filter((child) => child instanceof THREE.Mesh)
  return {
    group,
    dispose: () => {
      for (const mesh of meshes) {
        mesh.geometry.dispose()
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose()
      }
    },
  }
}

/**
 * The whole place in a few draw calls: ground, square, ways, all houses from outside, and trees. Light, sky and haze are
 * the host's, and so are the materials: they stay when the next place is built. In a page `finishPainting()` before the
 * first picture has all textures done at once. It takes a second or more, all in one go: who builds a place again after
 * each change takes a `SceneryBuilder`.
 */
export function buildScenery(grown: Grown, lib: Materials): BuiltScenery {
  const stock = { things: new Kept<Thing>().round(), land: new Kept<THREE.Mesh[]>().round() }
  return atOnce(scenerySteps(grown, lib, { ...stock, count: { made: 0, kept: 0 } }))
}

/** Bytes: some 60 houses with many parts, or 600 plain ones. */
const MOST = 256e6

/**
 * Builds one version of a place after the other, each exactly as `buildScenery` would. Houses that were in the latest place
 * or in the one before it are only put where they stand now, and it never works for long at a time: between its steps a page
 * can draw and hear its user.
 */
export class SceneryBuilder {
  /** How many houses it has built so far, and how many were there already. */
  readonly count = { made: 0, kept: 0 }
  readonly #things: Kept<Thing>
  readonly #land = new Kept<THREE.Mesh[]>()

  /** The materials are the host's. `most`: bytes of the shapes it may keep, 256 million unless told otherwise. */
  constructor(
    private readonly lib: Materials,
    { most = MOST }: { most?: number } = {},
  ) {
    this.#things = new Kept(bytesOf, most)
  }

  /**
   * A place with its textures painted, ready to take the place of the one before, which stays as it is until the host
   * disposes of it. Rejects when `signal` stops it: what is done by then serves the next one.
   */
  async build(grown: Grown, { signal }: { signal?: Signal } = {}): Promise<BuiltScenery> {
    const stock = { things: this.#things.round(), land: this.#land.round(), count: this.count }
    const turns = new Turns(signal)
    try {
      await turns.next()
      const built = await turns.run(scenerySteps(grown, this.lib, stock))
      await turns.run(paintSteps())
      stock.things.done()
      stock.land.done()
      return built
    } catch (error) {
      stock.things.stop()
      stock.land.stop()
      throw error
    }
  }

  /** Bytes of the houses it keeps. */
  get held(): number {
    return this.#things.weight
  }

  /** Forgets all houses. The places it has built stay until they are disposed of themselves. */
  dispose(): void {
    this.#things.clear()
    this.#land.clear()
  }
}
