/** The page: a sentence, or an example, and the town that comes of it. */
import { type Growth, growScenery, placeFrom, SceneryMemory } from '../src/scenery/index.js'
import { Asker, reasonOf } from './ask.js'
import { EXAMPLES } from './examples.js'
import { factsOf, filesOf, type Place, shortOf } from './place.js'
import { Stage } from './stage.js'

const at = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const sentence = at<HTMLInputElement>('sentence')
const progress = at<HTMLProgressElement>('progress')
const status = at('status')
const stop = at<HTMLButtonElement>('stop')
const another = at<HTMLButtonElement>('another')
const walk = at<HTMLButtonElement>('walk')
const time = at<HTMLButtonElement>('time')
const keys = at<HTMLDialogElement>('keys')
const keyField = at<HTMLInputElement>('key')
const keep = at<HTMLInputElement>('keep')

/** Milliseconds for the houses: a phone needs a while. */
const PATIENCE = 240_000
/** So many seeds are tried for one with room for all of it. */
const TRIES = 12
/** The share of the bar that each step has: the first is a guess. */
const SHARE = { ask: 0.08, plan: 0.12, grow: 0.55 }

const asker = new Asker()
const memory = new SceneryMemory()
let stage: Stage | undefined
let shown: Place | undefined
let work: AbortController | undefined

try {
  stage = new Stage(at('view'))
} catch {
  say('This page needs WebGL, and this browser has none.')
}

function say(text: string, share?: number): void {
  status.textContent = text
  progress.hidden = stop.hidden = share === undefined
  if (share !== undefined) progress.value = share
  document.body.classList.toggle('busy', share !== undefined)
}

const waits = <T>(done: T) => new Promise<T>((then) => requestAnimationFrame(() => then(done)))

/** Says how far it has come until the work is done, or stopped: then somebody else may have something to say. */
async function counted<T>(work: Promise<T>, signal: AbortSignal, tell: () => void): Promise<T> {
  let isDone = false
  const end = work.finally(() => (isDone = true))
  // Whoever waits for `end` hears of it.
  end.catch(() => {})
  while (!isDone && !signal.aborted) {
    tell()
    await Promise.race([end.catch(() => {}), waits(undefined)])
  }
  return end
}

/** The first seed from this one on whose streets have room for all of it, and its plan. */
async function planned(place: Place, signal: AbortSignal): Promise<{ place: Place; plan: Growth }> {
  let reason = ''
  const { seed = 1 } = place.scenery
  for (let more = 0; more < TRIES; more++) {
    const scenery = { ...place.scenery, seed: seed + more }
    const plan = await growScenery(scenery, { only: 'layout', signal })
    if (plan.grown) return { place: { ...place, scenery }, plan }
    reason ||= plan.problems[0]?.message ?? ''
  }
  throw new Error(`No room for this town: ${reason}`)
}

/** Builds what `get` gives and shows it, in the place of whatever was on its way. */
async function show(get: (signal: AbortSignal) => Promise<Place> | Place): Promise<void> {
  if (!stage) return
  work?.abort()
  const own = (work = new AbortController())
  const { signal } = own
  try {
    const wanted = await get(signal)
    say('Laying out the streets', SHARE.ask)
    const { place, plan } = await planned(wanted, signal)
    const ids = new Set(plan.used)
    // The land and its streets first: there is something to see while the houses are made.
    await stage.set(plan.grown!, ids, signal)
    shown = place
    tell(place)
    const before = memory.count.made + memory.count.kept
    const { grown, problems, style } = await counted(
      growScenery(place.scenery, { memory, signal, timeout: PATIENCE }),
      signal,
      () => {
        const made = memory.count.made + memory.count.kept - before
        const frac = ids.size ? Math.min(1, made / ids.size) : 1
        say(`Making houses, ${Math.min(made, ids.size)} of ${ids.size}`, SHARE.plan + (SHARE.grow - SHARE.plan) * frac)
      },
    )
    if (!grown) throw new Error(style[0]?.message ?? problems[0]?.message ?? 'nothing grew')
    const built = stage.count
    await counted(stage.set(grown, ids, signal), signal, () => {
      const part = grown.houses.length ? Math.min(1, (stage!.count - built) / grown.houses.length) : 1
      say(part < 1 ? 'Setting them up' : 'Painting', SHARE.grow + (1 - SHARE.grow) * 0.95 * part)
    })
    say('')
  } catch (error) {
    // Another one is on its way, and has said so itself.
    if (work !== own) return
    say(signal.aborted ? 'Stopped.' : reasonOf(error))
  }
}

/** What came of it, beside the picture. */
function tell(place: Place): void {
  at('place').hidden = false
  at('short').textContent = shortOf(place)
  at('facts').replaceChildren(
    ...factsOf(place).flatMap(({ name, text, colors = [] }) => {
      const [term, said] = [document.createElement('dt'), document.createElement('dd')]
      term.textContent = name
      said.textContent = text
      for (const color of colors) {
        const patch = document.createElement('span')
        patch.className = 'patch'
        patch.title = color
        patch.style.background = color
        said.append(patch)
      }
      return [term, said]
    }),
  )
  const { missing = [] } = place
  at('unsaid').hidden = !missing.length
  at('unsaid').textContent =
    `The model gave no answer to ${missing.length} questions; there the town has what is usual.`
  another.disabled = false
  for (const button of at('examples').querySelectorAll('button'))
    button.ariaPressed = String(button.dataset.sentence === place.sentence)
}

function ask(): void {
  const text = sentence.value.trim()
  if (!text) return sentence.focus()
  if (!asker.hasKey) return openKeys(true)
  sentence.blur()
  void show(async (signal) => {
    say('Asking what fits your sentence', 0.03)
    return { sentence: text, ...(await placeFrom(text, asker.decide, { signal })) }
  })
}

/** Somebody wanted a town and had no key: it is built once there is one. */
let isWaiting = false

function openKeys(forTown = false): void {
  isWaiting = forTown
  keyField.value = ''
  keyField.placeholder = asker.hasKey ? 'There is one already' : 'sk-or-…'
  keep.checked = asker.isKept
  at('forget').hidden = !asker.hasKey
  at('host').textContent = location.host
  keys.returnValue = ''
  keys.showModal()
}

keys.addEventListener('close', () => {
  const key = keyField.value
  // It stays in no field.
  keyField.value = ''
  if (keys.returnValue === 'forget') {
    work?.abort()
    return asker.use('', false)
  }
  if (keys.returnValue !== 'use') return
  if (key.trim()) asker.use(key, keep.checked)
  else if (asker.hasKey) return asker.keep(keep.checked)
  // A key alone asks nobody: that costs its owner something.
  if (asker.hasKey && isWaiting) ask()
})
at('own').addEventListener('click', () => openKeys())

at('ask').addEventListener('submit', (event) => {
  event.preventDefault()
  ask()
})
stop.addEventListener('click', () => work?.abort())
another.addEventListener('click', () => {
  const last = shown
  if (last) void show(() => ({ ...last, scenery: { ...last.scenery, seed: (last.scenery.seed ?? 1) + 1 } }))
})

for (const [name, place] of EXAMPLES) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = name
  button.title = place.sentence
  button.dataset.sentence = place.sentence
  button.addEventListener('click', () => {
    sentence.value = place.sentence
    void show(() => place)
  })
  at('examples').append(button)
}

for (const [i, id] of ['scenery', 'look'].entries())
  at(id).addEventListener('click', () => {
    if (!shown) return
    const { name, text } = filesOf(shown)[i]!
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  })

walk.addEventListener('click', () => (stage?.walking ? stage.leave() : stage?.walk()))
if (stage)
  stage.onWalk = (on) => {
    walk.ariaPressed = String(on)
    at('hint').hidden = !on
    at('hint').textContent = matchMedia('(pointer: coarse)').matches
      ? 'Tap the ground to go there, drag to look around.'
      : 'W A S D or the arrows to walk, drag to look around, Escape to leave.'
  }

/** The page goes with the light in the town. */
function setTime(isEvening: boolean): void {
  time.ariaPressed = String(isEvening)
  document.documentElement.dataset.time = isEvening ? 'evening' : 'day'
  if (stage) stage.time = isEvening ? 'evening' : 'day'
}
time.addEventListener('click', () => setTime(time.ariaPressed !== 'true'))
const dark = matchMedia('(prefers-color-scheme: dark)')
dark.addEventListener('change', () => setTime(dark.matches))
setTime(dark.matches)

const [first] = EXAMPLES
sentence.value = first![1].sentence
void show(() => first![1])
