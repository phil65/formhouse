import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MaterialLibrary } from '../src/build/index.js'
import { joined, type Placed, thingOf } from '../src/build/scenery/merge.js'
import { atOnce } from '../src/steps.js'

const lib = new MaterialLibrary()

/** Shapes of one thing at these places, in degrees and metres to the east. */
function place(meshes: () => THREE.Mesh[], places: [turn: number, east: number][]): THREE.BatchedMesh[] {
  const things = places.map(([turn, east]): Placed => {
    const at = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(turn)).setPosition(east, 0, 0)
    return { thing: atOnce(thingOf(new THREE.Group().add(...meshes()), lib)), at }
  })
  return atOnce(joined(things)) as THREE.BatchedMesh[]
}

test('light falls on each side from outside, however a thing and its parts are turned', () => {
  for (const turn of [21, 45, 60, 90, 133]) {
    const box = () => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), lib.get('#aa5533'))
      mesh.rotation.y = THREE.MathUtils.degToRad(turn)
      return [mesh]
    }
    const { position, normal } = place(box, [[-turn, 0]])[0]!.geometry.attributes
    for (let i = 0; i < position!.count; i++) {
      const out = new THREE.Vector3().fromBufferAttribute(position!, i)
      expect(out.dot(new THREE.Vector3().fromBufferAttribute(normal!, i))).toBeGreaterThan(0.4)
    }
  }
})

test('panes one sees through are drawn in one order, wherever the camera is', () => {
  const pane = () => [new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lib.windows(true))]
  const [glass] = place(pane, [[0, 10], [0, 50], [0, 90]]) as [THREE.BatchedMesh & { _multiDrawStarts: Int32Array; _multiDrawCount: number }] // prettier-ignore
  const orderFrom = (east: number) => {
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 1000)
    camera.position.set(east, 0, 0)
    camera.lookAt(50, 0, 0)
    camera.updateMatrixWorld(true)
    glass.onBeforeRender({} as THREE.WebGLRenderer, new THREE.Scene(), camera, glass.geometry, glass.material as THREE.Material, null as never) // prettier-ignore
    return [...glass._multiDrawStarts.slice(0, glass._multiDrawCount)]
  }
  expect(orderFrom(0)).toHaveLength(3)
  expect(orderFrom(100)).toEqual(orderFrom(0))
})

test('a surface with a picture and colors keeps both, and colors may be brighter than white', () => {
  const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), vertexColors: true })
  const geometry = new THREE.PlaneGeometry()
  const bright = [1.19, 0.5, 0.0123]
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([1, 2, 3, 4].flatMap(() => bright), 3)) // prettier-ignore
  const { uv, color } = place(() => [new THREE.Mesh(geometry, material)], [[0, 0]])[0]!.geometry.attributes
  expect(Math.max(...uv!.array)).toBe(1)
  for (const [i, value] of bright.entries()) expect(color!.getComponent(0, i)).toBeCloseTo(value, 5)
})
