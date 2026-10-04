import { inviteLeaderForm } from '@gront-lys/core/platform'
import type { AdminSchool } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { toast } from '@gront-lys/ui/toast'
import { Link, useRouter } from '@tanstack/react-router'
import { type FormEvent, useId, useState } from 'react'
import { DpaInputs } from './dpa-fields'
import { checkWith, type DpaValues, dpaErrors } from './form-words'
import { LeaderLine } from './school-list'
import { inviteLeader, recordDpa } from './server'
import { dateText, leaderWords, refusalText, schoolStatusWord } from './words'

// /admin/skoler/<id> (spec 0008, AC-6, AC-7, AC-8): the school's facts, its data processing
// agreement, and the first faglig leder's invite. The slug and org number are not editable here.
export function SchoolAdminPage({ school }: { readonly school: AdminSchool }) {
  const status = schoolStatusWord(school.status)
  return (
    <>
      <p>
        <Link to="/admin">{m.admin_back()}</Link>
      </p>
      <PageHeader title={school.displayName} />
      <Card className="max-w-text">
        <DescriptionList
          items={[
            { term: m.admin_col_slug(), detail: school.slug },
            { term: m.admin_col_org_number(), detail: school.orgNumber },
            {
              term: m.admin_col_status(),
              detail: <Badge tone={status.tone}>{status.text}</Badge>,
            },
          ]}
        />
      </Card>
      <DpaSection school={school} />
      <LeaderSection school={school} />
    </>
  )
}

function DpaSection({ school }: { readonly school: AdminSchool }) {
  const router = useRouter()
  const headingId = useId()
  const [values, setValues] = useState<DpaValues>(
    school.dpa ?? { signedOn: '', agreementVersion: '', signedBy: '' },
  )
  const [errors, setErrors] = useState<
    Partial<Record<keyof DpaValues, string>>
  >({})
  const [failure, setFailure] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const closed = school.status === 'closed'

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFailure(undefined)
    const found = dpaErrors(values, { optional: false })
    setErrors(found)
    if (Object.values(found).some(Boolean)) return
    setBusy(true)
    try {
      const answer = await recordDpa({
        data: { ...values, schoolId: school.id, version: school.version },
      })
      if (!answer.ok) {
        if (answer.error === 'date_in_future') {
          setErrors({ signedOn: refusalText(answer.error) })
        } else setFailure(refusalText(answer.error))
        return
      }
      toast({ title: m.dpa_saved() })
      await router.invalidate()
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-xl font-semibold">
        {m.dpa_title()}
      </h2>
      <p className="text-text-muted">
        {school.dpa
          ? m.dpa_summary({
              date: dateText(school.dpa.signedOn),
              signedBy: school.dpa.signedBy,
              version: school.dpa.agreementVersion,
            })
          : m.dpa_lead()}
      </p>
      {closed ? null : (
        <Card className="max-w-text">
          <form
            method="post"
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(event) => void submit(event)}
          >
            <DpaInputs values={values} errors={errors} onChange={setValues} />
            <InlineStatus tone="danger">{failure}</InlineStatus>
            <div>
              <Button type="submit" disabled={busy}>
                {busy ? m.dpa_busy() : m.dpa_submit()}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </section>
  )
}

type InviteValues = {
  readonly givenName: string
  readonly familyName: string
  readonly email: string
}

const emptyInvite: InviteValues = { givenName: '', familyName: '', email: '' }

function LeaderSection({ school }: { readonly school: AdminSchool }) {
  const router = useRouter()
  const headingId = useId()
  const [values, setValues] = useState(emptyInvite)
  const [errors, setErrors] = useState<
    Partial<Record<keyof InviteValues, string>>
  >({})
  const [failure, setFailure] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  // The raw link lives only in this state: shown once, never stored (AC-8).
  const [link, setLink] = useState<string | undefined>()
  const canInvite = school.leader.kind === 'none' && school.status !== 'closed'

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFailure(undefined)
    const shape = inviteLeaderForm.shape
    const found = {
      givenName: checkWith(shape.givenName, values.givenName),
      familyName: checkWith(shape.familyName, values.familyName),
      email: checkWith(shape.email, values.email),
    }
    setErrors(found)
    if (Object.values(found).some(Boolean)) return
    setBusy(true)
    try {
      const answer = await inviteLeader({
        data: { ...values, schoolId: school.id },
      })
      if (!answer.ok) {
        setFailure(refusalText(answer.error))
        return
      }
      setValues(emptyInvite)
      setLink(answer.value.link)
      await router.invalidate()
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-xl font-semibold">
        {m.leader_title()}
      </h2>
      <LeaderLine words={leaderWords(school.leader)} />
      {link ? <OnceLink link={link} /> : null}
      {canInvite ? (
        <Card className="max-w-text">
          <form
            method="post"
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(event) => void submit(event)}
          >
            <p className="text-text-muted">{m.leader_invite_lead()}</p>
            <Field
              label={m.leader_field_given_name()}
              error={errors.givenName}
              required
            >
              <Input
                name="givenName"
                autoComplete="off"
                maxLength={120}
                value={values.givenName}
                onChange={(e) =>
                  setValues({ ...values, givenName: e.target.value })
                }
              />
            </Field>
            <Field
              label={m.leader_field_family_name()}
              error={errors.familyName}
              required
            >
              <Input
                name="familyName"
                autoComplete="off"
                maxLength={120}
                value={values.familyName}
                onChange={(e) =>
                  setValues({ ...values, familyName: e.target.value })
                }
              />
            </Field>
            <Field label={m.leader_field_email()} error={errors.email} required>
              <Input
                name="email"
                type="email"
                autoComplete="off"
                maxLength={254}
                value={values.email}
                onChange={(e) =>
                  setValues({ ...values, email: e.target.value })
                }
              />
            </Field>
            <InlineStatus tone="info">
              {m.leader_approval_notice()}
            </InlineStatus>
            <InlineStatus tone="danger">{failure}</InlineStatus>
            <div>
              <Button type="submit" disabled={busy}>
                {busy ? m.leader_invite_busy() : m.leader_invite_submit()}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}
    </section>
  )
}

// The link, once, with a copy button (AC-8). Leaving the page drops it for good.
function OnceLink({ link }: { readonly link: string }) {
  const [copyFailed, setCopyFailed] = useState(false)
  return (
    <Card className="flex max-w-text flex-col gap-4">
      <InlineStatus tone="warning">{m.leader_link_once()}</InlineStatus>
      <Field label={m.leader_link_label()}>
        <Input
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
        />
      </Field>
      <InlineStatus tone="danger">
        {copyFailed ? m.leader_link_copy_failed() : undefined}
      </InlineStatus>
      <div>
        <Button
          type="button"
          onClick={() => {
            navigator.clipboard
              .writeText(link)
              .then(() => {
                setCopyFailed(false)
                toast({ title: m.leader_link_copied() })
              })
              .catch(() => setCopyFailed(true))
          }}
        >
          {m.leader_link_copy()}
        </Button>
      </div>
    </Card>
  )
}
