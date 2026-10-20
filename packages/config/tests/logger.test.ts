import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createLogger } from '../src/logger.ts'

// Capture what would reach stdout: real pino, real options, only the destination swapped.
const sink = vi.hoisted(() => ({ lines: [] as string[] }))

vi.mock('pino', async (importOriginal) => {
  const actual = await importOriginal<typeof import('pino')>()
  const { Writable } = await import('node:stream')
  const stream = new Writable({
    write(chunk, _encoding, done) {
      sink.lines.push(String(chunk))
      done()
    },
  })
  const pino = Object.assign(
    (options: Parameters<typeof actual.pino>[0]) =>
      actual.pino(options as never, stream),
    actual.pino,
  )
  return { ...actual, pino }
})

function lastEntry(): Record<string, unknown> {
  const line = sink.lines.at(-1)
  if (!line) throw new Error('nothing was logged')
  return JSON.parse(line)
}

describe('createLogger', () => {
  beforeEach(() => {
    sink.lines.length = 0
  })

  it('writes one JSON line tagged with the service and an ISO timestamp', () => {
    createLogger({ service: 'worker' }).info({ attempt: 2 }, 'worker ready')

    expect(lastEntry()).toMatchObject({
      service: 'worker',
      msg: 'worker ready',
      attempt: 2,
      level: 30,
    })
    expect(lastEntry().time).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
  })

  it('drops entries below the chosen level', () => {
    const log = createLogger({ service: 'web', level: 'warn' })

    log.info('not wanted')
    log.warn('wanted')

    expect(sink.lines).toHaveLength(1)
    expect(lastEntry().msg).toBe('wanted')
  })

  it('redacts request bodies, cookies and the authorization header', () => {
    createLogger({ service: 'web' }).info({
      req: {
        method: 'POST',
        body: { name: 'Ola Nordmann' },
        headers: { cookie: 'session=abc', authorization: 'Bearer abc' },
      },
    })

    const req = lastEntry().req as Record<string, unknown>
    expect(req.method).toBe('POST')
    expect(req.body).toBe('[redacted]')
    expect(req.headers).toEqual({
      cookie: '[redacted]',
      authorization: '[redacted]',
    })
  })

  it('redacts the set-cookie response header', () => {
    createLogger({ service: 'web' }).info({
      res: { statusCode: 200, headers: { 'set-cookie': 'session=abc' } },
    })

    const res = lastEntry().res as { headers: Record<string, unknown> }
    expect(res.headers['set-cookie']).toBe('[redacted]')
  })

  it('redacts a password or token nested one level down', () => {
    createLogger({ service: 'web' }).info({
      user: { id: 'u1', password: 'hunter2' },
      session: { token: 't0k3n' },
    })

    const line = sink.lines.at(-1)
    expect(line).not.toContain('hunter2')
    expect(line).not.toContain('t0k3n')
    expect(lastEntry().user).toEqual({ id: 'u1', password: '[redacted]' })
  })

  it('redacts a password or token logged at the top level', () => {
    createLogger({ service: 'web' }).info({
      password: 'hunter2',
      token: 't0k3n',
    })

    const line = sink.lines.at(-1)
    expect(line).not.toContain('hunter2')
    expect(line).not.toContain('t0k3n')
  })

  it('scrubs a token query value from any field, and still redacts a token field (spec 0006)', () => {
    createLogger({ service: 'web' }).info(
      {
        url: '/tilbakestill-passord?token=abc123&x=1',
        nested: { link: 'https://x.no/tilbakestill-passord?token=secret' },
        token: 'raw',
      },
      'reset page',
    )
    const entry = lastEntry()
    expect(entry.url).toBe('/tilbakestill-passord?token=[redacted]&x=1')
    expect(entry.nested).toEqual({
      link: 'https://x.no/tilbakestill-passord?token=[redacted]',
    })
    expect(entry.token).toBe('[redacted]')
    expect(JSON.stringify(entry)).not.toMatch(/abc123|secret|raw/)
  })

  it('scrubs a token query value from the message and from a logged error (spec 0006)', () => {
    const log = createLogger({ service: 'web' })
    log.warn('GET /tilbakestill-passord?token=from-msg failed')
    expect(lastEntry().msg).toBe(
      'GET /tilbakestill-passord?token=[redacted] failed',
    )

    log.error(
      { err: new Error('fetch /tilbakestill-passord?token=from-err failed') },
      'request failed',
    )
    expect(JSON.stringify(lastEntry())).not.toContain('from-err')
    expect((lastEntry().err as { message: string }).message).toBe(
      'fetch /tilbakestill-passord?token=[redacted] failed',
    )
  })

  // The shapes `pg` (DatabaseError) and Drizzle (DrizzleQueryError, the pg error on `cause`) throw.
  class DrizzleQueryError extends Error {
    constructor(
      readonly query: string,
      readonly params: readonly string[],
      cause: Error,
    ) {
      super(`Failed query: ${query}\nparams: ${params}`, { cause })
    }
  }

  function constraintError(): Error {
    const pgError = Object.assign(
      new Error(
        'new row for relation "case_section" violates check constraint',
      ),
      {
        name: 'error',
        severity: 'ERROR',
        code: '23514',
        detail: 'Failing row contains (12345678901, Kjørte på rødt).',
        where: 'SQL statement "insert into case_section values (12345678901)"',
        table: 'case_section',
        constraint: 'case_section_body_check',
      },
    )
    const params = ['12345678901', 'Kjørte på rødt']
    return new DrizzleQueryError(
      'insert into "case_section" values ($1, $2)',
      params,
      pgError,
    )
  }

  it("keeps a failed query's row values out of the line, and its code and query in (#124)", () => {
    const log = createLogger({ service: 'web' })
    const error = constraintError()

    log.error({ err: error }, 'query failed')
    log.error({ err: error.cause }, 'query failed')

    for (const line of sink.lines) {
      expect(line).not.toContain('12345678901')
      expect(line).not.toContain('Kjørte på rødt')
    }
    const [drizzle, pg] = sink.lines.map(
      (line) => JSON.parse(line).err as Record<string, unknown>,
    )
    expect(drizzle).toMatchObject({
      type: 'DrizzleQueryError',
      query: 'insert into "case_section" values ($1, $2)',
    })
    expect(drizzle).not.toHaveProperty('params')
    expect(drizzle?.stack).toContain('caused by: ')
    expect(pg).toMatchObject({ code: '23514', table: 'case_section' })
    expect(pg).not.toHaveProperty('detail')
    expect(pg).not.toHaveProperty('where')
  })

  it('drops row values from an error nested in another, such as an AggregateError (#124)', () => {
    const error = constraintError()
    createLogger({ service: 'worker' }).error(
      { err: new AggregateError([error.cause], 'pool failed') },
      'query failed',
    )

    const line = sink.lines.at(-1)
    expect(line).not.toContain('12345678901')
    expect(line).not.toContain('Kjørte på rødt')
    expect(line).toContain('23514')
  })
})
