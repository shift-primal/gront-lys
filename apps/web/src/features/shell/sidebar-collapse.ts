import { useEffect, useState } from 'react'

const KEY = 'gront-lys.sidebar-collapsed'

// Whether the desktop sidebar shows icons only. A per browser convenience, so it lives in localStorage, which can be
// missing or blocked; the sidebar then simply starts expanded.
export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(KEY) === '1')
    } catch {
      // Storage blocked: keep the default.
    }
  }, [])

  function toggle() {
    setCollapsed((current) => {
      const next = !current
      try {
        localStorage.setItem(KEY, next ? '1' : '0')
      } catch {
        // Storage blocked: the choice lasts until the page reloads.
      }
      return next
    })
  }

  return [collapsed, toggle] as const
}
