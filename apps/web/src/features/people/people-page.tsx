import {
  type AssignableRole,
  assignableRoles,
  type InviteMemberForm,
  inviteMemberForm,
} from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { Avatar, initialsOf } from '@gront-lys/ui/avatar'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { Ellipsis } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@gront-lys/ui/menu'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { Switch } from '@gront-lys/ui/switch'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { stepUpCancelled, useStepUp } from '#/features/account/step-up'
import { fieldMessage } from '#/features/cases/form-errors'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import { useDraftOpen } from '#/features/drafts/use-draft-reopen'
import { OnceLink } from '#/features/invite/once-link'
import type { Person } from './actions'
import {
  changeMemberRole,
  deactivateMember,
  inviteMember,
  reactivateMember,
  resendMemberInvite,
  resetMemberTwoFactor,
  sendMemberReset,
  withdrawMemberInvite,
} from './server'
import { refusalText, roleWord, stateWords } from './words'

// /s/<slug>/personer (spec 0010, AC-1 to AC-5): the school's people by name, with their role and
// status, for the active faglig leder only, as rows (spec 0032, AC-11), each with its actions behind
// one button. No email and no role code on any row.
export function PeoplePage({
  schoolSlug,
  people,
  page,
  pageCount,
  showDeactivated,
  readOnly,
  emailEnabled,
}: {
  readonly schoolSlug: string
  readonly people: readonly Person[]
  readonly page: number
  readonly pageCount: number
  readonly showDeactivated: boolean
  readonly readOnly: boolean
  readonly emailEnabled: boolean
}) {
  const navigate = useNavigate()
  const [inviting, setInviting] = useState(false)
  // A new key per opening, so the dialog starts empty without a flash while it closes.
  const [inviteKey, setInviteKey] = useState(0)
  const actions = usePersonActions(schoolSlug)
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.people_title()}
        lead={m.people_lead()}
        actions={
          readOnly ? undefined : (
            <Button
              onClick={() => {
                setInviteKey((k) => k + 1)
                setInviting(true)
              }}
            >
              {m.people_invite_open()}
            </Button>
          )
        }
      />
      <Field layout="inline" label={m.people_show_deactivated()}>
        <Switch
          name="showDeactivated"
          checked={showDeactivated}
          onChange={(e) =>
            void navigate({
              to: '/s/$schoolSlug/personer',
              params: { schoolSlug },
              search: { visDeaktiverte: e.target.checked || undefined },
            })
          }
        />
      </Field>
      <ListRows aria-label={m.people_caption()}>
        {people.map((person) => (
          <PersonRow
            key={person.id}
            person={person}
            busy={actions.busy}
            emailEnabled={emailEnabled}
            onAction={(action) => actions.start({ person, action })}
          />
        ))}
      </ListRows>
      {pageCount > 1 ? (
        <Pages
          schoolSlug={schoolSlug}
          page={page}
          pageCount={pageCount}
          showDeactivated={showDeactivated}
        />
      ) : null}
      {readOnly ? null : (
        <InviteDialog
          key={inviteKey}
          schoolSlug={schoolSlug}
          open={inviting}
          onOpenChange={setInviting}
        />
      )}
      {actions.dialogs}
    </div>
  )
}

function PersonRow({
  person,
  busy,
  emailEnabled,
  onAction,
}: {
  readonly person: Person
  readonly busy: boolean
  readonly emailEnabled: boolean
  readonly onAction: (action: RowAction) => void
}) {
  const state = stateWords(person.state)
  const offered = rowActions.filter((action) => person.actions.includes(action))
  // The status is a word in the second line, beside the role; what an invite still waits for
  // (its expiry, the email's state) wraps under it.
  const meta = [
    roleWord(person.role),
    state.text,
    person.twoFactorEnabled ? m.people_two_factor_on() : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <ListRow
      lead={<Avatar initials={initialsOf(person.name)} size="sm" />}
      title={person.name}
      meta={meta}
      detail={state.details.length > 0 ? state.details.join(' · ') : undefined}
      trail={
        offered.length > 0 ? (
          <Menu>
            <MenuTrigger
              variant="ghost"
              iconOnly
              disabled={busy}
              aria-label={m.people_actions_for({ name: person.name })}
            >
              <Icon icon={Ellipsis} />
            </MenuTrigger>
            <MenuContent align="end">
              {offered.map((action) => {
                // Only the reset email needs email to work at all; an invite can still be a
                // link (AC-12), and a two factor reset works without its notice.
                const off = action === 'sendReset' && !emailEnabled
                return (
                  <MenuItem
                    key={action}
                    disabled={off}
                    onClick={() => onAction(action)}
                  >
                    {off
                      ? `${actionWord(action)} (${m.people_error_email_disabled()})`
                      : actionWord(action)}
                  </MenuItem>
                )
              })}
            </MenuContent>
          </Menu>
        ) : undefined
      }
    />
  )
}

// The row actions this page offers, in menu order (AC-5, AC-9 to AC-12).
const rowActions = [
  'resend',
  'copyLink',
  'withdraw',
  'changeRole',
  'sendReset',
  'resetTwoFactor',
  'deactivate',
  'reactivate',
] as const

type RowAction = (typeof rowActions)[number]

type Acting = { readonly person: Person; readonly action: RowAction }

function actionWord(action: RowAction): string {
  switch (action) {
    case 'resend':
      return m.people_resend_email()
    case 'copyLink':
      return m.people_resend_link()
    case 'withdraw':
      return m.people_withdraw()
    case 'changeRole':
      return m.people_change_role()
    case 'sendReset':
      return m.people_send_reset()
    case 'resetTwoFactor':
      return m.people_reset_two_factor()
    case 'deactivate':
      return m.people_deactivate()
    case 'reactivate':
      return m.people_reactivate()
  }
}

// The four that only confirm, then run (AC-9, AC-10, AC-12, spec 0014 AC-11).
const confirmed = {
  deactivate: {
    title: (name: string) => m.people_deactivate_title({ name }),
    text: () => m.people_deactivate_text(),
    busy: () => m.people_deactivate_busy(),
    done: () => m.people_deactivated_done(),
    variant: 'danger' as const,
    run: deactivateMember,
  },
  reactivate: {
    title: (name: string) => m.people_reactivate_title({ name }),
    text: () => m.people_reactivate_text(),
    busy: () => m.people_reactivate_busy(),
    done: () => m.people_reactivated_done(),
    variant: 'primary' as const,
    run: reactivateMember,
  },
  sendReset: {
    title: (name: string) => m.people_send_reset_title({ name }),
    text: () => m.people_send_reset_text(),
    busy: () => m.people_send_reset_busy(),
    done: () => m.people_reset_queued(),
    variant: 'primary' as const,
    run: sendMemberReset,
  },
  resetTwoFactor: {
    title: (name: string) => m.people_reset_two_factor_title({ name }),
    text: () => m.people_reset_two_factor_text(),
    busy: () => m.people_reset_two_factor_busy(),
    done: () => m.people_reset_two_factor_done(),
    variant: 'danger' as const,
    run: resetMemberTwoFactor,
  },
}

type ConfirmAction = keyof typeof confirmed

// What a picked row action does (AC-5). "Send på e-post igjen" runs at once and says where the
// email went; "Kopier ny lenke" shows its new link once in a dialog; "Trekk tilbake" asks first.
function usePersonActions(schoolSlug: string) {
  const router = useRouter()
  const [acting, setActing] = useState<Acting | undefined>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  // The raw link lives only in this state: shown once, never stored.
  const [link, setLink] = useState<string | undefined>()
  const [role, setRole] = useState<AssignableRole>('teacher')
  // Role change, deactivate, reactivate and both resets ask "Bekreft at det er deg" first when
  // the session was not confirmed in the last 10 minutes (spec 0014, AC-8).
  const stepUp = useStepUp()

  function done() {
    setActing(undefined)
    setLink(undefined)
    setFailure(undefined)
  }

  // One shape for every write that just runs and reports: the refusal stays in its dialog, a
  // success closes it with a toast and reloads the page. Each runs behind step up.
  async function run(
    call: () => Promise<{ ok: true } | { ok: false; error: string }>,
    title: string,
  ) {
    setBusy(true)
    setFailure(undefined)
    try {
      const answer = await stepUp.withStepUp(call)
      if (answer === stepUpCancelled) return
      if (!answer.ok) {
        setFailure(refusalText(answer.error))
        return
      }
      done()
      toast({ title })
      await router.invalidate()
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(false)
    }
  }

  async function resend(target: Acting, delivery: 'email' | 'link') {
    setBusy(true)
    const say = (title: string) =>
      delivery === 'email' ? toast({ title }) : setFailure(title)
    try {
      const answer = await resendMemberInvite({
        data: { slug: schoolSlug, memberId: target.person.id, delivery },
      })
      if (!answer.ok) {
        say(refusalText(answer.error))
        return
      }
      if (answer.value.kind === 'link') setLink(answer.value.link)
      else toast({ title: m.people_queued({ email: answer.value.email }) })
      await router.invalidate()
    } catch {
      say(m.admin_failed())
    } finally {
      setBusy(false)
    }
  }

  async function withdraw(target: Acting) {
    setBusy(true)
    setFailure(undefined)
    try {
      const answer = await withdrawMemberInvite({
        data: { slug: schoolSlug, memberId: target.person.id },
      })
      if (!answer.ok) {
        setFailure(refusalText(answer.error))
        return
      }
      done()
      toast({ title: m.people_withdrawn() })
      await router.invalidate()
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(false)
    }
  }

  function start(next: Acting) {
    setFailure(undefined)
    setLink(undefined)
    if (next.action === 'resend') {
      void resend(next, 'email')
      return
    }
    if (next.action === 'changeRole') {
      // The dialog opens on a role that is a real change from the one they hold.
      setRole(assignableRoles.find((r) => r !== next.person.role) ?? 'teacher')
    }
    setActing(next)
    if (next.action === 'copyLink') void resend(next, 'link')
  }

  const close = (open: boolean) => {
    if (!open) done()
  }
  const name = acting?.person.name ?? ''

  const dialogs = (
    <>
      <Dialog
        open={acting?.action === 'copyLink'}
        onOpenChange={close}
        title={m.people_link_title({ name })}
        footer={
          <Button variant="secondary" onClick={done}>
            {m.people_invite_done()}
          </Button>
        }
      >
        {link ? <OnceLink link={link} /> : null}
        {busy ? <p>{m.leader_resend_link_busy()}</p> : null}
        <InlineStatus tone="danger">{failure}</InlineStatus>
      </Dialog>
      <Dialog
        open={acting?.action === 'changeRole'}
        onOpenChange={close}
        title={m.people_change_role_title({ name })}
        footer={
          <>
            <Button variant="secondary" onClick={done}>
              {m.ui_cancel()}
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                acting &&
                void run(
                  () =>
                    changeMemberRole({
                      data: {
                        slug: schoolSlug,
                        memberId: acting.person.id,
                        to: role,
                      },
                    }),
                  m.people_change_role_done(),
                )
              }
            >
              {busy ? m.people_change_role_busy() : m.people_change_role()}
            </Button>
          </>
        }
      >
        <Field label={m.people_field_role()} required>
          <Select
            name="to"
            value={role}
            onChange={(e) =>
              setRole(
                assignableRoles.find((r) => r === e.target.value) ?? 'teacher',
              )
            }
          >
            {assignableRoles.map((r) => (
              <option key={r} value={r}>
                {roleWord(r)}
              </option>
            ))}
          </Select>
        </Field>
        <InlineStatus tone="danger">{failure}</InlineStatus>
        {acting?.action === 'changeRole' ? stepUp.dialog : null}
      </Dialog>
      {(Object.keys(confirmed) as ConfirmAction[]).map((kind) => {
        const words = confirmed[kind]
        return (
          <Dialog
            key={kind}
            open={acting?.action === kind}
            onOpenChange={close}
            title={words.title(name)}
            description={words.text()}
            footer={
              <>
                <Button variant="secondary" onClick={done}>
                  {m.ui_cancel()}
                </Button>
                <Button
                  variant={words.variant}
                  disabled={busy}
                  onClick={() =>
                    acting &&
                    void run(
                      () =>
                        words.run({
                          data: {
                            slug: schoolSlug,
                            memberId: acting.person.id,
                          },
                        }),
                      words.done(),
                    )
                  }
                >
                  {busy ? words.busy() : actionWord(kind)}
                </Button>
              </>
            }
          >
            <InlineStatus tone="danger">{failure}</InlineStatus>
            {acting?.action === kind ? stepUp.dialog : null}
          </Dialog>
        )
      })}
      <Dialog
        open={acting?.action === 'withdraw'}
        onOpenChange={close}
        title={m.people_withdraw_title({ name })}
        description={m.people_withdraw_text()}
        footer={
          <>
            <Button variant="secondary" onClick={done}>
              {m.ui_cancel()}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => acting && void withdraw(acting)}
            >
              {busy ? m.people_withdraw_busy() : m.people_withdraw()}
            </Button>
          </>
        }
      >
        <InlineStatus tone="danger">{failure}</InlineStatus>
      </Dialog>
    </>
  )
  return { start, busy, dialogs }
}

function Pages({
  schoolSlug,
  page,
  pageCount,
  showDeactivated,
}: {
  readonly schoolSlug: string
  readonly page: number
  readonly pageCount: number
  readonly showDeactivated: boolean
}) {
  const search = (side: number) => ({
    side,
    visDeaktiverte: showDeactivated || undefined,
  })
  return (
    <nav
      aria-label={m.admin_pages_label()}
      className="flex flex-wrap items-center gap-3"
    >
      {page > 1 ? (
        <Link
          to="/s/$schoolSlug/personer"
          params={{ schoolSlug }}
          search={search(page - 1)}
          className={buttonStyles({ variant: 'secondary' })}
        >
          {m.admin_page_previous()}
        </Link>
      ) : null}
      <span className="tabular-nums">
        {m.admin_page_of({ page, count: pageCount })}
      </span>
      {page < pageCount ? (
        <Link
          to="/s/$schoolSlug/personer"
          params={{ schoolSlug }}
          search={search(page + 1)}
          className={buttonStyles({ variant: 'secondary' })}
        >
          {m.admin_page_next()}
        </Link>
      ) : null}
    </nav>
  )
}

// What an invite answered: a link to copy once, or where the email was queued.
type Sent =
  | { readonly kind: 'link'; readonly link: string }
  | { readonly kind: 'emailed'; readonly email: string }

const emptyInvite: InviteMemberForm = {
  givenName: '',
  familyName: '',
  email: '',
  role: 'teacher',
}

// "Inviter person" (AC-3 to AC-5): the two reminders show without blocking. Email is the main
// way; "Lag lenke i stedet" makes a link instead. What was sent replaces the form: the link,
// shown once, or the address the email is queued to.
function InviteDialog({
  schoolSlug,
  open,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [failure, setFailure] = useState<string | undefined>()
  const [delivery, setDelivery] = useState<'email' | 'link'>('email')
  // The raw link lives only in this state: shown once, never stored (AC-5).
  const [sent, setSent] = useState<Sent | undefined>()

  const form = useForm({
    defaultValues: emptyInvite,
    validators: { onSubmit: inviteMemberForm },
    onSubmitMeta: { delivery: 'email' as 'email' | 'link' },
    onSubmit: async ({ value, meta }) => {
      setFailure(undefined)
      const answer = await inviteMember({
        data: { ...value, slug: schoolSlug, delivery: meta.delivery },
      }).catch(() => undefined)
      if (!answer) {
        setFailure(m.admin_failed())
        return
      }
      if (!answer.ok) {
        setFailure(refusalText(answer.error))
        return
      }
      form.reset()
      setSent(answer.value)
      await router.invalidate()
    },
  })

  // The names and address survive a reload, and the dialog opens again (spec 0040).
  useDraftOpen(draftKeys.peopleDialog('invite'), () => onOpenChange(true))
  const draft = useDraft({
    formKey: draftKeys.peopleDialog('invite'),
    form,
    enabled: open,
  })

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.people_invite_title()}
      holdsUnsavedInput
      footer={
        sent ? (
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {m.people_invite_done()}
          </Button>
        ) : undefined
      }
    >
      {sent?.kind === 'link' ? <OnceLink link={sent.link} /> : null}
      {sent?.kind === 'emailed' ? (
        <InlineStatus tone="ok">
          {m.people_queued({ email: sent.email })}
        </InlineStatus>
      ) : null}
      <InlineStatus tone="info">
        {draft.restored && !sent ? m.draft_restored() : undefined}
      </InlineStatus>
      {sent ? null : (
        <form
          method="post"
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            setDelivery('email')
            void form.handleSubmit({ delivery: 'email' })
          }}
        >
          <form.Field name="givenName">
            {(field) => (
              <Field
                label={m.people_field_given_name()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Input
                  name={field.name}
                  autoComplete="off"
                  maxLength={120}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="familyName">
            {(field) => (
              <Field
                label={m.people_field_family_name()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Input
                  name={field.name}
                  autoComplete="off"
                  maxLength={120}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="email">
            {(field) => (
              <Field
                label={m.people_field_email()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Input
                  name={field.name}
                  type="email"
                  autoComplete="off"
                  maxLength={254}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="role">
            {(field) => (
              <Field label={m.people_field_role()} required>
                <Select
                  name={field.name}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) =>
                    field.handleChange(
                      assignableRoles.find((r) => r === e.target.value) ??
                        'teacher',
                    )
                  }
                >
                  {assignableRoles.map((role) => (
                    <option key={role} value={role}>
                      {roleWord(role)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <InlineStatus tone="info">{m.people_warning_approval()}</InlineStatus>
          <InlineStatus tone="info">{m.people_warning_notice()}</InlineStatus>
          <InlineStatus tone="danger">{failure}</InlineStatus>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <div className="flex flex-wrap gap-3">
                <Button type="submit" disabled={submitting}>
                  {submitting && delivery === 'email'
                    ? m.people_invite_email_busy()
                    : m.people_invite_email_submit()}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={submitting}
                  onClick={() => {
                    setDelivery('link')
                    void form.handleSubmit({ delivery: 'link' })
                  }}
                >
                  {submitting && delivery === 'link'
                    ? m.people_invite_link_busy()
                    : m.people_invite_link_submit()}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      )}
    </Dialog>
  )
}
