import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  disabledTransport,
  outboxTransport,
  resolveOutboxDir,
} from '../../src/email/transport.ts'

const message = {
  deliveryId: '0199f0a4-7c1e-7d3a-9b2f-2a4c6e8f0a1b',
  template: 'password_reset',
  to: 'ola@example.no',
  subject: 'Emne',
  text: 'Tekst',
  html: '<p>Tekst</p>',
} as const

describe('email transports (spec 0009, AC-7)', () => {
  let dir: string | undefined

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it('outbox writes each email as a JSON file and an HTML file with the same stem', async () => {
    dir = await mkdtemp(join(tmpdir(), 'outbox-'))
    let n = 0
    const outbox = outboxTransport({
      dir: join(dir, 'nested'),
      now: () => new Date('2026-10-03T08:00:00Z'),
      id: () => `id-${++n}`,
    })
    expect(await outbox.send(message)).toEqual({ kind: 'sent' })
    await outbox.send({ ...message, to: 'kari@example.no' })

    const files = (await readdir(join(dir, 'nested'))).sort()
    expect(files).toEqual([
      '2026-10-03T08-00-00.000Z-id-1.html',
      '2026-10-03T08-00-00.000Z-id-1.json',
      '2026-10-03T08-00-00.000Z-id-2.html',
      '2026-10-03T08-00-00.000Z-id-2.json',
    ])
    expect(
      JSON.parse(
        await readFile(
          join(dir, 'nested', '2026-10-03T08-00-00.000Z-id-1.json'),
          'utf8',
        ),
      ),
    ).toEqual(message)
    expect(
      await readFile(
        join(dir, 'nested', '2026-10-03T08-00-00.000Z-id-1.html'),
        'utf8',
      ),
    ).toBe(message.html)
  })

  it('disabled sends nothing and logs one line with the delivery id and no address', async () => {
    const info = vi.fn()
    expect(await disabledTransport({ info } as never).send(message)).toEqual({
      kind: 'disabled',
    })
    expect(info).toHaveBeenCalledOnce()
    expect(info.mock.calls[0]?.[0]).toEqual({
      event: 'email_transport_disabled',
      deliveryId: message.deliveryId,
    })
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
