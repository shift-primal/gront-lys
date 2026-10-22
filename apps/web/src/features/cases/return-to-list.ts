import { useNavigate, useSearch } from '@tanstack/react-router'
import type { SplitSearch } from './split-search'

// After a move that hides the case from the viewer (`visible: false`), back to the list the record
// was opened from (`fra`, spec 0032 AC-16), its filters kept; in Saker the row folds away.
export function useReturnToList(schoolSlug: string) {
  const navigate = useNavigate()
  const search: SplitSearch = useSearch({ strict: false })
  return async () => {
    const { fra, ...rest } = search
    if (fra === 'i-dag') {
      await navigate({ to: '/s/$schoolSlug/i-dag', params: { schoolSlug } })
    } else if (fra === 'moter') {
      await navigate({
        to: '/s/$schoolSlug/moter',
        params: { schoolSlug },
        search: rest as never,
      })
    } else {
      await navigate({
        to: '/s/$schoolSlug/saker',
        params: { schoolSlug },
        search: rest,
      })
    }
  }
}
