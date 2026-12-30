/** Lettering as a picture with a transparent ground: every language and font without a font file. */
import * as THREE from 'three'
import type { Part } from '../house/schema.js'

const FONTS: Record<NonNullable<Part['font']>, string> = {
  plain: '600 160px "Segoe UI", "Noto Sans", system-ui, sans-serif',
  serif: '600 160px Georgia, "Noto Serif", "Times New Roman", serif',
  hand: '400 170px "Segoe Script", "Lucida Handwriting", "Comic Sans MS", cursive',
}

export interface Lettering {
  material: THREE.Material
  ratio: number
}

/** Paints a line of text onto a canvas texture and material owned by the caller; undefined without a page. */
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
  const { width } = context.measureText(text)
  canvas.width = Math.min(2048, Math.ceil(width) + 24)
  canvas.height = 220
  context.font = FONTS[font]
  context.fillStyle = color
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 8)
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
  return { material, map, ratio: canvas.width / canvas.height }
}
