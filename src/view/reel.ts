/**
 * A film ready to be shown: a stage of its own with copies of everything in the house, so that nothing that happens in
 * a film can ever reach the house on view. The copies share shapes and surfaces with it; what a film changes of those
 * it has for itself.
 */
import * as THREE from 'three'
import type { MaterialLibrary } from '../build/materials.js'
import { buildObject } from '../build/objects.js'
import { disposeBuilt } from '../build/shared.js'
import type { Lid } from '../build/slabs.js'
import { buildStructure } from '../build/structure.js'
import { finishPainting } from '../build/textures.js'
import { expanseOf, radiusOf, sightOf } from '../house/expanse.js'
import { CATALOG, objectSize } from '../house/catalog.js'
import { clamp, doorBehind, extentOf, hangs, type Property, type Rehearsal, SCENE } from '../house/film.js'
import { entries, find } from '../house/find.js'
import { isOpen, jointsOf } from '../house/joints.js'
import { placed, restingPose } from '../house/motion.js'
import { floorElevation } from '../house/plan.js'
import type { HouseObject, Opening, P3, Scene, Wall } from '../house/schema.js'
import { darkness } from '../house/sun.js'
import { usuallyOpen } from '../house/switch.js'
import { MAX_LIGHTS } from './stage.js'
import { alike, Look, NOTHING, opacityUnder, orderOf, twin } from './reel-look.js'
import { hasStars, moodAt, moodBetween, ReelSky } from './reel-sky.js'
import { createFill, createRoomLamp, createSpareLights, createSun, frameShadow, INDOOR_LIGHT, Snowfall } from './sky.js'

/** What the house on view lends for the copies. */
export interface Lender {
  renderer: THREE.WebGLRenderer
  materials: MaterialLibrary
  /** The whole house without its objects. */
  structure(): THREE.Object3D
  /** `saw`: what it read from the scene when it was built. */
  object(id: string): { group: THREE.Object3D; saw: Partial<Scene> } | undefined
}

/** Where the picture is drawn: `covered` pixels at the left lie under something. */
export interface Frame {
  width: number
  height: number
  covered: number
}

/** Shadows that only get fainter or wander with the sun are drawn anew so often, in seconds. */
const SHADOWS = 1 / 15
/** A narrow picture shows as much from left to right as one of this shape. */
const NARROW = 1.4
const MOVED = ['by', 'turn', 'scale'] as const

const mix = THREE.MathUtils.lerp
/** The plan's x, y, z are three's x, -z, y. */
const there = ([x, y, z]: P3) => new THREE.Vector3(x, z, -y)

interface Piece {
  id: string
  /** Moves it; what is in it stands where the house has it. */
  outer: THREE.Group
  looks: Map<string, Look>
  shown: Look[]
  /** What it is like in this moment, to see whether anything has changed. */
  state: string
  floor: string | undefined
  object?: HouseObject
  /** The door outside it hangs on. */
  door?: Piece | undefined
  /** The room whose ceiling it is: a flat one goes with the roof over it, but not without its room. */
  ceilingOf?: string | undefined
  /** Whose shift, turn and scale move this piece. */
  mover: string
  opening?: { item: Opening; wall: Wall }
  /** What opens on an object, by name. */
  joints?: string[]
  /** What an object reads from the scene. */
  saw: Partial<Scene>
  build(look: Appearance): THREE.Object3D | undefined
}

interface Appearance {
  time: Scene['time']
  season: Scene['season']
  on: boolean | null
  color: string | null
}

/** From what, to what, and how far: 0 where nothing changes. */
type Change<T> = [T, T, number]
const KEYS = ['time', 'season', 'on', 'color'] as const satisfies (keyof Appearance)[]
type Changes = { [P in keyof Appearance]: Change<Appearance[P]> }

function appearanceIn(changes: Changes, isDone: (k: number, key: keyof Appearance) => boolean): Appearance {
  const now = <T>([a, b, k]: Change<T>, key: keyof Appearance) => (isDone(k, key) ? b : a)
  return {
    season: now(changes.season, 'season'),
    time: now(changes.time, 'time'),
    on: now(changes.on, 'on'),
    color: now(changes.color, 'color'),
  }
}

/** Draws; when that fails halfway, the renderer is again as it was, for the house. */
function drawing(renderer: THREE.WebGLRenderer, work: () => void): void {
  const { autoClear, toneMapping, toneMappingExposure } = renderer
  try {
    work()
  } catch (error) {
    renderer.setRenderTarget(null)
    renderer.setScissorTest(false)
    Object.assign(renderer, { autoClear, toneMapping })
    throw error
  } finally {
    renderer.toneMappingExposure = toneMappingExposure
  }
}

/** Over the whole picture: black, or the end of the shot before. */
class Veil {
  #scene = new THREE.Scene()
  #camera = new THREE.Camera()
  #material = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 at; uniform sampler2D before; uniform float black; uniform float left;
      void main() { gl_FragColor = black > 0.0 ? vec4(0.0, 0.0, 0.0, black) : vec4(texture2D(before, at).rgb, left); }`,
    uniforms: { before: { value: null }, black: { value: 0 }, left: { value: 0 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  #mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.#material)
  #before: THREE.FramebufferTexture | undefined

  constructor(private renderer: THREE.WebGLRenderer) {
    this.#mesh.frustumCulled = false
    this.#scene.add(this.#mesh)
  }

  /** Keeps the picture as it is now. */
  keep(): void {
    const { x, y } = this.renderer.getDrawingBufferSize(new THREE.Vector2())
    const { image } = this.#before ?? {}
    if (image?.width !== x || image.height !== y) {
      this.#before?.dispose()
      this.#before = new THREE.FramebufferTexture(x, y)
      this.#material.uniforms.before!.value = this.#before
    }
    this.renderer.copyFramebufferToTexture(this.#before!)
  }

  draw({ black = 0, left = 0 }: { black?: number; left?: number }): void {
    this.#material.uniforms.black!.value = black
    this.#material.uniforms.left!.value = left
    this.renderer.autoClear = false
    this.renderer.render(this.#scene, this.#camera)
    this.renderer.autoClear = true
  }

  dispose(): void {
    this.#before?.dispose()
    this.#material.dispose()
    this.#mesh.geometry.dispose()
  }
}

export class Reel {
  #scene = new THREE.Scene()
  #camera = new THREE.PerspectiveCamera(40, 1, 0.05, 420)
  #pieces: Piece[] = []
  /** Only those whose look, place or doors can change over the film. */
  #dynamic: Piece[] = []
  /** Only those that have a lamp in any of their looks. */
  #lit = new Set<Piece>()
  #onWays: Set<string>
  #ready = false
  #sky: ReelSky
  #veil: Veil
  #sun = createSun()
  #fill = createFill()
  /** Light in the room the camera is in, as for someone who walks there. */
  #lamp = createRoomLamp()
  /** As many as the house on view has at most: the card has to learn every other number anew. */
  #spares = createSpareLights(MAX_LIGHTS - 1)
  #snow: Snowfall | null = null
  /** The structure in every season the film needs. */
  #structures = new Map<string, Map<string, THREE.Object3D>>()
  /** Surfaces that change with the light: glass, and what mirrors the sky. */
  #shiny = new Map<THREE.Material, THREE.Material>()
  /** The middle of a thing's lower side: there it turns and grows. */
  #bases = new Map<string, THREE.Vector3>()
  #sunny: boolean
  #dark = 0
  #time = Number.NaN
  #exposure = 1
  #light = { environment: 1, fill: 1 }
  #shadowsDue: 'now' | 'soon' | false = 'now'
  #shadowsAt = 0
  #built: THREE.Object3D[] = []

  constructor(
    readonly rehearsal: Rehearsal,
    private lender: Lender,
  ) {
    const { house, changing } = rehearsal
    this.#sunny = rehearsal.sunAt(0) !== undefined
    this.#onWays = new Set(rehearsal.film.ways.flatMap(({ motion }) => motion.tracks.map(({ id }) => id)))
    this.#sky = new ReelSky(lender.renderer)
    this.#veil = new Veil(lender.renderer)
    // Only what moves gets new places: a house has thousands of parts.
    this.#scene.matrixWorldAutoUpdate = false
    this.#scene.add(this.#sky.dome, this.#sun, this.#sun.target, this.#fill, this.#lamp, ...this.#spares)
    this.#frameSun()
    const floors = new Map(entries(house).flatMap((one) => ('floor' in one ? [[one.id, one.floor.id]] : [])))
    const { scene } = house
    const seasons = (changing.get(SCENE)?.get('season') ?? [])
      .flatMap(({ steps }) => steps.map(({ value }) => value as Scene['season'] | null))
      .filter((one) => one !== null)
    for (const [key, node] of this.#structure(scene.season)) {
      const { lid } = node.userData as { lid?: Lid }
      const id = lid?.roof ?? key
      const found = find(house, id)
      this.#add({
        id,
        ceilingOf: lid?.room,
        floor: floors.get(id),
        saw: seasons.some((one) => !alike(node, this.#structure(one).get(key))) ? { season: scene.season } : {},
        ...(found?.kind === 'opening' && { opening: { item: found.item, wall: found.wall } }),
        build: ({ season }) => this.#structure(season).get(key) ?? node,
      })
    }
    for (const object of house.objects) {
      const lent = lender.object(object.id)
      if (!lent) continue
      this.#add({
        id: object.id,
        floor: object.floor,
        object,
        joints: jointsOf(object).map(({ name }) => name),
        door: this.#pieces.find((one) => one.id === doorBehind(house, object)),
        saw: lent.saw,
        build: ({ time, season, on, color }) => {
          const same =
            on === (object.on ?? null) &&
            color === null &&
            (!('time' in lent.saw) || time === house.scene.time) &&
            (!('season' in lent.saw) || season === house.scene.season)
          let group = lent.group
          if (!same) {
            const next = { ...object, ...(on !== null && { on }), ...(color !== null && { surface: color }) }
            group = buildObject(next, lender.materials, { ...house.scene, time, season })
            this.#built.push(group)
          }
          const root = twin(group, this.#surface)
          const { at, z } = restingPose(house, object)
          const floor = hangs(object.type) && house.floors.find((f) => f.id === object.floor)
          const top = floor
            ? floorElevation(house, floor.id) + floor.height + (CATALOG[object.type]?.lift ?? 0) - (object.lift ?? 0)
            : z
          root.position.copy(there([...at, top]))
          root.rotation.set(0, THREE.MathUtils.degToRad(object.rotation), 0)
          root.scale.set(1, 1, 1)
          return root
        },
      })
    }
    if (house.scene.snowfall || changing.get(SCENE)?.has('snow')) {
      this.#snow = new Snowfall(new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(36, 18, 36)), 11_000)
      this.#scene.add(this.#snow.points)
    }
  }

  #add(piece: Omit<Piece, 'outer' | 'looks' | 'shown' | 'state' | 'mover'>): void {
    const outer = new THREE.Group()
    outer.matrixAutoUpdate = false
    this.#scene.add(outer)
    const { changing } = this.rehearsal
    // A ceiling moves with the roof, or with its room when only that is moved.
    const isMoved = (one: string) => MOVED.some((property) => changing.get(one)?.has(property))
    const mover =
      piece.ceilingOf !== undefined && !isMoved(piece.id) && isMoved(piece.ceilingOf) ? piece.ceilingOf : piece.id
    const added: Piece = { ...piece, mover, outer, looks: new Map(), shown: [], state: '' }
    this.#pieces.push(added)
    if (this.#changes(added)) this.#dynamic.push(added)
  }

  #changes({ id, ceilingOf, door, joints, saw }: Piece): boolean {
    const { changing } = this.rehearsal
    return (
      changing.has(id) ||
      (ceilingOf !== undefined && changing.has(ceilingOf)) ||
      (door !== undefined &&
        (Boolean(changing.get(door.id)?.has('open')) || (this.#sunny && this.#open(door, 0) > 0))) ||
      ('season' in saw && Boolean(changing.get(SCENE)?.has('season'))) ||
      (this.#sunny && 'time' in saw) ||
      Boolean(joints?.some((name) => changing.get(`${id}/${name}`)?.has('open'))) ||
      this.#onWays.has(id)
    )
  }

  /** A film with a sun that moves has glass and mirrors of its own. */
  #surface = (material: THREE.Material): THREE.Material => {
    if (!this.#sunny || !(material instanceof THREE.MeshStandardMaterial) || !material.envMap) return material
    const { materials } = this.lender
    const source = material === materials.glass(true) ? materials.glass(false) : material
    let own = this.#shiny.get(source)
    if (!own) this.#shiny.set(source, (own = source.clone()))
    return own
  }

  #structure(season: Scene['season']): Map<string, THREE.Object3D> {
    let nodes = this.#structures.get(season)
    if (nodes) return nodes
    const { house } = this.rehearsal
    let whole: THREE.Object3D
    if (season === house.scene.season) whole = this.lender.structure()
    else {
      whole = buildStructure({ ...house, scene: { ...house.scene, season } }, 'outside', this.lender.materials)
      this.#built.push(whole)
    }
    nodes = new Map()
    const add = (id: string, node: THREE.Object3D) => {
      const group = nodes!.get(id) ?? new THREE.Group()
      nodes!.set(id, group.add(twin(node, this.#surface)))
    }
    for (const [i, child] of whole.children.entries()) {
      if (child.userData.id === undefined) add(`~${i}`, child)
      child.traverse((node) => {
        const { id, kind, lid } = node.userData as { id?: string; kind?: string; lid?: Lid }
        // No id begins like that: a thing may be called like the terrain or the block around a flat.
        if (id !== undefined) add(kind === 'ground' ? `~${id}` : id, node)
        if (!lid) return
        const key = `~${lid.roof}/${lid.room}`
        add(key, node)
        nodes!.get(key)!.userData = { lid }
      })
    }
    this.#structures.set(season, nodes)
    return nodes
  }

  #frameSun(): void {
    const { house } = this.rehearsal
    const expanse = expanseOf(house)
    const [w, s, e, n] = expanse.rect
    const radius = radiusOf(expanse)
    this.#sun.target.position.set((w + e) / 2, 0, -(s + n) / 2)
    frameShadow(this.#sun, radius)
    this.#scene.fog = new THREE.Fog('#ffffff', radius * 2.5, sightOf(radius))
    this.#camera.far = Math.max(420, sightOf(radius))
  }

  /** Has the card learn what this film needs, so that it doesn't stop for it halfway. */
  prepare(): void {
    drawing(this.lender.renderer, () => this.#prepare())
  }
  #prepare(): void {
    this.#setLight(0)
    this.#setPieces(0)
    this.#prepareLooks()
    // Surfaces nobody has seen yet would be painted bit by bit.
    finishPainting()
    const fades = (id?: string) => id !== undefined && this.rehearsal.changing.get(id)?.has('opacity')
    const changing = this.#dynamic.flatMap(({ id, ceilingOf, door, looks }) =>
      looks.size > 1 || door || fades(id) || fades(ceilingOf) ? [...looks.values()] : [],
    )
    // Only a picture has the card really get everything ready; of that a dot is enough.
    const { renderer } = this.lender
    renderer.setScissorTest(true)
    renderer.setScissor(0, 0, 1, 1)
    this.#aim(0, 0, { width: 16, height: 9, covered: 0 })
    for (const share of changing.length ? [1, 0.5] : [1]) {
      for (const look of changing) look.show(share)
      for (const { outer } of this.#pieces) outer.updateMatrixWorld(true)
      renderer.compile(this.#scene, this.#camera)
      renderer.shadowMap.needsUpdate = true
      renderer.render(this.#scene, this.#camera)
    }
    renderer.setScissorTest(false)
    for (const piece of this.#dynamic) {
      for (const look of piece.looks.values()) look.show(piece.shown.includes(look) ? 1 : 0)
      piece.state = ''
    }
    this.#sky.reset()
    this.#shadowsDue = 'now'
    this.#time = Number.NaN
  }

  /** Each thing needs only its own keys and the changes of the scene it sees. */
  #prepareLooks(): void {
    const { changing, seconds, house, sunAt } = this.rehearsal
    const keys = (id: string, ...properties: Property[]) => {
      const channels = changing.get(id)
      return properties.flatMap((property) =>
        (channels?.get(property) ?? []).flatMap(({ steps }) =>
          steps.flatMap(({ arrives, leaves }) => [clamp(arrives, 0, seconds), clamp(leaves, 0, seconds)]),
        ),
      )
    }
    // Even two short changes can overlap between keys.
    const samples = (times: number[]) => {
      const sorted = [...new Set([0, ...times, seconds])].sort((a, b) => a - b)
      return sorted.flatMap((time, i) => (i ? [(sorted[i - 1]! + time) / 2, time] : [time]))
    }
    const seasons = keys(SCENE, 'season')
    const sun = keys(SCENE, 'hour', 'month')
    const daylight = new Map<number, number>()
    let starry = false
    const darkAt = (time: number) => {
      const known = daylight.get(time)
      if (known !== undefined) return known
      const at = sunAt(time)
      starry ||= hasStars(house.scene, at)
      const dark = at ? darkness(at) : 0
      daylight.set(time, dark)
      return dark
    }
    const grid = new Set(samples(sun))
    if (this.#sunny) for (let time = 0; time < seconds; time += 0.25) grid.add(time)
    for (const time of grid) darkAt(time)
    for (const piece of this.#dynamic) {
      const times = keys(piece.id, 'on', 'color')
      if ('season' in piece.saw) times.push(...seasons)
      const lit = this.#sunny && 'time' in piece.saw
      if (!lit && !times.length) continue
      const moments = lit ? new Set([...grid, ...samples([...times, ...sun])]) : samples(times)
      for (const time of moments) this.#buildBetween(piece, time, lit ? darkAt(time) : 0)
    }
    if (starry) this.#sky.prepareStars()
  }

  /** Draws the picture of a second; `only` this shot, without what lies over its beginning and its end. */
  draw(time: number, frame: Frame, only?: number): void {
    drawing(this.lender.renderer, () => this.#draw(time, frame, only))
  }
  #draw(time: number, frame: Frame, only?: number): void {
    const { renderer } = this.lender
    const { shot, before, black } =
      only === undefined ? this.rehearsal.viewAt(time) : { shot: only, before: undefined, black: 0 }
    this.#set(time)
    renderer.toneMappingExposure = this.#exposure
    if (this.#shadowsDue === 'now' || (this.#shadowsDue && Math.abs(time - this.#shadowsAt) >= SHADOWS)) {
      renderer.shadowMap.needsUpdate = true
      this.#shadowsDue = false
      this.#shadowsAt = time
    }
    if (before) {
      this.#aim(before.shot, time, frame)
      renderer.render(this.#scene, this.#camera)
      this.#veil.keep()
    }
    this.#aim(shot, time, frame)
    renderer.render(this.#scene, this.#camera)
    if (before) this.#veil.draw({ left: before.left })
    if (black > 0) this.#veil.draw({ black })
  }

  /** Everything as it is at this second. */
  #set(time: number): void {
    if (time === this.#time) return
    this.#time = time
    this.#setLight(time)
    this.#setPieces(time)
  }

  #setPieces(time: number): void {
    if (!this.#ready) {
      for (const piece of this.#pieces) this.#setPiece(piece, time)
      this.#ready = true
      return
    }
    for (const piece of this.#dynamic) this.#setPiece(piece, time)
  }

  #setLight(time: number, sky = true): void {
    const { house, between, sunAt } = this.rehearsal
    const { scene } = house
    const sun = sunAt(time)
    if (sky) {
      const season = between(SCENE, 'season', time)
      const m = sun
        ? moodAt(scene, sun)
        : moodBetween(scene, season?.a ?? scene.season, season?.b ?? scene.season, season?.k ?? 0)
      const night = 'night' in m ? (m as { night: number }).night : m.stars ? 1 : 0
      this.#scene.environment = this.#sky.show(m, night, time)
      this.#light = { environment: m.environment, fill: m.fill }
      this.#exposure = m.exposure
      this.#fill.color.set(m.sky[1])
      this.#scene.fog!.color.set(m.sky[2])
      this.#sun.color.set(m.sun.color)
      this.#sun.intensity = m.sun.intensity
      const from = new THREE.Vector3(...m.sun.from)
        .normalize()
        .multiplyScalar(this.#sun.shadow.camera.far / 2)
        .add(this.#sun.target.position)
      if (from.distanceTo(this.#sun.position) > 1e-3) this.#shadowsDue ||= 'soon'
      this.#sun.position.copy(from)
      this.#sun.updateMatrixWorld()
      this.#sun.target.updateMatrixWorld()
    }
    this.#dark = sun ? darkness(sun) : 0
    for (const [source, own] of this.#shiny as Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>) {
      own.envMapIntensity = mix(1, 0.3, this.#dark)
      const { materials } = this.lender
      if (source !== materials.glass(false)) continue
      const lit = materials.glass(true) as THREE.MeshStandardMaterial
      own.color.lerpColors(source.color, lit.color, this.#dark)
      own.metalness = mix(source.metalness, lit.metalness, this.#dark)
      own.opacity = mix(source.opacity, lit.opacity, this.#dark)
      own.emissive.copy(lit.emissive)
      own.emissiveIntensity = lit.emissiveIntensity * this.#dark
    }
  }

  /** What changes about how a thing looks: from what to what, and how far it has got. */
  #changing({ id, object, saw }: Piece, time: number, dark = this.#dark): Changes {
    const { house, between } = this.rehearsal
    const { scene } = house
    const change = <T>(now: { a: T | null; b: T | null; k: number } | undefined, usual: T): Change<T> => {
      if (!now) return [usual, usual, 0]
      const [a, b] = [now.a ?? usual, now.b ?? usual]
      const k = clamp(now.k)
      if (a === b || k === 0) return [a, a, 0]
      return k === 1 ? [b, b, 0] : [a, b, k]
    }
    return {
      season: change('season' in saw ? between(SCENE, 'season', time) : undefined, scene.season),
      time: change<Scene['time']>(
        this.#sunny && 'time' in saw ? { a: 'day', b: 'evening', k: dark } : undefined,
        scene.time,
      ),
      on: change<boolean | null>(object && between(id, 'on', time), object?.on ?? null),
      color: change<string | null>(object && between(id, 'color', time), null),
    }
  }

  /**
   * All ways a thing looks at this moment, from below to the top, with how much there is of each. Changes at the same time
   * have got differently far: first comes the thing without any of them, then with the one that is furthest, then with the
   * next one, too. So each of them has its own share of the whole, whatever the others do.
   */
  #appearances(piece: Piece, time: number): { appearance: Appearance; weight: number }[] {
    const changes = this.#changing(piece, time)
    const steps = [...new Set(Object.values(changes).map(([, , k]) => k))].filter(Boolean).toSorted((a, b) => b - a)
    const all = [Infinity, ...steps].map((far, i) => ({
      // With the changes that have got at least so far.
      appearance: appearanceIn(changes, (k) => k >= far),
      weight: (i ? far : 1) - (steps[i] ?? 0),
    }))
    // Snow covers most things. Grass and leaves instead stand out beyond the snow or bare branches and must fade over them.
    const bare = piece.id === '~ground' || piece.object?.type === 'tree'
    const onTop = (one: (typeof all)[number]) => (one.appearance.season === 'winter') !== bare
    return [...all.filter((one) => !onTop(one)), ...all.filter(onTop)]
  }

  /** Builds every combination in case one change overtakes another between samples. */
  #buildBetween(piece: Piece, time: number, dark: number): void {
    const changes = this.#changing(piece, time, dark)
    const under = KEYS.filter((key) => changes[key][2] > 0)
    for (let one = 0; one < 2 ** under.length; one++)
      this.#look(piece, appearanceIn(changes, (_, key) => Boolean((one >> under.indexOf(key)) & 1) && under.includes(key))) // prettier-ignore
  }

  /** How far a door is open, from 0 to 1. */
  #open({ id, opening }: Piece, time: number): number {
    if (!opening) return 0
    const usual = usuallyOpen(opening.wall, opening.item)
    const now = this.rehearsal.between(id, 'open', time)
    return now ? clamp(mix(now.a ?? usual, now.b ?? usual, now.k)) : usual
  }

  /** The same for each of what opens on a thing: what is said of one counts more than what is said of all. */
  #joints({ id, object, joints }: Piece, time: number): Record<string, number> {
    if (!object || !joints?.length) return {}
    const { between } = this.rehearsal
    const all = between(id, 'open', time)
    const at = (now: typeof all, usual: number) => (now ? clamp(mix(now.a ?? usual, now.b ?? usual, now.k)) : usual)
    return Object.fromEntries(
      // One that begins to move does so from where all of it is.
      joints.map((name) => [name, at(between(`${id}/${name}`, 'open', time), at(all, Number(isOpen(object, name))))]),
    )
  }

  #setPiece(piece: Piece, time: number): void {
    const { id, object, outer, door, ceilingOf, mover } = piece
    const { house, number, onWay, shifted, pivotOf } = this.rehearsal
    // What hangs on a door outside goes away with it when it opens.
    const left = (one: string) => clamp(number(one, 'opacity', time, 1))
    const opacity =
      left(id) * (ceilingOf === undefined ? 1 : left(ceilingOf)) * (door ? clamp(1 - this.#open(door, time) * 6) : 1)
    const appearances = this.#appearances(piece, time)
    const [open, joints] = [this.#open(piece, time), this.#joints(piece, time)]
    const [by, turn, scale] = [shifted(mover, time), number(mover, 'turn', time, 0), number(mover, 'scale', time, 1)]
    const way = this.#onWays.has(id) ? onWay(id, time) : undefined
    const pivot = turn || scale !== 1 ? pivotOf(mover, time) : mover
    const state = JSON.stringify([
      opacity,
      appearances,
      open,
      joints,
      by,
      turn,
      scale,
      pivot,
      way,
      appearances.length > 1 || opacity < 1 ? this.#dark : 0,
    ])
    if (state === piece.state) return
    piece.state = state
    this.#shadowsDue ||= 'soon'

    const looks = appearances.map(({ appearance, weight }) => ({ look: this.#look(piece, appearance), weight }))
    for (const old of piece.shown) if (!looks.some(({ look }) => look === old)) old.show(0)
    let [above, order] = [0, Infinity]
    // From the top: whether one below it is hardly there makes no difference to when a look is drawn.
    for (const { look, weight } of looks.toReversed()) {
      look.open((name) => (name === undefined ? open : (joints[name] ?? 0)))
      const share = opacity * weight
      order = Math.min(orderOf(opacityUnder(share, above)), order - 2)
      // A lamp that goes on gets brighter while the dark one is still there beneath it.
      look.show(share, above, order)
      above += share
    }
    piece.shown = looks.map(({ look }) => look)

    const old = outer.matrix.clone()
    outer.matrix.identity()
    if (way && object) {
      const { axes, origin } = placed(objectSize(object), way)
      const [x, y, z] = axes.map(there) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
      const [root] = piece.shown
      root!.root.updateMatrix()
      outer.matrix
        .makeBasis(x, z, y.negate())
        .setPosition(there(origin as P3))
        .multiply(root!.root.matrix.clone().invert())
    } else if (by.some(Boolean) || turn || scale !== 1) {
      let base = this.#bases.get(pivot)
      if (!base) {
        const { middle, size } = extentOf(house, pivot) ?? { middle: [0, 0, 0] as P3, size: [0, 0, 0] as P3 }
        base = there([middle[0], middle[1], middle[2] - size[2] / 2])
        this.#bases.set(pivot, base)
      }
      outer.matrix
        .makeTranslation(base.clone().add(there(by)))
        .multiply(new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(turn)))
        .scale(new THREE.Vector3().setScalar(Math.max(scale, 1e-3)))
        .multiply(new THREE.Matrix4().makeTranslation(base.clone().negate()))
    }
    outer.updateMatrixWorld(true)
    if (!outer.matrix.equals(old)) this.#shadowsDue = 'now'
  }

  #look(piece: Piece, appearance: Appearance): Look {
    const key = JSON.stringify(appearance)
    let look = piece.looks.get(key)
    if (!look) {
      look = new Look(piece.build(appearance) ?? new THREE.Group())
      look.show(0)
      piece.looks.set(key, look)
      piece.outer.add(look.root)
      if (look.lights.length) this.#lit.add(piece)
    }
    return look
  }

  /** The camera of a shot, and the light where it is. */
  #aim(shot: number, time: number, { width, height, covered }: Frame): void {
    const { at, yaw, pitch, fov, roll } = this.rehearsal.eyeAt(shot, time)
    const { inside, light, floors } = this.rehearsal.indoorsAt(shot, time)
    const camera = this.#camera
    const free = Math.max(1, width - covered)
    const tall = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * Math.max(1, (NARROW * height) / free)
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tall))
    camera.setViewOffset(free, height, free - width, 0, width, height)
    camera.position.copy(there(at))
    camera.rotation.set(pitch, -yaw, -THREE.MathUtils.degToRad(roll), 'YXZ')
    camera.updateMatrixWorld()
    this.#sky.dome.position.copy(camera.position)
    this.#sky.dome.updateMatrixWorld()

    this.#scene.environmentIntensity = this.#light.environment * mix(1, INDOOR_LIGHT.environment, inside)
    this.#fill.intensity = this.#light.fill * mix(1, INDOOR_LIGHT.fill, inside)
    this.#lamp.intensity = INDOOR_LIGHT.lamp * inside
    this.#lamp.position.copy(there(light))
    this.#lamp.updateMatrixWorld()
    if (this.#snow) {
      const falling = this.rehearsal.number(SCENE, 'snow', time, this.rehearsal.house.scene.snowfall ? 1 : 0)
      const opacity = 0.9 * clamp(falling) * (1 - inside)
      this.#snow.points.visible = opacity > NOTHING
      if (this.#snow.points.visible) this.#snow.at(time, camera.position)
      ;(this.#snow.points.material as THREE.PointsMaterial).opacity = opacity
    }
    this.#setLamps(camera.position, inside, floors, time)
  }

  /** The nearest lamps shine: those of the floor the camera is on, or that one looks into from above. */
  #setLamps(from: THREE.Vector3, inside: number, floors: Map<string, number>, time: number): void {
    const open = new Map(
      this.rehearsal.house.floors.map((floor, i) => [
        floor.id,
        Math.max(floors.get(floor.id) ?? 0, (1 - inside) * (1 - this.#cover(i, time))),
      ]),
    )
    const at = new THREE.Vector3()
    const lamps: { light: THREE.PointLight; intensity: number; far: number }[] = []
    for (const piece of this.#lit) {
      const share = piece.floor ? (open.get(piece.floor) ?? 0) : 1 - inside
      // The same lamp in several looks is one light, with the color of all of them: there is only room for a few.
      const own: { light: THREE.PointLight; intensity: number }[] = []
      for (const look of piece.shown) {
        for (const [i, { light, strength, color }] of look.lights.entries()) {
          light.visible = false
          const intensity = strength * share * look.share
          if (!look.root.visible || intensity <= 0) continue
          const lamp = (own[i] ??= { light, intensity: 0 })
          lamp.intensity += intensity
          if (lamp.light === light) light.color.copy(color)
          else lamp.light.color.lerp(color, intensity / lamp.intensity)
        }
      }
      for (const { light, intensity } of own.filter(Boolean))
        if (intensity > 0.01) lamps.push({ light, intensity, far: light.getWorldPosition(at).distanceTo(from) })
    }
    lamps.sort((a, b) => a.far - b.far)
    const [most, limit] = [MAX_LIGHTS - 1, lamps[MAX_LIGHTS - 1]?.far ?? Infinity]
    for (const { light, intensity, far } of lamps.slice(0, most)) {
      light.visible = true
      // The one whose place another takes is dark by then.
      light.intensity = intensity * clamp(limit - far)
    }
    for (const [i, spare] of this.#spares.entries()) spare.visible = i < most - lamps.length
  }

  /** How much of what lies over a floor is there: the floor above, or the roof. */
  #cover(floor: number, time: number): number {
    const { house, number } = this.rehearsal
    const above = house.floors[floor + 1]?.rooms.length ? house.floors[floor + 1]!.rooms : house.roofs
    if (!above.length) return 1
    return Math.max(...above.map(({ id }) => clamp(number(id, 'opacity', time, 1))))
  }

  dispose(): void {
    const own = new Set<THREE.InstancedBufferAttribute>()
    for (const root of this.#built)
      root.traverse((node) => {
        if (node instanceof THREE.InstancedMesh) own.add(node.instanceMatrix)
      })
    for (const { looks } of this.#pieces) for (const look of looks.values()) look.dispose((matrix) => own.has(matrix))
    for (const root of this.#built) disposeBuilt(root)
    for (const own of this.#shiny.values()) own.dispose()
    this.#snow?.dispose()
    this.#sun.dispose()
    this.#sky.dispose()
    this.#veil.dispose()
  }
}
