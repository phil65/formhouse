/** Copies of what stands in the house, and how they fade without touching the surfaces they share with it. */
import * as THREE from 'three'
import { BladeMaterial } from '../build/blades.js'
import { type DoorLeaf, leavesIn } from '../build/moving.js'
import { share } from '../build/shared.js'
import { unmutated } from './stage.js'

/** Fainter than this is nothing. */
export const NOTHING = 0.004

/** For the shapes of what fades: so that only its outside is seen through, not everything within. */
const SHAPES = new Map<string, THREE.Material>()
function shape(surface: THREE.Material, many: boolean): THREE.Material {
  // The mask must lie behind the paint even where the ground is set back under paths.
  const { side, polygonOffset, polygonOffsetFactor, polygonOffsetUnits } = surface
  const factor = 0.5 + (polygonOffset ? polygonOffsetFactor : 0)
  const units = 1 + (polygonOffset ? polygonOffsetUnits : 0)
  // The card wants a surface for one thing or for many alike ones, not now this and now that.
  const key = `${side} ${many} ${factor} ${units}`
  let material = SHAPES.get(key)
  if (!material) {
    material = share(
      new THREE.MeshBasicMaterial({
        colorWrite: false,
        transparent: true,
        side,
        polygonOffset: true,
        polygonOffsetFactor: factor,
        polygonOffsetUnits: units,
      }),
    )
    SHAPES.set(key, material)
  }
  return material
}

const isMesh = (node: THREE.Object3D): node is THREE.Mesh<THREE.BufferGeometry, THREE.Material> =>
  node instanceof THREE.Mesh

function sameShape(mesh: THREE.Mesh, material: THREE.Material): THREE.Mesh {
  // The house on view may be cut open, and lets go of a cut when it makes another one.
  const { geometry, count } = unmutated(mesh)
  if (!(mesh instanceof THREE.InstancedMesh)) return new THREE.Mesh(geometry, material)
  const twin = new THREE.InstancedMesh(geometry, material, 0)
  twin.count = count!
  twin.instanceMatrix = mesh.instanceMatrix
  twin.instanceColor = mesh.instanceColor
  return twin
}

/**
 * Gives back what the card has for a copy of many alike ones. Where they are and their colors belong to the house on view,
 * unless the film has built them: nobody else would give those back, for the card has only seen the copy.
 */
function letGoOf(twin: THREE.Mesh, isOwn: (matrix: THREE.InstancedBufferAttribute) => boolean): void {
  if (!(twin instanceof THREE.InstancedMesh)) return
  if (!isOwn(twin.instanceMatrix)) {
    twin.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(0), 16)
    twin.instanceColor = null
  }
  twin.dispose()
}

/** The same thing once more, with the same shapes and surfaces. */
export function twin(node: THREE.Object3D, surface: (material: THREE.Material) => THREE.Material): THREE.Object3D {
  let copy: THREE.Object3D
  if (isMesh(node)) {
    // Pale where one looks at what is in the walls: a film shows it as it is.
    const { material, castShadow } = unmutated(node)
    copy = sameShape(node, surface(material))
    copy.castShadow = castShadow
    copy.receiveShadow = node.receiveShadow
    copy.renderOrder = node.renderOrder
  } else if (node instanceof THREE.Light) copy = node.clone(false)
  else if (node.type === 'Group' || node.type === 'Object3D') copy = new THREE.Group()
  else copy = node.clone(false)
  copy.position.copy(node.position)
  copy.quaternion.copy(node.quaternion)
  copy.scale.copy(node.scale)
  copy.visible = true
  const { leaf, joint } = node.userData
  if (leaf) copy.userData = { leaf, joint }
  // What has a name of its own is a thing by itself: the chimney on the roof. So is the flat ceiling under it.
  for (const child of node.children)
    if (child.userData.id === undefined && !child.userData.lid) copy.add(twin(child, surface))
  return copy
}

const sameBlades = (a: THREE.Material, b: THREE.Material) =>
  a instanceof BladeMaterial && b instanceof BladeMaterial && a.like(b)

/** Whether two seasons make no difference to a part of the house: most walls inside. */
export function alike(a: THREE.Object3D, b: THREE.Object3D | undefined): boolean {
  if (!b || a.children.length !== b.children.length) return false
  if (isMesh(a) && isMesh(b)) {
    if (a.material !== b.material && !sameBlades(a.material, b.material)) return false
    const [p, q] = [a, b].map((one) => one.geometry.getAttribute('position').array)
    if (p!.length !== q!.length || p!.some((value, i) => value !== q![i])) return false
  }
  return a.children.every((child, i) => alike(child, b.children[i]))
}

/**
 * When something that is there so far is drawn. What is there more comes first: the rest is laid over it. Glass and snow come
 * after all of them (0).
 */
export const orderOf = (opacity: number): number => -4 - 2 * Math.round(100 * opacity)

/** So opaque is what shall be seen by this share in the end, when others that make up `above` are laid over it. */
export const opacityUnder = (share: number, above: number): number =>
  share <= 0 ? 0 : Math.min(1, share / (1 - above))

/** One way a thing can look: a lamp that is on, a chair in another color, a hedge in winter. */
export class Look {
  readonly lights: { light: THREE.PointLight; strength: number; color: THREE.Color }[] = []
  #meshes: { mesh: THREE.Mesh; solid: THREE.Material; casts: boolean; faint?: THREE.Material; shape?: THREE.Mesh }[] =
    []
  readonly #leaves: DoorLeaf[]
  #shadows = [false, true].map(() => new THREE.MeshDepthMaterial({ alphaHash: true }))
  /** How much of it is there; its lamps shine by it. */
  share = 1

  constructor(readonly root: THREE.Object3D) {
    this.#leaves = leavesIn(root)
    root.traverse((node) => {
      if (isMesh(node)) this.#meshes.push({ mesh: node, solid: node.material, casts: node.castShadow })
      else if (node instanceof THREE.PointLight) {
        this.lights.push({ light: node, strength: node.intensity, color: node.color.clone() })
        node.visible = false
      }
    })
  }

  /** Opens each of its doors so far, from 0 to 1, by its name; that of a room has none. */
  open(share: (name?: string) => number): void {
    for (const leaf of this.#leaves) leaf.open(share(leaf.name))
  }

  /**
   * So much of it as `share` says. `above`: the shares of the other looks of the same thing that are laid over it; `order`: when
   * it is drawn, it takes this number and the next.
   */
  show(share: number, above = 0, order = orderOf(share)): void {
    this.share = share
    const opacity = opacityUnder(share, above)
    this.root.visible = opacity > NOTHING
    if (!this.root.visible) return
    const solid = opacity > 1 - NOTHING
    for (const shadow of this.#shadows) shadow.opacity = opacity
    for (const one of this.#meshes) {
      const { mesh, casts } = one
      // Of glass one sees more through several looks than through one.
      const isGlass = one.solid.transparent && above > 0
      if (solid && !isGlass) {
        mesh.material = one.solid
        mesh.castShadow = casts
        mesh.renderOrder = 0
        delete (mesh as Partial<THREE.Mesh>).customDepthMaterial
        one.shape?.removeFromParent()
        continue
      }
      const faint = (one.faint ??= fading(one.solid))
      faint.opacity = opacityUnder(one.solid.opacity * share, one.solid.opacity * above)
      if (faint instanceof THREE.MeshStandardMaterial && one.solid instanceof THREE.MeshStandardMaterial)
        faint.envMapIntensity = one.solid.envMapIntensity
      mesh.material = faint
      if (casts) mesh.customDepthMaterial = this.#shadows[Number(mesh instanceof THREE.InstancedMesh)]!
      mesh.renderOrder = one.solid.transparent ? 0 : order + 1
      if (one.solid.transparent || one.solid.alphaTest || one.solid instanceof BladeMaterial) continue
      one.shape ??= sameShape(mesh, shape(one.solid, mesh instanceof THREE.InstancedMesh))
      one.shape.renderOrder = order
      if (!one.shape.parent) mesh.add(one.shape)
    }
  }

  /** `isOwn`: whether copies were built for the film, by where they are. */
  dispose(isOwn: (matrix: THREE.InstancedBufferAttribute) => boolean): void {
    for (const shadow of this.#shadows) shadow.dispose()
    for (const { mesh, faint, shape } of this.#meshes) {
      faint?.dispose()
      letGoOf(mesh, isOwn)
      if (shape) letGoOf(shape, isOwn)
    }
  }
}

function fading(material: THREE.Material): THREE.Material {
  const faint = material.clone()
  faint.transparent = true
  // From behind first and then from the front costs a new look at the surface every time.
  faint.forceSinglePass = true
  // Leaves are cut out of pictures.
  faint.depthWrite = Boolean(material.alphaTest) && material.depthWrite
  return faint
}
