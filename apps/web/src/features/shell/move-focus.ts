import { useEffect, useState } from 'react'

export type MoveDirection = 'up' | 'down'

type Moved = { readonly itemId: string; readonly direction: MoveDirection }

// The id of a list item's "Flytt opp" or "Flytt ned" button.
export function moveButtonId(itemId: string, direction: MoveDirection): string {
  return `move-${itemId}-${direction}`
}

// "Flytt punkt n opp" on the first place (or "ned" on the last) removes the pressed button, so
// focus would fall to the document. After each move, focus goes to the moved item's button in
// the same direction, or to its other one at either end (issue 129).
export function useMoveFocus(): (
  itemId: string,
  direction: MoveDirection,
) => void {
  const [moved, setMoved] = useState<Moved | undefined>(undefined)
  useEffect(() => {
    if (!moved) return
    const other = moved.direction === 'up' ? 'down' : 'up'
    const target =
      document.getElementById(moveButtonId(moved.itemId, moved.direction)) ??
      document.getElementById(moveButtonId(moved.itemId, other))
    target?.focus()
    setMoved(undefined)
  }, [moved])
  return (itemId, direction) => setMoved({ itemId, direction })
}
