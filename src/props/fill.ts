/**
 * Pieces in files of their own: runs the programs a house names and puts their parts into it. The files are read by the
 * host. What runs them is only loaded when there is one to run.
 */
import type { RunOptions, Signal } from 'madmanscript'
import { chance, type OptionValues, schemaOf, valuesOf } from 'madmanscript/options'
import { partBoxes, partsSize } from '../house/catalog.js'
import { changed, changedParts, gone, withoutGone } from '../house/changes.js'
import {
  type FileContent,
  type Files,
  filesOf,
  isNone,
  lookFaults,
  patternFileProblem,
  textIn,
  wrongInLook,
} from '../house/files.js'
import {
  allPieceNames,
  BY_ITSELF,
  changesFault,
  fileOf,
  type LookField,
  lookIn,
  looksOf,
  MOST_LAID,
  overlaid,
  type PieceChoice,
  readLook,
  type Rolled,
  rolled,
  rollPiece,
  withKind,
} from '../house/look.js'
import { sharing } from '../house/mass.js'
import { isModel, type ModelFacts, readModel } from '../house/model.js'
import { type Fault, problemsIn } from '../house/problem.js'
import {
  errorsIn,
  filled,
  type FilledHouse,
  type FindProp,
  type NamedProp,
  namesProps,
  partMaterials,
  type Prop,
  propFaults,
  type PropFault,
  type Props,
  refuseFilled,
  roomFaults,
  type WrittenHouse,
} from '../house/props.js'
import {
  type FindRoom,
  type Furnished,
  isFurnished,
  roomKey,
  thingsOf,
  toldOf,
  twice,
  withRooms,
} from '../house/rooms.js'
import type {
  Change,
  Changes,
  Control,
  Floor,
  House,
  HouseObject,
  Look,
  Opening,
  P2,
  P3,
  Part,
  PatternMaterial,
  Room,
} from '../house/schema.js'
import { refuseBroken, validateObject } from '../house/validate.js'
import { bench, designProblems, named } from '../house/workshop.js'
import type { Meta } from '../meta.js'
import { isStandard } from '../pieces/index.js'
import { AXES, type Options, type OptionSchema, type OptionsSchema } from '../sandbox/options.js'
import { colorSettings, optionSchema, WOODS } from './colors.js'
import { controlsOf } from './controls.js'
import { modelProp } from './model.js'
import { onto } from './onto.js'
import type { PatternCheck, PatternProgram } from './pattern.js'
import { standardPattern, standardPiece, standardRoom, standardSuite } from './standard.js'
import type { RoomProgram } from './room.js'
import type { SuiteProgram } from './suite.js'
import type { PlacedSuite, SuiteInfo, SuiteRequest } from './furnish.js'
import type { About, Placed, PropProgram } from './program.js'
import type { Place, Places } from '../house/place.js'

/** Milliseconds for all props of a house, however many there are; one run may take 3000. */
export const ALL = 15_000
/** More than any piece of furniture has, with all that is on it. */
const MOST_PARTS = 2000
/** Things on a piece, and on those. */
const MOST_PUTS = 100
/** A tray on a table, a cup on the tray, a spoon on the cup. */
const DEEPEST = 3
/** Metres, where nobody knows the floor. */
export const USUAL_HIGH = 2.5

/** Reads the file of a prop by the name the house has for it. */
export type ReadProp = (name: string) => FileContent | Promise<FileContent>

export interface PropsOptions {
  /** Milliseconds for all of them; default 15000. Those there is no time for have an error that says so. */
  timeout?: number
  /** An `AbortSignal`: rejects when it says so. */
  signal?: Signal
  /** What came out the last time: only files, options and seeds that are new are run. */
  before?: Pick<Props, 'of'>
  /**
   * Reads the files that props put on themselves, and those a look has for a kind: nobody knows them before. Without it
   * `puts` says which ones there are; those that are not in `files` are an error until they are.
   */
  read?: ReadProp
}

/** What a thing hears of where it stands. */
export interface Around {
  materials?: string[]
  high: number
  /** From the outside in, with its own. */
  looks: LookField[]
  /** What one of a list in a look is taken by: the same for a whole house. */
  roll: string
  /** Before its id, where that alone is its seed: ids are the same in many houses. */
  seed?: string
}
export type Surroundings = (thing: NamedProp) => Around
/** Of a house by itself. It has no seed: a list in its look always gives the same one. */
export const aroundIn = (house: Pick<House, 'floors' | 'look'> & Partial<Pick<House, 'materials'>>): Surroundings => {
  const materials = Object.keys(house.materials ?? {})
  return (thing) => ({
    materials,
    high: house.floors.find(({ id }) => id === thing.floor)?.height ?? USUAL_HIGH,
    looks: looksOf(house, thing),
    roll: BY_ITSELF,
  })
}

type Values = NonNullable<HouseObject['options']>
interface Asked extends Pick<Around, 'high' | 'looks' | 'roll'> {
  from: string
  materials: string[]
  options: Values
  /** Meant for another file: only those that fit this one count. */
  wishes: Values
  seed: number | string
  changes: Changes
}
interface Entry {
  prop: Prop
  /** Of the files it came out of, by their names; or why there is none. */
  texts: Map<string, string>
  /** Things on it, and on those. */
  count: number
  /** How many stand on each other on it. */
  deep: number
  /** Another seed gives another piece. */
  rolled?: true
  /** There was no time for all of it: the next time there may be. */
  late?: true
  /** It is so only on what it stands on: nothing may stand on itself. */
  only?: boolean
  /** Unrolled look values heard by `means: 'piece'` options here or on nested puts (for freezing). */
  pieceLook?: Record<string, PieceChoice>
}
type Made = Map<string, Entry>
const known = new WeakMap<FindProp, Made>()
/** By their texts. */
type Programs = Map<string, PropProgram | PropFault[]>
/** Reading one takes longer than running it, and a house names the same few again and again. The last ones are kept. */
const readOnes = new Map<string, PropProgram>()
const MOST_READ = 64
function keepRead(text: string, program: PropProgram): void {
  readOnes.delete(text)
  readOnes.set(text, program)
  if (readOnes.size > MOST_READ) readOnes.delete(readOnes.keys().next().value!)
}

/** The same for the same file and options, in whatever order those are. */
const keyOf = ({ from, options, wishes, high, looks, roll, changes, materials }: Asked) => {
  const sorted = (values: Values) => Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1))
  const more = looks.length || Object.keys(changes).length ? [looks, roll, changes] : []
  return JSON.stringify([from, high, sorted(options), sorted(wishes), materials, ...more])
}
/** Those without dice are the same with every seed. */
const findIn = (made: Made | undefined, asked: Asked) =>
  made?.get(keyOf(asked)) ?? made?.get(`${keyOf(asked)} ${asked.seed}`)
const keep = (made: Made, asked: Asked, entry: Entry) =>
  void made.set(entry.rolled ? `${keyOf(asked)} ${asked.seed}` : keyOf(asked), entry)

const contentIn = ({ text, problem }: ReturnType<typeof textIn>) => text ?? problem
const failed = (message: string, more: Omit<PropFault, 'severity' | 'message'> = {}): PropFault => ({
  severity: 'error',
  message,
  ...more,
})
const noTime = (timeout: number) =>
  failed(`had no time left: all props of a house may take ${timeout / 1000} s`, { endless: true })
const behind = (file: string, { line, message }: PropFault) =>
  `the file "${file}"${line === undefined ? '' : `, line ${line},`} ${message}`

/** With what somebody has changed about it, and as it was before that. */
type ChangedPut = Placed & { by?: Change; was?: Placed }
export type Text = ReturnType<typeof textIn>
type Reader = ((name: string) => Promise<Text>) & {
  rooms?: Map<string, RoomProgram>
  suites?: Map<string, SuiteProgram>
}

/** The reader lasts for one house or place. Rooms and suites can share a program, but each runs it from the start. */
export function reader(files: Files, read: ReadProp | undefined): Reader {
  const texts = new Map<string, Promise<Text>>()
  const readOne = async (name: string) =>
    textIn(Object.hasOwn(files, name) || !read ? files : { [name]: await contentOf(read, name) }, name)
  const find = (name: string) => {
    const text = texts.get(name) ?? readOne(name)
    texts.set(name, text)
    return text
  }
  return Object.assign(find, { rooms: new Map<string, RoomProgram>(), suites: new Map<string, SuiteProgram>() })
}
/** The program of a piece: a kind the host has no file for is the one that comes along. */
const programIn =
  (textOf: ReturnType<typeof reader>, standardOne: typeof standardPiece = standardPiece) =>
  async (name: string): Promise<Text> => {
    const found = await textOf(name)
    const standard = found.problem !== undefined && isNone(found.problem) && (await standardOne(name))
    return standard ? { text: standard.text } : found
  }

/** The look it all comes to, and which files that came from. */
async function lookFrom({ looks, roll }: Pick<Asked, 'looks' | 'roll'>, textOf: ReturnType<typeof reader>) {
  const read = new Map<string, string>()
  const all = []
  for (const one of looks) {
    // That of a copy is what the house, the room and the thing had.
    if (typeof one !== 'string') all.push(readLook(one, MOST_LAID).look)
    else {
      const file = await textOf(one)
      read.set(one, contentIn(file))
      if (file.text !== undefined) all.push(lookIn(file.text).look)
    }
  }
  const raw = overlaid(all)
  return { look: rolled(raw, roll), raw, read }
}

/** Runs what these things name, each file once for the same options, and for each seed when it has dice. */
export async function runProps(
  things: readonly NamedProp[],
  files: Files,
  {
    timeout = ALL,
    signal,
    before,
    read,
    around = aroundIn({ floors: [] }),
    textOf = reader(files, read),
    more,
    programs = new Map(),
    preview = false,
  }: PropsOptions & {
    around?: Surroundings
    textOf?: ReturnType<typeof reader>
    more?: FindProp
    programs?: Programs
    preview?: boolean
  } = {},
): Promise<FindProp> {
  const end = performance.now() + timeout
  const old = before && known.get(before.of)
  const programText = programIn(textOf)
  // What has been made just now of the same files stays as it is.
  const made: Made = new Map(more && known.get(more))
  const asked = (thing: NamedProp): Asked => {
    const { from = '', options, seed, id = '', changes } = thing
    const { high, looks, roll, materials = [], seed: outer } = around(thing)
    return {
      from,
      options: options ?? {},
      wishes: {},
      materials,
      seed: seed ?? (outer === undefined ? id : `${outer}/${id}`),
      high,
      looks,
      roll,
      // The check of the house says what is wrong with them.
      changes: changes && !changesFault(changes) ? withoutGone(changes) : {},
    }
  }
  const lookOf = (one: Pick<Asked, 'looks' | 'roll'>) => lookFrom(one, textOf)
  async function isSame({ texts, late }: Entry) {
    if (late) return false
    // By name alone nobody knows whether it was one of a look.
    for (const [name, text] of texts)
      if (contentIn(await textOf(name)) !== text && contentIn(await programText(name)) !== text) return false
    return true
  }
  /** Where it stands on others, less may be on it than where it stands by itself. */
  const fits = ({ only, deep, texts }: Entry, below: readonly string[]) =>
    !below.length || (!only && below.length + deep <= DEEPEST && !below.some((name) => texts.has(name)))
  async function make(one: Asked, below: readonly string[] = []): Promise<Entry> {
    // On a piece a model is refused, so what is known of it in the house says nothing there, nor the other way round.
    const before = isModel(one.from) && below.length ? undefined : (findIn(made, one) ?? findIn(old, one))
    const entry = before && fits(before, below) && (await isSame(before)) ? before : await run(one, below)
    if (!entry.only || !below.length) keep(made, one, entry)
    return entry
  }

  async function run(one: Asked, below: readonly string[]): Promise<Entry> {
    const { seed, high } = one
    signal?.throwIfAborted()
    const { NoTime, ONE, programOf } = await import('./program.js')
    const { look, raw, read: looks } = await lookOf(one)
    const from = fileOf(one.from, look)
    // What was asked of a kind may be more than this file has.
    const [options, wishes] = from === one.from ? [one.options, one.wishes] : [{}, { ...one.wishes, ...one.options }]
    const read = await programText(from)
    const { text, problem, model } = read
    const hasLook = [look.values, look.kinds].some((some) => Object.keys(some).length)
    const entry = (prop: Partial<Prop>, more: Partial<Entry> = {}): Entry => ({
      prop: {
        controls: [],
        faults: [],
        ...(from !== one.from && { file: from, puts: [from] }),
        ...(hasLook && { look }),
        ...prop,
      },
      texts: new Map([...looks, [from, contentIn(read)]]),
      count: 0,
      deep: 0,
      ...more,
    })
    if (text === undefined)
      return entry({ faults: [failed(withKind(from, problem, 'prop', one.from), { ...(model && { model }) })] })
    if (isModel(from)) {
      const isOn = below.length > 0
      const { options, changes } = one
      const prop =
        isOn || from !== one.from
          ? { faults: [failed(NO_PIECE)] }
          : modelProp(JSON.parse(text) as ModelFacts, { options, changes })
      return entry(prop, { only: isOn })
    }
    const limits = () => {
      const left = Math.min(ONE, end - performance.now())
      if (left <= 0) throw new NoTime()
      return { timeout: left, signal }
    }
    let rolled = false
    try {
      const program = programs.get(text) ?? readOnes.get(text) ?? (await programOf(text, limits()))
      programs.set(text, program)
      if (!Array.isArray(program)) keepRead(text, program)
      if (Array.isArray(program)) return entry({ faults: program })
      const { wrong, fine, lost, missing, pieceLook } = colorSettings(
        program.options,
        one.materials,
        look.values,
        options,
        wishes,
        preview,
        raw.values,
      )
      const controls = controlsOf(program.options, fine)
      const propLook = Object.keys(pieceLook).length
        ? { ...look, values: { ...look.values, ...pieceLook } }
        : hasLook
          ? look
          : undefined
      if (wrong.length)
        return entry({
          controls,
          ...(propLook && { look: propLook }),
          faults: wrong.map(({ key, message }) => failed(message, { option: key })),
        })
      const roll = (name: string) => ((rolled = true), chance(seed, name))
      // Roll a piece option before running when its list/weights includes a word the program handles itself.
      const selfTexts = new Map<string, string>()
      const isSelfWord = async (name: string, choices: readonly string[]) => {
        if (!choices.includes(name) || isStandard(name) || Object.hasOwn(look.kinds, name)) return false
        const found = await textOf(name)
        selfTexts.set(name, contentIn(found))
        return found.text === undefined
      }
      const runFine = { ...fine }
      for (const [key, opt] of Object.entries(program.options)) {
        if (opt.means !== 'piece' || opt.type !== 'string' || !('enum' in opt)) continue
        const value = fine[key]
        if (value === undefined || typeof value === 'string') continue
        const hasSelf = (
          await Promise.all(allPieceNames(value as PieceChoice).map((n) => isSelfWord(n, opt.enum)))
        ).some(Boolean)
        if (hasSelf) runFine[key] = rollPiece(value as PieceChoice, roll(key))
      }
      const { puts, ...own } = await program.run(
        { high },
        roll,
        valuesOf(program.options, runFine as OptionValues),
        limits(),
        one.materials,
      )
      // With other options it would take as long.
      if (own.faults.some(({ endless }) => endless)) programs.set(text, own.faults)
      const warnings = lost.map(({ message }): PropFault => {
        return { severity: 'warning', message: `${message}: that falls away` }
      })
      const { product, mass } = program.meta ?? {}
      const said = {
        ...own,
        ...(product && { product: { ...product } }),
        ...(mass !== undefined && { mass }),
        ...(propLook && { look: propLook }),
        controls,
        faults: [...own.faults, ...warnings, ...missing],
      }
      const whole = entry(said, {
        ...(rolled ? { rolled: true } : {}),
        ...(Object.keys(pieceLook).length && { pieceLook: { ...pieceLook } }),
      })
      for (const [k, v] of selfTexts) whole.texts.set(k, v)
      if (errorsIn(own.faults).length) {
        delete whole.prop.parts
        return whole
      }
      const changedPuts = await changedBy(one.changes, whole, puts)
      // Resolve names from `means: 'piece'` options after changes so a spot's own look (`kinds`) counts.
      const spotLooks: { put: ChangedPut; look: Rolled }[] = []
      for (const put of changedPuts)
        if (put.by?.look) {
          const { look: spot, read: spotRead } = await lookOf({ ...one, looks: [...one.looks, put.by.look] })
          for (const [k, v] of spotRead) whole.texts.set(k, v)
          spotLooks.push({ put, look: spot })
        }
      const piecePuts = new Set<string>(whole.prop.puts)
      const pieceFaults: PropFault[] = []
      for (const [key, opt] of Object.entries(program.options)) {
        if (opt.means !== 'piece' || opt.type !== 'string' || !('enum' in opt)) continue
        const value = fine[key]
        if (value === undefined) continue
        const fromSet = Object.hasOwn(options, key)
        for (const name of allPieceNames(value as PieceChoice)) {
          if (await isSelfWord(name, opt.enum)) continue
          const resolved = fileOf(name, look)
          const found = await programText(resolved)
          if (found.text !== undefined) {
            whole.texts.set(resolved, contentIn(found))
            piecePuts.add(resolved)
            if (isModel(resolved))
              pieceFaults.push(failed(`${key}: the file "${resolved}" ${NO_PIECE}`, fromSet ? { option: key } : {}))
            continue
          }
          // Let a spot whose own `changes` look re-maps this kind resolve it when the spot is made.
          if (
            spotLooks.some(
              ({ put, look: spot }) => allPieceNames(put.from).includes(name) && fileOf(name, spot) !== resolved,
            )
          )
            continue
          whole.texts.set(resolved, contentIn(found))
          piecePuts.add(resolved)
          pieceFaults.push(
            failed(
              `${key}: the file "${resolved}" ${withKind(resolved, found.problem, 'prop', name)}`,
              fromSet ? { option: key } : {},
            ),
          )
        }
      }
      for (const [k, v] of selfTexts) whole.texts.set(k, v)
      if (piecePuts.size) whole.prop.puts = [...piecePuts]
      if (pieceFaults.length) {
        whole.prop.faults.push(...pieceFaults)
        delete whole.prop.parts
        return whole
      }
      await fit(whole, changedPuts, one, [...below, from], raw.values ?? {})
      return whole
    } catch (error) {
      if (!(error instanceof NoTime)) throw error
      return entry({ faults: [noTime(timeout)] }, { late: true })
    }
  }

  /** Its parts and what is to stand on it, as somebody has changed them by hand. */
  async function changedBy(changes: Changes, { prop }: Entry, puts: Placed[]): Promise<ChangedPut[]> {
    const { wrongPut } = await import('./program.js')
    let all: ChangedPut[] = puts
    for (const [id, change] of Object.entries(changes)) {
      const say = (message: string, severity: PropFault['severity'] = 'error') =>
        void prop.faults.push({ severity, message, change: [id] })
      const put = all.find((one) => one.id === id)
      if (!put) {
        const parts = changedParts(prop.parts!, id, change)
        if (!parts) say(gone([...prop.parts!.map(({ name }) => name!), ...all.map((one) => one.id)]), 'warning')
        else if ('wrong' in parts) say(parts.wrong)
        else prop.parts = parts
      } else if (change === 'none') all = all.filter((one) => one !== put)
      else {
        const { look, changes: within, ...fields } = change
        const { line, ...own } = put
        const next = changed(own, fields)
        const wrong = next.id === id ? wrongPut({ ...next }) : 'its id stays: changes find it by that'
        if (wrong) say(wrong.replace(`put "${id}": `, ''))
        else
          all = all.map((one) =>
            one === put ? { ...next, line, by: { ...change, look, changes: within }, was: put } : one,
          )
      }
    }
    return all
  }

  /** Puts the other pieces on it. One that fails is left out, and that is told; the rest is there. */
  async function fit(
    entry: Entry,
    puts: ChangedPut[],
    one: Asked,
    chain: string[],
    parentRawLook: NonNullable<Look['values']>,
  ) {
    const { prop, texts } = entry
    const names = new Set<string>(prop.puts)
    const noteMade = (m: Entry, bubbleLook: boolean) => {
      if (m.late) entry.late = true
      if (m.only) entry.only = true
      if (m.rolled) entry.rolled = true
      for (const [name, text] of m.texts) texts.set(name, text)
      for (const name of m.prop.puts ?? []) names.add(name)
      if (bubbleLook && m.pieceLook) {
        const inherited = Object.entries(m.pieceLook).filter(([key]) => Object.hasOwn(parentRawLook, key))
        if (inherited.length) {
          entry.pieceLook = { ...entry.pieceLook, ...Object.fromEntries(inherited) }
          prop.look = {
            ...(prop.look ?? { values: {}, kinds: {} }),
            values: { ...prop.look?.values, ...Object.fromEntries(inherited) },
          }
        }
      }
    }
    const left = [...puts]
    for (let put = left.shift(); put; put = left.shift()) {
      const { id, from: given, line, options = {}, seed = `${one.seed}/${id}`, within, withinTurn = 0, by, was } = put
      const kind =
        typeof given === 'string' ? given : ((entry.rolled = true), rollPiece(given, chance(one.seed, 'put', id)))
      // Somebody may have taken them away by hand.
      const { at = [0, 0, 0], turn = 0 } = put as Partial<Placed>
      const say = (message: string, { endless, option }: Partial<PropFault> = {}) => {
        // What somebody has changed isn't the fault of the file.
        const isMine =
          by && (by.from !== undefined || (option !== undefined && Object.hasOwn(by.options ?? {}, option)))
        const where = isMine ? { change: [id] } : { line }
        prop.faults.push(
          failed(isMine ? message : `put "${id}": ${message}`, { ...where, ...(endless && { endless }) }),
        )
      }
      const forwardFaults = (m: Entry, from: string) => {
        for (const fault of m.prop.faults) {
          if (fault.change) prop.faults.push({ ...fault, change: [id, ...fault.change] })
          else if (fault.severity === 'error') say(behind(from, fault), fault)
          else if (fault.fit)
            prop.faults.push({
              ...fault,
              message: by?.from !== undefined ? fault.message : `${id}: ${fault.message}`,
              ...(by?.from !== undefined ? { change: [id] } : { line }),
            })
          else if (preview && fault.option) prop.faults.push({ ...fault, message: behind(from, fault) })
        }
      }
      const child: Asked = {
        ...one,
        from: kind,
        // Those the program gave were for the file it named.
        ...(by?.from === undefined ? { options, wishes: {} } : { options: by.options ?? {}, wishes: options }),
        seed,
        looks: !by?.look ? one.looks : [...one.looks, by.look],
        changes: withoutGone(by?.changes ?? {}),
      }
      const { look, read } = await lookOf(child)
      const from = fileOf(kind, look)
      for (const [name, text] of read) texts.set(name, text)
      if (typeof by?.look === 'string') {
        names.add(by.look)
        for (const message of wrongInLook(by.look, await textOf(by.look)))
          prop.faults.push({ severity: 'warning', message: `look: ${message}`, change: [id] })
      }
      names.add(from)
      if (chain.includes(from) || chain.length > DEEPEST) {
        entry.only = true
        say(
          chain.includes(from)
            ? `the file "${from}" would stand on itself`
            : `at most ${DEEPEST} pieces can stand on each other`,
        )
        if (was) left.unshift(was)
        continue
      }
      const bubble = !by?.look
      let made = await make(child, chain)
      noteMade(made, bubble)
      if (within && made.prop.parts) {
        const fitTurn = turn - withinTurn
        let size = turnedSize(made.prop, id, fitTurn)
        let extra: Record<string, number> = {}
        for (let tries = 0; tries < 2 && !fitsWithin(size, within); tries++) {
          const adjust = fitOptions(
            made.prop.controls,
            child.options,
            measuredSize(made.prop.parts!),
            size,
            within,
            fitTurn,
          )
          if (!adjust) break
          extra = { ...extra, ...adjust }
          const next = await make({ ...child, options: { ...child.options, ...extra } }, chain)
          noteMade(next, bubble)
          if (!next.prop.parts) break
          made = next
          size = turnedSize(made.prop, id, fitTurn)
        }
        if (!fitsWithin(size, within)) {
          forwardFaults(made, from)
          const detail = tooBigMessage(kind, size, within)
          const where = by?.from !== undefined ? { change: [id] } : { line }
          prop.faults.push({
            severity: 'warning',
            message: by?.from !== undefined ? detail : `${id}: ${detail}`,
            fit: true,
            ...where,
          })
          continue
        }
      }
      entry.count += 1 + made.count
      entry.deep = Math.max(entry.deep, 1 + made.deep)
      forwardFaults(made, from)
      if (entry.count > MOST_PUTS) {
        say(`at most ${MOST_PUTS} things can stand on a piece, with those on them`)
        break
      }
      // A change with which it can't be made leaves it as it was.
      if (!made.prop.parts && was) left.unshift(was)
      else prop.parts = [...prop.parts!, ...onto(standing(made.prop), { id, at, turn })]
    }
    if (names.size) {
      prop.puts = [...names]
      prop.parts = named(prop.parts!)
    }
    const count = prop.parts!.length
    // Moved and turned, a part may be where none can be.
    const [wrong] = names.size && count ? validateObject({ type: 'custom', parts: prop.parts }) : []
    if (count > MOST_PARTS) prop.faults.push(failed(`makes ${count} parts, at most ${MOST_PARTS}`))
    else if (wrong)
      prop.faults.push(failed(`is no piece with all that is on it: ${wrong.replace(/^object "piece", /, '')}`))
    else if (!count && Object.keys(one.changes).length)
      prop.faults.push(failed('has nothing left with these changes', { change: [] }))
    // All that was to be on it failed, and there was nothing else.
    if (!count || count > MOST_PARTS || wrong) delete prop.parts
  }

  for (const thing of things) if (thing.from !== undefined) await make(asked(thing))
  const of: FindProp = (object) => (object.from === undefined ? undefined : findIn(made, asked(object))?.prop)
  known.set(of, made)
  return of
}

/** The parts of what is put on something: its stated mass goes with them. */
const standing = ({ parts = [], mass }: Prop): Part[] => (mass === undefined ? parts : sharing(parts, mass))

const FIT_EPS = 1e-4
const DIMS = ['wide', 'deep', 'high'] as const

/** Outer [width, depth, height] around [0, 0, 0], counting parts below z = 0 in the height they take. */
function measuredSize(parts: Part[]): P3 {
  let [w, d, low, high] = [0.01, 0.01, 0, 0]
  for (const part of parts)
    for (const { min, max } of partBoxes(part)) {
      w = Math.max(w, -2 * min[0], 2 * max[0])
      d = Math.max(d, -2 * min[1], 2 * max[1])
      low = Math.min(low, min[2])
      high = Math.max(high, max[2])
    }
  return [w, d, Math.max(0.01, high - low)].map((n) => Math.round(n * 1000) / 1000) as P3
}

const turnedSize = (prop: Prop, id: string, turn: number): P3 =>
  measuredSize(onto(standing(prop), { id, at: [0, 0, 0], turn }))

const fitsWithin = (size: P3, within: P3): boolean =>
  size[0] <= within[0] + FIT_EPS && size[1] <= within[1] + FIT_EPS && size[2] <= within[2] + FIT_EPS

/** Largest valid slider step at or below `wanted`, clamped to `[min, max]`. */
function fitStep({ min = 0, max = Infinity, step }: Control, wanted: number): number {
  const clamped = Math.min(max, Math.max(min, wanted))
  if (!step) return Math.round(clamped * 1e4) / 1e4
  const steps = Math.floor((clamped - min) / step + 1e-9)
  return Math.min(max, Number((min + Math.max(0, steps) * step).toPrecision(13)))
}

/** Adjustments to outer-measure options (`axis`) so a piece fits `within`, leaving hand-given options untouched. */
function fitOptions(
  controls: Control[],
  fixed: Values,
  natural: P3,
  size: P3,
  within: P3,
  turn: number,
): Record<string, number> | undefined {
  const rad = (turn * Math.PI) / 180
  const [c, s] = [Math.abs(Math.cos(rad)), Math.abs(Math.sin(rad))]
  const [W, D, H] = within
  const [cw, cd] = natural
  const targets: Partial<Record<'width' | 'depth' | 'height', number>> = {}
  if (size[2] > H + FIT_EPS) targets.height = H
  if (s < 1e-3) {
    if (size[0] > W + FIT_EPS) targets.width = W
    if (size[1] > D + FIT_EPS) targets.depth = D
  } else if (c < 1e-3) {
    if (size[0] > W + FIT_EPS) targets.depth = W
    if (size[1] > D + FIT_EPS) targets.width = D
  } else if (size[0] > W + FIT_EPS || size[1] > D + FIT_EPS) {
    const scale = Math.min(1, W / size[0], D / size[1])
    targets.width = cw * scale
    targets.depth = cd * scale
  }
  // A piece with a single outer measure gets smaller as a whole by it.
  const axes = controls.flatMap(({ axis }) => axis ?? [])
  if (axes.length === 1) {
    const share = Math.min(...AXES.map((axis, i) => (targets[axis] ?? natural[i]!) / natural[i]!))
    for (const axis of AXES) delete targets[axis]
    targets[axes[0]!] = natural[AXES.indexOf(axes[0]!)]! * share
  }
  const next: Record<string, number> = {}
  for (const [axis, target] of Object.entries(targets) as ['width' | 'depth' | 'height', number][]) {
    const control = controls.find((one) => one.kind === 'number' && one.axis === axis)
    if (!control || Object.hasOwn(fixed, control.name)) continue
    const current = control.value as number
    const i = axis === 'width' ? 0 : axis === 'depth' ? 1 : 2
    const overhang = Math.max(0, natural[i]! - current)
    const wanted = fitStep(control, target - overhang)
    if (wanted < current - 1e-9) next[control.name] = wanted
  }
  return Object.keys(next).length ? next : undefined
}

function tooBigMessage(name: string, size: P3, within: P3): string {
  const over = ([0, 1, 2] as const).filter((i) => size[i] > within[i] + FIT_EPS)
  const fmt = (a: number, b: number) => {
    const [sa, sb] = [a.toFixed(2), b.toFixed(2)]
    return sa === sb ? [a.toFixed(3), b.toFixed(3)] : [sa, sb]
  }
  if (over.length === 1) {
    const i = over[0]!
    const [got, room] = fmt(size[i], within[i])
    return `${name} is ${got} m ${DIMS[i]}, here are ${room} m`
  }
  const pairs = over.map((i) => [DIMS[i], ...fmt(size[i], within[i])] as const)
  return `${name} is ${pairs.map(([d, got]) => `${got} m ${d}`).join(', ')}, here are ${pairs.map(([, , room]) => `${room} m`).join(', ')}`
}

interface KeptRoom {
  made: Furnished
  /** Of its files, by their names. */
  texts: Map<string, string>
  /** Of the pieces it was told of: another list is another piece. */
  parts: (Part[] | undefined)[]
  /** There was no time for all of it: the next time there may be. */
  late?: true
}
type Rooms = Map<string, KeptRoom>
const MOST_KEPT = 24
const knownRooms = new WeakMap<FindProp, Rooms>()

/**
 * What all is that a house names: its things, and its rooms with theirs. `things`: others that may come into it; `base`: the
 * one that is being changed, whose rooms stay known, however many there are.
 */
export async function runHouse(
  house: WrittenHouse,
  files: Files,
  {
    timeout = ALL,
    before,
    read,
    signal,
    things = [],
    base,
    textOf = reader(files, read),
  }: PropsOptions & {
    things?: readonly NamedProp[]
    base?: WrittenHouse
    textOf?: ReturnType<typeof reader>
  } = {},
): Promise<FindProp> {
  const end = performance.now() + timeout
  const work = { signal, before, around: aroundIn(house), textOf, programs: new Map() }
  const run = (all: readonly NamedProp[], more?: FindProp, readAs = textOf) => {
    const left = more ? Math.max(0, end - performance.now()) : timeout
    return runProps(all, files, { ...work, textOf: readAs, timeout: left, more })
  }
  let of = await run([...house.objects, ...things])
  const rooms = house.floors.flatMap((floor) => floor.rooms.filter(isFurnished).map((room) => ({ floor, room })))
  const programs = textOf.rooms ?? new Map<string, RoomProgram>()
  const suites = textOf.suites ?? new Map<string, SuiteProgram>()
  const old = before && knownRooms.get(before.of)
  const finish = async (find: FindProp) => {
    await drawMaterials(find, house.materials, [...withRooms(house, find).objects, ...things], files, textOf, {
      end,
      signal,
      timeout,
      before,
    })
    return find
  }
  // A change that was refused can be tried again even after the room has gone.
  if (!rooms.length && !old?.size) return finish(of)
  const { furnish } = await import('./furnish.js')
  const all: Rooms = new Map()
  const last = new Map<string, Furnished>()
  const full = filled(house, of)
  const isSame = async (one: KeptRoom, parts: KeptRoom['parts']) => {
    if (one.late || parts.length !== one.parts.length || parts.some((own, i) => own !== one.parts[i])) return false
    for (const [name, text] of one.texts) if (contentIn(await textOf(name)) !== text) return false
    return true
  }
  for (const { floor, room } of rooms) {
    const key = roomKey(house, floor, room)
    const told = toldOf(full, floor, room)
    const parts = told.house.objects.map(({ from, parts }) => (from === undefined ? undefined : parts))
    const was = old?.get(key)
    let one = was && (await isSame(was, parts)) ? was : undefined
    if (!one) {
      const texts = new Map<string, string>()
      const heardText = async (name: string) => {
        const text = await textOf(name)
        texts.set(name, contentIn(text))
        return text
      }
      const looks = [house.look, room.look].filter((look) => look !== undefined)
      const { look, raw } = await lookFrom({ looks, roll: BY_ITSELF }, heardText)
      const from = fileOf(room.from, look)
      const text = await programIn(heardText, standardRoom)(from)
      const made = await furnish(told, {
        materials: Object.keys(house.materials),
        programs,
        suites,
        suiteText: programIn(heardText, standardSuite),
        from,
        text,
        look,
        rawLook: raw,
        limits: () => ({ timeout: end - performance.now(), signal }),
        // Each of them is only there once it is asked for. Another file of one may be larger: it belongs to those of the room.
        run: async (more) => (of = await run(more, of, heardText)),
      })
      const { late, ...furnished } = made
      one = { made: { ...furnished, ...(from !== room.from && { file: from }) }, texts, parts }
      if (late) one.late = late
    }
    all.set(key, one)
    last.set(room.id, one.made)
  }
  const roomIn: FindRoom = (now, room) => {
    const floor = now.floors.find((one) => one.rooms.includes(room))
    const made =
      floor && isFurnished(room) ? (all.get(roomKey(now, floor, room))?.made ?? last.get(room.id)) : undefined
    return made && { ...made, faults: [...made.faults, ...twice(now, room, made)], others: roomIn }
  }
  // Once all are there: a change may plug a thing in in another room.
  for (const { room } of rooms) of = await run(thingsOf(house, room, roomIn(house, room)!).things, of)
  // What was known of these rooms before: whoever changes a house may begin anew with that.
  const needed = new Set(
    base?.floors.flatMap((floor) => floor.rooms.filter(isFurnished).map((room) => roomKey(base, floor, room))),
  )
  for (const [key, one] of old ?? []) {
    if (all.has(key) || one.late || (all.size >= MOST_KEPT && !needed.has(key))) continue
    all.set(key, one)
    of = await run(one.made.things, of)
  }
  const found = of
  const find: FindProp = Object.assign((object: NamedProp) => found(object), {
    room: roomIn,
  })
  known.set(find, known.get(found)!)
  knownRooms.set(find, all)
  return finish(find)
}

/** Only a whole house as it was written. */
function refuseOthers(house: WrittenHouse): void {
  refuseFilled(house)
  refuseBroken(house)
}

async function contentOf(read: ReadProp, name: string): Promise<FileContent> {
  try {
    return await read(name)
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  }
}

/**
 * Runs the programs of the props a house names, with what the host has read (`readFiles`), and gives the house with their
 * parts in it: to draw it, to measure it, to read it. The house stays as it is, and that one is changed, kept and checked
 * (`checkHouse` with `props: of`).
 */
export async function fillProps(house: WrittenHouse, files: Files, options?: PropsOptions): Promise<Props> {
  refuseOthers(house)
  const textOf = reader(files, options?.read)
  const of = await runHouse(house, files, { ...options, textOf })
  const things = withRooms(house, of).objects
  const looks = new Map<string, Text>()
  for (const { name, kind } of filesOf(house)) if (kind === 'look') looks.set(name, await textOf(name))
  return {
    house: filled(house, of),
    problems: [
      ...problemsIn(house, propFaults(house, of), 'error'),
      ...problemsIn(
        house,
        [...propFaults(house, of, 'warning'), ...lookFaults(house, (name) => looks.get(name)!)],
        'warning',
      ),
    ],
    of,
    puts: [...new Set(things.flatMap((object) => of(object)?.puts ?? []))],
  }
}

/**
 * The same at once, for a house that names finished 3D models and nothing else: no program has to run, and a model says in its
 * file how large it is. For whoever changes a house without waiting (`HouseStore`, `applyOps` with `props: of`): `of` knows any
 * thing with such a file, also one that is not in the house yet. What names a program is an error here, and a box; that is for `fillProps`.
 */
export function fillModels(house: WrittenHouse, files: Files): Props {
  refuseOthers(house)
  const of: FindProp = ({ from, options = {}, changes = {} }) => {
    if (from === undefined) return undefined
    const none = (fault: PropFault): Prop => ({ controls: [], faults: [fault] })
    if (!isModel(from)) return none(failed(PROGRAM))
    const { problem, model } = textIn(files, from)
    if (problem !== undefined) return none(failed(problem, { ...(model && { model }) }))
    return modelProp(readModel(files[from] as Uint8Array), { options, changes: changesFault(changes) ? {} : changes })
  }
  of.pattern = () => ({ problems: [failed(PROGRAM)] })
  const rooms = house.floors.flatMap((floor) => floor.rooms.filter(isFurnished))
  const others = rooms.map((room): Fault => {
    return { message: `room "${room.id}": the file "${room.from}" ${PROGRAM}`, item: room, key: 'from' }
  })
  return {
    house: filled(house, of),
    problems: [
      ...problemsIn(house, [...propFaults(house, of), ...others], 'error'),
      ...problemsIn(house, propFaults(house, of, 'warning'), 'warning'),
    ],
    of,
    puts: [],
  }
}
const NO_PIECE = 'is a model: only a thing of the house can name one in from, neither a look nor put()'
const PROGRAM = 'is a program: fillProps runs it'

/**
 * The house with the things of its rooms written down among its own, in the place of the files that furnish them: from then
 * on each is moved, changed and taken away like any other, and nothing puts itself in order again. They still name their files.
 * `rooms`: only these.
 */
export async function settleRooms(
  house: WrittenHouse,
  files: Files,
  { rooms, ...options }: PropsOptions & { rooms?: string[] } = {},
): Promise<{ house: WrittenHouse; problems: Props['problems'] }> {
  refuseOthers(house)
  const of = await runHouse(house, files, options)
  return settledIn(house, of, ({ id }) => !rooms || rooms.includes(id))
}

/** Those that can't be furnished stay as they are. */
const settledIn = (house: WrittenHouse, of: FindProp, isMeant: (room: Room) => boolean) => ({
  house: withRooms(house, of, isMeant) as WrittenHouse,
  problems: problemsIn(
    house,
    house.floors.flatMap(({ rooms }) => rooms.filter(isMeant).flatMap((room) => roomFaults(house, room, of, 'error'))),
    'error',
  ),
})

/**
 * The house with what its props are now in the place of their names, so that no other file and no later release changes
 * them: for a finished film, for somebody else, or to change one of them by hand (`ids`). They keep their sliders, their
 * seed, their look and their changes. Patterns become drawings, unless only some `ids` are meant. What `problems` is about
 * still names its file.
 */
export async function freezeHouse(
  house: WrittenHouse,
  files: Files,
  { ids, read, ...options }: PropsOptions & { ids?: string[] } = {},
): Promise<{ house: WrittenHouse; problems: Props['problems'] }> {
  refuseOthers(house)
  const textOf = reader(files, read)
  const timeout = options.timeout ?? ALL
  const end = performance.now() + timeout
  const isMeant = ({ id }: { id: string }) => !ids || ids.includes(id)
  const hasRooms = house.floors.some(({ rooms }) => rooms.some((room) => isFurnished(room) && isMeant(room)))
  const ran = hasRooms ? await runHouse(house, files, { ...options, textOf }) : undefined
  const own = ran ? settledIn(house, ran, isMeant) : { house, problems: [] }
  const written = new Set(house.objects)
  // With all that is in a room that is meant.
  const meant = own.house.objects.filter(
    // A model has no parts that a house could keep: it goes on naming its file.
    (one) => one.from !== undefined && !isModel(one.from) && (!written.has(one) || isMeant(one)),
  )
  const around = aroundIn(own.house)
  const of = await runProps(meant, files, { ...options, around, textOf, more: ran })
  const texts = new Map<string, string>()
  const programText = programIn(textOf)
  for (const object of meant)
    for (const name of [of(object)?.file ?? object.from!, ...(of(object)?.puts ?? [])])
      texts.set(name, (await programText(name)).text ?? '')
  const objects = own.house.objects.map((object) => {
    const { from, options: values = {}, seed = object.id, look: _, changes, ...own } = object
    const prop = meant.includes(object) ? of(object) : undefined
    if (!prop?.parts || errorsIn(prop.faults).length) return object
    const { parts, controls, name, as, lift, product, mass, puts, file = from!, look } = prop
    const others = puts?.filter((one) => one !== file)
    const used = new Set([...partMaterials(parts), ...controls.map(({ value }) => value)])
    const names = Object.keys(house.materials).filter((name) => used.has(name))
    // Of a kind more may have been asked than its file has.
    const known = Object.entries(values).filter(([option]) => controls.some((one) => one.name === option))
    return {
      ...own,
      ...(own.as === undefined && as !== undefined && { as }),
      ...(own.name === undefined && name !== undefined && { name }),
      ...(own.product === undefined && product !== undefined && { product: { ...product } }),
      ...(own.mass === undefined && mass !== undefined && { mass }),
      ...(own.lift === undefined && own.stands === undefined && lift !== undefined && { lift }),
      parts: structuredClone(parts),
      recipe: {
        steps: [texts.get(file)!],
        controls: structuredClone(controls),
        values: Object.fromEntries(known),
        file: {
          seed,
          high: around(object).high,
          ...(names.length && { materials: names }),
          // What it puts on itself goes along.
          ...(others?.length && { files: Object.fromEntries(others.map((one) => [one, texts.get(one)!])) }),
          ...(look && { look: structuredClone(look) }),
          ...(changes && { changes: structuredClone(changes) }),
        },
      },
    }
  })
  await drawMaterials(
    of,
    house.materials,
    meant,
    files,
    textOf,
    {
      ...options,
      before: ran ? { of: ran } : options.before,
      timeout,
      end,
    },
    !!ids,
  )
  const { pattern, woods } = of
  const materials = Object.fromEntries(
    Object.entries({ ...woods, ...own.house.materials }).map(([name, source]) => {
      const made = 'from' in source ? pattern?.(name, source)?.material : undefined
      return [name, made ? structuredClone(made) : source]
    }),
  )
  const faults = propFaults(
    house,
    Object.assign((object: NamedProp) => (meant.includes(object as HouseObject) ? of(object) : undefined), {
      pattern,
      woods,
    }),
  )
  const next = { ...own.house, materials, objects }
  return {
    house: namesProps(next) ? next : withoutLooks(next),
    problems: [...problemsIn(house, faults, 'error'), ...own.problems],
  }
}

/** Nothing in it hears one any more, and the file of one may not be there. */
function withoutLooks({ look: _, ...house }: WrittenHouse): WrittenHouse {
  if (!house.floors.some(({ rooms }) => rooms.some((room) => room.look !== undefined))) return house
  const floors = house.floors.map(({ rooms, ...floor }) => {
    return { ...floor, rooms: rooms.map(({ look: _, ...room }) => room) }
  })
  return { ...house, floors }
}

/** Reads a pattern without drawing it. */
export const patternOptions = async (text: string, work?: OptionsWork): Promise<FileOptions> =>
  optionsOf((await import('./pattern.js')).patternProgramOf, text, work)

export type { PatternCheck }

/** One drawing for an editor, including warnings about the file itself. */
export async function checkPattern(
  text: string,
  { timeout = ALL, signal, ...settings }: OptionsWork & Pick<PatternMaterial, 'options' | 'seed'> = {},
): Promise<PatternCheck> {
  const { patternProgramOf, draw } = await import('./pattern.js')
  const { NoTime, ONE } = await import('./read.js')
  const limits = { timeout: Math.min(timeout, ONE), signal }
  try {
    const program = await patternProgramOf(text, limits)
    const result = await draw(program, settings, limits)
    if (!Array.isArray(program)) result.problems.push(...program.aside)
    return result
  } catch (problem) {
    if (problem instanceof NoTime) return { problems: [noTime(timeout)] }
    throw problem
  }
}

/** What a file of a piece can be set to, as one JSON Schema, without making the piece; or why it can't be used. */
export async function propOptions(
  text: string,
  { materials = {}, ...work }: OptionsWork & Partial<Pick<House, 'materials'>> = {},
): Promise<FileOptions<OptionSchema>> {
  const result = await declaredOptions(text, work)
  return {
    ...result,
    ...(result.schema && { schema: optionSchema(result.schema.properties, Object.keys(materials)) }),
  }
}

export const declaredOptions = async (text: string, work?: OptionsWork): Promise<FileOptions> =>
  optionsOf((await import('./program.js')).programOf, text, work)

/** The same for the file of a room. */
export const roomOptions = async (text: string, work?: OptionsWork): Promise<FileOptions<OptionSchema>> => {
  const result = await optionsOf((await import('./room.js')).roomProgramOf, text, work)
  return { ...result, ...(result.schema && { schema: optionSchema(result.schema.properties) }) }
}

/** The same for the file of a furniture suite. */
export const suiteOptions = async (text: string, work?: OptionsWork): Promise<FileOptions<OptionSchema>> => {
  const result = await optionsOf((await import('./suite.js')).suiteProgramOf, text, work)
  return { ...result, ...(result.schema && { schema: optionSchema(result.schema.properties) }) }
}

type OptionsWork = Pick<PropsOptions, 'timeout' | 'signal'>
interface FileOptions<T = Options[string]> {
  schema?: OptionsSchema<T>
  /** What it says about itself. */
  meta?: Meta
  /** Without a `schema` why it can't be used, else what is wrong with its `meta`. */
  problems: PropFault[]
}
async function optionsOf(
  read: (text: string, limits: RunOptions) => Promise<({ options: Options } & About) | PropFault[]>,
  text: string,
  { timeout = ALL, signal }: OptionsWork = {},
): Promise<FileOptions> {
  const { NoTime, ONE } = await import('./program.js')
  const program = await read(text, { timeout: Math.min(ONE, timeout), signal }).catch((error: unknown) => {
    if (error instanceof NoTime) return [noTime(timeout)]
    throw error
  })
  if (Array.isArray(program)) return { problems: program }
  const { options, meta, aside } = program
  return { schema: schemaOf(options), ...(meta && { meta }), problems: aside }
}

/** What is wrong with what a file says about itself; why it can't be used is told by its run. */
async function asideOf(read: Promise<FileOptions<OptionSchema>>): Promise<PropFault[]> {
  const { schema, problems } = await read
  return schema ? problems : []
}

export interface PropCheck extends Omit<Prop, 'faults'> {
  /** Drawings and photos for a preview that uses named materials. */
  materials?: House['materials']
  /** Width, depth, height in metres. */
  size?: P3
  /** Errors: without `parts` it makes no piece, with them something on it is missing. Warnings: something looks wrong. */
  problems: PropFault[]
}
export interface PropCheckOptions
  extends
    Omit<PropsOptions, 'before'>,
    Pick<HouseObject, 'options' | 'seed' | 'look' | 'changes'>,
    Partial<Pick<House, 'materials'>> {
  /** How high the room is; default 2.5. */
  high?: number
  /** Those that it puts on itself, as far as they are read; `read` gets the others. */
  files?: Files
}

/** A prop by itself, for an editor of its file; `options`, `seed`, `look` and `changes`: what the person tries there. */
export async function checkProp(
  text: string,
  { options, seed, look, changes, high = USUAL_HIGH, files, materials, ...work }: PropCheckOptions = {},
): Promise<PropCheck> {
  // No file has this name.
  const thing = { from: '', options, seed, look, changes }
  const all = { ...files, '': text }
  const textOf = reader(all, work.read)
  const around: Surroundings = () => ({
    materials: Object.keys(materials ?? {}),
    high,
    looks: look === undefined ? [] : [look],
    roll: BY_ITSELF,
  })
  const programs: Programs = new Map()
  const timeout = work.timeout ?? ALL
  const end = performance.now() + timeout
  const of = await runProps([thing], all, { ...work, around, textOf, programs, preview: !materials })
  const { faults, ...prop } = of(thing)!
  await drawMaterials(of, materials ?? {}, [thing], all, textOf, { end, timeout, signal: work.signal })
  const drawings: House['materials'] = {}
  const problems: PropFault[] = []
  for (const [name, source] of Object.entries({ ...of.woods, ...materials })) {
    if (!('from' in source)) drawings[name] = source
    else {
      const result = of.pattern?.(name, source)
      if (result?.material) drawings[name] = result.material
      if (result) problems.push(...result.problems)
    }
  }
  const wrongLook =
    look === undefined
      ? []
      : typeof look === 'string'
        ? wrongInLook(look, await textOf(look))
        : readLook(look).wrong.map(({ message }) => message)
  const { parts, lift } = prop
  const { text: read = '' } = await textOf('')
  const compiled = readOnes.get(read) ?? programs.get(read)
  // Copies: the program is kept for the next check.
  const aside = compiled && !Array.isArray(compiled) ? structuredClone(compiled.aside) : []
  return {
    ...prop,
    ...(parts && { size: partsSize(parts) }),
    ...(Object.keys(drawings).length && { materials: drawings }),
    problems: [
      ...faults,
      ...problems,
      ...aside,
      ...wrongLook.map((message): PropFault => ({ severity: 'warning', message: `look: ${message}` })),
      ...(parts ? designProblems(parts, lift !== undefined) : []).map((message): PropFault => ({
        severity: 'warning',
        message,
      })),
    ],
  }
}

export interface RoomCheck {
  /** Errors: without things it furnishes nothing. Warnings: what there was no room for, and changes that do nothing. */
  problems: PropFault[]
  controls: Control[]
  /** The room with all that is in it, to be drawn. */
  house: FilledHouse
}
export interface RoomCheckOptions
  extends Omit<PropsOptions, 'before'>, Pick<Room, 'options' | 'seed' | 'look' | 'changes'> {
  /** The one it is to furnish, by its id in this house; without them a room of usual size with a door and two windows. */
  house?: WrittenHouse
  room?: string
  files?: Files
}

/** The file of a room by itself, for an editor of it. */
export async function checkRoom(
  text: string,
  { house = trialRoom(), room: id = TRIAL, options, seed, look, changes, files, ...work }: RoomCheckOptions = {},
): Promise<RoomCheck> {
  refuseOthers(house)
  const all = { ...files, '': text }
  const next = {
    ...house,
    floors: house.floors.map(({ rooms, ...floor }) => ({
      ...floor,
      rooms: rooms.map((one): Room =>
        one.id === id ? { ...without(one), from: '', ...defined({ options, seed, look, changes }) } : one,
      ),
    })),
  }
  const room = next.floors.flatMap(({ rooms }) => rooms).find((one) => one.id === id)
  if (!room) throw new RangeError(`the house has no room "${id}"`)
  const textOf = reader(all, work.read)
  const of = await runHouse(next, all, { ...work, textOf })
  const made = of.room!(next, room)!
  const inside = thingsOf(next, room, made)
  const alone = { ...made, left: [], faults: [] }
  // What is wrong with a thing is said by its name.
  const wrong = roomFaults(
    next,
    room,
    Object.assign((one: NamedProp) => of(one), { room: () => alone }),
    'error',
  )
  const { text: read = '' } = await textOf('')
  const compiled = textOf.rooms!.get(read)
  const aside = compiled
    ? structuredClone(compiled.aside)
    : textOf.rooms!.size >= 24
      ? await asideOf(roomOptions(text, work))
      : []
  return {
    problems: [
      ...made.faults,
      ...aside,
      ...inside.faults,
      ...wrong.map(({ message }) => failed(message)),
      ...(made.left.length
        ? [{ severity: 'warning' as const, message: `there was no room for ${made.left.join(', ')}` }]
        : []),
    ],
    controls: made.controls,
    house: filled(next, of),
  }
}
const without = ({ from: _, options: __, seed: ___, look: ____, changes: _____, ...room }: Room): Room => room
const defined = <T extends object>(fields: T): Partial<T> =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<T>

export type { PlacedSuite, SuiteInfo, SuiteRequest }

/** Footprint, drop order and options of a standard or custom furniture suite, without needing a house. */
export async function suiteInfo(
  name: string,
  options: Record<string, unknown> = {},
  files: Files = {},
  {
    timeout = ALL,
    signal,
    read,
    place,
    materials,
  }: Omit<PropsOptions, 'before'> & { place?: Place; materials?: House['materials'] } = {},
): Promise<SuiteInfo> {
  const end = performance.now() + timeout
  const textOf = reader(files, read)
  const { inspectSuite } = await import('./furnish.js')
  const { info, faults } = await inspectSuite(
    name,
    options as Values,
    {
      suites: textOf.suites!,
      suiteText: programIn(textOf, standardSuite),
      limits: () => ({ timeout: end - performance.now(), signal }),
    },
    place,
    Object.keys(materials ?? {}),
  )
  if (!info) throw new Error(faults[0]?.message ?? `suite "${name}" could not be read`)
  return info
}

/**
 * Places a standard or custom furniture suite into a house using the shared room-furnishing engine.
 * Emits ordinary `HouseObject`s (no new house-format kind); leaves the house unchanged if it doesn't fit.
 */
export async function placeSuite(
  house: WrittenHouse,
  name: string,
  request: SuiteRequest | Places,
  files: Files = {},
  {
    timeout = ALL,
    signal,
    before,
    read,
    filledHouse,
  }: PropsOptions & {
    /** Optional pre-filled view of `house` (e.g. from `draft` in the `run` tool) so rooms are not furnished unexpectedly. */
    filledHouse?: House
  } = {},
): Promise<PlacedSuite & { of: FindProp }> {
  refuseOthers(house)
  const end = performance.now() + timeout
  const textOf = reader(files, read)
  const work = { signal, before, around: aroundIn(house), textOf, programs: new Map() }
  const run = (all: readonly NamedProp[], more?: FindProp) =>
    runProps(all, files, { ...work, timeout: Math.max(0, end - performance.now()), more })
  let of = await run(house.objects, before?.of)
  const view = filledHouse ?? filled(house, of)
  const looks = [house.look].filter((one) => one !== undefined)
  const { look, raw } = await lookFrom({ looks, roll: BY_ITSELF }, textOf)
  const { furnishSuite } = await import('./furnish.js')
  const placed = await furnishSuite(house, view, name, request, {
    suites: textOf.suites!,
    suiteText: programIn(textOf, standardSuite),
    look,
    rawLook: raw,
    limits: () => ({ timeout: end - performance.now(), signal }),
    run: async (more) => (of = await run(more, of)),
  })
  await drawMaterials(of, house.materials, placed.house.objects, files, textOf, { end, signal, timeout, before })
  return { ...placed, of }
}

export interface SuiteCheck {
  ok: boolean
  minSize: P2
  idealSize?: P2
  drop: string[]
  dropped: string[]
  objects: HouseObject[]
  problems: PropFault[]
  house: FilledHouse
}
export interface SuiteCheckOptions extends Omit<PropsOptions, 'before'> {
  house?: WrittenHouse
  place?: Places
  options?: Values
  seed?: number | string
  prefix?: string
  files?: Files
}

/** The file of a furniture suite by itself, for testing and authoring custom `*.suite.ts` files. */
export async function checkSuite(
  text: string,
  { house = trialRoom(), place = { room: TRIAL }, options, seed, prefix, files, ...work }: SuiteCheckOptions = {},
): Promise<SuiteCheck> {
  refuseOthers(house)
  const all = { ...files, 'check.suite.ts': text }
  const request: SuiteRequest = {
    place,
    ...(options !== undefined && { options }),
    ...(seed !== undefined && { seed }),
    ...(prefix !== undefined && { prefix }),
  }
  const placed = await placeSuite(house, 'check.suite.ts', request, all, work)
  const { problems: aside } = await suiteOptions(text, work)
  const full = filled(placed.house, placed.of)
  return {
    ok: placed.ok,
    minSize: placed.minSize,
    ...(placed.idealSize && { idealSize: placed.idealSize }),
    drop:
      (await suiteInfo('check.suite.ts', options, all, { ...work, materials: house.materials }).catch(() => undefined))
        ?.drop ?? [],
    dropped: placed.dropped,
    objects: placed.objects,
    problems: [
      ...placed.faults,
      ...aside,
      ...(!placed.ok && placed.reason && !placed.faults.length
        ? [{ severity: 'warning' as const, message: placed.reason }]
        : []),
    ],
    house: full,
  }
}

const TRIAL = 'room'
function trialRoom(): House {
  const outline: P2[] = [[0, 0], [5, 0], [5, 4.2], [0, 4.2]] // prettier-ignore
  const window = { type: 'window' as const, width: 1.4, height: 1.3, sill: 0.9 }
  const openings: Opening[][] = [
    [],
    [],
    [{ ...window, id: 'window-1', at: 1.6 }, { ...window, id: 'window-2', at: 3.6 }],
    [{ id: 'door', type: 'door', at: 0.8, width: 0.9, height: 2.05, sill: 0 }],
  ] // prettier-ignore
  const floor: Floor = {
    id: 'floor',
    name: 'floor',
    height: 2.6,
    walls: outline.map((from, i) => ({
      id: `wall-${i + 1}`,
      from,
      to: outline[(i + 1) % outline.length]!,
      thickness: 0.2,
      exterior: true,
      surface: 'plaster:#f2eee6',
      openings: openings[i]!,
    })),
    rooms: [{ id: TRIAL, name: 'Room', outline, floor: 'planks:#d9c3a0', walls: '#f2eee6' }],
  }
  return { ...bench(), floors: [floor] }
}

type PatternEntry = PatternCheck & { text: string }
type FindPattern = NonNullable<FindProp['pattern']>
const knownPatterns = new WeakMap<FindPattern, Map<string, PatternEntry>>()

type PatternWork = PropsOptions & { end: number; timeout: number }

/** Only after all the rooms and puts have run do we know which kinds of wood are visible. */
async function drawMaterials(
  of: FindProp,
  materials: House['materials'],
  objects: readonly NamedProp[],
  files: Files,
  textOf: Reader,
  work: PatternWork,
  onlyWood = false,
) {
  const woods: Record<string, PatternMaterial> = {}
  for (const object of objects)
    for (const name of partMaterials(of(object)?.parts))
      if (WOODS.includes(name) && !Object.hasOwn(materials, name))
        woods[name] ??= { from: 'wood', options: { kind: name } }
  if (Object.keys(woods).length) of.woods = woods
  const sources = onlyWood ? woods : { ...woods, ...materials }
  if (Object.values(sources).some((one) => 'from' in one))
    of.pattern = await runPatterns(sources, files, programIn(textOf, standardPattern), work)
}

async function runPatterns(
  materials: House['materials'],
  files: Files,
  read: (name: string) => Promise<Text>,
  { end, signal, timeout, before }: PatternWork,
): Promise<FindPattern> {
  const { patternProgramOf, draw } = await import('./pattern.js')
  const { NoTime, ONE } = await import('./read.js')
  const old = before?.of.pattern && knownPatterns.get(before.of.pattern)
  const made = new Map<string, PatternEntry>()
  const programs = new Map<string, PatternProgram>()
  const keyOf = (name: string, { from, options, seed }: PatternMaterial) =>
    JSON.stringify([from, options, seed ?? name])
  const limits = () => {
    signal?.throwIfAborted()
    const left = end - performance.now()
    if (left <= 0) throw new NoTime()
    return { timeout: Math.min(ONE, left), signal }
  }
  for (const [name, source] of Object.entries(materials)) {
    if (!('from' in source)) continue
    const key = keyOf(name, source)
    if (made.has(key)) continue
    const { from, seed = name, options } = source
    const { text, problem } = await read(from)
    if (text === undefined) {
      made.set(key, { text: '', problems: [failed(patternFileProblem(from, problem, files))] })
      continue
    }
    const kept = old?.get(key)
    if (kept?.text === text && kept.material) {
      made.set(key, kept)
      continue
    }
    try {
      const program = programs.get(text) ?? (await patternProgramOf(text, limits()))
      programs.set(text, program)
      made.set(key, { text, ...(await draw(program, { seed, options }, limits())) })
    } catch (problem) {
      if (!(problem instanceof NoTime)) throw problem
      made.set(key, { text, problems: [noTime(timeout)] })
    }
  }
  const find: FindPattern = (name, source) => made.get(keyOf(name, source))
  knownPatterns.set(find, made)
  return find
}
