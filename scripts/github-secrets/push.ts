import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const repo = 'shift-primal/gront-lys-app'

const names = readFileSync(new URL('.env.schema', import.meta.url), 'utf8')
  .split('\n')
  .map((line) => /^([A-Z0-9_]+)=/.exec(line)?.[1])
  .filter((name) => name !== undefined)

const missing = names.filter((name) => !process.env[name])
if (missing.length > 0) {
  console.error(`Not resolved, nothing pushed: ${missing.join(', ')}`)
  process.exit(1)
}

for (const name of names) {
  const result = spawnSync('gh', ['secret', 'set', name, '--repo', repo], {
    input: process.env[name],
    stdio: ['pipe', 'ignore', 'inherit'],
  })
  if (result.status !== 0) {
    console.error(`Failed on ${name}; secrets before it are already set.`)
    process.exit(1)
  }
  console.log(`set ${name}`)
}
