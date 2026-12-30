/** The 3D view: light, sky, haze, and a camera that turns around the place or walks through it. Draws only when something has changed. */
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { type BuiltScenery, MaterialLibrary, SceneryBuilder } from '../src/build/index.js'
import type { Scene } from '../src/house/schema.js'
import { type Grown, heightAt } from '../src/scenery/index.js'
import { mood, Pace, skyTexture } from '../src/view/index.js'
import { LOWER, overview, type Point } from './overview.js'
import { type Keys, Walk } from './walk.js'

export type Time = 'day' | 'evening'

const LENS = { above: 38, walk: 62 }
/** The camera stays so far above the ground. */
const CLEAR = 1
/** A press that moves less than this is a tap, in pixels. */
const STILL = 6
/** High in the south-west; in the evening low in the west. */
const SUN: Record<Time, THREE.Vector3> = {
  day: new THREE.Vector3(-90, 100, 70).normalize(),
  evening: new THREE.Vector3(-90, 45, 45).normalize(),
}
const DARK: Record<Time, number> = { day: 0, evening: 0.75 }
const SKYLIGHT: Record<Time, number> = { day: 1.5, evening: 3.2 }

const inScene = ([x, y, z]: Point) => new THREE.Vector3(x, z, -y)

export class Stage {
  /** The walk has begun or ended. */
  onWalk: (on: boolean) => void = () => {}

  readonly #host: HTMLElement
  readonly #renderer: THREE.WebGLRenderer
  readonly #scene = new THREE.Scene()
  readonly #camera = new THREE.PerspectiveCamera(LENS.above, 1, 1)
  readonly #controls: OrbitControls
  readonly #sun = new THREE.DirectionalLight()
  readonly #fill = new THREE.HemisphereLight()
  readonly #haze = new THREE.Fog('#ffffff')
  readonly #skies = new Map<string, THREE.Texture>()
  readonly #materials: MaterialLibrary
  readonly #builder: SceneryBuilder
  readonly #pace: Pace
  readonly #keys = new Set<string>()
  #time: Time = 'day'
  #built: BuiltScenery | undefined
  #grown: Grown | undefined
  #ids: ReadonlySet<string> = new Set()
  /** Nobody has moved the camera since it was put there. */
  #isPut = true
  #walk: Walk | undefined
  #frame = 0

  /** Throws without WebGL. */
  constructor(host: HTMLElement) {
    this.#host = host
    this.#renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.#materials = new MaterialLibrary()
    this.#builder = new SceneryBuilder(this.#materials)
    this.#pace = new Pace(this.#renderer, () => this.#draw())
    const { shadowMap, domElement: canvas } = this.#renderer
    shadowMap.enabled = true
    shadowMap.type = THREE.PCFShadowMap
    shadowMap.autoUpdate = false
    this.#renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.#sun.castShadow = true
    // A phone has less memory for it.
    const fine = Math.min(screen.width, screen.height) > 600 ? 4096 : 2048
    this.#sun.shadow.mapSize.set(fine, fine)
    this.#scene.fog = this.#haze
    this.#scene.add(this.#sun, this.#sun.target, this.#fill)
    this.#materials.onLoad = () => this.#draw()
    canvas.tabIndex = 0
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', 'The town in 3D. Drag to turn it, scroll or pinch to come closer.')
    host.prepend(canvas)

    this.#controls = new OrbitControls(this.#camera, canvas)
    this.#controls.enableDamping = true
    this.#controls.minDistance = 6
    this.#controls.maxPolarAngle = Math.PI / 2 - 0.03
    this.#controls.zoomToCursor = true
    this.#controls.addEventListener('start', () => (this.#isPut = false))
    this.#controls.addEventListener('change', () => this.#draw())
    canvas.addEventListener('webglcontextrestored', () => {
      // three.js has made another one.
      this.#renderer.shadowMap.needsUpdate = true
      this.#draw()
    })
    this.#listen(canvas)
    this.time = 'day'
    new ResizeObserver(() => this.#resize()).observe(host)
  }

  /** How many houses it has built so far, or had already. */
  get count(): number {
    return this.#builder.count.made + this.#builder.count.kept
  }

  get time(): Time {
    return this.#time
  }

  set time(time: Time) {
    this.#time = time
    const season = this.#grown?.ground.kind === 'snow' ? 'winter' : 'summer'
    const { sky, sun, exposure } = mood({ time, season } as Scene)
    const isDay = time === 'day'
    this.#materials.darkness = DARK[time]
    this.#sun.color.set(sun.color)
    this.#sun.intensity = isDay ? sun.intensity : 1.6 * sun.intensity
    this.#fill.color.set(isDay ? '#cfe2f5' : '#8f9fd0')
    this.#fill.groundColor.set(isDay ? '#8a8468' : '#4a4a58')
    this.#fill.intensity = SKYLIGHT[time]
    this.#renderer.toneMappingExposure = exposure * 1.05
    const key = `${time} ${season}`
    let above = this.#skies.get(key)
    if (!above) this.#skies.set(key, (above = skyTexture(mood({ time, season } as Scene))))
    this.#scene.background = above
    this.#haze.color.set(sky[2])
    this.#light()
  }

  /**
   * Another place, once it is built; `ids`: the plots with houses, now or soon. The one before stays until then. Rejects when
   * `signal` stops it.
   */
  async set(grown: Grown, ids: ReadonlySet<string>, signal: AbortSignal): Promise<void> {
    const built = await this.#builder.build(grown, { signal })
    try {
      // Else the first picture waits for the card to learn its materials.
      await this.#renderer.compileAsync(built.group, this.#camera, this.#scene)
      signal.throwIfAborted()
    } catch (error) {
      built.dispose()
      throw error
    }
    if (this.#built) {
      this.#scene.remove(this.#built.group)
      this.#built.dispose()
    }
    this.#built = built
    this.#scene.add(built.group)
    const isNew = this.#ids !== ids
    this.#grown = grown
    this.#ids = ids
    this.time = this.#time
    if (isNew) {
      this.leave()
      this.overview()
    } else if (this.#walk) this.#walk.grown = grown
    this.#draw()
  }

  /** All of the place in the picture. */
  overview(): void {
    if (!this.#grown) return
    const { at, to } = overview(this.#grown, this.#ids, LENS.above, this.#camera.aspect)
    this.#isPut = true
    this.#camera.position.copy(inScene(at))
    this.#controls.target.copy(inScene(to))
    this.#controls.maxDistance = Math.max(300, 1.6 * this.#camera.position.distanceTo(this.#controls.target))
    this.#controls.update()
    this.#draw()
  }

  get walking(): boolean {
    return this.#walk !== undefined
  }

  /** Down into the streets. */
  walk(): void {
    if (!this.#grown) return
    this.#walk = new Walk(this.#grown)
    this.#controls.enabled = false
    this.#camera.fov = LENS.walk
    this.#renderer.domElement.focus({ preventScroll: true })
    this.#light()
    this.#draw()
    this.onWalk(true)
  }

  /** Back up. */
  leave(): void {
    if (!this.#walk) return
    this.#walk = undefined
    this.#keys.clear()
    this.#controls.enabled = true
    this.#camera.fov = LENS.above
    this.#light()
    this.overview()
    this.onWalk(false)
  }

  /** Shadows as sharp as what they fall on is small. */
  #light(): void {
    if (!this.#grown) return
    const { grown, middle, reach } = this.#extent(this.#grown)
    const { shadow, target, position } = this.#sun
    target.position.copy(inScene([middle[0], middle[1], heightAt(grown, middle)]))
    position.copy(target.position).addScaledVector(SUN[this.#time], reach + 160)
    shadow.normalBias = reach / 1100
    const [left, right] = [-reach, reach]
    Object.assign(shadow.camera, { left, right, top: right, bottom: left, near: 1, far: 2 * reach + 320 })
    shadow.camera.updateProjectionMatrix()
    this.#renderer.shadowMap.needsUpdate = true
    this.#draw()
  }

  #extent(grown: Grown): { grown: Grown; middle: [number, number]; reach: number } {
    const spots = [...grown.square, ...grown.plots.filter(({ id }) => this.#ids.has(id)).map(({ at }) => at)]
    const box = new THREE.Box2().setFromPoints(spots.map(([x, y]) => new THREE.Vector2(x, y)))
    const { x, y } = box.getCenter(new THREE.Vector2())
    return { grown, middle: [x, y], reach: box.getSize(new THREE.Vector2()).length() / 2 + 20 }
  }

  #listen(canvas: HTMLCanvasElement): void {
    let from: PointerEvent | undefined
    let moved = 0
    canvas.addEventListener('pointerdown', (event) => {
      canvas.focus({ preventScroll: true })
      if (!this.#walk || !event.isPrimary || event.button) return
      canvas.setPointerCapture(event.pointerId)
      from = event
      moved = 0
    })
    canvas.addEventListener('pointermove', (event) => {
      if (!this.#walk || from?.pointerId !== event.pointerId) return
      const [x, y] = [event.clientX - from.clientX, event.clientY - from.clientY]
      moved += Math.abs(x) + Math.abs(y)
      from = event
      // What one takes hold of stays under the pointer.
      const angle = THREE.MathUtils.degToRad(LENS.walk) / canvas.clientHeight
      this.#walk.look(-x * angle, y * angle)
      this.#draw()
    })
    for (const end of ['pointerup', 'pointercancel'] as const)
      canvas.addEventListener(end, (event) => {
        if (from?.pointerId !== event.pointerId) return
        if (this.#walk && end === 'pointerup' && moved < STILL) this.#goTo(event)
        from = undefined
      })
    canvas.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.leave()
      if (!this.#walk || event.ctrlKey || event.metaKey || event.altKey) return
      if (!/^(Arrow(Up|Down|Left|Right)|Key[WASDQE])$/.test(event.code)) return
      event.preventDefault()
      this.#keys.add(event.code)
      this.#draw()
    })
    canvas.addEventListener('keyup', ({ code }) => this.#keys.delete(code))
    canvas.addEventListener('blur', () => this.#keys.clear())
  }

  /** To the point of the ground, or the foot of the house, that was tapped. */
  #goTo({ clientX, clientY }: PointerEvent): void {
    if (!this.#built) return
    const { left, top, width, height } = this.#renderer.domElement.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(
      new THREE.Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2),
      this.#camera,
    )
    const [hit] = ray.intersectObject(this.#built.group)
    if (hit && hit.distance < 120) this.#walk?.goTo([hit.point.x, -hit.point.z])
    this.#draw()
  }

  #pressed(): Keys {
    const is = (...codes: string[]) => (codes.some((code) => this.#keys.has(code)) ? 1 : 0)
    return {
      ahead: is('ArrowUp', 'KeyW') - is('ArrowDown', 'KeyS'),
      aside: is('KeyD') - is('KeyA'),
      turn: is('ArrowRight', 'KeyE') - is('ArrowLeft', 'KeyQ'),
    }
  }

  #resize(): void {
    const { clientWidth: width, clientHeight: height } = this.#host
    if (!width || !height) return
    this.#renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.#renderer.setSize(width, height)
    this.#camera.aspect = width / height
    if (this.#isPut && !this.#walk) this.overview()
    // At once: a canvas of another size is empty until then.
    this.#render()
  }

  #draw(): void {
    if (this.#frame) return
    this.#frame = requestAnimationFrame((now) => {
      this.#frame = 0
      const seconds = this.#pace.begin(now)
      const isMoving = this.#walk?.step(seconds, this.#pressed()) ?? this.#controls.update()
      this.#render()
      this.#pace.end(isMoving)
      if (isMoving) this.#draw()
    })
  }

  #render(): void {
    const { position } = this.#camera
    if (this.#walk) {
      const { eyes, yaw, pitch } = this.#walk
      position.copy(inScene(eyes))
      this.#camera.rotation.set(pitch, -yaw, 0, 'YXZ')
      this.#camera.near = 0.15
      this.#haze.near = 40
      this.#haze.far = 420
    } else {
      if (this.#grown) {
        const least = heightAt(this.#grown, [position.x, -position.z]) + CLEAR
        if (position.y < least) {
          position.y = least
          this.#camera.lookAt(this.#controls.target)
        }
      }
      const far = position.distanceTo(this.#controls.target)
      this.#camera.near = THREE.MathUtils.clamp(far / 200, 0.3, 3)
      // Behind the place, however far away one is.
      this.#haze.near = Math.max(60, position.length())
      this.#haze.far = this.#haze.near + 380
    }
    const { width, height } = this.#renderer.domElement
    if (this.#walk) this.#camera.clearViewOffset()
    else this.#camera.setViewOffset(width, height, 0, -LOWER * height, width, height)
    // The mountains lie beyond the haze.
    this.#camera.far = this.#haze.far + 400
    this.#camera.updateProjectionMatrix()
    this.#renderer.render(this.#scene, this.#camera)
  }
}
