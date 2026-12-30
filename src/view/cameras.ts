/**
 * The ways of looking at a house, with one camera: turning around it, at a slant into its rooms, its plan from above, and
 * walking through it at eye level. Has the flights between them, the figure one sets down to walk from there, and what
 * mouse, fingers and keys do to the camera. Knows no buttons and no texts: the viewer on top has them, asks for frames
 * (`tick`) and puts into the picture what `look` says.
 */
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { ViewTarget } from '../agent/tools.js'
import { type CameraPose, type Flight, fly, FOV, fitting, hasUnderlays, resolve } from '../build/poses.js'
import { middleOf } from '../house/place.js'
import { bounds, type Corner, floorElevation, isCorner, roomAt } from '../house/plan.js'
import type { P2, View } from '../house/schema.js'
import { isFlight } from '../house/meant.js'
import { dropAt, inFrontOf, standIn, standNear, startAt, type Walker } from '../house/walk.js'
import { Descent, EYE_FOV, gaze } from './descent.js'
import { Figure } from './figure.js'
import type { Eyes } from './sees.js'
import { INDOOR_LIGHT } from './sky.js'
import { type Look, MAX_LIGHTS, nearFor, type Stage } from './stage.js'
import { type Standing, Walk } from './walk.js'

/** free: turn around the house. dollhouse: at a slant in quarter turns. plan: from above. walk: inside, at eye level. */
export type Mode = NonNullable<ViewTarget['mode']>

/** A point of the window, as pointer events have it. */
export interface Point {
  clientX: number
  clientY: number
}

/** From far away with a long lens, parallels stay parallel. */
const LENS: Record<Mode, number> = { free: FOV, dollhouse: 11, plan: 7, walk: EYE_FOV }
/** From where the dollhouse is seen, turn by turn. */
const CORNERS: Corner[] = ['south-east', 'north-east', 'north-west', 'south-west']
const ARROW = /^Arrow(Up|Down|Left|Right)$/
const STEP = /^(Arrow(Up|Down|Left|Right)|Key[WASDQE])$/
/** So many pixels a pointer slips when it taps; more is a drag. */
const SLIP: Record<string, number> = { mouse: 6, pen: 10, touch: 14 }

/** Whether a pointer that went down at `from` is still tapping. */
export const taps = (from: { x: number; y: number }, { clientX, clientY, pointerType }: PointerEvent): boolean =>
  Math.hypot(clientX - from.x, clientY - from.y) <= (SLIP[pointerType] ?? 6)

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export class Cameras {
  /** Something else is to be seen, or from inside instead of outside: time for `stage.show(cameras.look)`. */
  onLook: () => void = () => {}
  onMode: (mode: Mode) => void = () => {}
  /** Another floor, or the outside: chosen, or walked to. */
  onView: (view: View) => void = () => {}
  /** The figure for the walk was taken in hand or put away. */
  onPlacing: (on: boolean) => void = () => {}
  /** It was set down; false: where nobody can stand. */
  onDrop: (landed: boolean) => void = () => {}
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400)
  readonly controls: OrbitControls

  #current: ViewTarget & { view: View } = { view: 'outside' }
  #mode: Mode = 'free'
  /** How one looked before the walk. */
  #before: Mode = 'free'
  /** The dollhouse: how many quarter turns from the south-east. */
  #quarter = 0
  #flight: Flight | null = null
  #descent: Descent | null = null
  #walk: Walk | null = null
  #placing = false
  #figure = new Figure()
  /** How far it sees now: a house may become a stadium. */
  #sight = 0
  #held = false
  #keys = new Set<string>()
  /** The picture in pixels; `covered`: so many at the left lie under something. */
  #size = { width: 1, height: 1, covered: 0 }
  #gone = new AbortController()

  /** `draw` asks for a frame. */
  constructor(
    private stage: Stage,
    private draw: () => void,
  ) {
    const canvas = stage.renderer.domElement
    stage.marks.add(this.#figure)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04
    this.controls.minDistance = 1.2
    this.controls.maxDistance = 90
    this.controls.addEventListener('change', draw)
    this.controls.addEventListener('start', () => this.stop())
    this.#listenForTurns(canvas)
  }

  // --- What is seen ------------------------------------------------------------------------------

  /** What was asked for last; walking changes its view. */
  get current(): ViewTarget & { view: View } {
    return { ...this.#current }
  }

  get mode(): Mode {
    return this.#descent ? 'walk' : this.#mode
  }

  /** The floor one looks at or stands on; undefined: outside. */
  get floor(): string | undefined {
    if (this.#walk) return this.#walk.floor
    return this.#current.view === 'outside' ? undefined : this.#current.view
  }

  /** Where someone stands who walks around; null: they look from elsewhere, or are on their way down. */
  get standing(): Walker | null {
    return this.#walk
  }

  /** On the way down to where the figure was set. */
  get falling(): boolean {
    return this.#descent !== null
  }

  /** With a long lens, from far away. */
  get #far(): boolean {
    return this.#mode === 'dollhouse' || this.#mode === 'plan'
  }

  /** For the stage: who walks around sees whole rooms with their ceilings, and has a light of their own. */
  get look(): Look {
    const walk = this.#walk
    if (walk) return { view: 'outside', room: walk.floor, lit: true, lamps: MAX_LIGHTS - 1, underlays: false }
    const { view, from } = this.#current
    const above = this.#mode === 'plan' ? 'above' : from
    const underlays = hasUnderlays(this.stage.house, { ...this.#current, ...(above && { from: above }) })
    return { view, room: undefined, lit: false, lamps: MAX_LIGHTS, underlays }
  }

  /** For `sees`, and for a picture of what is on view: at the end of a flight, also when that has only just begun. */
  get eyes(): Eyes {
    const camera = this.#arrived()
    const target = this.#flight?.to.target ?? this.controls.target
    const { view } = this.#current
    const whole = this.#walk ? null : this.#poseFor({ view })
    const near = camera.position.distanceTo(target)
    const close = !whole || near < 0.7 * whole.position.distanceTo(whole.target)
    return { camera, target, view, close, standing: this.#walk }
  }

  /** Where the lowest floor above the ground is; what one means by "the floor plan" without saying of which. */
  get entrance(): View {
    const { house } = this.stage
    return house.floors.find((f) => floorElevation(house, f.id) >= 0)?.id ?? 'outside'
  }

  // --- Going there ---------------------------------------------------------------------------------

  /** Goes to a view or a thing, in the way one looks already or in another one (`mode`). */
  show(target: ViewTarget): void {
    const { mode, lines: _, ...rest } = target
    const before = this.mode
    // Asked for something else on the way down, one is there already.
    const spot = !mode || mode === 'walk' ? this.#spot() : undefined
    this.#figure.put(null)
    const entered = mode || spot ? this.#enter(mode ?? 'walk', spot) : false
    if (this.#mode === 'dollhouse' && isCorner(rest.from)) this.#quarter = CORNERS.indexOf(rest.from)
    // Asked for a floor plan without saying of which floor: not of the roof.
    const which = mode && this.#far && this.#current.view === 'outside' && !rest.view && !rest.focus
    this.#current = this.#resolve(which ? { ...rest, view: this.entrance } : rest)
    if (this.#walk && (!spot || rest.view || rest.focus)) this.#standBefore(this.#walk)
    this.#present(before, entered)
  }

  /** Another way of looking, at the same floor. The walk begins at a usual place; `drop` begins it elsewhere. */
  setMode(mode: Mode): void {
    // Asked for the walk on the way down: there at once.
    this.#switch(mode, mode === 'walk' ? this.#spot() : undefined)
  }

  #switch(mode: Mode, start?: Standing): void {
    const before = this.mode
    if (this.#enter(mode, start)) this.#present(before, true)
  }

  /** Gets another way of looking ready; false when it is the one there is. */
  #enter(mode: Mode, start?: Standing): boolean {
    this.placing = false
    const falling = this.#descent !== null
    this.#descent = null
    if (mode === this.#mode && !falling) return false
    if (mode === 'walk' && this.#mode !== 'walk') this.#before = this.#mode
    this.#mode = mode
    this.stop()
    this.#setLens()
    this.stage.hazy = !this.#far

    // How one looks doesn't change at what: the floor stays, also from outside (the roof and the garden from above).
    let view = start ? (start.floor ?? 'outside') : this.#current.view
    const { house } = this.stage
    // Only the walk through a flat begins inside, at its door: it has no ground outside.
    if (mode === 'walk' && !start && view === 'outside' && house.building) view = this.entrance
    this.#current = { view }
    this.#walk = mode === 'walk' ? new Walk(start ?? startAt(house, view === 'outside' ? undefined : view)) : null
    this.#grip()
    this.#keys.clear()
    return true
  }

  /** Goes to what there is to see now. A flight between lenses would only make dizzy: `now`. */
  #present(before: Mode, now: boolean): void {
    const { mode } = this
    // Where nobody can stand on a floor, one stands outside.
    if (this.#walk) this.#current.view = this.#walk.floor ?? 'outside'
    this.onLook()
    if (this.#walk) this.#follow(this.#walk, 1)
    else this.#moveTo(this.#poseFor(this.#current), now)
    this.draw()
    if (mode !== before) this.onMode(mode)
    this.onView(this.#current.view)
  }

  /** Ends the walk: as one looked before it, at the floor one has come to. */
  leave(): void {
    if (this.mode === 'walk') this.setMode(this.#mode === 'walk' ? this.#before : this.#mode)
  }

  #setLens(): void {
    const { camera, controls } = this
    const mode = this.#mode
    camera.fov = LENS[mode]
    camera.near = this.#far ? 5 : mode === 'walk' ? 0.05 : 0.1
    this.#reach()
    const free = mode === 'free'
    controls.enableRotate = free
    controls.screenSpacePanning = mode !== 'dollhouse'
    controls.mouseButtons.LEFT = free ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN
    controls.mouseButtons.RIGHT = THREE.MOUSE.PAN
    controls.touches.ONE = free ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN
    const scale = fitting(1, LENS[mode]) / fitting(1)
    controls.minDistance = free ? 1.2 : 4 * scale
  }

  /** From far away it tells apart what lies on each other. */
  #sharpen(): void {
    if (this.#mode !== 'free') return
    const { camera, controls } = this
    const near = nearFor(camera.position.distanceTo(controls.target))
    if (Math.abs(near - camera.near) < 0.1 * camera.near) return
    camera.near = near
    camera.updateProjectionMatrix()
  }

  /** How far it sees, and how far away one gets: from everywhere all of what is large is seen. */
  #reach(): void {
    const { camera, controls, stage } = this
    const { sight } = stage
    this.#sight = sight
    const by = sight / 400
    const scale = fitting(1, LENS[this.#mode]) / fitting(1)
    camera.far = (this.#far ? 1500 : 400) * by
    controls.maxDistance = 90 * by * (this.#mode === 'free' ? 1 : Math.min(scale, 1200 / 90))
    camera.updateProjectionMatrix()
  }

  /** The dollhouse by a quarter: 1 to the left, -1 to the right. */
  turn(by: 1 | -1): void {
    this.#quarter = (this.#quarter + by + 4) % 4
    if (this.#mode !== 'dollhouse') return
    const target = this.controls.target.clone()
    const far = this.camera.position.distanceTo(target)
    this.#moveTo({ position: target.clone().addScaledVector(this.#slant(), far), target })
  }

  #slant(): THREE.Vector3 {
    const angle = Math.PI / 4 + (this.#quarter * Math.PI) / 2
    return new THREE.Vector3(Math.sin(angle), 0.82, Math.cos(angle)).normalize()
  }

  /** Fills in the view. */
  #resolve(target: ViewTarget): ViewTarget & { view: View } {
    return resolve(this.stage.house, target, this.#current.view)
  }

  /** Where the camera goes to show something, in the way one looks. */
  #poseFor(target: ViewTarget): CameraPose {
    const { aspect, fov } = this.camera
    const pose = this.stage.pose(this.#resolve(target), aspect)
    if (!this.#far) return pose
    const direction = this.#mode === 'plan' ? new THREE.Vector3(0, 1, 0.0005).normalize() : this.#slant()
    const far = (pose.position.distanceTo(pose.target) * fitting(aspect, fov)) / fitting(aspect)
    const close = this.#mode === 'plan' && !target.focus ? 0.86 : 1
    return { position: pose.target.clone().addScaledVector(direction, far * close), target: pose.target }
  }

  /** Whether who walks stands in this room, or in the one with this thing and has it in the picture. */
  #isBefore({ floor: level, position }: Walker, id: string): boolean {
    const floor = this.stage.house.floors.find((one) => one.id === level)
    const room = floor && roomAt(floor, position)
    if (!room || room.id === id) return room !== undefined
    const object = this.stage.house.objects.find((one) => one.id === id)
    const isHere = object && object.floor === level && roomAt(floor, object.position) === room
    const box = isHere ? this.stage.box(id) : null
    if (!box) return false
    const { x, y, z } = box.getCenter(new THREE.Vector3()).project(this.#arrived())
    return z < 1 && Math.abs(x) < 0.9 && Math.abs(y) < 0.9
  }

  /** Moves only when a thing isn't well in sight; `top`, `bottom`: pixels something lies over there. */
  reveal(id: string, top = 0, bottom = 0): void {
    if (this.#walk) return this.#isBefore(this.#walk, id) ? undefined : this.show({ focus: id })
    const { view } = this.#resolve({ focus: id })
    const box = view === this.#current.view ? this.stage.box(id) : null
    if (!box) return this.show({ view })
    const { width, height, covered } = this.#size
    const middle = box.getCenter(new THREE.Vector3())
    const { x, y, z } = middle.clone().project(this.#arrived())
    const aside = x > -1 + (2 * covered) / width + 0.1 && x < 0.9
    const between = y > Math.max(-0.75, (2 * bottom) / height - 1) && y < 1 - (2 * top) / height
    if (z < 1 && aside && between) return
    // From the same side and as far away: nobody gets lost.
    const { camera, controls } = this
    const target = middle
    if (bottom > top) {
      // Into the middle of what is free: over the ground towards the eye, so it stands higher in the picture.
      const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV() / 2))) / height
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).setY(0)
      const far = camera.position.distanceTo(controls.target) * pixel * ((bottom - top) / 2)
      target.addScaledVector(up.clone().normalize(), -far / Math.max(up.length(), 0.4))
    }
    const position = camera.position.clone().sub(controls.target).add(target)
    if (!this.#far) position.y = Math.max(position.y, 0.6)
    this.#moveTo({ position, target })
  }

  /** The camera as it is at the end of its flight. */
  #arrived(): THREE.PerspectiveCamera {
    const camera = this.camera.clone()
    if (this.#flight) {
      camera.position.copy(this.#flight.to.position)
      camera.lookAt(this.#flight.to.target)
    }
    camera.updateMatrixWorld()
    return camera
  }

  #moveTo(to: CameraPose, now = false): void {
    if (this.#sight !== this.stage.sight) this.#reach()
    if (now || calm()) {
      this.stop()
      this.camera.position.copy(to.position)
      this.controls.target.copy(to.target)
      this.controls.update()
    } else {
      const from = { position: this.camera.position.clone(), target: this.controls.target.clone() }
      this.#flight = { from, to, start: performance.now() }
    }
    this.draw()
  }

  /** There at once, without the rest of the flight. */
  arrive(): void {
    if (this.#flight) this.#moveTo(this.#flight.to, true)
  }

  /** Ends a flight where it is. */
  stop(): void {
    this.#flight = null
  }

  // --- Setting the figure down -------------------------------------------------------------------

  /** A figure is in hand: `aim` shows where it would stand, `drop` begins the walk there. Dragging still turns the house. */
  get placing(): boolean {
    return this.#placing
  }

  set placing(on: boolean) {
    if (on === this.#placing || (on && this.mode === 'walk')) return
    this.#placing = on
    this.#figure.put(null)
    // Around a flat there is only the block.
    if (on && this.stage.house.building && this.#current.view === 'outside') this.show({ view: this.entrance })
    this.draw()
    this.onPlacing(on)
  }

  /** Something else is about to happen: the figure is put away, and who is on the way down is there. */
  settle(): void {
    this.placing = false
    if (this.#descent) this.#land()
  }

  /** Shows the figure where it would stand; false when nobody can stand there. */
  aim(at: Point | null): boolean {
    if (!this.#placing) return false
    const spot = at && this.#landing(at)
    this.#figure.put(spot)
    this.draw()
    return spot !== null
  }

  /** Sets the figure down and goes there. */
  drop(at: Point): void {
    if (!this.#placing) return
    const spot = this.#landing(at)
    if (!spot) return this.onDrop(false)
    this.placing = false
    if (calm()) this.#switch('walk', spot)
    else {
      this.stop()
      this.#descent = new Descent(this.camera, this.controls.target, spot, this.stage.house, performance.now())
      this.#grip()
      this.onLook()
      this.draw()
      this.onMode('walk')
    }
    this.onDrop(true)
  }

  /** Where someone would stand who is set down at this point of the screen. */
  #landing(at: Point): Standing | null {
    const { house } = this.stage
    const { floor } = this
    const ray = this.ray(at)
    const { direction } = ray.ray
    const ground = floor ? floorElevation(house, floor) : 0
    const level = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ground)
    const found = this.stage.hit(ray, floor)
    const hit = found?.at ?? ray.ray.intersectPlane(level, new THREE.Vector3())
    if (!hit) return null
    // A wall means the side of it that one sees; from outside far enough away to see something of the house.
    const thing = house.objects.some((o) => o.id === found?.id)
    const back = hit.y < ground + 0.3 ? 0 : floor || thing ? 0.3 : 4
    // Straight from above there is no side.
    const by = back / Math.max(0.3, Math.hypot(direction.x, direction.z))
    const point: P2 = [hit.x - direction.x * by, -(hit.z - direction.z * by)]
    // Somewhere on the roof means the house: in front of it.
    return dropAt(house, floor, point) ?? (!floor && hit.y > 0.5 ? startAt(house, undefined) : null)
  }

  /** Where the way down ends; the house may have changed on the way. */
  #spot(): Standing | undefined {
    if (!this.#descent) return undefined
    const { spot, house } = this.#descent
    const now = this.stage.house
    return house === now ? spot : (dropAt(now, spot.floor, spot.position) ?? startAt(now, undefined))
  }

  #land(): void {
    this.#switch('walk', this.#spot())
  }

  // --- Walking -----------------------------------------------------------------------------------

  /** In front of what is to be seen, in a room, or into another floor. */
  #standBefore(walk: Walk): void {
    const { house } = this.stage
    const { view, focus } = this.#current
    const level = house.floors.find((f) => f.id === view)
    const room = level?.rooms.find((r) => r.id === focus)
    const inside = room && standIn(house, level!, room)
    if (inside) {
      walk.standAt(inside)
      return walk.lookAt(inside.facing, inside.height + 1.3)
    }
    const object = house.objects.find((o) => o.id === focus)
    const middle = focus ? middleOf(house, focus) : undefined
    const spot = object
      ? inFrontOf(house, object)
      : middle && standNear(house, level?.id, [middle[0], middle[1] - (level ? 1.5 : 5)])
    if (spot && middle) {
      walk.standAt(spot)
      const box = this.stage.box(focus!)
      walk.lookAt([middle[0], middle[1]], box ? box.getCenter(new THREE.Vector3()).y : walk.height + 1.2)
    } else {
      const start = startAt(house, level?.id)
      walk.standAt(start)
      walk.lookAt(start.facing, start.height + 1.3)
    }
  }

  /**
   * A tap while walking, on what has this id (`stage.hit`): on the floor or the ground one goes there, on stairs up or
   * down; false when it means the thing itself.
   */
  go(at: Point, id: string | null): boolean {
    const walk = this.#walk
    if (!walk) return false
    const { house } = this.stage
    const stairs = house.objects.find((o) => o.id === id && isFlight(o))
    if (!stairs || !walk.climb(house, stairs)) {
      const ground = id === null || house.scene.zones.some((z) => z.id === id)
      if (!ground && !house.floors.some((f) => f.rooms.some((r) => r.id === id))) return false
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -walk.height)
      const point = this.ray(at).ray.intersectPlane(plane, new THREE.Vector3())
      if (!point || point.distanceTo(this.camera.position) > 40) return false
      walk.goTo([point.x, -point.z])
    }
    this.draw()
    return true
  }

  /** One frame of walking; true while something moves. */
  #stride(walk: Walk, seconds: number): boolean {
    const pressed = this.#pressed
    const { house } = this.stage
    const { floor } = walk
    const moving = walk.stride(house, seconds, {
      ahead: pressed('ArrowUp', 'KeyW') - pressed('ArrowDown', 'KeyS'),
      aside: pressed('KeyD') - pressed('KeyA'),
      turn: pressed('ArrowRight', 'KeyE') - pressed('ArrowLeft', 'KeyQ'),
    })
    if (walk.floor !== floor) {
      this.#current = { view: walk.floor ?? 'outside' }
      this.onLook()
      this.onView(this.#current.view)
    }
    this.#follow(walk, seconds)
    return moving
  }

  /** The camera is in their eyes, and the light goes along. */
  #follow(walk: Walk, seconds: number): void {
    this.#carryLamp(walk, seconds)
    const { x, z } = this.camera.position.set(walk.position[0], walk.eyes, -walk.position[1])
    this.camera.lookAt(gaze(walk).add(this.camera.position))
    // What new things are put near to.
    this.controls.target.set(x + Math.sin(walk.yaw) * 2, walk.height, z - Math.cos(walk.yaw) * 2)
  }

  /** Under the ceiling of the room one is in. */
  #carryLamp({ floor: id, position, height }: Walk, seconds: number): void {
    const { lamp, house } = this.stage
    const floor = house.floors.find((f) => f.id === id)
    const room = floor && roomAt(floor, position)
    if (room) {
      const [w, s, e, n] = bounds(room.outline)
      const goal = new THREE.Vector3((w + e) / 2, height + floor.height - 0.8, -(s + n) / 2)
      // From room to room it goes along instead of jumping.
      if (lamp.intensity) lamp.position.lerp(goal, Math.min(1, seconds * 5))
      else lamp.position.copy(goal)
    }
    lamp.intensity = room ? INDOOR_LIGHT.lamp : 0
  }

  // --- Mouse, fingers and keys ----------------------------------------------------------------------

  /** The pointer means something else now (a thing is dragged, a line is drawn): the camera leaves it alone. */
  get held(): boolean {
    return this.#held
  }

  set held(on: boolean) {
    this.#held = on
    this.#grip()
  }

  #grip(): void {
    this.controls.enabled = !this.#held && !this.#walk && !this.#descent
  }

  /** Who walks turns the head by dragging. */
  #listenForTurns(canvas: HTMLCanvasElement): void {
    const { signal } = this.#gone
    let last: { x: number; y: number; id: number } | null = null
    const from = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY, id: e.pointerId })
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.#walk || this.#held || !e.isPrimary || e.button) return
        last = from(e)
        canvas.setPointerCapture(e.pointerId)
      },
      { signal },
    )
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (last?.id !== e.pointerId || !this.#walk || this.#held) return
        const scale = THREE.MathUtils.degToRad(EYE_FOV) / this.#size.height
        this.#walk.turnHead((last.x - e.clientX) * scale, (e.clientY - last.y) * scale)
        last = from(e)
        this.draw()
      },
      { signal },
    )
    for (const end of ['pointerup', 'pointercancel'] as const)
      canvas.addEventListener(end, (e) => void (last?.id === e.pointerId && (last = null)), { signal })
  }

  /** Whether one of these keys is down, as a number. */
  #pressed = (...keys: string[]): number => (keys.some((key) => this.#keys.has(key)) ? 1 : 0)

  /**
   * Takes a key; true when it was one for the camera. Walking: the arrows or W, A, S, D to go, Q and E to turn. Else + and
   * − come closer and go away, and the arrows turn or move the view, or go up and down the floors, as fits the way of
   * looking. Whoever has the focus hands them in, and `release` when they are let go.
   */
  press(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey || this.#descent) return false
    if (!this.#walk) {
      const closer = e.key === '+' || e.code === 'NumpadAdd'
      if (closer || e.key === '-' || e.code === 'NumpadSubtract') return this.#dolly(closer ? 1 / 1.2 : 1.2)
      const arrow = ARROW.exec(e.code)?.[1]
      const upDown = arrow === 'Up' ? 1 : arrow === 'Down' ? -1 : 0
      if (arrow && (this.#mode === 'dollhouse' || (this.#mode === 'plan' && upDown))) {
        if (e.repeat) return true
        if (upDown) this.#floorStep(upDown)
        else this.turn(arrow === 'Left' ? 1 : -1)
        return true
      }
    }
    if (!(this.#walk ? STEP : ARROW).test(e.code)) return false
    // Held down: a frame at a time.
    this.#keys.add(e.code)
    this.draw()
    return true
  }

  release(e: KeyboardEvent): void {
    this.#keys.delete(e.code)
  }

  /** The focus is gone, and with it every key. */
  releaseAll(): void {
    this.#keys.clear()
  }

  /** The next floor up or down, from outside the lowest. */
  #floorStep(by: 1 | -1): void {
    const { floors } = this.stage.house
    const at = floors.findIndex((f) => f.id === this.#current.view)
    const next = floors[at < 0 ? (by > 0 ? 0 : -1) : at + by]
    if (next) this.show({ view: next.id })
  }

  /** Closer (below 1) or farther away. */
  #dolly(factor: number): true {
    this.stop()
    const { target } = this.controls
    this.#standOff(this.camera.position.clone().sub(target), factor)
    this.draw()
    return true
  }

  /** The camera this way from what it turns around, so many times as far away. */
  #standOff(offset: THREE.Vector3, factor: number): void {
    const { target, minDistance, maxDistance } = this.controls
    offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, minDistance, maxDistance))
    this.camera.position.copy(target).add(offset)
  }

  /** One frame of the arrows held down outside the walk: around the house, closer, or along the plan. */
  #glide(seconds: number): boolean {
    const pressed = this.#pressed
    const side = pressed('ArrowRight') - pressed('ArrowLeft')
    const ahead = pressed('ArrowUp') - pressed('ArrowDown')
    if (!side && !ahead) return false
    this.stop()
    const { target } = this.controls
    const offset = this.camera.position.clone().sub(target)
    if (this.#mode === 'plan') {
      const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * offset.length()
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).setY(0).normalize()
      const by = right.multiplyScalar(side * half * 1.2 * seconds)
      target.add(by)
      this.camera.position.add(by)
      return true
    }
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), -side * 1.1 * seconds)
    this.#standOff(offset, Math.exp(-ahead * 1.1 * seconds))
    return true
  }

  // --- The picture -----------------------------------------------------------------------------------

  /** From the camera through a point of the window. */
  ray({ clientX, clientY }: Point): THREE.Raycaster {
    const { left, top, width, height } = this.stage.renderer.domElement.getBoundingClientRect()
    const at = new THREE.Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2)
    // It may have moved since the last picture.
    this.camera.updateMatrixWorld()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(at, this.camera)
    return ray
  }

  /** The picture has this size in pixels. `covered`: so many at the left lie under something; it is centred in the rest. */
  resize(width: number, height: number, covered = 0): void {
    this.#size = { width, height, covered }
    const free = Math.max(1, width - covered)
    this.camera.aspect = free / height
    if (covered) this.camera.setViewOffset(free, height, free - width, 0, width, height)
    else this.camera.clearViewOffset()
  }

  /** What was seen still is, in a picture of another shape than `before` (its aspect); at once or on a flight. */
  refit(before: number, now = false): void {
    if (this.#walk || this.#descent) return
    const { camera, controls } = this
    const by = fitting(camera.aspect) / fitting(before)
    if (now) {
      const poses = [{ position: camera.position, target: controls.target }]
      // Else a camera on its way would arrive where the old shape wanted it.
      if (this.#flight) poses.push(this.#flight.from, this.#flight.to)
      for (const { position, target } of poses) position.sub(target).multiplyScalar(by).add(target)
      return
    }
    // On the way somewhere: to there.
    const goal = this.#flight?.to ?? { position: camera.position, target: controls.target }
    const target = goal.target.clone()
    this.#moveTo({ position: goal.position.clone().sub(target).multiplyScalar(by).add(target), target })
  }

  /** Moves the camera by one frame, before the picture is drawn; true while it goes on moving. */
  tick(now: number, seconds: number): boolean {
    if (this.#sight !== this.stage.sight && !this.#descent) this.#reach()
    if (this.#descent) {
      if (!this.#descent.move(this.camera, now)) this.#land()
    } else if (this.#flight && !fly(this.#flight, now, this.camera, this.controls.target)) this.stop()
    let moves = false
    if (this.#walk) moves = this.#stride(this.#walk, seconds)
    else if (!this.#descent) {
      moves = this.#glide(seconds)
      this.controls.update()
      this.#sharpen()
    }
    this.#figure.face(this.camera, this.#size.height)
    return moves || this.#flight !== null || this.#descent !== null
  }

  dispose(): void {
    this.#gone.abort()
    this.controls.dispose()
    this.#figure.dispose()
  }
}
