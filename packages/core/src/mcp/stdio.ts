import { parseArgs } from 'node:util'
import { startStdio } from './start.js'

try {
  const { values } = parseArgs({ options: { root: { type: 'string' } } })
  await startStdio(values.root)
} catch (error) {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n')
  process.exitCode = 1
}
