import { PgDialect } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
import { nullOrTupleIn, oneOf, tupleIn } from '../../src/schema/sql.ts'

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

describe('nullOrTupleIn (spec 0018, AC-1)', () => {
  it('allows null or a listed pair', () => {
    expect(
      render(
        nullOrTupleIn(
          'category',
          ['type', 'category'],
          [['deviation', 'near_miss']],
        ),
      ),
    ).toBe(
      "category is null or (type, category) in (('deviation', 'near_miss'))",
    )
  })

  it('stays valid SQL when no type lists a category: only null passes', () => {
    expect(render(nullOrTupleIn('category', ['type', 'category'], []))).toBe(
      'category is null',
    )
  })
})
