import type * as THREE from 'three'
import type { Surface } from '../house/schema.js'

/** What the builders need from the material library; `MaterialLibrary` implements it. */
export interface Materials {
  /** The material of a surface; cached, UVs are metres. */
  get(surface: Surface): THREE.Material
  /** Window glass; `lit` = warm light behind it (evening, night). */
  glass(lit: boolean): THREE.Material
  /** A shining material (bulbs, candles). */
  glow(color: string, intensity?: number): THREE.Material
}
