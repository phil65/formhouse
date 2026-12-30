/** Lettering as a picture with a transparent ground: every language and font without a font file. */
import * as THREE from 'three'
import type { Part } from '../house/schema.js'
import { share, shared } from './shared.js'

const FONTS: Record<NonNullable<Part['font']>, string> = {
  plain: '600 160px "Segoe UI", "Noto Sans", system-ui, sans-serif',
  serif: '600 160px Georgia, "Noto Serif", "Times New Roman", serif',
  hand: '400 170px "Segoe Script", "Lucida Handwriting", "Comic Sans MS", cursive',
}
const made = new Map<string, { material: THREE.Material; ratio: number }>()

/** The material and width / height of a line of text; undefined where there is no page to draw on. */
export function lettering(text: string, color: string, font: NonNullable<Part['font']> = 'plain', glow = false) {
  if (typeof document === 'undefined') return undefined
  const key = JSON.stringify([text, color, font, glow])
  const known = made.get(key)
  if (known) return known
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return undefined
  context.font = FONTS[font]
  const { width } = context.measureText(text)
  canvas.width = Math.min(2048, Math.ceil(width) + 24)
  canvas.height = 220
  context.font = FONTS[font]
  context.fillStyle = color
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 8)
  const map = share(new THREE.CanvasTexture(canvas))
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const material = share(
    new THREE.MeshStandardMaterial({
      map,
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.6,
      // On the face of something: just in front of it.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      ...(glow && { emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.9 }),
    }),
  )
  const result = { material, ratio: canvas.width / canvas.height }
  // Someone who tries many texts shouldn't fill the graphics card. In a town with many signs the oldest may still hang: it is only
  // forgotten here, and once nothing shows it its picture goes with the next garbage collection.
  if (made.size > 60) {
    const [oldest, { material: old }] = made.entries().next().value!
    shared.delete(old)
    shared.delete((old as THREE.MeshStandardMaterial).map!)
    made.delete(oldest)
  }
  made.set(key, result)
  return result
}
