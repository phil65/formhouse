/** What an agent needs to work on a house: its tools, the programs that run in them, and the prompts that explain both. */
export {
  createTools,
  NO_VIEW,
  type ToolOptions,
  type ViewControl,
  type ViewTarget,
  type Weight,
  type Weights,
} from './tools.js'
export { type Content, runProgram, type Tool } from './program.js'
export { differences, newsFor, runTool, viewOfChanges } from './script.js'
export {
  cabinetGuide,
  patternGuide,
  patternPrompt,
  type PromptOptions,
  systemPrompt,
  workshopPrompt,
} from './prompt.js'
export { type Guides, guides, type Skill, skills } from './guides.js'
export { ENGLISH_EXAMPLES, type Examples } from './examples.js'
export { describeHouse, powerText } from './text.js'
export { filmGuide, filmReport, type FilmTry, readFilm, remarkText, tryFilm } from './films.js'
export {
  dropFilm,
  findKept,
  keepFilm,
  type KeptTry,
  MOST_KEPT,
  newlyInTheWay,
  renameFilm,
  tryKept,
  type Written,
  writtenOf,
} from './kept.js'
export { movesGuide, readStations, report, type Try, tryOut, withTrack } from './moves.js'

export { type CabinetOptions, cabinetTools, type PieceShot } from './cabinet.js'
export { type PatternBookOptions, patternTools } from './pattern-book.js'

// The workshop: one piece or one pattern
export { type BenchView, type DesignOptions, designTool } from './design.js'
export { colorLines, type DrawingOptions, drawTool, type SwatchView } from './drawing.js'
export { adjusted, type Angle, ANGLES, rebuild } from './carpentry.js'
export { JOINTS_GUIDE } from './joints.js'
export { CUTS_GUIDE, PARTS_GUIDE, SHAPES_GUIDE } from './parts.js'
export { UNDERLAY_GUIDE } from './underlays.js'
