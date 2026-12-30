/**
 * Finished 3D models (`from: "sofa.glb"`) as three.js has them: read once, and shown as copies that share shapes and pictures.
 * They come from strangers, so nothing but what is seen is taken over: no lights, no cameras, no names, no addresses.
 */
import * as THREE from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { onlyScene, openGlb } from '../house/glb.js'
import { readModel, sizeFault } from '../house/model.js'
import { ModelError } from '../house/problem.js'
import { lent } from './shared.js'

/**
 * What unpacks compressed models. They come along with three.js, but bring a WebAssembly file of their own that only a host can
 * serve: `{ draco: new DRACOLoader().setDecoderPath('/draco/') }`. meshopt and WebP need none.
 */
export interface ModelDecoders {
  draco?: Parameters<GLTFLoader['setDRACOLoader']>[0]
  /** For pictures in KTX2; it has seen the renderer (`detectSupport`). */
  ktx2?: Parameters<GLTFLoader['setKTX2Loader']>[0]
}

/** Pixels a side of its pictures; larger ones are drawn smaller. */
const LARGEST = 2048

/** In metres of the file, in the middle of the origin, standing on it. Throws a `ModelError`. */
export async function loadModel(bytes: Uint8Array, { draco, ktx2 }: ModelDecoders = {}): Promise<THREE.Group> {
  const facts = readModel(bytes)
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ])
  const manager = new THREE.LoadingManager()
  manager.setURLModifier((url) => (/^(blob|data):/.test(url) ? url : 'data:,'))
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
  if (draco) loader.setDRACOLoader(draco)
  if (ktx2) loader.setKTX2Loader(ktx2)
  // In plain Node or Bun nothing unpacks a picture.
  const pictures = typeof document !== 'undefined' || typeof createImageBitmap !== 'undefined'
  let scene: THREE.Group
  try {
    ;({ scene } = await loader.parseAsync(onlyScene(openGlb(bytes), pictures), ''))
  } catch (error) {
    const { message } = error as Error
    const lacks = !draco && /DRACO/i.test(message) ? 'Draco' : !ktx2 && /KTX2/i.test(message) ? 'KTX2' : undefined
    throw new ModelError(
      lacks ? 'packed' : 'broken',
      lacks
        ? `is packed with ${lacks}, and this program can't unpack that: export it without, or hand in the decoder (modelDecoders)`
        : `can't be shown: ${message}`,
      { cause: error },
    )
  }
  const model = standing(cleaned(scene))
  const [x, y, z] = model.userData.size as [number, number, number]
  const wrong = sizeFault(facts, [x, z, y])
  if (!wrong) return model
  disposeModel(model)
  throw new ModelError('broken', wrong)
}

function cleaned(scene: THREE.Group): THREE.Group {
  scene.traverse((node) => {
    // What a file says of its nodes would be taken for our own words.
    Object.assign(node, { userData: {}, name: '' })
    if (!(node instanceof THREE.Mesh)) return
    node.castShadow = node.receiveShadow = true
    const geometry = node.geometry as THREE.BufferGeometry
    for (const one of [geometry, node.material as THREE.Material].flat())
      Object.assign(one as object, { userData: {}, name: '' })
    plain(geometry)
    lent(geometry)
  })
  for (const texture of texturesIn(scene)) shrink(texture)
  return scene
}

/** One list of numbers for each attribute, as all that cuts and merges shapes reads them, and directions where the file has none. */
function plain(geometry: THREE.BufferGeometry): void {
  for (const [name, list] of Object.entries(geometry.attributes)) {
    if (list.array instanceof Float32Array && list instanceof THREE.BufferAttribute) continue
    const { count, itemSize } = list
    const values = Float32Array.from({ length: count * itemSize }, (_, i) =>
      list.getComponent(Math.floor(i / itemSize), i % itemSize),
    )
    geometry.setAttribute(name, new THREE.BufferAttribute(values, itemSize))
  }
  if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals()
}

function standing(scene: THREE.Group): THREE.Group {
  const box = new THREE.Box3().setFromObject(scene, true)
  const middle = box.getCenter(new THREE.Vector3())
  scene.position.sub(middle.setY(box.min.y))
  const group = new THREE.Group().add(scene)
  group.userData.size = box.getSize(new THREE.Vector3()).toArray()
  return group
}

/** A copy so many times as wide, deep and high, its front in front after `turn` degrees. */
export function modelAs(model: THREE.Group, [w, d, h]: [number, number, number], turn = 0): THREE.Group {
  const lies = turn % 180 !== 0
  const copy = model.clone()
  copy.userData = {}
  copy.rotation.y = THREE.MathUtils.degToRad(turn)
  copy.scale.set(lies ? d : w, h, lies ? w : d)
  // Its shapes are those of the model, whoever has read it: a copy that goes leaves them alone.
  copy.traverse((node) => {
    if (node instanceof THREE.Mesh) lent(node.geometry as THREE.BufferGeometry)
  })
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

/** Takes one of `loadModel` from the card, with all that its copies share; those of a `MaterialLibrary` go with it. */
export function disposeModel(model: THREE.Group): void {
  for (const texture of texturesIn(model)) texture.dispose()
  model.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    ;(node.geometry as THREE.BufferGeometry).dispose()
    for (const one of [node.material as THREE.Material].flat()) one.dispose()
  })
}
