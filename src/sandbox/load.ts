import { CodeError, generatorOf, type GeneratorOptions, type RunOptions } from 'madmanscript'
import { optionsIn } from './options.js'
import { isOurs } from './ours.js'

/** One run for all the constants. The caller can fill in implicit measures before checking the options. */
export async function readProgram(
  text: string,
  settings: Omit<GeneratorOptions, 'trusted'>,
  limits: RunOptions,
  names: readonly string[] = ['options', 'meta'],
) {
  const generator = generatorOf(text, { ...settings, trusted: isOurs(text) })
  limits.signal?.throwIfAborted()
  const found = await generator.constants(names, limits)
  function readOptions(piece = false) {
    const { options, wrong } = optionsIn(found.options, piece)
    return { options, wrong: wrong.map(({ message, name }) => ({ message, line: generator.lineOf('options', name) })) }
  }
  return { generator, found, readOptions }
}

export function codeError(problem: unknown, { signal }: RunOptions): CodeError {
  signal?.throwIfAborted()
  if (!(problem instanceof CodeError)) throw problem
  return problem
}

/** The first line says it. The others show the code around it. */
export const firstOf = ({ message }: Error) => message.split('\n')[0]!
