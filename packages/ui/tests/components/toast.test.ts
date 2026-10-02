import { beforeEach, describe, expect, it, vi } from 'vitest'

// The toast manager is Base UI's queue, the boundary of this module; we watch what `toast()` puts on it.
const add = vi.hoisted(() => vi.fn((_toast: Record<string, unknown>) => 'id-1'))
vi.mock('@base-ui/react/toast', () => ({
  Toast: { createToastManager: () => ({ add }) },
}))

const { toast } = await import('../../src/components/toast')

// covers: AC-7 (a toast stays at least 8 seconds and is announced politely)
describe('toast', () => {
  beforeEach(() => {
    add.mockClear()
  })

  it('stays 8 seconds when no time is given', () => {
    toast({ title: 'Utkast lagret' })
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ timeout: 8000 }))
  })

  it('never stays shorter than 8 seconds, even when a caller asks for less', () => {
    toast({ title: 'Utkast lagret', timeout: 3000 })
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ timeout: 8000 }))
  })

  it('keeps a longer time when a caller asks for one', () => {
    toast({ title: 'Utkast lagret', timeout: 12_000 })
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: 12_000 }),
    )
  })

  it('is low priority, so screen readers announce it politely', () => {
    toast({ title: 'Utkast lagret' })
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ priority: 'low' }),
    )
  })

  it('passes the title and the description through, and answers with the toast id', () => {
    const id = toast({ title: 'Utkast lagret', description: 'Kl. 10.15' })
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Utkast lagret',
        description: 'Kl. 10.15',
      }),
    )
    expect(id).toBe('id-1')
  })
})
