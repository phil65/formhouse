/** The way of a thing on the floor, coloured by how much room there is, with a dot at every station. */
import * as THREE from 'three'
import { type Finding, legsOf, type Motion, type Pose } from '../house/motion.js'
import type { P2 } from '../house/schema.js'

export const TRAIL = { free: '#3f8f6b', tight: '#e0a020', stuck: '#d23c2c' }
const WIDTH = 0.045

/** How it is at a time: the worst of what is found then. */
export function stateAt(findings: Finding[], time: number): keyof typeof TRAIL {
  const now = findings.filter((one) => time >= one.from - 1e-6 && time <= one.to + 1e-6)
  if (now.some((one) => !one.tight)) return 'stuck'
  return now.length ? 'tight' : 'free'
}

export class Trail extends THREE.Group {
  #material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthTest: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  })

  show(motion: Motion | null, findings: Finding[]): void {
    for (const child of [...this.children]) {
      ;(child as THREE.Mesh).geometry.dispose()
      child.removeFromParent()
    }
    if (!motion) return
    // A part for each floor: from upstairs one sees what is upstairs.
    const parts = new Map<string, { points: number[]; colors: number[]; faces: number[] }>()
    const color = new THREE.Color()
    const on = (floor: string) => {
      const known = parts.get(floor) ?? { points: [], colors: [], faces: [] }
      parts.set(floor, known)
      const { points, colors } = known
      const corner = ([x, y]: P2, z: number) => {
        points.push(x, z + 0.03, -y)
        colors.push(color.r, color.g, color.b)
      }
      return { ...known, corner, first: points.length / 3 }
    }
    for (const [index, track] of motion.tracks.entries()) {
      const mine = findings.filter((one) => one.track === index)
      const dot = (time: number, { at, z, floor }: Pose) => {
        color.set(TRAIL[stateAt(mine, time)])
        const { corner, first, faces } = on(floor)
        corner(at, z)
        for (let i = 0; i < 16; i++) {
          const angle = (i / 16) * 2 * Math.PI
          corner([at[0] + Math.cos(angle) * WIDTH * 2, at[1] + Math.sin(angle) * WIDTH * 2], z)
          faces.push(first, first + 1 + i, first + 1 + ((i + 1) % 16))
        }
      }
      dot(track.from, track.stations[0]!)
      for (const knots of legsOf(track)) {
        for (const [k, { time: until, pose: b }] of knots.entries()) {
          if (!k) continue
          const { time: since, pose: a } = knots[k - 1]!
          const [dx, dy] = [b.at[0] - a.at[0], b.at[1] - a.at[1]]
          const length = Math.hypot(dx, dy)
          if (length < 0.002) continue
          const [ox, oy] = [(-dy / length) * WIDTH, (dx / length) * WIDTH]
          const steps = Math.ceil(length / 0.05)
          const { corner, first, faces } = on(b.floor)
          for (let i = 0; i <= steps; i++) {
            const share = i / steps
            color.set(TRAIL[stateAt(mine, since + (until - since) * share)])
            const [x, y, z] = [a.at[0] + dx * share, a.at[1] + dy * share, a.z + (b.z - a.z) * share]
            corner([x + ox, y + oy], z)
            corner([x - ox, y - oy], z)
            const at = first + i * 2
            if (i < steps) faces.push(at, at + 1, at + 2, at + 1, at + 3, at + 2)
          }
        }
        const last = knots.at(-1)!
        dot(last.time, last.pose)
      }
    }
    for (const [floor, { points, colors, faces }] of parts) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      geometry.setIndex(faces)
      const mesh = new THREE.Mesh(geometry, this.#material)
      mesh.renderOrder = 8
      mesh.name = floor
      this.add(mesh)
    }
  }

  dispose(): void {
    this.show(null, [])
    this.#material.dispose()
  }

  /** Only what is on this floor. */
  on(floor: string | undefined): void {
    for (const child of this.children) child.visible = child.name === floor
  }
}

type Boxes = { min: number[]; max: number[] }[]

/** Where a box of a thing's shape ends, as lines in the frame of its group. */
export function outline(boxes: Boxes): THREE.LineSegments {
  const material = new THREE.LineBasicMaterial({ depthTest: false, transparent: true, toneMapped: false })
  const lines = new THREE.LineSegments(edgesOf(boxes), material)
  lines.renderOrder = 9
  return lines
}

export function edgesOf(boxes: Boxes): THREE.BufferGeometry {
  const points: number[] = []
  for (const { min, max } of boxes) {
    const at = (i: number) => {
      const [x, y, z] = [0, 1, 2].map((axis) => (i & (1 << axis) ? max[axis]! : min[axis]!)) as [number, number, number]
      return [x, z, -y]
    }
    for (let i = 0; i < 8; i++) for (const bit of [1, 2, 4]) if (!(i & bit)) points.push(...at(i), ...at(i | bit))
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
}
