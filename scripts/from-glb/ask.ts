/** Asks decision models over OpenRouter (`OPENROUTER_API_KEY`), keeps what they said, and counts what it cost. */
export type Question =
  | { type: 'noul'; instructions: string }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }
  | { type: 'score'; instructions: string; criteria: string[] }
export interface Answer {
  noul?: number
  choice?: string
  probabilities?: Record<string, number>
  score?: number
}
export type Answers = Record<string, Answer>
/** Text, or a PNG. */
export type Said = string | Uint8Array

interface Reply {
  answers: Answers
  usage?: { cost?: number }
}

export class Asker {
  /** Dollars: of this run, and of all that is kept. */
  spent = 0
  kept = 0

  constructor(
    readonly folder: string,
    readonly model: string,
    /** Dollars after which it asks no more. */
    readonly most: number,
  ) {}

  /** The same question about the same state costs nothing the second time. */
  async ask(state: readonly Said[], questions: Record<string, Question>): Promise<Answers> {
    const body = JSON.stringify({
      model: this.model,
      state: state.map((one) =>
        typeof one === 'string'
          ? one
          : { type: 'image_url', image_url: { url: `data:image/png;base64,${Buffer.from(one).toString('base64')}` } },
      ),
      questions,
    })
    const file = Bun.file(`${this.folder}/${Bun.hash(body).toString(36)}.json`)
    const reply = (await file.exists()) ? ((await file.json()) as Reply) : await this.#fetched(body)
    this.kept += reply.usage?.cost ?? 0
    if (!(await file.exists())) await Bun.write(file, JSON.stringify(reply))
    return reply.answers
  }

  async #fetched(body: string): Promise<Reply> {
    const key = process.env.OPENROUTER_API_KEY
    if (!key) throw new Error('OPENROUTER_API_KEY is not set')
    for (let i = 0; ; i++) {
      if (this.spent >= this.most) throw new Error(`Asked for ${this.spent.toFixed(3)} dollars, that is the limit`)
      const response = await fetch('https://openrouter.ai/api/v1/decisions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(90_000),
      })
      if (response.ok) {
        const reply = (await response.json()) as Reply
        this.spent += reply.usage?.cost ?? 0
        return reply
      }
      const text = (await response.text()).slice(0, 300)
      if (i === 4 || (response.status < 500 && response.status !== 429)) throw new Error(`${response.status}: ${text}`)
      await Bun.sleep(1500 * 2 ** i)
    }
  }
}
