import { PgDialect } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
import { oneOf, tupleIn } from '../../src/schema/sql.ts'

const dialect = new PgDialect()
const render = (s: Parameters<PgDialect['sqlToQuery']>[0]) =>
  dialect.sqlToQuery(s).sql

describe('tupleIn (AC-1, AC-4)', () => {
  it('lists each row as a quoted tuple for the generated CHECK', () => {
    expect(
      render(
        tupleIn(
          ['type', 'step', 'stage'],
          [
            ['deviation', 'reported', 'new'],
            ['deviation', 'closed', 'closed'],
          ],
        ),
      ),
    ).toBe(
      "(type, step, stage) in (('deviation', 'reported', 'new'), ('deviation', 'closed', 'closed'))",
    )
  })
})

describe('oneOf', () => {
  it('lists each value quoted for the generated CHECK', () => {
    expect(render(oneOf('type', ['deviation', 'inspection']))).toBe(
      "type in ('deviation', 'inspection')",
    )
  })
})
