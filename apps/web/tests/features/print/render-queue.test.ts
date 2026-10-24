import { describe, expect, it } from 'vitest'
import { renderQueue } from '#/features/print/render-queue'

// Spec 0036, AC-4: one render at a time, a bounded wait for a turn and a budget per render.
const later = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))

describe('the render queue', () => {
  it('runs one job at a time, in the order asked', async () => {
    const queue = renderQueue({ waitMs: 1000, budgetMs: 1000 })
    const order: string[] = []
    let running = 0
    let most = 0
    const job = (name: string) => async () => {
      running += 1
      most = Math.max(most, running)
      order.push(`start ${name}`)
      await later(20, undefined)
      order.push(`end ${name}`)
      running -= 1
      return name
    }
    const answers = await Promise.all([
      queue(job('a')),
      queue(job('b')),
      queue(job('c')),
    ])
    expect(answers).toEqual([
      { ok: true, value: 'a' },
      { ok: true, value: 'b' },
      { ok: true, value: 'c' },
    ])
    expect(most).toBe(1)
    expect(order).toEqual([
      'start a',
      'end a',
      'start b',
      'end b',
      'start c',
      'end c',
    ])
  })

  it('answers busy after waiting too long, and passes the turn on', async () => {
    const queue = renderQueue({ waitMs: 20, budgetMs: 1000 })
    const slow = queue(() => later(80, 'slow'))
    expect(await queue(() => later(1, 'late'))).toEqual({
      ok: false,
      error: 'busy',
    })
    expect(await slow).toEqual({ ok: true, value: 'slow' })
    expect(await queue(() => later(1, 'next'))).toEqual({
      ok: true,
      value: 'next',
    })
  })

  it('answers over_budget for a slow render, which keeps its turn until it really ends', async () => {
    const queue = renderQueue({ waitMs: 1000, budgetMs: 20 })
    let slowEnded = false
    const slow = queue(async () => {
      await later(60, undefined)
      slowEnded = true
    })
    const next = queue(async () => slowEnded)
    expect(await slow).toEqual({ ok: false, error: 'over_budget' })
    expect(await next).toEqual({ ok: true, value: true })
  })

  it('lets a failed render throw, and frees the turn', async () => {
    const queue = renderQueue({ waitMs: 1000, budgetMs: 1000 })
    await expect(
      queue(async () => {
        throw new Error('render failed')
      }),
    ).rejects.toThrow('render failed')
    expect(await queue(async () => 'after')).toEqual({
      ok: true,
      value: 'after',
    })
  })
})
