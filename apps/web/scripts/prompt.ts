import { createInterface } from 'node:readline'

// Terminal prompts for the account scripts. In a terminal the hidden prompt echoes nothing (raw
// mode); without one (a pipe in tests or CI), each prompt takes the next line of stdin.
const piped = process.stdin.isTTY
  ? undefined
  : createInterface({ input: process.stdin })[Symbol.asyncIterator]()

async function nextPipedLine(): Promise<string> {
  const next = await piped?.next()
  return next && !next.done ? next.value : ''
}

export async function askLine(question: string): Promise<string> {
  if (piped) return nextPipedLine()
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await new Promise((resolve) => rl.question(question, resolve))
  } finally {
    rl.close()
  }
}

export function askHidden(question: string): Promise<string> {
  if (piped) return nextPipedLine()
  const stdin = process.stdin
  process.stdout.write(question)
  stdin.setRawMode(true)
  stdin.resume()
  stdin.setEncoding('utf8')
  return new Promise((resolve) => {
    let text = ''
    const onData = (key: string) => {
      for (const char of key) {
        if (char === '\u0003') process.exit(130)
        if (char === '\r' || char === '\n') {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off('data', onData)
          process.stdout.write('\n')
          resolve(text)
          return
        }
        if (char === '\u007f' || char === '\b') text = text.slice(0, -1)
        else text += char
      }
    }
    stdin.on('data', onData)
  })
}

// Ends the piped reader so the process can exit.
export function closePrompts(): void {
  void piped?.return?.()
}
