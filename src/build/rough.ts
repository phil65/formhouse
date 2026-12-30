/**
 * Round shapes with only as many corners as it takes. `rough` is how far, in metres, any point of a shape may be from the exact one, as large
 * as it is in the end. Where corners are left out in two directions, each takes half of that. What is odd is built exactly.
 */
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
function neededOf(rows: readonly (readonly THREE.Vector3[])[], rough: number, longest = Infinity): number[] {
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

/**
 * The rings of a skin with what it needs of them, `isRound` with fewer points in each as well. `closed`: the last one goes on to the first.
 * `rim`: how many there are up to the rim, after which it goes on inside.
 */
export function thinned(
  rings: THREE.Vector3[][],
  rough: number,
  { isRound, closed = false, rim = rings.length }: { isRound: boolean; closed?: boolean; rim?: number },
): THREE.Vector3[][] {
  if (!rough) return rings
  const each = isRound ? rough / 2 : rough
  const sides = [rings.slice(0, rim), rings.slice(rim)].filter(({ length }) => length)
  const few = closed ? around(rings, each) : sides.flatMap((side) => neededOf(side, each).map((i) => side[i]!))
  if (!isRound) return few
  const columns = few[0]!.map((_, k) => few.map((ring) => ring[k]!))
  const needed = around(columns, few.length === rings.length ? rough : each)
  return few.map((_, i) => needed.map((column) => column[i]!))
}

/** What rows that go around need of themselves: at least four. */
function around(rows: THREE.Vector3[][], rough: number): THREE.Vector3[][] {
  const needed = neededOf([...rows, rows[0]!], rough, Math.max(1, Math.floor(rows.length / 4)))
  return needed.slice(0, -1).map((i) => rows[i]!)
}
