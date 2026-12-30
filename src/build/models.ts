/**
 * Finished 3D models (`from: "sofa.glb"`) as three.js has them: read once, and shown as copies that share shapes and pictures.
 * They come from strangers, so nothing but what is seen is taken over: no lights, no cameras, no names, no addresses.
 */
import * as THREE from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { readModel } from '../house/model.js'

/**
 * What unpacks compressed models. They come along with three.js, but bring a WebAssembly file of their own that only a host can
 * serve: `{ draco: new DRACOLoader() }`. meshopt, WebP and AVIF need none.
 */
export interface ModelDecoders {
  draco?: Parameters<GLTFLoader['setDRACOLoader']>[0]
  /** For pictures in KTX2; it has seen the renderer (`detectSupport`). */
  ktx2?: Parameters<GLTFLoader['setKTX2Loader']>[0]
}

/** Pixels a side of its pictures; larger ones are drawn smaller. */
const LARGEST = 2048

/** In metres of the file, in the middle of the origin, standing on it. Throws what is wrong with it, said behind its name. */
export async function loadModel(bytes: Uint8Array, { draco, ktx2 }: ModelDecoders = {}): Promise<THREE.Group> {
  readModel(bytes)
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ])
  const manager = new THREE.LoadingManager()
  manager.setURLModifier((url) => (/^(blob|data):/.test(url) ? url : 'data:,'))
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
  if (draco) loader.setDRACOLoader(draco)
  if (ktx2) loader.setKTX2Loader(ktx2)
  let scene: THREE.Group
  try {
    ;({ scene } = await loader.parseAsync(bytes.slice().buffer, ''))
  } catch (error) {
    const { message } = error as Error
    const lacks = !draco && /DRACO/i.test(message) ? 'Draco' : !ktx2 && /KTX2/i.test(message) ? 'KTX2' : undefined
    throw new Error(
      lacks
        ? `is packed with ${lacks}, and this program can't unpack that: export it without, or hand in the decoder (modelDecoders)`
        : `can't be shown: ${message}`,
      { cause: error },
    )
  }
  return standing(onlyMeshes(scene))
}

function onlyMeshes(scene: THREE.Group): THREE.Group {
  const others: THREE.Object3D[] = []
  scene.traverse((node) => {
    // What a file says of its nodes would be taken for our own words.
    Object.assign(node, { userData: {}, name: '' })
    if (node instanceof THREE.Mesh) {
      node.castShadow = node.receiveShadow = true
      for (const one of [node.geometry, node.material as THREE.Material].flat())
        Object.assign(one as object, { userData: {}, name: '' })
    } else if (!(node instanceof THREE.Group) && node.type !== 'Object3D') others.push(node)
  })
  // What is on them stays.
  for (const node of others) for (const child of [...node.children]) node.parent!.attach(child)
  for (const node of others) node.removeFromParent()
  for (const texture of texturesIn(scene)) shrink(texture)
  return scene
}

function standing(scene: THREE.Group): THREE.Group {
  const box = new THREE.Box3().setFromObject(scene, true)
  const middle = box.getCenter(new THREE.Vector3())
  scene.position.sub(middle.setY(box.min.y))
  const group = new THREE.Group().add(scene)
  group.userData.size = box.getSize(new THREE.Vector3()).toArray()
  return group
}

/** A copy as large as the thing is: [width, depth, height], its front in front after `turn` degrees. */
export function modelAs(model: THREE.Group, [w, d, h]: [number, number, number], turn = 0): THREE.Group {
  const [x, y, z] = (model.userData.size as number[]).map((n) => Math.max(n, 1e-6)) as [number, number, number]
  const lies = turn % 180 !== 0
  const copy = model.clone()
  copy.userData = {}
  copy.rotation.y = THREE.MathUtils.degToRad(turn)
  copy.scale.set((lies ? d : w) / x, h / y, (lies ? w : d) / z)
  return copy
}

function* texturesIn(model: THREE.Object3D): Generator<THREE.Texture> {
  const materials = new Set<THREE.Material>()
  model.traverse((node) => {
    if (node instanceof THREE.Mesh) for (const one of [node.material as THREE.Material].flat()) materials.add(one)
  })
  for (const material of materials)
    for (const texture of Object.values(material)) if (texture instanceof THREE.Texture) yield texture
}

function shrink(texture: THREE.Texture): void {
  const image = texture.image as (CanvasImageSource & { width: number; height: number }) | undefined
  const factor = image ? LARGEST / Math.max(image.width, image.height) : 1
  if (factor >= 1 || typeof document === 'undefined' || texture instanceof THREE.CompressedTexture) return
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image!.width * factor)
  canvas.height = Math.round(image!.height * factor)
  canvas.getContext('2d')!.drawImage(image!, 0, 0, canvas.width, canvas.height)
  if (image instanceof ImageBitmap) image.close()
  texture.image = canvas
}

/** Takes it from the card, with all that its copies share. */
export function disposeModel(model: THREE.Group): void {
  for (const texture of texturesIn(model)) texture.dispose()
  model.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    ;(node.geometry as THREE.BufferGeometry).dispose()
    for (const one of [node.material as THREE.Material].flat()) one.dispose()
  })
}
