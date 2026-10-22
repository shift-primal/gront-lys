import type { MemberRole } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { Avatar, initialsOf } from '@gront-lys/ui/avatar'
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
  MenuChoice,
  MenuChoices,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuHeading,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from '@gront-lys/ui/menu'
import { useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { roleLabel } from '#/features/account/labels'
import { mySchools } from '#/features/account/landing'
import {
  accessLabel,
  type PickerSchool,
} from '#/features/account/school-picker'
import { amISystemAdmin } from '#/features/account/system-admin'
import { signOut } from '#/features/auth/client'
import { useReportProblem } from './report-problem'
import { useThemeChoice } from './theme-menu'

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

// The signed in person's menu behind the account button in the header (spec 0032, AC-5): their
// name and role in the open school, Konto, Tema (Lys, Mørk, System), and for a person in two or
// more schools "Bytt skole" with the open school checked (scope #14; outside a school the same
// list as plain links), then Administrasjon for a system admin only (spec 0008, AC-16), "Meld fra
// om et problem" for everyone (spec 0031, AC-1) and Logg ut (spec 0006, AC-6). Switching opens
// the other school's I dag in the same session, so there is no new sign in. The button shows the
// member's initials in a school, else a person icon.
export function AccountMenu({
  schoolSlug,
  person,
  side = 'bottom',
  align = 'end',
}: {
  readonly schoolSlug?: string
  readonly person?: {
    readonly name: string | undefined
    readonly role: MemberRole
  }
  readonly side?: 'top' | 'bottom'
  readonly align?: 'start' | 'end'
}) {
  const [theme, chooseTheme] = useThemeChoice()
  const router = useRouter()
  const [admin, setAdmin] = useState(false)
  const [schools, setSchools] = useState<readonly PickerSchool[]>([])
  const openReport = useReportProblem()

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

  // The school's I dag, as the picker links; the school layout shows the paused notice or the
  // read only banner itself.
  function switchTo(slug: unknown) {
    if (typeof slug !== 'string' || slug === schoolSlug) return
    if (!schools.some((school) => school.slug === slug)) return
    void router.navigate({
      to: '/s/$schoolSlug/i-dag',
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
    <Menu onOpenChange={(open) => open && loadSchools()}>
      <MenuTrigger
        variant={person ? 'avatar' : 'ghost'}
        iconOnly
        // The initials are the button's visible text, so its name holds them (WCAG 2.5.3).
        aria-label={
          person
            ? m.account_menu_initials({
                initials: initialsOf(person.name ?? ''),
              })
            : m.account_menu()
        }
      >
        {person ? (
          <Avatar initials={initialsOf(person.name ?? '')} />
        ) : (
          <Icon icon={CircleUser} />
        )}
      </MenuTrigger>
      <MenuContent side={side} align={align}>
        {person ? (
          <MenuHeading
            title={person.name ?? m.account_menu_unnamed()}
            meta={roleLabel(person.role)}
          />
        ) : null}
        <MenuItem onClick={() => void router.navigate({ to: '/konto' })}>
          <Icon icon={User} />
          {m.account_menu_account()}
        </MenuItem>
        <MenuChoices
          label={m.theme_menu_section()}
          value={theme}
          onValueChange={chooseTheme}
        >
          <MenuChoice value="light">{m.theme_light()}</MenuChoice>
          <MenuChoice value="dark">{m.theme_dark()}</MenuChoice>
          <MenuChoice value="system">{m.theme_system()}</MenuChoice>
        </MenuChoices>
        <MenuSeparator />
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
        {admin ? (
          <MenuItem onClick={() => void router.navigate({ to: '/admin' })}>
            <Icon icon={ShieldCheck} />
            {m.account_menu_admin()}
          </MenuItem>
        ) : null}
        <MenuItem onClick={openReport}>
          <Icon icon={MessageSquareWarning} />
          {m.support_report_open()}
        </MenuItem>
        <MenuItem onClick={() => void signOut()}>
          <Icon icon={LogOut} />
          {m.sign_out()}
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}
