/** The pictures on a model, read at the places where they lie: what color a part has and whether it is metal. */
import { inflateSync } from 'node:zlib'
import * as THREE from 'three'
import { bytesIn, type Glb } from '../../src/house/glb'

/** Red, green and blue from 0 to 1, as they are in the file, at a place from 0 to 1 both ways. */
export type Picture = (u: number, v: number) => [number, number, number]
type V3 = [number, number, number]

interface Slot {
  index: number
}
interface LookJson {
  pbrMetallicRoughness?: {
    baseColorTexture?: Slot
    metallicRoughnessTexture?: Slot
    baseColorFactor?: number[]
    metallicFactor?: number
  }
  extensions?: { KHR_materials_sheen?: { sheenColorFactor?: V3 } }
}
interface TexturesJson {
  materials?: LookJson[]
  textures?: { source?: number; extensions?: Record<string, { source: number }> }[]
}
export interface Look {
  color?: Picture
  metal?: Picture
  /** Linear, what the picture is multiplied with, and what is added for the sheen of velvet. */
  factor: V3
  sheen: V3
  metallic: number
}

/** Larger ones are made smaller first: a grain is one color from there. */
const SIZE = 512

export async function lookOf(glb: Glb, material: number | undefined): Promise<Look> {
  const json = glb.json as unknown as TexturesJson
  const { pbrMetallicRoughness: own = {}, extensions } = json.materials?.[material ?? -1] ?? {}
  const [color, metal] = await Promise.all(
    [own.baseColorTexture, own.metallicRoughnessTexture].map((slot) => pictureAt(glb, slot)),
  )
  const sheen = extensions?.KHR_materials_sheen?.sheenColorFactor ?? [0, 0, 0]
  return {
    ...(color && { color }),
    ...(metal && { metal }),
    factor: (own.baseColorFactor?.slice(0, 3) ?? [1, 1, 1]) as V3,
    sheen: sheen.map((v) => v * 0.3) as V3,
    metallic: own.metallicFactor ?? (material === undefined ? 0 : 1),
  }
}

async function pictureAt(glb: Glb, slot: Slot | undefined): Promise<Picture | undefined> {
  const { json } = glb
  const texture = (json as unknown as TexturesJson).textures?.[slot?.index ?? -1]
  const image = json.images?.[texture?.source ?? Object.values(texture?.extensions ?? {})[0]?.source ?? -1]
  const view = json.bufferViews?.[image?.bufferView ?? -1]
  if (!view) return undefined
  const { buffer, byteOffset, byteLength } = bytesIn(glb, view)
  const bytes = new Uint8Array(buffer, byteOffset, byteLength)
  const { width, height } = await new Bun.Image(bytes.slice()).metadata()
  const size = [Math.min(SIZE, width), Math.min(SIZE, height)] as const
  return pixelsOf(
    await new Bun.Image(bytes.slice())
      .resize(...size, { fit: 'fill' })
      .png()
      .bytes(),
  )
}

/** Of a PNG with 8 bits, as `Bun.Image` writes them. */
export function pixelsOf(png: Uint8Array): Picture {
  const view = new DataView(png.buffer, png.byteOffset)
  const [width, height, kind] = [view.getUint32(16), view.getUint32(20), png[25]!]
  const data: Uint8Array[] = []
  let palette = new Uint8Array()
  for (let i = 8; i < png.length; i += 12 + view.getUint32(i)) {
    const name = String.fromCharCode(...png.subarray(i + 4, i + 8))
    const bytes = png.slice(i + 8, i + 8 + view.getUint32(i))
    if (name === 'IDAT') data.push(bytes)
    if (name === 'PLTE') palette = bytes
  }
  const raw = inflateSync(Buffer.concat(data))
  const deep = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind] ?? 3
  const wide = width * deep
  const all = new Uint8Array(wide * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (wide + 1)]!
    for (let x = 0; x < wide; x++) {
      const left = x >= deep ? all[y * wide + x - deep]! : 0
      const up = y ? all[(y - 1) * wide + x]! : 0
      const corner = y && x >= deep ? all[(y - 1) * wide + x - deep]! : 0
      const near = left + up - corner
      const [a, b, c] = [Math.abs(near - left), Math.abs(near - up), Math.abs(near - corner)]
      const guess = [0, left, up, (left + up) >> 1, a <= b && a <= c ? left : b <= c ? up : corner][filter]!
      all[y * wide + x] = raw[y * (wide + 1) + 1 + x]! + guess
    }
  }
  return (u, v) => {
    const at = (share: number, count: number) => Math.min(count - 1, Math.floor((share - Math.floor(share)) * count))
    const i = at(v, height) * wide + at(u, width) * deep
    const [r, g, b] =
      kind === 3
        ? palette.subarray(all[i]! * 3, all[i]! * 3 + 3)
        : deep < 3
          ? [all[i]!, all[i]!, all[i]!]
          : all.subarray(i, i + 3)
    return [r! / 255, g! / 255, b! / 255]
  }
}

/** What somebody sees at some places of one material: its color, and from 0 to 1 how much of it is metal. */
export function seenAt(
  look: Look,
  places: readonly (readonly [number, number, ...V3])[],
): { color: string; metal: number } {
  const sum = new THREE.Color(0, 0, 0)
  const one = new THREE.Color()
  let metal = 0
  for (const [u, v, ...tint] of places) {
    if (look.color) one.setRGB(...look.color(u, v), THREE.SRGBColorSpace)
    else one.setRGB(1, 1, 1)
    sum.add(one.setRGB(one.r * tint[0], one.g * tint[1], one.b * tint[2]))
    metal += look.metallic * (look.metal?.(u, v)[2] ?? 1)
  }
  const [r, g, b] = look.factor
  sum.multiplyScalar(1 / places.length)
  sum.setRGB(sum.r * r + look.sheen[0], sum.g * g + look.sheen[1], sum.b * b + look.sheen[2])
  return { color: `#${sum.getHexString()}`, metal: metal / places.length }
}
