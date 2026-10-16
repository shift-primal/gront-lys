import type { Page } from '@playwright/test'

// Overlays fade in over 150ms; wait for that so focus and contrast are read from the settled state.
// A fixed wait races a slow runner, so this waits until every finite animation is done.
// Endless animations (the Skeleton pulse on the styleguide) never finish, so they are not waited for.
export async function settled(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.effect?.getComputedTiming().iterations === Infinity,
      ),
  )
}
