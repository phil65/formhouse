/** The cables and pipes as bright lines of the same width from near and far, and signs where they end. */
import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { CATALOG, objectSize } from '../house/catalog.js'
import { anchorOf, isOutlet, onFloor } from '../house/lines.js'
import { floorElevation } from '../house/plan.js'
import { liftOf } from '../house/rests.js'
import type { House, HouseObject, LineState, LineType, P3 } from '../house/schema.js'

export const LINE_COLORS: Record<LineType, string> = {
  power: '#e07b00',
  network: '#7a4fc9',
  cold: '#1f78d1',
  warm: '#d63a2a',
  waste: '#7d5a38',
  heating: '#c93c86',
}
/** Cables and outlets without a fuse, and things without a socket. */
const NO_FUSE = '#8a7d6d'
const NO_SOCKET = '#c22f1f'

/** The electricity by its circuits instead of the kinds of lines. */
export interface Paint {
  /** The color of a circuit for every line and outlet that has one. */
  colors: ReadonlyMap<string, string>
  /** What needs electricity: a sign on it, and a thin line to where it is plugged in. */
  devices: { id: string; outlet?: string; feeds: boolean }[]
  /** Only these are strong, the rest is pale. */
  focus: ReadonlySet<string> | null
  /** What is seen of the garden. */
  garden: ReadonlySet<string>
}

const WIDTH = 4
/** Dash and gap in metres. */
const DASHES: Record<LineState, [number, number] | null> = {
  measured: null,
  guessed: [0.16, 0.1],
  planned: [0.05, 0.06],
}
const PICKED = '#2b2620'
/** Signs, in pixels. */
const SIGN = 24
const PALE = 0.18

const material = (color: string, linewidth: number, dash: [number, number] | null = null) =>
  new LineMaterial({
    color,
    linewidth,
    depthTest: false,
    transparent: true,
    ...(dash && { dashed: true, dashSize: dash[0], gapSize: dash[1] }),
  })

/** East, north, up as the scene has them. */
const inScene = ([x, y, z]: P3, ground: number): number[] => [x, z + ground, -y]

/** A line and the light seam around it. */
function drawn(
  path: P3[],
  ground: number,
  color: string,
  state: LineState,
  picked: boolean,
  pale = false,
): THREE.Group {
  const group = new THREE.Group()
  const points = path.flatMap((p) => inScene(p, ground))
  const seam = material(picked ? PICKED : '#ffffff', picked ? WIDTH + 5 : WIDTH + 3)
  seam.opacity = picked ? 1 : 0.8
  for (const [i, one] of [seam, material(color, WIDTH, DASHES[state])].entries()) {
    if (pale) one.opacity = PALE
    const line = new Line2(new LineGeometry().setPositions(points), one)
    line.computeLineDistances()
    line.renderOrder = 11 + i
    line.frustumCulled = false
    group.add(line)
  }
  return group
}

/** A round sign as electricians draw them; "device" and "sun" are for what is plugged in. */
function sign(type: string, color: string, pale: boolean): THREE.SpriteMaterial {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const c = canvas.getContext('2d')!
  c.translate(48, 48)
  c.lineWidth = 8
  c.lineCap = 'round'
  c.fillStyle = '#fffdf8'
  c.strokeStyle = color
  c.beginPath()
  c.arc(0, 0, 41, 0, Math.PI * 2)
  if (type === 'device') c.fillStyle = color
  c.fill()
  c.stroke()
  c.strokeStyle = type === 'device' ? '#fffdf8' : '#3a322a'
  c.lineWidth = 7
  c.beginPath()
  if (type === 'socket') {
    c.arc(0, 8, 19, Math.PI, 0)
    c.moveTo(-19, 8)
    c.lineTo(19, 8)
    c.moveTo(0, -11)
    c.lineTo(0, -23)
  } else if (type === 'lightswitch') {
    c.arc(-7, 11, 8, 0, Math.PI * 2)
    c.moveTo(-1, 5)
    c.lineTo(15, -19)
    c.lineTo(23, -13)
  } else if (type === 'lampoutlet') {
    c.moveTo(-15, -15)
    c.lineTo(15, 15)
    c.moveTo(15, -15)
    c.lineTo(-15, 15)
  } else if (type === 'device') {
    // A plug with its two pins, the cord goes down.
    c.moveTo(-9, -24)
    c.lineTo(-9, -9)
    c.moveTo(9, -24)
    c.lineTo(9, -9)
    c.moveTo(-18, -8)
    c.lineTo(18, -8)
    c.arc(0, -4, 17, 0, Math.PI)
    c.lineTo(-18, -8)
    c.moveTo(0, 14)
    c.lineTo(0, 26)
  } else if (type === 'sun') {
    c.arc(0, 0, 10, 0, Math.PI * 2)
    for (let i = 0; i < 8; i++) {
      const [x, y] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]
      c.moveTo(x * 18, y * 18)
      c.lineTo(x * 26, y * 26)
    }
  } else {
    c.rect(-19, -15, 38, 30)
    c.moveTo(-19, 15)
    c.lineTo(19, -15)
  }
  c.stroke()
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const found = new THREE.SpriteMaterial({ map, depthTest: false, sizeAttenuation: false, toneMapped: false })
  if (pale) found.opacity = PALE
  return found
}

/** Where the sign of a thing is: in its middle. */
function middleOf(house: House, object: HouseObject): P3 {
  const [x, y, z] = anchorOf(house, object)
  const height = objectSize(object)[2]
  const lift = liftOf(house, object)
  return CATALOG[object.type]?.stands === 'ceiling' ? [x, y, z - lift - height / 2] : [x, y, lift + height / 2]
}

export class LineLayer extends THREE.Group {
  #house: House | null = null
  #picked: string | null = null
  #without: ReadonlySet<LineType> = new Set()
  #paint: Paint | null = null
  #lines = new THREE.Group()
  #signs = new THREE.Group()
  #draft = new THREE.Group()
  #leads = new THREE.Group()
  /** The signs drawn so far, by what is on them. */
  #drawn = new Map<string, THREE.SpriteMaterial>()
  #size = 0.05

  /** `sizeOf`: of the picture in pixels, for a line is as wide from near and far. */
  constructor(private readonly sizeOf: () => THREE.Vector2) {
    super()
    this.add(this.#lines, this.#leads, this.#signs, this.#draft)
    this.visible = false
  }

  /**
   * `view`: a floor, or "outside" for all of them. `without`: kinds the person has put out of sight. `paint`: only the
   * electricity, by its circuits.
   */
  show(
    house: House,
    view: string,
    picked: string | null,
    without: ReadonlySet<LineType>,
    paint: Paint | null = null,
  ): void {
    const same = house === this.#house && picked === this.#picked && this.userData.view === view
    if (!same || without !== this.#without || paint !== this.#paint) {
      this.#without = without
      this.#paint = paint
      this.#house = house
      this.#picked = picked
      this.userData.view = view
      this.#clear(this.#lines)
      this.#clear(this.#leads)
      this.#signs.clear()
      for (const line of house.lines ?? []) {
        if (
          (paint ? line.type !== 'power' : without.has(line.type)) ||
          (view !== 'outside' && !onFloor(house, line, view))
        )
          continue
        const color = paint ? (paint.colors.get(line.id) ?? NO_FUSE) : LINE_COLORS[line.type]
        const pale = Boolean(paint?.focus && !paint.focus.has(line.id)) && line.id !== picked
        const ground = floorElevation(house, line.floor)
        const group = drawn(line.path, ground, color, line.state, line.id === picked, pale)
        group.userData.id = line.id
        this.#lines.add(group)
      }
      // Sockets and switches belong to the power.
      for (const object of without.has('power') && !paint ? [] : house.objects) {
        if (!isOutlet(object.type) || !object.floor || (view !== 'outside' && object.floor !== view)) continue
        const color = paint && object.type !== 'fusebox' ? (paint.colors.get(object.id) ?? NO_FUSE) : undefined
        const pale = Boolean(paint?.focus && !paint.focus.has(object.id)) && object.type !== 'fusebox'
        this.#sign(
          object.id,
          this.#look(object.type, color, pale),
          anchorOf(house, object),
          floorElevation(house, object.floor),
        )
      }
      if (paint) this.#devices(house, view, paint)
    }
  }

  #look(type: string, color = LINE_COLORS.power, pale = false): THREE.SpriteMaterial {
    const key = `${type} ${color} ${pale}`
    const known = this.#drawn.get(key) ?? sign(type, color, pale)
    this.#drawn.set(key, known)
    return known
  }

  #sign(id: string, of: THREE.SpriteMaterial, at: P3, ground: number): void {
    const sprite = new THREE.Sprite(of)
    sprite.position.fromArray(inScene(at, ground))
    sprite.scale.setScalar(this.#size)
    sprite.renderOrder = 14
    sprite.userData.outlet = id
    this.#signs.add(sprite)
  }

  #devices(house: House, view: string, { devices, colors, focus }: Paint): void {
    const byId = new Map(house.objects.map((o) => [o.id, o]))
    const groundOf = (o: HouseObject) => (o.floor ? floorElevation(house, o.floor) : 0)
    for (const { id, outlet, feeds } of devices) {
      const object = byId.get(id)
      const goal = outlet === undefined ? undefined : byId.get(outlet)
      // The garden has no floor: what stands there is seen with the floor it gets its electricity from.
      const floor = object?.floor ?? goal?.floor
      if (!object || (view !== 'outside' && floor && floor !== view)) continue
      const color = outlet === undefined ? NO_SOCKET : (colors.get(outlet) ?? NO_FUSE)
      const pale = focus !== null && !focus.has(id)
      const middle = middleOf(house, object)
      this.#sign(id, this.#look(feeds ? 'sun' : 'device', color, pale), middle, groundOf(object))
      if (!goal) continue
      // Straight, not along the walls: that is no cable, it only says where.
      const [x, y, z] = anchorOf(house, goal)
      const to: P3 = [x, y, z + groundOf(goal) - groundOf(object)]
      const lead = new Line2(
        new LineGeometry().setPositions([middle, to].flatMap((p) => inScene(p, groundOf(object)))),
        material(color, 1.5, [0.05, 0.05]),
      )
      lead.material.opacity = pale ? PALE : 0.9
      lead.computeLineDistances()
      lead.renderOrder = 13
      lead.frustumCulled = false
      this.#leads.add(lead)
    }
  }

  /** The line being drawn. */
  draft(path: P3[] | null, ground = 0, type: LineType = 'power', state: LineState = 'planned'): void {
    this.#clear(this.#draft)
    if (!path?.length) return
    // One point alone is a dot.
    const points: P3[] = path.length > 1 ? path : [path[0]!, [path[0]![0], path[0]![1], path[0]![2] + 0.01]]
    this.#draft.add(drawn(points, ground, LINE_COLORS[type], state, true))
  }

  #clear(group: THREE.Group): void {
    group.traverse((node) => {
      if (!(node instanceof Line2)) return
      node.geometry.dispose()
      node.material.dispose()
    })
    group.clear()
  }

  /** Signs as large from near and far; `height` of the picture in pixels. */
  face(camera: THREE.PerspectiveCamera, height: number): void {
    // A page that isn't shown yet has none.
    if (height) this.size = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * SIGN) / height
  }

  /** How large the signs are, as `face` finds it. */
  get size(): number {
    return this.#size
  }

  set size(size: number) {
    this.#size = size
    for (const one of this.#signs.children) one.scale.setScalar(size)
  }

  dispose(): void {
    for (const group of [this.#lines, this.#leads, this.#draft]) this.#clear(group)
    this.#signs.clear()
    for (const material of this.#drawn.values()) {
      material.map?.dispose()
      material.dispose()
    }
    this.#drawn.clear()
  }

  /** The end of a line or the line under the pointer. */
  hit(ray: THREE.Raycaster): { id: string; at: THREE.Vector3; outlet: boolean } | null {
    // They may be new since the last picture.
    this.updateMatrixWorld(true)
    const [first] = ray.intersectObjects(this.#signs.children, false)
    if (first) return { id: first.object.userData.outlet as string, at: first.object.position.clone(), outlet: true }
    const size = this.sizeOf()
    this.#lines.traverse((node) => {
      // Else they know it from the last picture only, and one that is new is nowhere.
      if (node instanceof Line2) node.material.resolution = size
    })
    ray.params.Line2 = { threshold: 10 }
    const hits = ray.intersectObjects(this.#lines.children, true)
    // The nearest in the picture, not the first one behind the other.
    const best = hits
      .map((hit) => ({
        hit,
        off: ray.ray.distanceToPoint((hit as { pointOnLine?: THREE.Vector3 }).pointOnLine ?? hit.point),
      }))
      .sort((a, b) => a.off - b.off)[0]?.hit
    if (!best) return null
    const at = (best as { pointOnLine?: THREE.Vector3 }).pointOnLine ?? best.point
    return { id: best.object.parent!.userData.id as string, at: at.clone(), outlet: false }
  }
}
