import { afterEach, expect } from 'vitest'

// pg 8 queues a query sent while its client is busy, with a deprecation warning; pg 9 drops the
// queue. A `Promise.all` over one transaction does exactly that, so a test that triggers the
// warning fails here (issue 164). Await the queries one after another instead. pg warns once per
// process, and each test file runs in a fresh one, so it catches the first such call in a file.
const busyClient = 'already executing a query'
const warnings: string[] = []

process.on('warning', (warning) => {
  if (warning.message.includes(busyClient)) warnings.push(warning.message)
})

afterEach(() => {
  expect(warnings.splice(0)).toEqual([])
})
