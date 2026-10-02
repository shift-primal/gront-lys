import { useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { MAIN_ID } from './skip-link'

// After a move to a different path, focus goes to `main` so screen reader and keyboard users start at the new page.
// Not on first load, and not on search or hash only changes, so filters and tabs keep their focus (spec 0005, AC-5).
export function RouteFocus() {
  const router = useRouter()
  useEffect(
    () =>
      router.subscribe('onResolved', ({ fromLocation, pathChanged }) => {
        if (!fromLocation || !pathChanged) return
        document.getElementById(MAIN_ID)?.focus({ preventScroll: true })
      }),
    [router],
  )
  return null
}
