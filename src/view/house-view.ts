/** A house to look at: turns by mouse or finger, shows a floor or a thing, takes pictures. Nothing is edited in it. */
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { ViewControl, ViewTarget } from '../agent/tools.js'
import type { Film } from '../house/film.js'
import type { Files } from '../house/files.js'
import { type Finding, lengthOf, type Motion } from '../house/motion.js'
import { floorOf } from '../house/find.js'
import type { House, View } from '../house/schema.js'
import { type Flight, fly, FOV, fitting, type CameraPose, hasUnderlays, resolve } from '../build/poses.js'
import { Projector, type Sheet } from './projector.js'
import { sees } from './sees.js'
import { Stage } from './stage.js'

/** So many pixels a finger slips when it taps. */
const SLIP = 6

export class HouseView implements ViewControl {
  /** Another floor is shown, or the outside. */
  onView: (view: View) => void = () => {}
  /**
   * Something was clicked or tapped, not dragged: its id and the floor it is on; null: the ground or the sky.
   */
  onPick: ((id: string | null, floor?: string) => void) | null = null
  /** A film is over: its last second, a touch, or something else is shown. */
  onFilmEnd: () => void = () => {}
  readonly stage: Stage
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400)
  readonly controls: OrbitControls
  readonly projector: Projector
  #target: ViewTarget & { view: View } = { view: 'outside' }
  #flight: Flight | null = null
  /** When the motion that plays began. */
  #began: number | null = null
  #film: { film: Film; seconds: number; began: number } | null = null
  #frame = 0
  /** Where a click or tap began; null once it is a drag. */
  #down: { x: number; y: number } | null = null
  #last = 0
  #watch = new ResizeObserver(() => this.#resize())

  constructor(
    private container: HTMLElement,
    house: House,
    options: { files?: Files } = {},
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
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04
    this.controls.minDistance = 1.2
    this.controls.maxDistance = 90
    this.controls.addEventListener('change', () => this.draw())
    this.controls.addEventListener('start', () => (this.#flight = null))
    canvas.addEventListener('pointerdown', this.#press)
    canvas.addEventListener('pointermove', this.#slide)
    canvas.addEventListener('pointerup', this.#lift)
    canvas.addEventListener('pointercancel', this.#cancel)
    this.#watch.observe(container)
    this.setHouse(house)
    this.#resize()
    this.#moveTo(this.stage.pose(this.#target, this.camera.aspect), true)
  }

  /** Shows a (changed) house; only the parts that differ are built again. */
  setHouse(house: House): void {
    if (this.#gone) return
    this.stage.build(house)
    const { view } = this.#target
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
    return { ...this.#target, ...(this.stage.seeThrough && { lines: true }) }
  }

  /** Nothing can be selected here. */
  selected(): string | null {
    return null
  }

  /** Goes to a view or a thing. Of the ways of looking (`mode`) it only knows the plan: from above. */
  show(target: ViewTarget): void {
    if (this.#gone) return
    this.projector.stop()
    const { mode, lines = false, ...rest } = target
    this.stage.seeThrough = lines
    this.#target = resolve(this.stage.house, { ...rest, ...(mode === 'plan' && { from: 'above' }) }, this.#target.view)
    this.#look()
    this.#moveTo(this.stage.pose(this.#target, this.camera.aspect))
    this.onView(this.#target.view)
  }

  /** Empty when the view is gone by then. */
  async capture(target: ViewTarget): Promise<string> {
    // A photo or pattern that was used just now is still loading.
    await this.stage.materials.loaded()
    if (this.#gone) return ''
    const picture = this.stage.capture(target, { camera: this.camera, view: this.#target.view })
    this.#render()
    return picture
  }

  /** What the person sees, in words for the agent; empty when the view is gone. */
  sees(): string {
    if (this.#gone) return ''
    const { camera, stage } = this
    const { view } = this.#target
    const whole = stage.pose({ view }, camera.aspect)
    const near = camera.position.distanceTo(this.controls.target)
    const close = near < 0.7 * whole.position.distanceTo(whole.target)
    return sees(stage, { camera, target: this.controls.target, view, close })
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

  #press = ({ button, isPrimary, clientX: x, clientY: y }: PointerEvent) => {
    // With a second finger it is zooming.
    this.#down = this.onPick && isPrimary && button === 0 ? { x, y } : null
  }
  #slide = ({ clientX, clientY }: PointerEvent) => {
    if (this.#down && Math.hypot(clientX - this.#down.x, clientY - this.#down.y) > SLIP) this.#down = null
  }
  #cancel = () => {
    this.#down = null
  }
  #lift = (event: PointerEvent) => {
    // The last way may come without a move of its own.
    this.#slide(event)
    const { clientX, clientY } = event
    if (!this.#down) return
    this.#down = null
    const { left, top, width, height } = this.stage.renderer.domElement.getBoundingClientRect()
    const at = new THREE.Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(at, this.camera)
    const { view } = this.#target
    const id = this.stage.hit(ray, view === 'outside' ? undefined : view)?.id ?? null
    this.onPick?.(id, id === null ? undefined : floorOf(this.stage.house, id))
  }

  /** Disposed: an app may still have it in hand, or an agent that works on. */
  get #gone(): boolean {
    return this.#frame < 0
  }

  #look(): void {
    const { house } = this.stage
    this.stage.show({ view: this.#target.view, underlays: hasUnderlays(house, this.#target) })
  }

  #tick(now: number): void {
    this.#frame = 0
    const seconds = Math.min((now - this.#last) / 1000, 0.1)
    this.#last = now
    if (this.#film) this.#roll(this.#film, now)
    if (this.projector.on) return this.projector.draw()
    if (this.#flight && !fly(this.#flight, now, this.camera, this.controls.target)) this.#flight = null
    this.controls.update()
    const { stage } = this
    // The stage lets go of a way whose thing is no longer in the house.
    if (!stage.playing) this.#began = null
    else if (this.#began !== null) {
      const time = Math.max(0, now - this.#began) / 1000
      const length = lengthOf(stage.playing)
      stage.moveOn(Math.min(time, length))
      if (time >= length) this.#began = null
    }
    const snows = stage.snow(seconds, now / 1000)
    stage.layer.face(this.camera, this.container.clientHeight)
    stage.render(this.camera)
    if (this.#flight || this.#began !== null || snows) this.draw()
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
    const { camera, controls } = this
    // What was seen of the house still is, in a picture of another shape.
    const by = fitting(width / height) / fitting(camera.aspect)
    const poses = [{ position: camera.position, target: controls.target }]
    // Else a camera on its way would arrive where the old shape wanted it.
    if (this.#flight) poses.push(this.#flight.from, this.#flight.to)
    for (const { position, target } of poses) position.sub(target).multiplyScalar(by).add(target)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    this.stage.renderer.setSize(width, height)
    // Drawn at once: a resized canvas is empty until the next frame.
    this.#render()
    this.draw()
  }

  #moveTo(to: CameraPose, now = false): void {
    if (now || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.#flight = null
      this.camera.position.copy(to.position)
      this.controls.target.copy(to.target)
      this.controls.update()
    } else {
      const from = { position: this.camera.position.clone(), target: this.controls.target.clone() }
      this.#flight = { from, to, start: performance.now() }
    }
    this.draw()
  }

  /** Gives back what it holds of the graphics card and leaves the page. */
  dispose(): void {
    cancelAnimationFrame(this.#frame)
    this.#frame = -1
    this.#watch.disconnect()
    this.controls.dispose()
    this.projector.dispose()
    this.stage.dispose()
    this.stage.renderer.domElement.remove()
  }
}
