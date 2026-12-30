/**
 * Shows films in the place of the house: in the same picture, on a stage of their own. Whatever ends one (a touch,
 * another house, its last second), the house on view was never touched and is simply drawn again.
 */
import { Vector2 } from 'three'
import { type Film, keyTimes, type Rehearsal, rehearse } from '../house/film.js'
import { type Frame, Reel } from './reel.js'
import type { Stage } from './stage.js'

/** The viewer in whose place a film is shown. */
export interface Host {
  container: HTMLElement
  /** So many pixels at the left lie under something. */
  covered?: () => number
  /** Asks for the next picture: by `draw` of the projector while it is `on`. */
  draw(): void
  /** Gives the canvas its size again and draws at once. */
  restore(): void
}

/** An agent gets no more stills than this of a film, and one looks at a long way more often than at its ends. */
const STILLS = 16
const LONG = 4.5
/** Darker than this (0 to 1) one hardly sees anything. */
export const DARK = 0.07

/** One moment of a film to look at, as a still on a sheet. */
export interface Still {
  /** Shot and key, 1-based (`"2.1"`, with `"+"` halfway to the next key or at the end of a hold). */
  name: string
  /** Zero-based index of the shot in the rehearsal. */
  shot: number
  /** Second in the film. */
  time: number
}

export interface Sheet {
  /** All stills on one picture, numbered with their shot and key. */
  picture: string
  /** Which of them are nearly black, with their shot and second. */
  dark: Still[]
}

export class Projector {
  /** The person has touched the view, or something else is shown there now. */
  onStop: () => void = () => {}
  /** The last films: tries of the same wish follow each other. */
  #reels = new Map<Film, Reel>()
  #gone = false
  /** Of the view, while pictures are lent: these have one pixel for each. */
  #ratio = 1
  #on: { film: Film; time: number; running: boolean } | null = null
  #unlisten: () => void

  /** Before the viewer's own listeners: this touch only means the film. */
  #touched = (event: Event): void => {
    if (!this.#on || !(event.target instanceof HTMLCanvasElement)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    this.stop()
  }

  constructor(
    private stage: Stage,
    private host: Host,
  ) {
    host.container.addEventListener('pointerdown', this.#touched, true)
    host.container.addEventListener('wheel', this.#touched, { capture: true, passive: false })
    this.#unlisten = stage.onDiscard(() => this.forget())
  }

  /** A film is on view, not the house. */
  get on(): boolean {
    return this.#on !== null
  }
  /** It moves right now: a slow machine may draw it coarser. */
  get running(): boolean {
    return this.#on?.running === true
  }

  #frame(): Frame {
    const { container, covered } = this.host
    return { width: container.clientWidth, height: container.clientHeight, covered: covered?.() ?? 0 }
  }

  #reel(film: Film): Reel {
    let reel = this.#reels.get(film)
    if (!reel) {
      for (const [old, one] of [...this.#reels].slice(0, -1)) {
        if (old === this.#on?.film) continue
        one.dispose()
        this.#reels.delete(old)
      }
      reel = new Reel(rehearse(this.stage.house, film), this.stage)
      try {
        reel.prepare()
        this.#reels.set(film, reel)
      } catch (error) {
        reel.dispose()
        throw error
      } finally {
        // What it drew to get ready nobody should see.
        this.host.restore()
      }
    }
    return reel
  }

  /** Has a film ready, so that it begins without a pause. */
  load(film: Film): Rehearsal {
    return this.#reel(film).rehearsal
  }

  /** Shows this second of a film. */
  show(film: Film, time: number, running = false): void {
    this.#reel(film)
    this.#on = { film, time, running }
    this.host.container.classList.add('in-film')
    this.host.draw()
  }

  /** Draws the picture that is due. */
  draw(): void {
    const frame = this.#frame()
    // A page that is hidden has no room for a picture.
    if (this.#on && frame.width && frame.height) this.#reel(this.#on.film).draw(this.#on.time, frame)
  }

  /** The house again, as it was. */
  stop(): void {
    if (!this.#on) return
    this.#on = null
    this.host.container.classList.remove('in-film')
    this.host.draw()
    this.onStop()
  }

  /** The house has changed: films of it have to be made ready again. */
  forget(): void {
    this.stop()
    for (const reel of this.#reels.values()) reel.dispose()
    this.#reels.clear()
  }

  dispose(): void {
    this.#unlisten()
    this.forget()
    this.#gone = true
    this.host.container.removeEventListener('pointerdown', this.#touched, true)
    this.host.container.removeEventListener('wheel', this.#touched, true)
  }

  /** Every key as a still, without the person noticing. */
  async sheet(film: Film): Promise<Sheet> {
    const { materials, renderer } = this.stage
    await materials.loaded()
    if (this.#gone) throw new Error('The view is gone')
    const reel = this.#reel(film)
    const stills = stillsOf(reel.rehearsal)
    const columns = stills.length <= 4 ? 2 : stills.length <= 9 ? 3 : 4
    const width = Math.floor(1280 / columns)
    const height = Math.round((width * 9) / 16)
    const sheet = document.createElement('canvas')
    sheet.width = columns * width
    sheet.height = Math.ceil(stills.length / columns) * height
    const context = sheet.getContext('2d', { willReadFrequently: true })!
    const ratio = renderer.getPixelRatio()
    const size = renderer.getSize(new Vector2())
    const dark: Still[] = []
    try {
      renderer.setPixelRatio(1)
      renderer.setSize(width * 2, height * 2, false)
      for (const [i, still] of stills.entries()) {
        const { name, shot, time } = still
        const [x, y] = [(i % columns) * width, Math.floor(i / columns) * height]
        reel.draw(time, { width: width * 2, height: height * 2, covered: 0 }, shot)
        if (renderer.getContext().isContextLost()) throw new Error('The graphics card has let go of the picture')
        context.drawImage(renderer.domElement, x, y, width, height)
        if (isDark(context.getImageData(x, y, width, height).data)) dark.push(still)
        label(context, `${name}  ${time.toFixed(1)} s`, x, y)
      }
    } finally {
      if (renderer.getPixelRatio() !== ratio) {
        renderer.setSize(1, 1, false)
        renderer.setPixelRatio(ratio)
      }
      renderer.setSize(size.x, size.y, false)
      this.host.restore()
    }
    return { picture: sheet.toDataURL('image/jpeg', 0.85), dark }
  }

  /** Lends the picture for a video, which takes as long as it takes. */
  lend(film: Film, width: number, height: number) {
    this.stop()
    const { renderer } = this.stage
    this.#reel(film)
    return {
      draw: (time: number): HTMLCanvasElement => {
        if (this.#gone) throw new Error('The view is gone')
        // Not one from before: a surface that has loaded since, or the graphics card, may have done away with it.
        const reel = this.#reel(film)
        // The helper may have taken a picture in between.
        const ratio = renderer.getPixelRatio()
        if (ratio !== 1) this.#ratio = ratio
        renderer.setPixelRatio(1)
        renderer.setSize(width, height, false)
        reel.draw(time, { width, height, covered: 0 })
        return renderer.domElement
      },
      end: () => {
        if (this.#gone) return
        if (this.#ratio !== 1) {
          // Else the large picture would become larger still for a moment.
          renderer.setSize(1, 1, false)
          renderer.setPixelRatio(this.#ratio)
          this.#ratio = 1
        }
        this.host.restore()
      },
    }
  }
}

/** The moments to look at: where a shot begins, every key, and the middle of a long way. */
export function stillsOf(rehearsal: Rehearsal): Still[] {
  const keys = keyTimes(rehearsal)
  const all = keys.flatMap(({ shot, key, time }, i) => {
    const next = keys[i + 1]
    const last = next?.shot !== shot
    const until = last ? rehearsal.shots[shot]!.until - 0.05 : next.time
    const name = `${shot + 1}.${key + 1}`
    const more = [
      ...(until - time > LONG ? [(time + until) / 2] : []),
      // The camera stands still or goes along with something, and that goes on.
      ...(last && until - time > 0.9 ? [until] : []),
    ]
    return [{ name, shot, time }, ...more.map((at) => ({ name: `${name}+`, shot, time: at }))]
  })
  if (all.length <= STILLS) return all
  return Array.from({ length: STILLS }, (_, i) => all[Math.round((i * (all.length - 1)) / (STILLS - 1))]!)
}

/** Whether an RGBA still (bytes from 0 to 255) is darker than {@link DARK}. */
export function isDark(pixels: Uint8Array | Uint8ClampedArray): boolean {
  return brightness(pixels) < DARK
}

function brightness(pixels: Uint8Array | Uint8ClampedArray): number {
  let sum = 0
  for (let i = 0; i < pixels.length; i += 4 * 37)
    sum += pixels[i]! * 0.3 + pixels[i + 1]! * 0.59 + pixels[i + 2]! * 0.11
  return sum / (pixels.length / (4 * 37)) / 255
}

function label(context: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  context.font = '600 15px system-ui, sans-serif'
  const { width } = context.measureText(text)
  context.fillStyle = 'rgb(20 18 15 / 0.72)'
  context.fillRect(x, y, width + 14, 23)
  context.fillStyle = '#fff'
  context.fillText(text, x + 7, y + 16)
}
