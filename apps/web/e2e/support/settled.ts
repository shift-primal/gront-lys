import type { Page } from '@playwright/test'

// Overlays fade in over 150ms; wait for that so focus and contrast are read from the settled state.
// Base UI marks an overlay with data-starting-style for a frame before its transition starts, so a
// check that only looked at running animations could pass in that gap and read a half faded page.
// Endless animations (the Skeleton pulse on the styleguide) never finish, so they are not waited for.
export async function settled(page: Page) {
  await page.waitForFunction(
    () =>
      document.querySelector('[data-starting-style], [data-ending-style]') ===
        null &&
      document
        .getAnimations()
        .every(
          (animation) =>
            animation.effect?.getComputedTiming().iterations === Infinity,
        ),
  )
}

// A toast leaves on its own 8 seconds after it shows and fades out over 150ms. The toast manager
// lives above the routes, so a toast from the last save is still there on the next page, and its
// fade can start while axe reads that page: axe then measures the contrast of half faded text.
// `settled` cannot see a fade that has not started yet. The pointer over the toasts pauses their
// timers (Base UI), so they stay fully shown, and still checked, for the whole read; the function
// this returns moves the pointer away again, and the timers go on.
export async function holdToasts(page: Page): Promise<() => Promise<void>> {
  const [point] = await page
    .getByRole('region', { name: 'Meldinger' })
    .evaluateAll((regions) =>
      regions.flatMap((region) => {
        const box = region.getBoundingClientRect()
        return box.width > 0 && box.height > 0
          ? [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }]
          : []
      }),
    )
  if (!point) return async () => {}
  await page.mouse.move(point.x, point.y)
  return async () => {
    await page.mouse.move(0, 0)
  }
}
