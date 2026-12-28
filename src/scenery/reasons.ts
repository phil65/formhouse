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
