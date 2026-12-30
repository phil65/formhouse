/** Round shapes with only as many corners as it takes: `rough` says how far, in metres, a shape may be from the exact one. */
import * as THREE from 'three'

/** Sides of a circle, `most` where it has to be exact. */
export function sidesOf(radius: number, most: number, rough: number): number {
  if (!rough) return most
  if (rough >= radius) return Math.min(4, most)
  return Math.min(most, Math.max(4, Math.ceil(Math.PI / Math.acos(1 - rough / radius))))
}

const ON = new THREE.Line3()
const NEAR = new THREE.Vector3()

/** Which rows of points a skin needs: the others lie on the straight lines from one of these to the next. Always the first and the last. */
export function neededOf(rows: readonly (readonly THREE.Vector3[])[], rough: number, longest = Infinity): number[] {
  const needed = [0]
  let from = 0
  for (let to = 2; to < rows.length; to++) {
    const isStraight =
      to - from <= longest &&
      rows
        .slice(from + 1, to)
        .every((row) =>
          row.every(
            (p, k) => ON.set(rows[from]![k]!, rows[to]![k]!).closestPointToPoint(p, true, NEAR).distanceTo(p) <= rough,
          ),
        )
    if (!isStraight) needed.push((from = to - 1))
  }
  if (rows.length > 1) needed.push(rows.length - 1)
  return needed
}

/** The rings of a skin with what it needs of them, `isRound` with fewer points in each as well. `closed`: the last one goes on to the first. */
export function thinned(
  rings: THREE.Vector3[][],
  rough: number,
  { isRound, closed = false }: { isRound: boolean; closed?: boolean },
): THREE.Vector3[][] {
  if (!rough) return rings
  const few = closed ? around(rings, rough) : neededOf(rings, rough).map((i) => rings[i]!)
  if (!isRound) return few
  const sides = around(few[0]!.map((_, k) => few.map((ring) => ring[k]!)), rough) // prettier-ignore
  return few.map((_, i) => sides.map((side) => side[i]!))
}

/** What rows that go around need of themselves: at least four. */
export function around(rows: THREE.Vector3[][], rough: number): THREE.Vector3[][] {
  const needed = neededOf([...rows, rows[0]!], rough, Math.max(1, Math.floor(rows.length / 4)))
  return needed.slice(0, -1).map((i) => rows[i]!)
}
