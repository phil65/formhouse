import * as THREE from 'three'
import type { Angle } from '../agent/carpentry.js'
import type { PieceShot } from '../agent/cabinet.js'
import { MaterialLibrary } from '../build/materials.js'
import { buildObject } from '../build/objects.js'
import { shared } from '../build/shared.js'
import { finishPainting } from '../build/textures.js'
import { thingOf } from '../house/furniture.js'
import { bench } from '../house/workshop.js'
import { skyTexture, STUDIO } from './sky.js'

const FOV = 28
/** From where to look: right, up, to the front. */
const FROM: Record<Angle, [number, number, number]> = {
  angle: [0.62, 0.5, 1],
  front: [0, 0.12, 1],
  back: [0, 0.12, -1],
  left: [-1, 0.12, 0],
  right: [1, 0.12, 0],
  above: [0, 1, 0.001],
}
const PAPER = '#e4e2dc'
const INK = '#3d3a35'
/** Height of the line below a picture, in pixels. */
const LINE = 26

/** How the pictures of a sheet lie, and how large each is. */
export function sheetOf(count: number): { columns: number; rows: number; width: number; height: number } {
  const columns = count > 4 ? (count > 9 ? 4 : 3) : Math.min(count, 2)
  const width = [900, 640, 480, 400][columns - 1]!
  return { columns, rows: Math.ceil(count / columns), width, height: Math.round(width * 0.8) }
}

/** Puts the camera where the box just fills the picture. */
function frame(camera: THREE.PerspectiveCamera, box: THREE.Box3, from: THREE.Vector3): void {
  const center = box.getCenter(new THREE.Vector3())
  const way = from.clone().normalize()
  camera.position.copy(center).add(way)
  camera.lookAt(center)
  const back = camera.quaternion.clone().invert()
  const up = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.9
  let distance = 0
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        const p = new THREE.Vector3(x, y, z).sub(center).applyQuaternion(back)
        distance = Math.max(distance, p.z + Math.abs(p.y) / up, p.z + Math.abs(p.x) / (up * camera.aspect))
      }
  camera.position.copy(center).addScaledVector(way, distance)
  const size = box.getSize(new THREE.Vector3()).length()
  camera.near = Math.max(0.005, (distance - size) / 2)
  camera.far = distance + size * 2
  camera.updateProjectionMatrix()
}

/**
 * Pictures of own pieces by themselves, for `pictures` of the agent's tools: `(shots) => pictures.sheet(shots)`. It has
 * a renderer of its own, made for the first sheet, so neither a house on view nor a bench notices. Sheets that are
 * asked for at the same time are drawn one after the other.
 */
export class PiecePictures {
  #studio: { renderer: THREE.WebGLRenderer; scene: THREE.Scene } | undefined
  #last: Promise<unknown> = Promise.resolve()

  /** One sheet as a data URL, the pictures left to right and top to bottom, each with its label. */
  sheet(shots: PieceShot[]): Promise<string> {
    const next = this.#last.then(() => this.#draw(shots))
    this.#last = next.catch(() => {})
    return next
  }

  /** Once the sheets asked for until now are drawn. */
  dispose(): Promise<void> {
    const done = this.#last.then(() => this.#close())
    this.#last = done
    return done
  }

  #close(): void {
    const { renderer } = this.#studio ?? {}
    if (renderer) for (const one of shared) one.dispose()
    renderer?.dispose()
    // A page has only so many cards: when there are too many, the oldest one goes, which is that of the house on view.
    renderer?.forceContextLoss()
    this.#studio = undefined
  }

  async #draw(shots: PieceShot[]): Promise<string> {
    if (!shots.length) return ''
    const { columns, rows, width, height } = sheetOf(shots.length)
    const sheet = document.createElement('canvas')
    sheet.width = columns * width
    sheet.height = rows * (height + LINE)
    const context = sheet.getContext('2d')!
    context.fillStyle = PAPER
    context.fillRect(0, 0, sheet.width, sheet.height)
    context.fillStyle = INK
    context.font = '15px sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    const camera = new THREE.PerspectiveCamera(FOV, width / height)
    // It may have been taken away since the last sheet.
    if (this.#studio?.renderer.getContext().isContextLost()) this.#close()
    const { renderer, scene } = (this.#studio ??= this.#open())
    renderer.setSize(width, height, false)
    // Pictures of the same piece follow each other: it is built once.
    let there: { piece: PieceShot['piece']; group: THREE.Group; box: THREE.Box3; clear: () => void } | undefined
    try {
      for (const [i, { piece, from, label }] of shots.entries()) {
        if (there?.piece !== piece) {
          there?.clear()
          there = undefined
          there = await build(piece, scene)
        }
        frame(camera, there.box, new THREE.Vector3(...FROM[from]))
        finishPainting()
        renderer.render(scene, camera)
        if (renderer.getContext().isContextLost()) {
          this.#close()
          throw new Error('the graphics card was taken away')
        }
        const [x, y] = [(i % columns) * width, Math.floor(i / columns) * (height + LINE)]
        // In the same task as it was drawn: later the canvas is empty.
        context.drawImage(renderer.domElement, x, y)
        context.fillText(label, x + width / 2, y + height + LINE / 2, width - 12)
      }
      return sheet.toDataURL('image/jpeg', 0.87)
    } finally {
      there?.clear()
    }
  }

  #open() {
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(1)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = STUDIO.exposure
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(PAPER)
    const sky = skyTexture(STUDIO)
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromEquirectangular(sky).texture
    scene.environmentIntensity = STUDIO.environment
    pmrem.dispose()
    sky.dispose()
    const sun = new THREE.DirectionalLight(STUDIO.sun.color, STUDIO.sun.intensity)
    sun.position.set(-0.5, 0.9, 0.9)
    scene.add(sun, new THREE.HemisphereLight('#ffffff', '#c9bda6', STUDIO.fill))
    return { renderer, scene }
  }
}

/** The piece in the scene, in materials of its own: two pieces may have different patterns of one name. */
async function build(piece: PieceShot['piece'], scene: THREE.Scene) {
  const house = bench(piece)
  const materials = new MaterialLibrary()
  const group = new THREE.Group()
  const clear = () => {
    group.removeFromParent()
    group.traverse((node: THREE.Object3D) => {
      if (node instanceof THREE.Mesh) node.geometry.dispose()
      if (node instanceof THREE.InstancedMesh) node.dispose()
    })
    materials.dispose()
  }
  try {
    materials.setHouse(house)
    const thing = { ...thingOf(piece), id: 'picture', position: [0, 0] as [number, number], rotation: 0 }
    group.add(buildObject(thing, materials, house.scene))
    // What it is drawn with loads once something is made of it.
    await materials.loaded()
    finishPainting()
    scene.add(group)
    group.updateMatrixWorld(true)
    return { piece, group, box: new THREE.Box3().setFromObject(group, true), clear }
  } catch (error) {
    clear()
    throw error
  }
}
