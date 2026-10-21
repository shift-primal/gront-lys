import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import {
  CircleUser,
  LogOut,
  MessageSquareWarning,
  ShieldCheck,
  User,
} from '@gront-lys/ui/icons'
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from '@gront-lys/ui/menu'
import { useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { mySchools } from '#/features/account/landing'
import {
  accessLabel,
  type PickerSchool,
} from '#/features/account/school-picker'
import { amISystemAdmin } from '#/features/account/system-admin'
import { signOut } from '#/features/auth/client'
import { ReportDialog } from '#/features/support/report-dialog'

// Asked once per page load: every sign in and sign out loads the page in full, so the answer
// never outlives the account it was asked for.
let adminOnce: Promise<boolean> | undefined

function isAdmin(): Promise<boolean> {
  adminOnce ??= amISystemAdmin({ data: {} })
    .then((answer) => answer.ok && answer.value)
    .catch(() => {
      adminOnce = undefined
      return false
    })
  return adminOnce
}

// Asked when the menu mounts and again each time it opens, not once per page load: accepting an
// invite adds a school without a full load, and a failed ask is tried again on the next open. A
// refusal (signed out, two factor still to set up) lists none.
async function switchableSchools(): Promise<readonly PickerSchool[]> {
  try {
    const answer = await mySchools({ data: {} })
    return answer.ok ? answer.value : []
  } catch {
    return []
  }
}

// The signed in person's menu in the top bar: Konto and Logg ut (spec 0006, AC-6),
// Administrasjon for a system admin only (spec 0008, AC-16), "Meld fra om et problem" for
// everyone (spec 0031, AC-1), and for a person in two or more
// schools the school switcher, with the open school checked (scope #14); outside a school the
// same list as plain links. Switching opens the
// other school's inbox in the same session, so there is no new sign in.
export function AccountMenu({
  schoolSlug,
  side = 'bottom',
  align = 'end',
}: {
  readonly schoolSlug?: string
  readonly side?: 'top' | 'bottom'
  readonly align?: 'start' | 'end'
}) {
  const router = useRouter()
  const [admin, setAdmin] = useState(false)
  const [schools, setSchools] = useState<readonly PickerSchool[]>([])
  const [reporting, setReporting] = useState(false)

  const live = useRef(true)

  function loadSchools() {
    void switchableSchools().then((list) => {
      if (live.current) setSchools(list)
    })
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: asked once on mount; opening asks again
  useEffect(() => {
    live.current = true
    void isAdmin().then((yes) => {
      if (live.current) setAdmin(yes)
    })
    loadSchools()
    return () => {
      live.current = false
    }
  }, [])

  // The school's inbox, as the picker links; the school layout shows the paused notice or the
  // read only banner itself.
  function switchTo(slug: unknown) {
    if (typeof slug !== 'string' || slug === schoolSlug) return
    if (!schools.some((school) => school.slug === slug)) return
    void router.navigate({
      to: '/s/$schoolSlug/innboks',
      params: { schoolSlug: slug },
    })
  }

  const schoolLabel = (school: PickerSchool) => (
    <span className="flex min-w-0 flex-col py-1">
      <span className="truncate">{school.displayName}</span>
      {school.access === 'full' ? null : (
        <span className="text-sm text-text-muted">
          {accessLabel(school.access)}
        </span>
      )}
    </span>
  )

  return (
    <>
      <Menu onOpenChange={(open) => open && loadSchools()}>
        <MenuTrigger variant="ghost" iconOnly aria-label={m.account_menu()}>
          <Icon icon={CircleUser} />
        </MenuTrigger>
        <MenuContent side={side} align={align}>
          {schools.length > 1 && schoolSlug ? (
            <>
              <MenuRadioGroup value={schoolSlug} onValueChange={switchTo}>
                <MenuGroupLabel>{m.account_menu_schools()}</MenuGroupLabel>
                {schools.map((school) => (
                  <MenuRadioItem
                    key={school.slug}
                    value={school.slug}
                    closeOnClick
                  >
                    {schoolLabel(school)}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
              <MenuSeparator />
            </>
          ) : null}
          {schools.length > 1 && !schoolSlug ? (
            // Outside a school (Konto, Velg skole) nothing is open, so these are plain links.
            <>
              <MenuGroup>
                <MenuGroupLabel>{m.account_menu_schools()}</MenuGroupLabel>
                {schools.map((school) => (
                  <MenuItem
                    key={school.slug}
                    onClick={() => switchTo(school.slug)}
                  >
                    {schoolLabel(school)}
                  </MenuItem>
                ))}
              </MenuGroup>
              <MenuSeparator />
            </>
          ) : null}
          <MenuItem onClick={() => void router.navigate({ to: '/konto' })}>
            <Icon icon={User} />
            {m.account_menu_account()}
          </MenuItem>
          {admin ? (
            <MenuItem onClick={() => void router.navigate({ to: '/admin' })}>
              <Icon icon={ShieldCheck} />
              {m.account_menu_admin()}
            </MenuItem>
          ) : null}
          <MenuItem onClick={() => setReporting(true)}>
            <Icon icon={MessageSquareWarning} />
            {m.support_report_open()}
          </MenuItem>
          <MenuItem onClick={() => void signOut()}>
            <Icon icon={LogOut} />
            {m.sign_out()}
          </MenuItem>
        </MenuContent>
      </Menu>
      <ReportDialog
        open={reporting}
        onOpenChange={setReporting}
        schoolSlug={schoolSlug}
      />
    </>
  )
}
