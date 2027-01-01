/** Lettering from the ink on a canvas: every language and font without a font file. */
import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Part } from '../house/schema.js'
import { trace } from './trace.js'

const HAND = '400 170px "Segoe Script", "Lucida Handwriting", "Comic Sans MS"'
const FONTS: Record<NonNullable<Part['font']>, string> = {
  plain: '600 160px "Segoe UI", "Noto Sans", system-ui, sans-serif',
  serif: '600 160px Georgia, "Noto Serif", "Times New Roman", serif',
  hand: `${HAND}, cursive`,
}

export interface Lettering {
  material: THREE.Material
  ratio: number
}

/** Paints text onto a canvas texture and material owned by the caller; undefined without a page. */
export function paintLettering(
  text: string,
  color: string,
  font: NonNullable<Part['font']> = 'plain',
  glow = false,
): (Lettering & { map: THREE.CanvasTexture }) | undefined {
  if (typeof document === 'undefined') return undefined
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return undefined
  context.font = FONTS[font]
  const lines = text.split(/\r?\n/)
  const width = lines.reduce((w, line) => Math.max(w, context.measureText(line).width), 0)
  canvas.width = Math.min(2048, Math.ceil(width) + 24)
  const height = 220 * lines.length
  canvas.height = Math.min(4096, height)
  context.font = FONTS[font]
  context.fillStyle = color
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  if (canvas.height < height) context.scale(1, canvas.height / height)
  lines.forEach((line, i) => context.fillText(line, canvas.width / 2, (i + 0.5) * 220, canvas.width - 8))
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const material = new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    alphaTest: 0.04,
    roughness: 0.6,
    // On the face of something: just in front of it.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    ...(glow && { emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.9 }),
  })
  return { material, map, ratio: canvas.width / height }
}

/** The ink alone, a unit deep. Fit it to the part only after tracing, so even the smallest sign keeps its accents. */
export function extrudeLetters(text: string, font: NonNullable<Part['font']>): THREE.BufferGeometry | undefined {
  if (typeof document === 'undefined') return undefined
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return undefined

  // Chrome on Linux may choose an upright serif for cursive. Keep the old choice on painted signs.
  const face = font === 'hand' ? `${HAND}, Z003, cursive` : FONTS[font]
  const lines = text.split(/\r?\n/)
  context.font = face
  context.textAlign = 'center'
  let half = 0
  let above = 0
  let below = 0
  for (const line of lines) {
    const m = context.measureText(line)
    half = Math.max(half, m.actualBoundingBoxLeft, m.actualBoundingBoxRight)
    above = Math.max(above, m.actualBoundingBoxAscent)
    below = Math.max(below, m.actualBoundingBoxDescent)
  }
  if (!half || !(above + below)) return undefined
  const step = Math.max(220, above + below + 12)
  const width = 2 * half + 8
  const height = above + below + (lines.length - 1) * step + 8
  // About 350 samples up a capital. Bound both dimensions and the readback for long inscriptions.
  const scale = Math.min(3, 8192 / width, 8192 / height, Math.sqrt(4_000_000 / (width * height)))
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  context.scale(scale, scale)
  context.font = face
  context.textAlign = 'center'
  lines.forEach((line, i) => context.fillText(line, width / 2, above + 4 + i * step))

  const { data, width: stride } = context.getImageData(-1, -1, canvas.width + 2, canvas.height + 2)
  const alpha = new Uint8Array(data.length / 4)
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3]!
  const path = new THREE.ShapePath()
  for (const ring of trace(alpha, stride, 0.32)) {
    path.subPaths.push(new THREE.Path(ring.map(([x, y]) => new THREE.Vector2(x, y))))
  }
  if (!path.subPaths.length) return undefined
  // Keep only the positions. The extrusion also holds all the paths and the kit makes its own UVs.
  const solid = new THREE.ExtrudeGeometry(path.toShapes(), { depth: 1, bevelEnabled: false })
  const geometry = new THREE.BufferGeometry().setAttribute('position', solid.getAttribute('position'))
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  geometry.translate(-(min.x + max.x) / 2, -min.y, -0.5)
  return toCreasedNormals(geometry, Math.PI / 6)
}
