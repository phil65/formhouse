/** A grown scenery as three.js objects. */
import type { Signal } from 'madmanscript'
import * as THREE from 'three'
import { Kept, type Round } from '../../kept.js'
import { chance } from '../../scenery/dice.js'
import type { Grown, GrownHouse } from '../../scenery/schema.js'
import { atOnce, type Steps, Turns } from '../../steps.js'
import { disposeNode } from '../shared.js'
import { paintSteps } from '../textures.js'
import type { Materials } from '../types.js'
import { landSteps, pavedIn } from './land.js'
import { type Meadow, meadowSteps } from './meadow.js'
import { bytesOf, joined, meshesIn, type Placed, type Thing, thingOf } from './merge.js'
import { gardensAndFields, thingsOf } from './outside.js'
import { ROUGH, shellSteps, wholeSteps } from './shell.js'
import { treeSteps, lindensOf } from './trees.js'
import { housesOf } from './winter.js'

export interface SceneryBuildOptions {
  /**
   * Plots whose houses are built as a single house is, inside and out, and not merged with the others: so a roof can lift, a
   * door can open (`leafOf`) and a camera can go in. Each costs as many draw calls as a house of its own. Also ids of things
   * outside such as `rowboat-1`: so a boat can ride the waves.
   */
  apart?: readonly string[]
  /** Grow the nearest eight trees within 28 metres of [east, north] in detail. Default the square, false for none. */
  treeFocus?: readonly [number, number] | false
}

export interface BuiltScenery {
  group: THREE.Group
  /**
   * The houses that were built apart, by plot, and the things by id; what isn't there isn't in it. They are in `group`, too,
   * where they stand.
   * In each are the walls, doors, roofs and things with their ids, as `buildStructure` and `buildObject` make them.
   */
  apart: ReadonlyMap<string, THREE.Group>
  /** Frees its shapes, and only these. */
  dispose: () => void
}

/** What is made for a place, or was there already. */
interface Stock {
  /** Houses, trees and what stands outside; a group is a house that is built apart. */
  things: Round<Thing | THREE.Group>
  land?: Round<THREE.Mesh[]>
  meadow: Round<Meadow>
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

/** The house where it stands, for one place: whoever has that may turn and move all that is in it. */
function* standing(whole: THREE.Group, one: GrownHouse): Steps<THREE.Group> {
  const house = whole.clone()
  for (const mesh of meshesIn(house)) {
    mesh.geometry = mesh.geometry.clone()
    yield
  }
  house.name = one.id
  house.userData = { id: one.id, kind: 'house' }
  onPlot(one).decompose(house.position, house.quaternion, house.scale)
  return house
}

/** Only a builder that keeps land for another version needs a key for it. */
function* groundFor(grown: Grown, lib: Materials, land?: Round<THREE.Mesh[]>): Steps<THREE.Mesh[]> {
  if (!land) return yield* landSteps(grown, lib)
  const place = JSON.stringify([
    lib.revision ?? 0,
    grown.seed,
    grown.ground,
    grown.water,
    grown.square,
    grown.ways,
    grown.paths,
    ...(grown.paving ? [grown.paving] : []),
    grown.city,
    grown.rails,
    ...(grown.rails?.length ? [grown.layout?.open, grown.fronts, grown.plots] : []),
    grown.footprints,
    grown.regions,
    grown.layout && [grown.layout.frontage, Boolean(grown.layout.canals)],
    pavedIn(grown),
  ])
  let ground = land.get(place)
  if (!ground) land.set(place, (ground = yield* landSteps(grown, lib)))
  return ground
}

function* scenerySteps(
  grown: Grown,
  lib: Materials,
  { things, land, meadow, count }: Stock,
  options: SceneryBuildOptions,
): Steps<BuiltScenery> {
  const chosen = new Set(options.apart)
  const supported = new Set(grown.regions?.map((r) => r.id))
  const apart = new Map<string, THREE.Group>()
  // Surfaces that got other materials since are other surfaces.
  const named = (key: string) => `${lib.revision ?? 0} ${key}`
  const all: Placed[] = []
  for (const one of housesOf(grown)) {
    const whole = chosen.has(one.id)
    const free = supported.has(one.id)
    const key = named(`${free ? 'free ' : ''}${whole ? 'apart ' : ''}${JSON.stringify(one.house)}`)
    let thing = things.get(key)
    if (thing) count.kept++
    else {
      thing = whole
        ? yield* wholeSteps(one.house, lib, free)
        : yield* thingOf(yield* shellSteps(one.house, lib, free), lib)
      things.set(key, thing)
      count.made++
    }
    if (thing instanceof THREE.Group) apart.set(one.id, yield* standing(thing, one))
    else
      all.push({
        thing,
        at: onPlot(one),
        roll: chance(grown.seed, one.id, 'light'),
      })
    yield
  }
  const outside = thingsOf(grown, lib)
  for (const { id, build, at } of outside.filter((one) => chosen.has(one.id))) {
    const alone = build()
    alone.name = id
    alone.userData = { id, kind: 'thing' }
    at.decompose(alone.position, alone.quaternion, alone.scale)
    apart.set(id, alone)
    yield
  }
  const merged = outside.filter(({ id }) => !chosen.has(id))
  for (const { key: tree, build, at } of [...lindensOf(grown, lib), ...merged]) {
    const key = named(tree)
    let thing = things.get(key) as Thing | undefined
    if (!thing) things.set(key, (thing = yield* thingOf(build(ROUGH), lib)))
    all.push({ thing, at })
    yield
  }
  // Their shapes follow the ground: they are made anew, which takes a moment.
  all.push({
    thing: yield* thingOf(yield* gardensAndFields(grown, lib), lib),
    at: new THREE.Matrix4(),
  })
  const ground = yield* groundFor(grown, lib, land)
  const houses = yield* joined(all)
  const trees = yield* treeSteps(grown, lib, options.treeFocus)
  // Last, with no break after it: it has a surface of its own, which only goes with the whole place.
  const lawn = yield* meadowSteps(grown, lib, ground[0]!, meadow)
  const group = new THREE.Group()
  group.name = 'scenery'
  group.add(...ground.map(copyOf), ...lawn, ...houses, ...trees, ...apart.values())
  const meshes = meshesIn(group)
  return {
    group,
    apart,
    dispose: () => {
      for (const mesh of meshes.splice(0)) disposeNode(mesh)
    },
  }
}

/**
 * The whole place in a few draw calls: ground, square, ways, all houses from outside, and trees; houses to be opened or
 * taken apart are named in `apart`. Light, sky and haze are
 * the host's, and so are the materials: they stay when the next place is built. In a page `finishPainting()` before the
 * first picture has all textures done at once. It takes a second or more, all in one go: who builds a place again after
 * each change takes a `SceneryBuilder`.
 */
export function buildScenery(grown: Grown, lib: Materials, options: SceneryBuildOptions = {}): BuiltScenery {
  const stock = {
    things: new Kept<Thing | THREE.Group>().round(),
    meadow: new Kept<Meadow>().round(),
  }
  return atOnce(scenerySteps(grown, lib, { ...stock, count: { made: 0, kept: 0 } }, options))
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
  readonly #things: Kept<Thing | THREE.Group>
  readonly #land = new Kept<THREE.Mesh[]>()
  readonly #meadow = new Kept<Meadow>()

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
  async build(
    grown: Grown,
    { signal, ...options }: SceneryBuildOptions & { signal?: Signal } = {},
  ): Promise<BuiltScenery> {
    const stock = {
      things: this.#things.round(),
      land: this.#land.round(),
      meadow: this.#meadow.round(),
      count: this.count,
    }
    const turns = new Turns(signal)
    let built: BuiltScenery | undefined
    try {
      await turns.next()
      built = await turns.run(scenerySteps(grown, this.lib, stock, options))
      await turns.run(paintSteps())
      // Also when it was stopped in the last step: nobody waits for this place any more.
      signal?.throwIfAborted()
      stock.things.done()
      stock.land.done()
      stock.meadow.done()
      return built
    } catch (error) {
      built?.dispose()
      stock.things.stop()
      stock.land.stop()
      stock.meadow.stop()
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
    this.#meadow.clear()
  }
}
