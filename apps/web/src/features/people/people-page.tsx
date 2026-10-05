import {
  type InviteMemberForm,
  inviteMemberForm,
  schoolRoles,
} from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { Switch } from '@gront-lys/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import { useForm } from '@tanstack/react-form'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { fieldMessage } from '#/features/cases/form-errors'
import { OnceLink } from '#/features/invite/once-link'
import type { Person } from './actions'
import { inviteMember } from './server'
import { refusalText, roleWord, stateWords } from './words'

// /s/<slug>/personer (spec 0010, AC-1 to AC-5): the school's people by name, with their role and
// status, for the active faglig leder only. No email and no role code on any row.
export function PeoplePage({
  schoolSlug,
  people,
  page,
  pageCount,
  showDeactivated,
  readOnly,
}: {
  readonly schoolSlug: string
  readonly people: readonly Person[]
  readonly page: number
  readonly pageCount: number
  readonly showDeactivated: boolean
  readonly readOnly: boolean
}) {
  const navigate = useNavigate()
  const [inviting, setInviting] = useState(false)
  // A new key per opening, so the dialog starts empty without a flash while it closes.
  const [inviteKey, setInviteKey] = useState(0)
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
      <Table caption={m.people_caption()}>
        <TableHead>
          <tr>
            <TableHeaderCell>{m.people_col_name()}</TableHeaderCell>
            <TableHeaderCell>{m.people_col_role()}</TableHeaderCell>
            <TableHeaderCell>{m.people_col_status()}</TableHeaderCell>
          </tr>
        </TableHead>
        <TableBody>
          {people.map((person) => (
            <PersonRow key={person.id} person={person} />
          ))}
        </TableBody>
      </Table>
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
    </div>
  )
}

function PersonRow({ person }: { readonly person: Person }) {
  const state = stateWords(person.state)
  return (
    <TableRow>
      <TableCell label={m.people_col_name()} header>
        {person.name}
      </TableCell>
      <TableCell label={m.people_col_role()}>{roleWord(person.role)}</TableCell>
      <TableCell label={m.people_col_status()}>
        <span className="flex flex-col items-start gap-1">
          <Badge tone={state.tone}>{state.text}</Badge>
          {state.details.map((detail) => (
            <span key={detail} className="text-sm text-text-muted">
              {detail}
            </span>
          ))}
        </span>
      </TableCell>
    </TableRow>
  )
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
      <span>{m.admin_page_of({ page, count: pageCount })}</span>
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

const emptyInvite: InviteMemberForm = {
  givenName: '',
  familyName: '',
  email: '',
  role: 'teacher',
}

// "Inviter person" (AC-3 to AC-5): the two reminders show without blocking, and a made link
// replaces the form, shown once.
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
  // The raw link lives only in this state: shown once, never stored (AC-5).
  const [link, setLink] = useState<string | undefined>()

  const form = useForm({
    defaultValues: emptyInvite,
    validators: { onSubmit: inviteMemberForm },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const answer = await inviteMember({
        data: { ...value, slug: schoolSlug },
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
      setLink(answer.value.link)
      await router.invalidate()
    },
  })

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.people_invite_title()}
      holdsUnsavedInput
      footer={
        link ? (
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {m.people_invite_done()}
          </Button>
        ) : undefined
      }
    >
      {link ? (
        <OnceLink link={link} />
      ) : (
        <form
          method="post"
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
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
                      schoolRoles.find((r) => r === e.target.value) ??
                        'teacher',
                    )
                  }
                >
                  {schoolRoles.map((role) => (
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
                  {submitting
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
