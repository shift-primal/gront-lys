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
