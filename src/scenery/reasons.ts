/** What is wrong with a style somebody has written: with its text, or with houses it made. */

/** What is wrong with a style, or with houses it made; the same thing in many houses is told once. */
export interface StyleProblem {
  /** `error`: these plots got a plain house. Without plots it is about the whole style, and there is no place. */
  severity: 'error' | 'warning'
  message: string
  /** Of the style's text. What is wrong in a finished house has none. */
  line?: number
  /** All it is about. */
  plots: string[]
}

/** A problem with the whole program, before there is a plot to name. */
export const whole = (message: string, line?: number, severity: StyleProblem['severity'] = 'error'): StyleProblem => ({
  severity,
  message,
  ...(line !== undefined && { line }),
  plots: [],
})

/** Notes what is wrong with which plots: the same thing with other numbers in it is the same. */
export class Reasons {
  private readonly found = new Map<string, StyleProblem>()

  add(plot: string, severity: StyleProblem['severity'], message: string, line?: number): void {
    const key = [severity, line, message.replace(/\d+(\.\d+)?/g, '0')].join('|')
    const known = this.found.get(key)
    if (!known) this.found.set(key, { severity, message, ...(line !== undefined && { line }), plots: [plot] })
    else if (!known.plots.includes(plot)) known.plots.push(plot)
  }

  /** Errors first, and what most houses have. */
  list(): StyleProblem[] {
    return [...this.found.values()].sort(
      (a, b) => a.severity.localeCompare(b.severity) || b.plots.length - a.plots.length,
    )
  }
}

/** The style can't make any house. */
export class StyleError extends Error {
  constructor(readonly problems: StyleProblem[]) {
    super(problems[0]!.message)
  }
}

/** What is wrong with a style in lines for whoever wrote it. */
export function styleLines(problems: readonly StyleProblem[], most = 8): string[] {
  const lines = problems.slice(0, most).map(({ severity, message, line, plots }) => {
    const where = line === undefined ? '' : `line ${line}: `
    if (!plots.length) return `The style can't be used: ${where}${message}`
    const some = plots.slice(0, 3).join(', ') + (plots.length > 3 ? ` and ${plots.length - 3} more` : '')
    return `${some}${severity === 'error' ? ' got a plain house' : ''}: ${where}${message}`
  })
  if (problems.length > most) lines.push(`… and ${problems.length - most} more kinds of problems`)
  return lines
}
