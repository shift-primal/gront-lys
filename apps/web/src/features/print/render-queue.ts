import { err, ok, type Result } from '@gront-lys/core/result'

// One render at a time per web process (spec 0036, AC-4): a PDF renders on the event loop, so two
// at once would slow every other request. A request waits at most `waitMs` for its turn, and a
// render gets `budgetMs` before the request gives up on it. A render that runs over keeps its turn
// until it really ends, so the next one never starts beside it.

export type QueueRefusal = 'busy' | 'over_budget'

export type RenderQueue = <T>(
  job: () => Promise<T>,
) => Promise<Result<T, QueueRefusal>>

// Resolves to false once `ms` pass, unless `settled` resolved first; the timer never outlives it.
function within(settled: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), ms)
  })
  return Promise.race([settled.then(() => true), late]).finally(() =>
    clearTimeout(timer),
  )
}

export function renderQueue(limits: {
  readonly waitMs: number
  readonly budgetMs: number
}): RenderQueue {
  let tail: Promise<void> = Promise.resolve()
  return async (job) => {
    const previous = tail
    let release = () => {}
    const mine = new Promise<void>((resolve) => {
      release = resolve
    })
    tail = previous.then(() => mine)
    if (!(await within(previous, limits.waitMs))) {
      // Given up: the turn passes on as soon as the one before it ends.
      void previous.then(release)
      return err('busy')
    }
    const running = job()
    void running.then(release, release)
    if (
      !(await within(
        running.catch(() => undefined),
        limits.budgetMs,
      ))
    ) {
      return err('over_budget')
    }
    return ok(await running)
  }
}
