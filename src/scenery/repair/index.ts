/** Critique-Guided Local Repair (Pattern 4): generic `repairLoop` plus concrete room and scenery adapters. */
export { assetOf, type DiagnoseOptions, type Diagnosis, diagnoseWithDecide } from './diagnose.js'
export {
  type CheckResult,
  type MutationCandidate,
  type RepairAttempt,
  repairLoop,
  type RepairLoopOptions,
  type RepairResult,
  type RepairStep,
} from './loop.js'
export { repairRoom, type RepairRoomOptions, ROOM_DEFECTS, type RoomDefect } from './room.js'
export { repairScenery, type RepairSceneryOptions, SCENERY_DEFECTS, type SceneryDefect } from './scenery.js'
