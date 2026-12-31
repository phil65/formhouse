/** Critique-Guided Local Repair: generic `repairLoop` plus concrete room and scenery adapters. */
export {
  assetOf,
  DEFAULT_DIAGNOSE_SAMPLES,
  type DiagnoseOptions,
  type Diagnosis,
  diagnoseWithDecide,
} from './diagnose.js'
export {
  type CheckResult,
  DEFAULT_MIN_DROP,
  type MutationCandidate,
  type RepairAttempt,
  repairLoop,
  type RepairLoopOptions,
  type RepairResult,
  type RepairStep,
} from './loop.js'
export { describeRoomGeometry, repairRoom, type RepairRoomOptions, ROOM_DEFECTS, type RoomDefect } from './room.js'
export { repairScenery, type RepairSceneryOptions, SCENERY_DEFECTS, type SceneryDefect } from './scenery.js'
