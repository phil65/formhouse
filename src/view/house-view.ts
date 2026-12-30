/**
 * A house to look at, in all ways there are: around it, at a slant, as a plan, walking through it. Shows a floor or a
 * thing, takes pictures. Nothing is edited in it.
 */
import type * as THREE from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { ViewControl, ViewTarget, Weights } from '../agent/tools.js'
import type { Film } from '../house/film.js'
import type { Files } from '../house/files.js'
import { type Finding, lengthOf, type Motion } from '../house/motion.js'
import { floorOf } from '../house/find.js'
import type { House, View } from '../house/schema.js'
import { Cameras, type Mode, type Point, taps } from './cameras.js'
import { Pace } from './pace.js'
import { Projector, type Sheet } from './projector.js'
import { RoomNames } from './room-names.js'
import { sees } from './sees.js'
import { Stage } from './stage.js'

export class HouseView implements ViewControl {
  /** Another floor is shown, or the outside; also when the person has walked there. */
  onView: (view: View) => void = () => {}
  /** One looks at the house in another way now. */
  onMode: (mode: Mode) => void = () => {}
  /** The figure one sets down to walk from there was taken in hand or put away. */
  onPlacing: (on: boolean) => void = () => {}
  /** It was set down; false: nobody can stand there, and it is still in hand. */
  onDrop: (landed: boolean) => void = () => {}
  /**
   * Something was clicked or tapped, not dragged: its id and the floor it is on; null: the ground or the sky. In the
   * walk a tap on a floor, the ground or stairs leads there instead.
   */
  onPick: ((id: string | null, floor?: string) => void) | null = null
  /** A film is over: its last second, a touch, or something else is shown. */
  onFilmEnd: () => void = () => {}
  readonly stage: Stage
  readonly camera: THREE.PerspectiveCamera
  readonly controls: OrbitControls
  readonly projector: Projector
  #cameras: Cameras
  #names = new RoomNames()
  #pace: Pace
  /** When the motion that plays began. */
  #began: number | null = null
  #film: { film: Film; seconds: number; began: number } | null = null
  #frame = 0
  /** Where a click or tap began; null once it is a drag. */
  #down: { x: number; y: number } | null = null
  #size = { width: 0, height: 0 }
  #watch = new ResizeObserver(() => this.#resize())

  constructor(
    private container: HTMLElement,
    house: House,
    options: ConstructorParameters<typeof Stage>[1] = {},
  ) {
    this.stage = new Stage(house, options)
    const canvas = this.stage.renderer.domElement
    container.append(canvas)
    this.stage.onChange = () => this.draw()
    this.projector = new Projector(this.stage, {
      container,
      draw: () => this.draw(),
      restore: () => this.#resize(),
    })
    this.projector.onStop = () => {
      this.#film = null
      this.onFilmEnd()
    }
    this.#pace = new Pace(this.stage.renderer, () => this.draw())
    this.#cameras = new Cameras(this.stage, () => this.draw())
    this.camera = this.#cameras.camera
    this.controls = this.#cameras.controls
    this.#cameras.onLook = () => this.#look()
    this.#cameras.onView = (view) => this.onView(view)
    this.#cameras.onMode = (mode) => this.onMode(mode)
    this.#cameras.onDrop = (landed) => this.onDrop(landed)
    this.#cameras.onPlacing = (on) => {
      canvas.style.cursor = on ? 'crosshair' : ''
      this.onPlacing(on)
    }
    this.#nameRooms()
    this.#listen(canvas)
    this.#watch.observe(container)
    this.setHouse(house)
    this.#resize()
    this.#cameras.show({ view: 'outside' })
    // The first picture is where it belongs, without a flight.
    this.#cameras.arrive()
  }

  /** Over the picture; the page may give them other looks (`.room-names`). */
  #nameRooms(): void {
    const { style } = this.#names.element
    // Legible on every floor, also on a dark one.
    Object.assign(style, { color: '#2b2620', font: '13px/1.3 system-ui, sans-serif' })
    style.textShadow = '0 0 3px #fff, 0 0 3px #fff, 0 0 6px #fff'
    if (getComputedStyle(this.container).position === 'static') this.container.style.position = 'relative'
    this.container.append(this.#names.element)
  }

  #listen(canvas: HTMLCanvasElement): void {
    // The keys work while the view has the focus, and only then: beside it somebody may be typing.
    canvas.tabIndex = 0
    canvas.addEventListener('keydown', this.#key)
    canvas.addEventListener('keyup', (e) => this.#cameras.release(e))
    canvas.addEventListener('blur', () => this.#cameras.releaseAll())
    canvas.addEventListener('pointerdown', this.#press)
    canvas.addEventListener('pointermove', this.#slide)
    canvas.addEventListener('pointerup', this.#lift)
    canvas.addEventListener('pointercancel', this.#cancel)
    canvas.addEventListener('pointerleave', () => this.aim(null))
  }

  /** Shows a (changed) house; only the parts that differ are built again. */
  setHouse(house: House): void {
    if (this.#gone) return
    this.stage.build(house)
    const { view } = this.#cameras.current
    if (view !== 'outside' && !house.floors.some((f) => f.id === view)) return this.show({ view: 'outside' })
    this.#look()
    this.draw()
  }

  /** What is in the files the house names (`readFiles`): all of them, or those that have changed. */
  setFiles(files: Files): void {
    if (this.#gone) return
    this.stage.setFiles(files)
  }

  current(): ViewTarget {
    const { mode } = this
    return {
      ...this.#cameras.current,
      ...(mode !== 'free' && { mode }),
      ...(this.stage.seeThrough && { lines: true }),
    }
  }

  /** Nothing can be selected here. */
  selected(): string | null {
    return null
  }

  /**
   * Goes to a view or a thing. `mode` is the way of looking from then on: `{ mode: 'plan' }` the plan of the floor on view,
   * `{ mode: 'walk', focus: 'kitchen' }` into the kitchen, `{ mode: 'dollhouse', from: 'north-east' }` into the rooms from
   * that corner. `from` is a side, a corner or "above".
   */
  show(target: ViewTarget): void {
    if (this.#gone) return
    this.projector.stop()
    this.stage.seeThrough = target.lines ?? false
    this.#cameras.show(target)
  }

  /** Moves the camera only if this thing or room isn't well in sight; `top`: pixels something lies over there. */
  reveal(id: string, top = 0): void {
    if (this.#gone) return
    this.projector.stop()
    this.#cameras.reveal(id, top)
  }

  // --- Ways of looking ---------------------------------------------------------------------------

  /** How one looks at the house now; `setMode` and `show` change it. */
  get mode(): Mode {
    return this.#cameras.mode
  }

  /**
   * Another way of looking at what is on view already: the floor stays, from outside the roof, too. `show({ mode })` goes
   * inside then, since whoever asks for a plan in words means one of a floor.
   */
  setMode(mode: Mode): void {
    if (this.#gone) return
    this.projector.stop()
    this.#cameras.setMode(mode)
  }

  /** The dollhouse by a quarter: 1 to the left, -1 to the right. */
  turn(by: 1 | -1): void {
    if (this.#gone) return
    this.#cameras.turn(by)
  }

  /** Ends the walk: as one looked before it, at the floor one has come to. The Escape key does it, too. */
  leave(): void {
    if (this.#gone) return
    this.#cameras.leave()
  }

  /** The figure for the walk is in hand: the next tap sets it down (`onDrop`), Escape puts it away. */
  get placing(): boolean {
    return this.#cameras.placing
  }

  set placing(on: boolean) {
    if (this.#gone) return
    if (on) this.projector.stop()
    this.#cameras.placing = on
  }

  /** For a figure that is pulled out of a button of the page: shows where it would stand; false: nobody can stand there. */
  aim(at: Point | null): boolean {
    if (this.#gone || !this.placing) return false
    const stands = this.#cameras.aim(at)
    this.stage.renderer.domElement.style.cursor = at && !stands ? 'not-allowed' : 'crosshair'
    return stands
  }

  /** Sets the figure down at this point of the window and walks from there. */
  drop(at: Point): void {
    if (this.#gone) return
    this.#cameras.drop(at)
  }

  /** The keys are for the view now. Pressing a mouse button or a finger on it does the same. */
  focus(): void {
    this.stage.renderer.domElement.focus({ preventScroll: true })
  }

  /** Empty when the view is gone by then. */
  async capture(target: ViewTarget): Promise<string> {
    // A photo or pattern that was used just now is still loading.
    await this.stage.materials.loaded()
    if (this.#gone) return ''
    const picture = this.stage.capture(target, this.#cameras.eyes)
    this.#render()
    return picture
  }

  /** How much there is to draw, of the house and of each thing in it. */
  weights(): Weights | undefined {
    return this.#gone ? undefined : this.stage.weights
  }

  /** What the person sees, in words for the agent; empty when the view is gone. */
  sees(): string {
    if (this.#gone) return ''
    return sees(this.stage, this.#cameras.eyes)
  }

  /** Plays a way through the house once and stays at its end; null: everything is where the house has it. */
  play(motion: Motion | null, findings: Finding[] = []): void {
    if (this.#gone) return
    this.projector.stop()
    this.stage.play(motion, findings)
    this.#began = motion && performance.now()
    this.draw()
  }

  /** Plays a film of the house once; a touch ends it. Then everything is there again as it was. */
  playFilm(film: Film): void {
    if (this.#gone) return
    this.projector.stop()
    this.#cameras.settle()
    const { seconds } = this.projector.load(film)
    this.#film = { film, seconds, began: performance.now() }
    this.projector.show(film, 0, true)
  }

  stopFilm(): void {
    this.projector.stop()
  }

  /** Stills of a film for the agent; the person sees nothing of it. */
  sheet(film: Film): Promise<Sheet> {
    return this.projector.sheet(film)
  }

  /** Draws with the next frame; it does so by itself when something changes. */
  draw(): void {
    if (this.#frame === 0) this.#frame = requestAnimationFrame((now) => this.#tick(now))
  }

  #key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (this.projector.on) this.projector.stop()
      else if (this.placing) this.placing = false
      else if (this.mode === 'walk') this.leave()
      else return
    } else if (this.projector.on || !this.#cameras.press(e)) return
    e.preventDefault()
    // It is used up: a dialog around the view stays open.
    e.stopPropagation()
  }
  #press = ({ button, isPrimary, clientX: x, clientY: y }: PointerEvent) => {
    this.focus()
    // With a second finger it is zooming.
    this.#down = isPrimary && button === 0 && !this.#cameras.falling ? { x, y } : null
  }
  #slide = (e: PointerEvent) => {
    if (this.#down && !taps(this.#down, e)) this.#down = null
    // A finger has nothing to show before it is lifted.
    if (e.pointerType === 'mouse' && !e.buttons) this.aim(e)
  }
  #cancel = () => {
    this.#down = null
  }
  #lift = (event: PointerEvent) => {
    // The last way may come without a move of its own.
    this.#slide(event)
    if (!this.#down) return
    this.#down = null
    if (this.placing) return this.drop(event)
    const walks = this.#cameras.standing !== null
    if (!this.onPick && !walks) return
    const id = this.stage.hit(this.#cameras.ray(event), this.#cameras.floor)?.id ?? null
    if (walks && this.#cameras.go(event, id)) return
    this.onPick?.(id, id === null ? undefined : floorOf(this.stage.house, id))
  }

  /** Disposed: an app may still have it in hand, or an agent that works on. */
  get #gone(): boolean {
    return this.#frame < 0
  }

  #look(): void {
    const { house } = this.stage
    this.stage.show(this.#cameras.look)
    const plan = this.mode === 'plan' ? house.floors.find((f) => f.id === this.#cameras.floor) : undefined
    this.#names.show(house, plan)
  }

  #tick(now: number): void {
    this.#frame = 0
    const seconds = this.#pace.begin(now)
    if (this.#film) this.#roll(this.#film, now)
    // A film has no plan to write on.
    const display = this.projector.on ? 'none' : ''
    if (this.#names.element.style.display !== display) this.#names.element.style.display = display
    if (this.projector.on) {
      this.projector.draw()
      return this.#pace.end(this.projector.running)
    }
    const { stage } = this
    const moves = this.#cameras.tick(now, seconds)
    // The stage lets go of a way whose thing is no longer in the house.
    if (!stage.playing) this.#began = null
    else if (this.#began !== null) {
      const time = Math.max(0, now - this.#began) / 1000
      const length = lengthOf(stage.playing)
      stage.moveOn(Math.min(time, length))
      if (time >= length) this.#began = null
    }
    const snows = stage.snow(seconds, now / 1000)
    const { width, height } = this.#size
    stage.layer.face(this.camera, height)
    this.#names.place(this.camera, width, height)
    stage.render(this.camera)
    if (moves || this.#began !== null || snows) this.draw()
    this.#pace.end(this.#frame !== 0)
  }

  #roll({ film, seconds, began }: { film: Film; seconds: number; began: number }, now: number): void {
    const time = Math.max(0, now - began) / 1000
    if (time < seconds) this.projector.show(film, time, true)
    else this.projector.stop()
  }

  /** What is on view: the house, or the film in its place. */
  #render(): void {
    if (this.projector.on) this.projector.draw()
    else this.stage.render(this.camera)
  }

  #resize(): void {
    const { clientWidth: width, clientHeight: height } = this.container
    if (!width || !height) return
    this.#size = { width, height }
    const { aspect } = this.camera
    this.#cameras.resize(width, height)
    // What was seen of the house still is, in a picture of another shape.
    this.#cameras.refit(aspect, true)
    this.stage.renderer.setSize(width, height)
    // Drawn at once: a resized canvas is empty until the next frame.
    this.#render()
    this.draw()
  }

  /** Gives back what it holds of the graphics card and leaves the page. */
  dispose(): void {
    cancelAnimationFrame(this.#frame)
    this.#frame = -1
    this.#watch.disconnect()
    this.#cameras.dispose()
    this.#pace.dispose()
    this.#names.element.remove()
    this.projector.dispose()
    this.stage.dispose()
    this.stage.renderer.domElement.remove()
  }
}
