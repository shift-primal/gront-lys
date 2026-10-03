import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  disabledTransport,
  outboxTransport,
  resolveOutboxDir,
} from '../../src/email/transport.ts'

const message = { to: 'ola@example.no', subject: 'Emne', text: 'Tekst' }

describe('email transports (spec 0006, AC-15)', () => {
  let dir: string | undefined

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it('outbox writes each email as one JSON file', async () => {
    dir = await mkdtemp(join(tmpdir(), 'outbox-'))
    let n = 0
    const outbox = outboxTransport({
      dir: join(dir, 'nested'),
      now: () => new Date('2026-10-03T08:00:00Z'),
      id: () => `id-${++n}`,
    })
    await outbox.send(message)
    await outbox.send({ ...message, to: 'kari@example.no' })

    const files = (await readdir(join(dir, 'nested'))).sort()
    expect(files).toEqual([
      '2026-10-03T08-00-00.000Z-id-1.json',
      '2026-10-03T08-00-00.000Z-id-2.json',
    ])
    expect(
      JSON.parse(await readFile(join(dir, 'nested', files[0] ?? ''), 'utf8')),
    ).toEqual(message)
  })

  it('disabled sends nothing and logs one line with no address', async () => {
    const info = vi.fn()
    await disabledTransport({ info } as never).send(message)
    expect(info).toHaveBeenCalledOnce()
    expect(JSON.stringify(info.mock.calls)).not.toContain('@')
    expect(info.mock.calls[0]?.[1]).toBe('email transport disabled')
  })

  it('reads a relative outbox dir from the repo root', () => {
    const root = join(import.meta.dirname, '../../../..')
    expect(resolveOutboxDir('.outbox', import.meta.dirname)).toBe(
      join(root, '.outbox'),
    )
    expect(resolveOutboxDir('/tmp/x')).toBe('/tmp/x')
  })
})
