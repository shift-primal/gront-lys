import { createContext, type ReactNode, useContext, useEffect } from 'react'
import { pruneDrafts } from './storage'

const MemberContext = createContext<string | undefined>(undefined)

// The member whose drafts the school's forms keep (spec 0040, AC-7). The school layout sets it;
// outside a school there is none, so sign in, account and invite forms keep nothing (AC-8).
// Each school page load removes the expired drafts.
export function DraftMember({
  memberId,
  children,
}: {
  readonly memberId: string
  readonly children: ReactNode
}) {
  useEffect(() => {
    pruneDrafts(Date.now())
  }, [])
  return <MemberContext value={memberId}>{children}</MemberContext>
}

export function useDraftMember(): string | undefined {
  return useContext(MemberContext)
}
