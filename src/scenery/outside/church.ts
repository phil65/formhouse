/** A parish church. The porch is the foot of the bell tower, facing the churchyard. */
import type { Part } from '../../house/schema.js'
import type { Grown, Outside } from '../schema.js'
import { heightAt } from '../ground.js'

const stone = 'stone:#c8b698'
const ashlar = 'stone:#e5d6b8'
const slate = 'rooftiles:#414952'
const glass = '#304455'
const oak = 'wood:#643f29'

function church(): Part[] {
  const parts: Part[] = []
  const box = (x: number, y: number, z: number, w: number, d: number, h: number, surface: string, top?: number) =>
    parts.push({ shape: 'box', size: [w, d, h], at: [x, y, z], surface, ...(top !== undefined && { top }) })
  box(0, 1.5, -0.4, 10.6, 15, 1.3, stone)
  box(0, 1.5, 0.9, 10, 14.6, 8.5, ashlar)
  box(0, 1.5, 9.3, 10.5, 15, 0.35, stone)
  for (const sign of [-1, 1]) {
    parts.push({
      shape: 'outline',
      outline: [
        [-5, 0],
        [5, 0],
        [0, 6],
      ],
      thick: 0.35,
      at: [0, 1.5 + sign * 7.1, 9.6],
      surface: ashlar,
    })
    parts.push({
      shape: 'box',
      size: [8.55, 15.7, 0.32],
      at: [sign * 2.7, 1.5, 12.35],
      rotate: [0, sign * 50.2, 0],
      surface: 'rooftiles:#903f30',
    })
    for (let i = 0; i < 5; i++) {
      const y = -5.4 + 3.45 * i
      box(sign * 5.25, y, 0, 1.1, 0.72, 7.3, stone, 0.62)
      if (!i) continue
      for (const by of [-0.38, 0.38]) {
        box(sign * 5, y - 1.72 + by, 2.4, 0.1, 0.63, 4.4, glass)
        box(sign * 5, y - 1.72 + by, 6.8, 0.12, 0.63, 0.9, glass, 0.02)
      }
      box(sign * 5, y - 1.72, 2.2, 0.45, 1.9, 0.2, stone)
    }
  }
  box(0, -6.8, -0.4, 5.6, 5.6, 19.5, stone)
  for (const z of [1, 10, 14, 18.9]) box(0, -6.8, z, 6, 6, 0.32, ashlar)
  for (const by of [-0.9, 0, 0.9]) {
    box(by, -9.6, 15, 0.56, 0.1, 3, glass)
    for (const sign of [-1, 1]) box(sign * 2.8, -6.8 + by, 15, 0.1, 0.56, 3, glass)
  }
  box(0, -9.62, 0, 2.6, 0.35, 4, ashlar)
  box(0, -9.62, 4, 2.6, 0.35, 1.8, ashlar, 0.02)
  box(0, -9.8, 0, 2, 0.15, 3.8, oak)
  box(0, -9.8, 3.8, 2, 0.15, 1.4, oak, 0.02)
  box(0, -6.8, 19.2, 6.5, 6.5, 3.4, slate, 0.55)
  parts.push({ shape: 'cone', size: [4.8, 4.8, 10], at: [0, -6.8, 22], surface: slate })
  box(0, -6.8, 31, 0.14, 0.14, 3, '#ba9039')
  box(0, -6.8, 33, 1.4, 0.14, 0.14, '#ba9039')
  return parts
}

export function landmarks(grown: Grown, outside: Outside) {
  for (const { at, rotation, half, id, is } of grown.layout?.sites ?? []) {
    if (is !== 'church' || half[0] < 6 || half[1] < 10) continue
    outside.pieces.church = { name: 'Church', parts: church() }
    outside.things.push({ id, piece: 'church', at, rotation, half, height: heightAt(grown, at) })
  }
}
