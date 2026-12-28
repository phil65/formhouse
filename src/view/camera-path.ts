/**
 * The way of a film's camera through the house: a line coloured by what was found there, a dot at every key, and the
 * camera itself where it is at a second, with the picture it takes.
 */
import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { inTheWay, type Remark } from '../house/film-check.js'
import { type Eye, keyTimes, type Rehearsal } from '../house/film.js'
import type { P3 } from '../house/schema.js'
import { TRAIL } from './trail.js'

/** Pixels: the way is seen from across the garden as well as from beside it. */
const WIDTH = 4
const DOT = 11
/** Seconds between two points of the line. */
const TICK = 0.1
/** How far in front of the camera its picture is drawn, in metres. */
const REACH = 1.4
const ASPECT = 16 / 9
/** Not about the way: a change nobody sees, the light of the whole film. */
const ELSEWHERE: Remark['kind'][] = ['unseen', 'light']

/** How the way is at a second of a shot: the worst of what is found then. */
export function wayAt(remarks: Remark[], shot: number, time: number): keyof typeof TRAIL {
  const now = remarks.filter(
    (one) => one.shot === shot && !ELSEWHERE.includes(one.kind) && time >= one.from - TICK && time <= one.to + TICK,
  )
  if (now.some(inTheWay)) return 'stuck'
  return now.length ? 'tight' : 'free'
}

/** East, north and height as three.js has them. */
const spot = ([x, y, z]: P3) => new THREE.Vector3(x, z, -y)

/** Where the camera looks, what is right of it and what is up, in the scene. */
function axes({ yaw, pitch }: Eye): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)]
  return [spot([sy * cp, cy * cp, sp]), spot([cy, -sy, 0]), spot([-sy * sp, -cy * sp, cp])]
}

export class CameraPath extends THREE.Group {
  #line = new LineMaterial({ vertexColors: true, linewidth: WIDTH, depthTest: false, transparent: true, opacity: 0.9 })
  #dots = new THREE.PointsMaterial({
    vertexColors: true,
    size: DOT,
    sizeAttenuation: false,
    depthTest: false,
    transparent: true,
    toneMapped: false,
  })
  #frame = new LineMaterial({ color: '#ffffff', linewidth: 2.5, depthTest: false, transparent: true })
  #here = new THREE.PointsMaterial({
    color: '#ffffff',
    size: DOT + 4,
    sizeAttenuation: false,
    depthTest: false,
    transparent: true,
    toneMapped: false,
  })
  #way = new THREE.Group()
  #camera = new THREE.Group()
  #rehearsal: Rehearsal | null = null

  constructor() {
    super()
    this.name = 'camera-path'
    this.#line.toneMapped = false
    this.#frame.toneMapped = false
    this.#camera.visible = false
    this.add(this.#way, this.#camera)
  }

  /** The film whose way is shown; null: none. */
  get shown(): Rehearsal | null {
    return this.#rehearsal
  }

  #empty(group: THREE.Group): void {
    for (const child of [...group.children]) {
      ;(child as THREE.Mesh).geometry.dispose()
      child.removeFromParent()
    }
  }

  /** Shows the way of this film's camera (null: nothing), with what was found on it. */
  show(rehearsal: Rehearsal | null, remarks: Remark[] = []): void {
    this.#empty(this.#way)
    this.#empty(this.#camera)
    this.#rehearsal = rehearsal
    this.#camera.visible = false
    if (!rehearsal) return
    const color = new THREE.Color()
    const tint = (shot: number, time: number) => color.set(TRAIL[wayAt(remarks, shot, time)]).toArray()
    for (const [index, shot] of rehearsal.shots.entries()) {
      const count = Math.max(1, Math.ceil(shot.seconds / TICK))
      const points: number[] = []
      const colors: number[] = []
      for (let i = 0; i <= count; i++) {
        const time = shot.from + (shot.seconds * i) / count
        points.push(...spot(rehearsal.eyeAt(index, time).at).toArray())
        colors.push(...tint(index, time))
      }
      const line = new Line2(new LineGeometry().setPositions(points).setColors(colors), this.#line)
      line.renderOrder = 8
      line.frustumCulled = false
      this.#way.add(line)
    }
    const keys = keyTimes(rehearsal)
    const dots = new THREE.BufferGeometry()
    dots.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        keys.flatMap(({ shot, time }) => spot(rehearsal.eyeAt(shot, time).at).toArray()),
        3,
      ),
    )
    dots.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(
        keys.flatMap(({ shot, time }) => {
          tint(shot, time)
          return color.offsetHSL(0, 0, -0.14).toArray()
        }),
        3,
      ),
    )
    const points = new THREE.Points(dots, this.#dots)
    points.renderOrder = 9
    points.frustumCulled = false
    this.#way.add(points)
  }

  /** Puts the camera where it is at this second of the film, with the picture it takes; undefined takes it away. */
  at(time: number | undefined): void {
    const rehearsal = this.#rehearsal
    this.#empty(this.#camera)
    this.#camera.visible = Boolean(rehearsal) && time !== undefined
    if (!rehearsal || time === undefined) return
    const eye = rehearsal.eyeAt(rehearsal.viewAt(time).shot, time)
    const [ahead, right, above] = axes(eye)
    const from = spot(eye.at)
    const tall = Math.tan((eye.fov * Math.PI) / 360) * REACH
    const middle = from.clone().addScaledVector(ahead, REACH)
    const corners = [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ].map(([x, y]) =>
      middle
        .clone()
        .addScaledVector(right, x! * tall * ASPECT)
        .addScaledVector(above, y! * tall),
    )
    const top = middle.clone().addScaledVector(above, tall * 1.4)
    const lines = [
      ...corners.flatMap((one, i) => [from, one, one, corners[(i + 1) % 4]!]),
      // A little roof says which side is up.
      corners[0]!,
      top,
      top,
      corners[3]!,
    ]
    const frame = new LineSegments2(
      new LineSegmentsGeometry().setPositions(lines.flatMap((one) => one.toArray())),
      this.#frame,
    )
    const here = new THREE.Points(new THREE.BufferGeometry().setFromPoints([from]), this.#here)
    for (const one of [frame, here]) {
      one.renderOrder = 10
      one.frustumCulled = false
      this.#camera.add(one)
    }
  }

  dispose(): void {
    this.show(null)
    for (const one of [this.#line, this.#dots, this.#frame, this.#here]) one.dispose()
  }
}
