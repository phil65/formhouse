/** What moves in something that was built: the leaves of doors, and the doors, drawers and lids of furniture. */
import * as THREE from 'three'
import type { House, Joint } from '../house/schema.js'
import { opensTo } from '../house/swing.js'
import type { V3 } from './geometry.js'
import { toThree } from './geometry.js'

/** How a leaf moves, in three's directions and as plain data: it stays with a copy of the object. */
export type Moves =
  /** `by`: radians when it is wide open, counterclockwise about `axis`; without one from above. */
  | { kind: 'turns'; by: number; axis?: V3 }
  /** From where it hangs: `into` the room, off the pane beside it, and `along` behind that. */
  | { kind: 'slides'; along: V3; into: V3 }
  /** About its upper edge, where it hangs, `into` (one metre) the room; `high`: how tall it is; `until`: from this share on it is above the cut. */
  | { kind: 'lifts'; into: V3; high: number; until: number }

/** The part of a door that moves, whatever kind of door it is, or a door, a drawer or a lid of a piece of furniture. */
export interface DoorLeaf {
  /** Of furniture: which one, "left door". */
  name?: string
  /** What is moved, by itself: whatever it is in may be put elsewhere. */
  object: THREE.Object3D
  /** On a hinge, behind the pane beside it or out as a drawer, or up under the ceiling as a garage door. */
  kind: 'turns' | 'slides' | 'lifts'
  /** Opens the door so far: 0 is shut, 1 wide open, whatever the house says. */
  open(share: number): void
}

/** All the leaves in something that was built, of a wardrobe each of its doors. */
export function leavesIn(root: THREE.Object3D): DoorLeaf[] {
  const found: DoorLeaf[] = []
  root.traverse((object) => {
    const { leaf: moves, joint: name } = object.userData as { leaf?: Moves; joint?: string }
    if (!moves) return
    found.push({
      ...(name !== undefined && { name }),
      object,
      kind: moves.kind,
      open: (share) => moveLeaf(object, moves, share),
    })
  })
  return found
}

/** A leaf in a house. */
export interface HouseLeaf extends DoorLeaf {
  /** How far it opens in this house before it meets something, from 0 to 1: a wardrobe may stand behind a door. */
  reach(house: House): number
}

/**
 * The leaf of the door with this id in what `buildStructure` has built, to open it: `leafOf(structure, id)?.open(0.8)`,
 * or as far as it goes: `leaf.open(leaf.reach(house))`. Undefined for what has none: windows and passages. In what
 * `buildObject` has built it is the door, drawer or lid with this name, or the first one.
 */
export function leafOf(built: THREE.Object3D, id: string, name?: string): HouseLeaf | undefined {
  let thing: THREE.Object3D | undefined
  built.traverse((node) => {
    if (node.userData.id === id && ['opening', 'object'].includes(node.userData.kind as string)) thing ??= node
  })
  const leaf = thing && leavesIn(thing).find((one) => name === undefined || one.name === name)
  return leaf && { ...leaf, reach: (house) => opensTo(house, id, leaf.name)?.share ?? 1 }
}

const UP = new THREE.Vector3(0, 1, 0)
/** A pane is clear of the one beside it after this part of its way. */
const CLEAR = 0.05

export function moveLeaf(leaf: THREE.Object3D, moves: Moves, wanted: number): void {
  const share = THREE.MathUtils.clamp(wanted, 0, 1)
  if (moves.kind === 'turns') {
    if (moves.axis) leaf.quaternion.setFromAxisAngle(new THREE.Vector3(...moves.axis), moves.by * share)
    else leaf.rotation.y = moves.by * share
    return
  }
  leaf.position.set(0, 0, 0)
  const into = new THREE.Vector3(...moves.into)
  if (moves.kind === 'slides') {
    leaf.position.addScaledVector(new THREE.Vector3(...moves.along), share)
    leaf.position.addScaledVector(into, Math.min(1, share / CLEAR))
    return
  }
  // The lower edge goes straight up, so far as it is open, and the upper one in under the ceiling: it never leaves the house.
  const angle = Math.acos(1 - share)
  leaf.position.addScaledVector(into, moves.high * Math.sin(angle))
  leaf.quaternion.setFromAxisAngle(UP.clone().cross(into), angle)
  leaf.visible = share < moves.until
}

const AXES = { x: toThree([1, 0, 0]), y: toThree([0, 1, 0]), z: undefined }

/** A group for what hangs on a joint, at its hinge, with what is needed to move it. The shapes in it are moved by `-at`. */
export function hungOn({ name, at = [0, 0, 0], axis = 'z', turn = 0, by }: Joint): {
  group: THREE.Group
  moves: Moves
} {
  const group = new THREE.Group()
  const line = AXES[axis]
  const moves: Moves = by
    ? { kind: 'slides', along: toThree(by), into: [0, 0, 0] }
    : { kind: 'turns', by: THREE.MathUtils.degToRad(turn), ...(line && { axis: line }) }
  if (!by) group.position.set(...toThree(at))
  group.name = name
  // No id: whoever picks it means the whole thing.
  group.userData = { leaf: moves, joint: name }
  return { group, moves }
}
