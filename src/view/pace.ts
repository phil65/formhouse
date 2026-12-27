/** On a slow machine the picture is coarser as long as it moves, and sharp again when it stands still. */
import type { WebGLRenderer } from 'three'

export class Pace {
  /** Milliseconds of the last frames. */
  #took: number[] = []
  #last = 0
  #running = false
  /** The share of the pixels a moving picture has. */
  #share = 1
  #rest: ReturnType<typeof setTimeout> | undefined

  /** `draw` asks for another picture. */
  constructor(
    private renderer: WebGLRenderer,
    private draw: () => void,
  ) {}

  /** Moving pictures have all their pixels: there is time for more. */
  get quick(): boolean {
    return this.#share === 1
  }

  /** Before a picture is drawn; gives back the seconds since the last one, a tenth at most. */
  begin(now: number): number {
    const took = now - this.#last
    this.#last = now
    clearTimeout(this.#rest)
    // Only frames that followed each other: who moves the mouse slowly has no slow machine.
    if (this.#running && took < 1000) this.#took.push(took)
    if (this.#took.length >= 8) {
      const [middle] = this.#took.sort((a, b) => a - b).slice(4)
      this.#took = []
      if (middle! > 34) this.#share = Math.max(0.5, this.#share * 0.8)
      else if (middle! < 18) this.#share = Math.min(1, this.#share * 1.1)
      this.#sharpen(this.#share)
    }
    const ratio = this.renderer.getPixelRatio()
    this.#rest = setTimeout(() => {
      // Lent for a film meanwhile, whose pictures have a size of their own.
      if (this.renderer.getPixelRatio() !== ratio) return
      this.#took = []
      if (this.#sharpen(1)) this.draw()
    }, 250)
    return Math.min(took / 1000, 0.1)
  }

  /** After it is drawn. `running`: the next one follows at once. */
  end(running: boolean): void {
    this.#running = running
  }

  #sharpen(by: number): boolean {
    const ratio = Math.min(devicePixelRatio, 2) * by
    if (Math.abs(this.renderer.getPixelRatio() - ratio) < 0.01) return false
    this.renderer.setPixelRatio(ratio)
    return true
  }

  dispose(): void {
    clearTimeout(this.#rest)
  }
}
