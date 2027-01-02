import { personOutline, TALL } from '../src/view/figure.js'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Builder, rect } from '../src/build/geometry'
import { floorElevation } from '../src/house/plan'
import { splitSurface } from '../src/house/surface'
import { MaterialLibrary, surfaceColor } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { placeObject } from '../src/build/placing'
import { disposeBuilt } from '../src/build/shared'
import { structureSteps } from '../src/build/structure'
import { finishPainting, RECIPES } from '../src/build/textures'
import type { House } from '../src/house/schema'
import { atOnce } from '../src/steps'
import type { Kind } from './gallery-stock'

// Use a surface's tint in small pictures. Painting grain for every visible tile would delay the first row.
class TileMaterials extends MaterialLibrary {
  override get(surface: string) {
    const { name } = splitSurface(surface)
    if (Object.hasOwn(RECIPES, name) && !RECIPES[name]!.holes)
      return super.get('#' + surfaceColor(surface).getHexString())
    return super.get(surface)
  }
}

function model(house: House, kind: Kind, small = false) {
  const materials = small ? new TileMaterials(house, undefined, { reflections: false }) : new MaterialLibrary(house)
  const group = new THREE.Group()
  const clear = () => {
    disposeBuilt(group)
    materials.dispose()
  }
  const inside = kind === 'room' || kind === 'suite'
  let parts = 0
  const walls: THREE.Object3D[] = []
  try {
    if (inside || kind === 'style') {
      const structure = atOnce(structureSteps(house, inside ? 'bench' : 'outside', materials))
      group.add(structure)
      for (const child of [...structure.children]) {
        if (child.userData.kind === 'ground') disposeBuilt(child)
        else {
          parts++
          if (inside) walls.push(child)
        }
      }
    }
    for (const object of house.objects) {
      const built = buildObject(object, materials, house.scene, { shut: true })
      group.add(built)
      placeObject(house, object, built)
      parts += object.parts?.length ?? 1
    }
    const box = new THREE.Box3().setFromObject(group, true)
    if (box.isEmpty()) throw new Error('There is nothing to draw.')
    if (kind === 'style') {
      const yard = new Builder()
      yard.level(rect(box.min.x, -box.max.z, box.max.x, -box.min.z), -0.01, materials.get(house.scene.ground))
      group.add(yard.group('plot', 'ground'))
      box.min.y = Math.min(box.min.y, -0.01)
    }
    finishPainting()
    const size = box.getSize(new THREE.Vector3())
    group.position.copy(box.getCenter(new THREE.Vector3())).negate()
    const metres = [size.x, size.z, size.y].map((value) => Number(value.toFixed(3))).join(' × ')
    const label = `${metres} m · ${parts}\u00a0${parts === 1 ? 'part' : 'parts'}`
    const ground = inside ? floorElevation(house, house.floors[0]!.id) : kind === 'style' ? 0 : box.min.y
    return { group, materials, clear, size, label, inside, walls, ground: ground + group.position.y }
  } catch (error) {
    clear()
    throw error
  }
}

type Model = ReturnType<typeof model>

function cutAway({ walls }: Model, { x, z }: THREE.Vector3) {
  for (const wall of walls) {
    switch (wall.userData.id) {
      case 'wall-0':
      case 'door':
        wall.visible = z <= 0
        break
      case 'wall-1':
        wall.visible = x <= 0
        break
      case 'wall-2':
      case 'window':
        wall.visible = z >= 0
        break
      case 'wall-3':
        wall.visible = x >= 0
        break
    }
  }
}

/** From the side of the model to the middle of the person, in metres. */
const BESIDE = 0.55

export class Studio {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 400)
  private orbit: OrbitControls
  private grid = new THREE.GridHelper(80, 80, 0x829aa1, 0x829aa1)
  /** 1.75 m, beside the model, always facing who looks. */
  private person = new THREE.Mesh(
    new THREE.ShapeGeometry(personOutline(0)),
    new THREE.MeshBasicMaterial({ color: '#5c7f89', side: THREE.DoubleSide }),
  )
  private sun = new THREE.DirectionalLight('#fff1da', 2.9)
  private floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.16 }))
  private models: Model[] = []
  private width = 0
  private height = 0
  private span = new THREE.Vector3()
  private scale = false
  private company = false

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(512, 512)
    this.sun.shadow.bias = -0.0007
    this.floor.rotation.x = -Math.PI / 2
    this.floor.receiveShadow = true
    this.grid.material.transparent = true
    this.grid.material.opacity = 0.36
    this.scene.add(this.sun, new THREE.HemisphereLight('#fff', '#eadcc9', 1.65), this.grid, this.person, this.floor)
    this.orbit = new OrbitControls(this.camera, canvas)
    this.orbit.enablePan = false
    this.orbit.minZoom = 0.1
    this.orbit.maxZoom = 20
    this.orbit.addEventListener('change', () => this.draw())
    canvas.onkeydown = (event) => {
      const angle = Math.PI / 24
      const position = new THREE.Spherical().setFromVector3(this.camera.position)
      switch (event.key) {
        case 'ArrowLeft':
          position.theta -= angle
          break
        case 'ArrowRight':
          position.theta += angle
          break
        case 'ArrowUp':
          position.phi -= angle
          break
        case 'ArrowDown':
          position.phi += angle
          break
        case '+':
        case '=':
          this.camera.zoom *= 1.15
          break
        case '-':
          this.camera.zoom /= 1.15
          break
        case 'Home':
          this.fit()
          break
        default:
          return
      }
      event.preventDefault()
      if (event.key !== 'Home') {
        position.phi = THREE.MathUtils.clamp(position.phi, 0.01, Math.PI - 0.01)
        this.camera.position.setFromSpherical(position)
        this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom, 0.1, 20)
        this.orbit.update()
        this.draw()
      }
    }
    new ResizeObserver(() => {
      if (this.models.length) this.resize()
    }).observe(canvas)
  }

  clear() {
    for (const one of this.models) one.clear()
    this.models = []
    this.renderer.renderLists.dispose()
    this.renderer.clear()
  }

  show(house: House, kind: Kind, other?: House) {
    const first = model(house, kind)
    const next = [first]
    try {
      if (other) next.push(model(other, kind === 'older' ? 'piece' : 'older'))
    } catch (error) {
      first.clear()
      throw error
    }
    const reset = next.length !== this.models.length
    const before = this.models
    this.models = next
    if (reset) this.fit()
    else this.draw()
    for (const one of before) one.clear()
    for (const one of next) one.materials.onLoad = () => this.draw()
    return next.map((one) => one.label)
  }

  async picture(house: House, kind: Kind) {
    const one = model(house, kind, true)
    try {
      await one.materials.loaded()
      this.size(400, 260)
      this.span.copy(one.size)
      this.angle(one)
      this.render(one, 0, 1, true)
      return this.canvas.toDataURL('image/webp', 0.9)
    } finally {
      one.clear()
      this.renderer.renderLists.dispose()
    }
  }

  private angle(one: Model) {
    this.camera.position.set(0.61, one.inside ? 1.38 : 0.53, 1).setLength(100)
    this.camera.lookAt(0, 0, 0)
    this.camera.zoom = 1
  }

  fit() {
    if (!this.models.length) return
    this.span.setScalar(0)
    for (const { size, ground } of this.models) {
      this.span.max(size)
      // The view is centred on the model, so a person beside it needs room on both sides.
      if (this.company)
        this.span.max(new THREE.Vector3(size.x + 4 * BESIDE, 2 * Math.max(ground + TALL, -ground), size.z))
    }
    this.angle(this.models[0]!)
    this.resize()
  }

  setGrid(visible: boolean) {
    if (this.scale === visible) return
    this.scale = visible
    this.draw()
  }

  setPerson(visible: boolean) {
    if (this.company === visible) return
    this.company = visible
    this.fit()
  }

  private resize() {
    const ratio = Math.min(window.devicePixelRatio, 2)
    this.size(Math.round(this.canvas.clientWidth * ratio), Math.round(this.canvas.clientHeight * ratio))
    this.draw()
  }

  private size(width: number, height: number) {
    if (this.width === width && this.height === height) return
    this.width = width
    this.height = height
    this.renderer.setSize(width, height, false)
  }

  private draw() {
    this.models.forEach((one, index) => this.render(one, index, this.models.length, false))
  }

  private render(one: Model, index: number, count: number, small: boolean) {
    const width = this.width / count
    if (!width || !this.height) return
    const aspect = width / this.height
    const { x, y, z } = this.span
    const across = 0.86 * x + 0.52 * z
    const deep = 0.52 * x + 0.86 * z
    const high = one.inside ? 0.65 * y + 0.77 * deep : 0.91 * y + 0.42 * deep
    const half = Math.max(across / aspect, high) * (small ? 0.56 : 0.62)
    Object.assign(this.camera, { left: -half * aspect, right: half * aspect, top: half, bottom: -half })
    this.camera.updateProjectionMatrix()
    const radius = one.size.length() * 0.7
    this.sun.position.set(-0.48, 1.6, 0.45).multiplyScalar(radius * 2)
    Object.assign(this.sun.shadow.camera, {
      left: -radius,
      right: radius,
      top: radius,
      bottom: -radius,
      near: radius,
      far: radius * 6,
    })
    this.sun.shadow.camera.updateProjectionMatrix()
    this.floor.position.y = -one.size.y / 2 - 0.002
    this.grid.position.y = one.ground + 0.001
    this.grid.visible = !small && this.scale
    this.person.visible = !small && this.company
    this.person.position.set(one.size.x / 2 + BESIDE, one.ground, 0)
    this.person.rotation.y = Math.atan2(this.camera.position.x, this.camera.position.z)
    cutAway(one, this.camera.position)
    this.scene.add(one.group)
    this.renderer.setViewport(width * index, 0, width, this.height)
    this.renderer.setScissor(width * index, 0, width, this.height)
    this.renderer.setScissorTest(count > 1)
    this.renderer.render(this.scene, this.camera)
    one.group.removeFromParent()
    this.renderer.setScissorTest(false)
  }
}
