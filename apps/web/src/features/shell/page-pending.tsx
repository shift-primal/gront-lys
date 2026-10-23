import { SkeletonRows } from '@gront-lys/ui/skeleton'
import { UiStringsFromMessages } from './ui-strings'

// What a route shows while it loads for longer than 300ms (spec 0032, AC-22): three rows shaped
// like real rows. A faster load shows nothing, and once shown it stays 300ms, so it never flashes.
// It brings its own words: a route can be pending before the root has rendered the provider.
export function PagePending() {
  return (
    <UiStringsFromMessages>
      <div className="pt-5">
        <SkeletonRows />
      </div>
    </UiStringsFromMessages>
  )
}

// The root and the school layout draw the frame itself, so they show nothing while they load.
export function NoPending() {
  return null
}
