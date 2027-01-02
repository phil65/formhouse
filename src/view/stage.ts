/**
 * The house as a three.js scene: its parts, light, sky, cables, things on their way, and pictures of it. Knows no
 * person: where the camera is, what is selected or dragged is the matter of the viewer on top.
 */
import * as THREE from 'three'
import type { ViewTarget, Weight, Weights } from '../agent/tools.js'
import { MaterialLibrary, type MaterialOptions } from '../build/materials.js'
import { buildObject } from '../build/objects.js'
import { boundsOf, inTheWay, placeObject, roomBox } from '../build/placing.js'
import { disposeBuilt, share, shared } from '../build/shared.js'
import { buildSeeThrough, buildStructure } from '../build/structure.js'
import { buildUnderlays, showUnderlays } from '../build/underlays.js'
import { copiesOf, cutOpen, madeWhole, wholeOf } from '../build/slice.js'
import { weightOf } from '../build/weight.js'
import { finishPainting } from '../build/textures.js'
import { CATALOG } from '../house/catalog.js'
import { type Expanse, expanseOf, radiusOf, sightOf } from '../house/expanse.js'
import type { Files } from '../house/files.js'
import { roomAround } from '../house/film.js'
import { isOutlet, onFloor, spotOn } from '../house/lines.js'
import { awayIn, type Finding, type Motion } from '../house/motion.js'
import { hangsOnOpenings } from '../house/meant.js'
import { isOverhead, stairOpenings } from '../house/place.js'
import { buried, floorElevation } from '../house/plan.js'
import type { House, HouseObject, LineType, P3, Scene, View } from '../house/schema.js'
import { isStairs } from '../house/stairs.js'
import { onOpenDoor } from '../house/switch.js'
import { cutOf } from './cutaway.js'
import { LineLayer, type Paint } from './lines.js'
import { Moves } from './moves.js'
import { FOV, type CameraPose, hasUnderlays, poseOf, portraitPose, resolve } from '../build/poses.js'
import {
  createFill,
  createRoomLamp,
  createSpareLights,
  createSun,
  frameShadow,
  INDOOR_LIGHT,
  type Mood,
  mood,
  skyLight,
  skyTexture,
  Snowfall,
  STUDIO,
} from './sky.js'
import { Trail } from './trail.js'
import { CameraPath } from './camera-path.js'

export const MAX_LIGHTS = 6
/** Before the view's name, for the house one sees through. */
const THROUGH = 'through:'
const ALL_LINES: ReadonlySet<LineType> = new Set()
/** Behind a thing that is shown alone. */
const PAPER = new THREE.Color('#dfe3e4')
/** Behind the house one sees through. */
const SHEET = new THREE.Color('#e3ddd0')
/** Furniture where one looks at what is in the walls. */
const FADED = share(
  new THREE.MeshLambertMaterial({ color: '#c9c2b4', transparent: true, opacity: 0.22, depthWrite: false }),
)

/** What a person has before them. */
export interface Look {
  view: View
  /** The floor one stands on: `view` is "outside" then, whole rooms with their ceilings. */
  room?: string | undefined
  /** `lamp` shines. */
  lit?: boolean
  /** So many of the house's lamps shine at most. */
  lamps?: number
  /** Cables and pipes that are out of sight; pictures from elsewhere have all of them. */
  without?: ReadonlySet<LineType>
  paint?: Paint | null
  /** The plans one draws over; default: where a floor is seen cut open. */
  underlays?: boolean
}

/** Where a camera begins to see that is so far away from what it looks at: the farther, the finer it tells apart what is there. */
export const nearFor = (far: number): number => THREE.MathUtils.clamp(far / 300, 0.1, 5)

/** A fire counts for more than the path lights that are as near. */
const strengthOf = (node: THREE.Object3D) => (node instanceof THREE.PointLight ? node.intensity : 1)

/** From where somebody is in a room, from top to bottom, in degrees. */
const WIDE = 65
/** A window, a railing or the back of a seat is as near before such a camera, whatever it looks at. */
const CLOSE = 0.15

export interface Shot {
  width: number
  height: number
  /** From where; its view is given. */
  target: ViewTarget
  /** As this camera sees it instead. */
  camera?: THREE.PerspectiveCamera
  /** Only the thing in focus, turned by this angle. */
  portrait?: number
  quality?: number
}

export class Stage {
  readonly materials: MaterialLibrary
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  /** What lies over the house (a selection, a ruler): not in pictures, and nothing one can hit. */
  readonly marks = new THREE.Group()
  /** The way of a film's camera, for whoever wants to see it in the house: `path.show(rehearse(house, film), remarks)`. */
  readonly path = new CameraPath()
  /** The cables and pipes. */
  readonly layer = new LineLayer(() => {
    const { z, w } = this.renderer.getViewport(new THREE.Vector4())
    return new THREE.Vector2(z, w)
  })
  /** Who walks around has light in the room: the sky's comes through the ceiling and makes no shade. */
  readonly lamp = createRoomLamp()
  /** The walls are seen through, and what is in them shows; counts from the next `show`. */
  seeThrough = false
  /** Something has arrived (a photo, a texture, the graphics card again): time for a new picture. */
  onChange: () => void = () => {}

  #discard = new Set<() => void>()
  #house: House
  #look: Look = { view: 'outside' }
  #sun = createSun()
  #fill = createFill()
  #structures = new Map<View, THREE.Group>()
  #structureKey = ''
  #underlays = new THREE.Group()
  /** `saw`: what the object read from the scene when it was built. */
  #objects = new Map<string, { key: string; saw: Partial<Scene>; group: THREE.Group }>()
  #snow: Snowfall | null = null
  /** What light, haze and ground go by: the plot, and what is large around it. */
  #expanse: Expanse
  #skyKey = ''
  #sky: THREE.Texture | null = null
  #environment: THREE.WebGLRenderTarget | null = null
  /** Of the light for things alone. */
  #studio: THREE.WebGLRenderTarget | null = null
  #shadowsDue = true
  /** Shine with nothing, so that there are always as many lights when there are any. */
  #spares = createSpareLights(MAX_LIGHTS)
  #haze: THREE.Fog | null = null
  #hazy = true
  /** How strong the sky's light and the light from everywhere are outside. */
  #daylight = 1
  #skylight = 1
  #moves: Moves | null = null
  #trail = new Trail()
  /** The id that is selected: a line shines. */
  #picked: string | null = null
  /** The view whose things are visible right now, also in pictures from elsewhere. */
  #shown: View = 'outside'

  /** `files`: what is in those the house names (`readFiles`), or {} until they are read; without, names are addresses. */
  constructor(house: House, { files, ...options }: { files?: Files } & Pick<MaterialOptions, 'modelDecoders'> = {}) {
    this.#house = house
    this.#expanse = expanseOf(house)
    this.materials = new MaterialLibrary(undefined, files, options)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    // Asking for mistakes in the shaders waits for the card, one by one.
    this.renderer.debug.checkShaderErrors = false
    this.lamp.visible = false
    this.scene.add(
      this.#sun,
      this.#sun.target,
      this.#fill,
      this.marks,
      this.lamp,
      this.layer,
      this.#trail,
      ...this.#spares,
    )
    this.marks.add(this.path)
    this.materials.onLoad = () => this.onChange()
    this.materials.onSwap = () => this.#discarding()
    this.materials.onModel = () => {
      this.build(this.#house)
      this.#back()
    }
    this.renderer.domElement.addEventListener('webglcontextrestored', this.#restored)
    this.build(house)
    this.#back()
  }

  /**
   * Listens for when built parts are about to go so copies of them (such as a film) can let go; returns a function that
   * stops listening.
   */
  onDiscard(listen: () => void): () => void {
    this.#discard.add(listen)
    return () => void this.#discard.delete(listen)
  }

  #discarding(): void {
    // One of them may have made another one stop.
    for (const listen of [...this.#discard]) if (this.#discard.has(listen)) listen()
  }

  /**
   * The graphics card was taken away (sleep, a driver update) and is back: three.js uploads everything again, but the
   * sky's light was drawn on the card and is lost.
   */
  #restored = () => {
    this.#discarding()
    this.#skyKey = ''
    this.#studio?.dispose()
    this.#studio = null
    this.#setMood()
    this.#back()
    this.onChange()
  }

  /** Has the card learn beforehand, beside everything else, what it needs once the lamps are on (or off). */
  warmUp(camera: THREE.Camera): void {
    const lights = [...this.#spares]
    this.scene.traverseVisible((node) => node instanceof THREE.PointLight && node !== this.lamp && lights.push(node))
    const shown = lights.map((light) => light.visible)
    const lit = shown.includes(true)
    for (const light of lights) light.visible = !lit && this.#spares.includes(light)
    this.renderer.compile(this.scene, camera)
    for (const [i, light] of lights.entries()) light.visible = shown[i]!
  }

  // --- The house ---------------------------------------------------------------------------------

  get house(): House {
    return this.#house
  }

  /** Takes a (changed) house; only the parts that differ are built again. `show` puts it into the picture. */
  build(house: House): void {
    this.#discarding()
    this.#house = house
    this.#expanse = expanseOf(house)
    // What was carried, or the floor it was carried on, is gone (undone).
    if (this.#moves?.follow(house) === false) this.#dropMoves()
    this.materials.setHouse(house)
    const { floors, roofs, scene } = house
    const { revision } = this.materials
    // Stairs open the floor above them.
    const wells = floors.map((_, i) => stairOpenings(house, i))
    const structureKey = JSON.stringify([
      floors,
      roofs,
      house.building,
      { ...scene, snowfall: null, sun: null },
      revision,
      wells,
      this.#expanse,
    ])
    if (structureKey !== this.#structureKey) {
      for (const group of this.#structures.values()) disposeBuilt(group)
      this.#structures.clear()
      this.#structureKey = structureKey
    }
    const ids = new Set(house.objects.map((o) => o.id))
    for (const [id, { group }] of this.#objects) {
      if (!ids.has(id)) {
        disposeBuilt(group)
        this.#objects.delete(id)
      }
    }
    for (const object of house.objects) {
      // Where it stands and how it was made doesn't change its shape; of the floor only whether there is one.
      const {
        position: _,
        rotation: __,
        lift: ___,
        stands: ____,
        recipe: _____,
        note: ______,
        floor,
        ...looks
      } = object
      const key = JSON.stringify([looks, floor !== undefined, revision])
      const old = this.#objects.get(object.id)
      if (old?.key !== key || Object.entries(old.saw).some(([name, value]) => scene[name as keyof Scene] !== value)) {
        if (old) disposeBuilt(old.group)
        const saw: Partial<Scene> = {}
        const watched = new Proxy(scene, {
          get: (target, name: keyof Scene) => (Object.assign(saw, { [name]: target[name] }), target[name]),
        })
        const group = buildObject(object, this.materials, watched)
        this.#objects.set(object.id, { key, saw, group })
        this.scene.add(group)
      }
      this.place(object)
    }
    disposeBuilt(this.#underlays)
    this.#underlays = buildUnderlays(house, this.materials)
    this.scene.add(this.#underlays)
    this.#setMood()
  }

  /** Takes what is in the files the house names, all or those that have changed: only the pictures are new. */
  setFiles(files: Files): void {
    const { revision } = this.materials
    this.materials.setFiles(files)
    if (this.materials.revision !== revision) {
      this.build(this.#house)
      this.#back()
    }
    this.onChange()
  }

  /** What an object of the house is built of. */
  group(id: string): THREE.Group {
    return this.#objects.get(id)!.group
  }

  /** The same, with what it read from the scene when it was built. */
  object(id: string): { group: THREE.Group; saw: Partial<Scene> } | undefined {
    return this.#objects.get(id)
  }

  /** How much there is to draw of each thing and of all of it: counted in what is built, whether one sees it now or not. */
  get weights(): Weights {
    const things = new Map([...this.#objects].map(([id, { group }]) => [id, weightOf(group)] as const))
    // One of the views is shown at a time; that from outside has all walls.
    const structure = this.#structures.get('outside') ?? this.#structures.values().next().value
    const all = [...things.values(), ...(structure ? [weightOf(structure)] : [])]
    const sum = (key: keyof Weight) => all.reduce((total, one) => total + one[key], 0)
    return { house: { meshes: sum('meshes'), triangles: sum('triangles') }, things }
  }

  /** The whole house without its objects, also while another view is shown. */
  structure(): THREE.Group {
    let whole = this.#structures.get('outside')
    if (!whole) {
      whole = buildStructure(this.#house, 'outside', this.materials)
      whole.visible = false
      this.#structures.set('outside', whole)
      this.scene.add(whole)
    }
    return whole
  }

  /** Shows an object where it is said to be, before the house is changed. */
  place(object: HouseObject): void {
    placeObject(this.#house, object, this.group(object.id))
  }

  /** The house with this object somewhere else on its floor, without building anything. */
  move(object: HouseObject): void {
    const objects = this.#house.objects.map((o) => (o.id === object.id ? object : o))
    this.#house = { ...this.#house, objects }
    this.place(object)
  }

  #placeAll(): void {
    for (const object of this.#house.objects) this.place(object)
  }

  // --- Things on their way -------------------------------------------------------------------------

  /** Shows things on their way (null: where they are in the house again); `moveOn` says where on it. */
  play(motion: Motion | null, findings: Finding[] = []): void {
    this.#dropMoves()
    if (motion) {
      this.#moves = new Moves(this.#house, motion, findings)
      this.scene.add(...this.#moves.outlines)
    }
    this.#placeAll()
    this.#trail.show(motion, findings)
    this.#back()
  }

  #dropMoves(): void {
    this.#moves?.dispose()
    this.#moves = null
    this.#trail.show(null, [])
  }

  /** The motion that is shown. */
  get playing(): Motion | null {
    return this.#moves?.motion ?? null
  }

  /** To this second of the motion that is shown. */
  moveOn(time: number): void {
    if (!this.#moves) return
    this.#moves.time = time
    this.#carry()
    this.#shadowsDue = true
  }

  #carry(): void {
    this.#moves?.carry(this.#house, this.#shown, (id) => this.#objects.get(id)?.group)
  }

  // --- What is seen of it --------------------------------------------------------------------------

  /** Puts before a person what they look at. */
  show(look: Look): void {
    this.#look = look
    this.#back()
  }

  /** What the person has before them, again. */
  #back(): void {
    const { view, room, lit = false, without, paint, underlays = view !== 'outside' } = this.#look
    // Through the ceiling one would see the floors above, too.
    this.#apply(this.seeThrough && room !== undefined ? room : view, room, without, paint, lit)
    this.#underlays.visible = underlays
    this.lamp.visible = lit
    this.#dim(room !== undefined)
  }

  /** The sky's light comes through every ceiling: in a room there is less of it. */
  #dim(inside: boolean): void {
    this.scene.environmentIntensity = this.#daylight * (inside ? INDOOR_LIGHT.environment : 1)
    this.#fill.intensity = this.#skylight * (inside ? INDOOR_LIGHT.fill : 1)
  }

  /** For a picture from inside of a whole house: the light a person who walks there has. */
  #enter({ floor, light: [x, y, z] }: { floor: string; light: P3 }, near: THREE.Vector3): void {
    this.#apply('outside', floor, ALL_LINES, null, true, near)
    this.#dim(true)
    this.lamp.position.set(x, z, -y)
    this.lamp.intensity = INDOOR_LIGHT.lamp
    this.lamp.visible = true
  }

  /** The id that is selected, for the cables and pipes: one of them shines itself. */
  pick(id: string | null): void {
    this.#picked = id
    const { without = ALL_LINES, paint = null } = this.#look
    if (this.layer.visible) this.layer.show(this.#house, this.layer.userData.view as View, id, without, paint)
  }

  /** Puts the structure for a view into the scene and hides what it doesn't show. `room`: the floor one is inside. */
  #apply(
    view: View,
    room?: string,
    without = ALL_LINES,
    paint: Paint | null = null,
    lit = this.#look.lit ?? false,
    near?: THREE.Vector3,
  ): void {
    const through = this.seeThrough
    const key = through ? `${THROUGH}${view}` : view
    let structure = this.#structures.get(key)
    if (!structure) {
      structure = (through ? buildSeeThrough : buildStructure)(this.#house, view, this.materials)
      this.#structures.set(key, structure)
      this.scene.add(structure)
    }
    for (const group of this.#structures.values()) group.visible = group === structure
    // Snow doesn't fall through a house that is cut open.
    if (this.#snow) this.#snow.points.visible = view === 'outside' && room === undefined
    this.layer.visible = through
    this.scene.background = through ? SHEET : this.#sky
    if (through) this.layer.show(this.#house, view, this.#picked, without, paint)
    // The camera's own lamp takes one slot of the fixed light count.
    const budget = lit ? MAX_LIGHTS - 1 : MAX_LIGHTS
    const cap = Math.min(Math.max(0, this.#look.lamps ?? MAX_LIGHTS), budget)
    const lamps: THREE.Object3D[] = []
    const gone = this.#moves && awayIn(this.#house, this.#moves.motion)
    const garden = !buried(this.#house, view)
    for (const object of this.#house.objects) {
      const group = this.group(object.id)
      // One looks down the stairs through the floor.
      const from = isStairs(object.type) && this.#house.floors.findIndex((f) => f.id === object.floor)
      const leads = from !== false && from >= 0 && this.#house.floors[from + 1]?.id === view
      // What hangs on a door swings away with it.
      const hung = CATALOG[object.type]?.stands === 'hung' || hangsOnOpenings(object)
      const away = !object.floor && hung && onOpenDoor(this.#house, object.position)
      const beside = !object.floor && garden && !isOverhead(this.#house, object, view)
      group.visible = !away && (view === 'outside' || object.floor === view || beside || leads)
      if (through && !object.floor && !paint?.garden.has(object.id)) group.visible = false
      if (gone?.has(object.id)) group.visible = false
      const height = group.visible ? cutOf(this.#house, object, view) : undefined
      cutOpen(group, height === undefined ? undefined : height - group.position.y)
      fade(group, through && !isOutlet(object.type))
      group.traverse((node) => {
        if (!node.userData.light) return
        node.visible = false
        // Lamps cast no shadows: from outside, a room's light would shine through its walls.
        if (group.visible && (view !== 'outside' || object.floor === room)) lamps.push(node)
      })
    }
    if (near && lamps.length > cap) {
      const at = new THREE.Vector3()
      const far = new Map(
        lamps.map((node) => {
          node.updateWorldMatrix(true, false)
          return [node, node.getWorldPosition(at).distanceToSquared(near) / strengthOf(node)]
        }),
      )
      lamps.sort((a, b) => far.get(a)! - far.get(b)!)
    } else if (lamps.length > cap) lamps.sort((a, b) => strengthOf(b) - strengthOf(a))
    const shown = Math.min(lamps.length, cap)
    for (let i = 0; i < shown; i++) lamps[i]!.visible = true
    showUnderlays(this.#underlays, this.#house, view)
    this.#shown = view
    this.#carry()
    this.#trail.on(room ?? view)
    // The card has to learn every other number of lights anew, which takes seconds on a slow one.
    for (const [i, spare] of this.#spares.entries()) spare.visible = (shown > 0 || lit) && i < budget - shown
    this.#shadowsDue = true
  }

  /** From far away with a long lens there is no haze. */
  set hazy(on: boolean) {
    this.#hazy = on
    this.scene.fog = on ? this.#haze : null
  }

  /** Color, strength and direction of the light; the sky's own comes with `environment`. */
  #light(m: Mood, environment: THREE.WebGLRenderTarget): void {
    const [w, s, e, n] = this.#expanse.rect
    const center = new THREE.Vector3((w + e) / 2, 0, -(s + n) / 2)
    this.scene.environment = environment.texture
    this.#daylight = m.environment
    this.#skylight = m.fill
    this.scene.environmentIntensity = m.environment
    this.renderer.toneMappingExposure = m.exposure
    this.#fill.intensity = m.fill
    this.#fill.color.set(m.sky[1])
    this.#sun.color.set(m.sun.color)
    this.#sun.intensity = m.sun.intensity
    this.#sun.target.position.copy(center)
    this.#sun.position
      .set(...m.sun.from)
      .normalize()
      .multiplyScalar(radiusOf(this.#expanse) * 2)
      .add(center)
  }

  /** How far a camera in this house has to see. */
  get sight(): number {
    return Math.max(400, sightOf(radiusOf(this.#expanse)))
  }

  /** The same light for everything that is shown alone, whatever time it is in the house. */
  #studioLight(): void {
    if (!this.#studio) {
      const sky = skyTexture(STUDIO)
      this.#studio = skyLight(this.renderer, sky)
      sky.dispose()
    }
    this.#light(STUDIO, this.#studio)
  }

  #setMood(): void {
    const { scene } = this.#house
    const [w, s, e, n] = scene.plot
    const key = JSON.stringify([scene.time, scene.sun, scene.season, scene.snowfall, scene.plot, this.#expanse])
    if (key === this.#skyKey) return
    this.#skyKey = key
    const m = mood(scene)
    const radius = radiusOf(this.#expanse)

    this.#sky?.dispose()
    this.#environment?.dispose()
    this.#sky = skyTexture(m)
    this.#environment = skyLight(this.renderer, this.#sky)
    this.scene.background = this.#sky
    this.#light(m, this.#environment)
    this.#haze = new THREE.Fog(m.sky[2], radius * 2.5, sightOf(radius))
    this.hazy = this.#hazy
    frameShadow(this.#sun, radius)

    if (this.#snow) {
      this.#snow.points.removeFromParent()
      this.#snow.dispose()
      this.#snow = null
    }
    if (scene.snowfall) {
      this.#snow = new Snowfall(new THREE.Box3(new THREE.Vector3(w, 0, -n), new THREE.Vector3(e, 14, -s)))
      this.scene.add(this.#snow.points)
    }
  }

  // --- Pictures ------------------------------------------------------------------------------------

  /** The snow of second `now`; true while it falls: the next picture is due. How long the last one was there doesn't matter. */
  snow(_seconds: number, now: number): boolean {
    this.#snow?.at(now)
    return this.#snow?.points.visible ?? false
  }

  /** The next picture has its shadows drawn anew. */
  shade(): void {
    this.#shadowsDue = true
  }

  /**
   * Shadows are only drawn when something has moved. With the real sun a floor that is cut open gets those of the
   * whole house: the light comes through its windows, not over its walls.
   */
  render(camera: THREE.Camera): void {
    const { renderer } = this
    if (this.#shadowsDue) {
      this.#shadowsDue = false
      renderer.shadowMap.needsUpdate = true
      const cut = [...this.#structures].find(
        ([view, group]) => view !== 'outside' && !view.startsWith(THROUGH) && group.visible,
      )?.[1]
      if (this.#house.scene.sun && cut) {
        const whole = this.structure()
        const objects = [...this.#objects.values()].map(({ group }) => [group, group.visible] as const)
        for (const [group] of objects) group.visible = true
        const sliced = [...this.#objects.values()].flatMap(({ group }) => madeWhole(group))
        whole.visible = true
        cut.visible = false
        // The shadows come with a picture; of that nobody needs more than a dot.
        renderer.setScissorTest(true)
        renderer.setScissor(0, 0, 1, 1)
        try {
          renderer.render(this.scene, camera)
        } finally {
          renderer.setScissorTest(false)
          whole.visible = false
          cut.visible = true
          for (const [group, visible] of objects) group.visible = visible
          for (const back of sliced) back()
        }
      }
    }
    renderer.render(this.scene, camera)
  }

  /**
   * A picture as a data URL, 1024 x 768 (or 1280 x 640 of a thing alone), without moving what the person sees: that is
   * `camera` and the `view` it is in, and what an empty target shows. Taken before it returns, only its file may take
   * longer; the canvas is empty then until the next `render`.
   */
  async capture(target: ViewTarget, seen: { camera: THREE.PerspectiveCamera; view: View }): Promise<string> {
    if (target.alone && target.focus) return this.#portrait(target.focus)
    const elsewhere = Boolean(target.view || target.focus || target.from || target.eyes || target.at)
    return this.shoot({
      width: 1024,
      height: 768,
      target: resolve(this.#house, target, seen.view),
      ...(!elsewhere && { camera: seen.camera }),
    })
  }

  /** One thing without the house around it: from the front and, smaller things look different there, from behind. */
  async #portrait(id: string): Promise<string> {
    const [width, height] = [640, 640]
    const sheet = document.createElement('canvas')
    sheet.width = 2 * width
    sheet.height = height
    const context = sheet.getContext('2d')!
    const pictures = [0.5, Math.PI + 0.5].map((portrait) =>
      this.shoot({ width, height, target: { focus: id }, portrait }),
    )
    for (const [i, url] of pictures.entries()) {
      const image = new Image()
      image.src = url
      await image.decode()
      context.drawImage(image, i * width, 0)
    }
    return sheet.toDataURL('image/jpeg', 0.85)
  }

  shoot({ width, height, target, camera: seen, portrait, quality = 0.85 }: Shot): string {
    const { renderer, scene } = this
    const room = target.at && roomAround(this.#house, target.at)
    const lens = target.eyes || room ? WIDE : FOV
    const camera = seen?.clone() ?? new THREE.PerspectiveCamera(lens, width / height, 0.1, this.sight)
    const lamp = { at: this.lamp.position.clone(), intensity: this.lamp.intensity }
    const { background } = scene
    const through = this.seeThrough
    const ratio = renderer.getPixelRatio()
    const size = renderer.getSize(new THREE.Vector2())
    const { visible } = this.marks
    const signs = this.layer.size
    // Pictures from elsewhere show the house as it is, not something halfway through a door.
    const moves = this.#moves
    if (!seen) this.#pauseMoves()
    // Everything up to the last line happens within one task, so the person never sees it.
    try {
      if (portrait !== undefined) this.#studioLight()
      if (!seen || target.lines !== undefined) this.seeThrough = target.lines === true
      if (seen) {
        camera.clearViewOffset()
        camera.aspect = width / height
        camera.updateProjectionMatrix()
        this.#back()
        this.#underlays.visible = target.underlay ?? this.#underlays.visible
      } else {
        const pose =
          portrait === undefined
            ? this.#pose(target, camera.aspect)
            : this.#alone(target.focus!, portrait, camera.aspect)
        camera.position.copy(pose.position)
        camera.lookAt(pose.target)
        scene.fog = this.#clear(camera, pose, portrait !== undefined, Boolean(target.eyes || target.at))
        if (room && !this.seeThrough && this.#shown === 'outside') this.#enter(room, camera.position)
        if (portrait !== undefined) scene.background = PAPER
      }
      const seat = target.eyes && this.#objects.get(target.eyes)?.group
      if (seat) seat.visible = false
      this.marks.visible = false
      renderer.setPixelRatio(1)
      renderer.setSize(width, height, false)
      this.layer.face(camera, height)
      // What this view is built of may be new.
      finishPainting()
      this.render(camera)
      return renderer.domElement.toDataURL('image/jpeg', quality)
    } finally {
      if (portrait !== undefined) this.#light(mood(this.#house.scene), this.#environment!)
      this.seeThrough = through
      this.lamp.position.copy(lamp.at)
      this.lamp.intensity = lamp.intensity
      this.#moves = moves
      scene.background = background
      this.marks.visible = visible
      if (renderer.getPixelRatio() !== ratio) {
        renderer.setSize(1, 1, false)
        renderer.setPixelRatio(ratio)
      }
      renderer.setSize(size.x, size.y, false)
      this.hazy = this.#hazy
      this.layer.size = signs
      this.#trail.visible = true
      this.#back()
    }
  }

  /** What a picture is of is never lost in the haze, however far away the camera has to be for all of it; `alone`: there is none. `within`: something may be right before it. */
  #clear(
    camera: THREE.PerspectiveCamera,
    { position, target }: CameraPose,
    alone: boolean,
    within: boolean,
  ): THREE.Fog {
    const [haze, far] = [this.#haze!, position.distanceTo(target)]
    camera.near = Math.min(nearFor(far), within ? CLOSE : Infinity)
    camera.far = Math.max(camera.far, 2 * far)
    camera.updateProjectionMatrix()
    if (alone) return new THREE.Fog(haze.color, 10 * far, 20 * far)
    if (far < haze.near) return haze
    return new THREE.Fog(haze.color, Math.max(haze.near, far / 2), Math.max(haze.far, 2 * far))
  }

  /** Until the next `#back` everything is where the house has it. */
  #pauseMoves(): void {
    if (!this.#moves) return
    for (const lines of this.#moves.outlines) lines.visible = false
    this.#trail.visible = false
    this.#moves = null
    this.#placeAll()
  }

  /** Where a camera goes to show something in a picture of this shape. */
  pose(target: ViewTarget & { view: View }, aspect: number): CameraPose {
    const pose = this.#pose(target, aspect)
    this.#back()
    return pose
  }

  /** Leaves the target's view in the scene. */
  #pose(target: ViewTarget, aspect: number): CameraPose {
    this.#apply(target.view ?? 'outside')
    this.#underlays.visible = hasUnderlays(this.#house, target)
    return poseOf(this.#house, target, aspect, (id) => this.box(id))
  }

  /** The pose for a portrait; hides everything else until the next `#apply`. */
  #alone(id: string, turn: number, aspect: number): CameraPose {
    this.#apply(resolve(this.#house, { focus: id }).view)
    for (const group of this.#structures.values()) group.visible = false
    for (const [other, { group }] of this.#objects) group.visible = other === id
    const own = this.#objects.get(id)?.group
    if (own) cutOpen(own)
    if (this.#snow) this.#snow.points.visible = false
    this.#underlays.visible = false
    const box = own && this.box(id)
    if (!box) throw new Error(`"${id}" can't be shown alone; only objects can`)
    return portraitPose(box, this.#house.objects.find((o) => o.id === id)?.rotation ?? 0, turn, aspect)
  }

  // --- What is where -------------------------------------------------------------------------------

  /** The bounds of everything visible that carries this id. */
  box(id: string): THREE.Box3 | null {
    const line = this.#house.lines?.find((l) => l.id === id)
    if (!line) return (this.#shown === 'outside' && roomBox(this.#house, id)) || boundsOf(this.scene, id)
    if (!this.layer.visible) return null
    const view = this.layer.userData.view as View
    if (view !== 'outside' && !onFloor(this.#house, line, view)) return null
    const ground = floorElevation(this.#house, line.floor)
    return new THREE.Box3().setFromPoints(line.path.map(([x, y, z]) => new THREE.Vector3(x, z + ground, -y)))
  }

  /** What a ray meets first, and where; `floor`: the one that is meant where one sees through the walls. */
  hit(ray: THREE.Raycaster, floor?: string): { id: string | null; at: THREE.Vector3 } | null {
    if (this.seeThrough) {
      const found = this.layer.hit(ray)
      if (found) return found
      const { origin, direction } = ray.ray
      const way: P3 = [direction.x, -direction.z, direction.y]
      const spot = floor && spotOn(this.#house, floor, [origin.x, -origin.z, origin.y], way)
      if (!spot) return null
      const [x, y, z] = spot.point
      return { id: null, at: new THREE.Vector3(x, z + floorElevation(this.#house, floor), -y) }
    }
    const shown = this.scene.children.filter((node) => node.visible && node !== this.marks)
    for (const hit of ray.intersectObjects(shown, true)) {
      if (!hit.object.visible || hit.object === this.#snow?.points) continue
      let node: THREE.Object3D | null = hit.object
      let visible = true
      let id: string | undefined
      let kind: string | undefined
      for (; node; node = node.parent) {
        visible &&= node.visible
        if (id === undefined && node.userData.id) {
          id = node.userData.id as string
          kind = node.userData.kind as string
        }
      }
      if (!visible) continue
      return { id: id === undefined || kind === 'ground' ? null : id, at: hit.point }
    }
    return null
  }

  /** Whether walls, floors or roofs are in the way of a ray. */
  hidden(ray: THREE.Raycaster): boolean {
    return inTheWay(
      ray,
      [...this.#structures.values()].filter((group) => group.visible),
    )
  }

  dispose(): void {
    this.#discarding()
    this.#discard.clear()
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.#restored)
    this.#dropMoves()
    this.#trail.dispose()
    this.path.dispose()
    this.layer.dispose()
    this.#sun.dispose()
    for (const { group } of this.#objects.values()) disposeBuilt(group)
    for (const group of this.#structures.values()) disposeBuilt(group)
    disposeBuilt(this.#underlays)
    this.#objects.clear()
    this.#structures.clear()
    for (const one of shared) one.dispose()
    this.#snow?.dispose()
    this.#sky?.dispose()
    this.#environment?.dispose()
    this.#studio?.dispose()
    this.materials.dispose()
    this.renderer.dispose()
    // The card's memory goes at once, also that of textures all stages share.
    this.renderer.forceContextLoss()
  }
}

const SOLID = new WeakMap<THREE.Mesh, { material: THREE.Material | THREE.Material[]; castShadow: boolean }>()

/** A mesh as built, before any view-only cut or see-through fade. */
export function unmutated(mesh: THREE.Mesh): {
  geometry: THREE.BufferGeometry
  material: THREE.Material
  castShadow: boolean
  count?: number
} {
  const { material, castShadow } = SOLID.get(mesh) ?? mesh
  return {
    geometry: wholeOf(mesh),
    material: material as THREE.Material,
    castShadow,
    ...(mesh instanceof THREE.InstancedMesh && { count: copiesOf(mesh) }),
  }
}

/** Pale furniture, or as it is again. */
function fade(group: THREE.Object3D, pale: boolean): void {
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || pale === SOLID.has(node)) return
    if (pale) {
      SOLID.set(node, { material: node.material, castShadow: node.castShadow })
      node.material = FADED
      node.castShadow = false
    } else {
      Object.assign(node, SOLID.get(node))
      SOLID.delete(node)
    }
  })
}
