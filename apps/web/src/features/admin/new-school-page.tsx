import { suggestSlug } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Field } from '@gront-lys/ui/field'
import { FieldMore } from '@gront-lys/ui/field-more'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { toast } from '@gront-lys/ui/toast'
import { useNavigate } from '@tanstack/react-router'
import { type FormEvent, useState } from 'react'
import { AdminBackLink } from './back-link'
import { DpaInputs } from './dpa-fields'
import {
  checkDisplayName,
  checkOrgNumber,
  checkSlug,
  type DpaValues,
  dpaErrors,
} from './form-words'
import { checkOrgNumber as countOrgNumber, createSchool } from './server'
import { refusalText } from './words'

type Errors = Partial<
  Record<'displayName' | 'slug' | 'orgNumber', string | undefined>
>

const noDpa: DpaValues = { signedOn: '', agreementVersion: '', signedBy: '' }

// /admin/skoler/ny (spec 0008, AC-5). The address is suggested from the name until you edit it
// yourself. An org number another school has is allowed, with a warning shown before the
// school is created.
export function NewSchoolPage() {
  const navigate = useNavigate()
  const [displayName, setDisplayName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [orgNumber, setOrgNumber] = useState('')
  const [dpa, setDpa] = useState(noDpa)
  const [errors, setErrors] = useState<Errors>({})
  const [dpaFieldErrors, setDpaFieldErrors] = useState<
    Partial<Record<keyof DpaValues, string>>
  >({})
  // The org number the shared number warning was shown for, so the next press goes ahead.
  const [warnedFor, setWarnedFor] = useState<string | undefined>()
  const [failure, setFailure] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)

  async function sharedWarning(value: string): Promise<boolean> {
    if (checkOrgNumber(value)) return false
    const answer = await countOrgNumber({ data: { orgNumber: value.trim() } })
    const shared = answer.ok && answer.value.sharedWith > 0
    setWarnedFor(shared ? value.trim() : undefined)
    return shared
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFailure(undefined)
    const found: Errors = {
      displayName: checkDisplayName(displayName),
      slug: checkSlug(slug),
      orgNumber: checkOrgNumber(orgNumber),
    }
    const foundDpa = dpaErrors(dpa, { optional: true })
    setErrors(found)
    setDpaFieldErrors(foundDpa)
    if (Object.values({ ...found, ...foundDpa }).some(Boolean)) return
    setBusy(true)
    try {
      const number = orgNumber.trim()
      if (warnedFor !== number && (await sharedWarning(number))) return
      const withDpa = dpa.signedOn !== ''
      const answer = await createSchool({
        data: {
          displayName,
          slug,
          orgNumber: number,
          dpa: withDpa ? dpa : undefined,
        },
      })
      if (!answer.ok) {
        if (answer.error === 'invalid_slug' || answer.error === 'slug_taken') {
          setErrors({ slug: refusalText(answer.error) })
        } else if (answer.error === 'invalid_org_number') {
          setErrors({ orgNumber: refusalText(answer.error) })
        } else if (answer.error === 'date_in_future') {
          setDpaFieldErrors({ signedOn: refusalText(answer.error) })
        } else {
          setFailure(refusalText(answer.error))
        }
        return
      }
      toast({ title: m.school_created() })
      await navigate({
        to: '/admin/skoler/$schoolId',
        params: { schoolId: answer.value.schoolId },
      })
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <AdminBackLink />
      <PageHeader title={m.school_new_title()} lead={m.school_new_lead()} />
      <div className="max-w-text">
        <form
          method="post"
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => void submit(event)}
        >
          <Field
            label={m.school_field_name()}
            error={errors.displayName}
            required
          >
            <Input
              name="displayName"
              autoComplete="off"
              maxLength={120}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value)
                if (!slugEdited) setSlug(suggestSlug(e.target.value) ?? '')
              }}
            />
          </Field>
          <Field
            label={m.school_field_slug()}
            hint={m.school_field_slug_hint()}
            error={errors.slug}
            required
          >
            <Input
              name="slug"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={48}
              value={slug}
              onChange={(e) => {
                setSlug(e.target.value)
                setSlugEdited(true)
              }}
            />
          </Field>
          <Field
            label={m.school_field_org_number()}
            hint={m.school_field_org_number_hint()}
            error={errors.orgNumber}
            required
          >
            <Input
              name="orgNumber"
              inputMode="numeric"
              autoComplete="off"
              maxLength={9}
              value={orgNumber}
              onChange={(e) => {
                setOrgNumber(e.target.value)
                setWarnedFor(undefined)
              }}
              onBlur={() => void sharedWarning(orgNumber).catch(() => false)}
            />
          </Field>
          <InlineStatus tone="warning">
            {warnedFor !== undefined && warnedFor === orgNumber.trim()
              ? m.school_warning_shared_org_number()
              : undefined}
          </InlineStatus>
          <FieldMore
            label={m.meld_more()}
            note={m.meld_more_optional()}
            forceOpen={
              Object.values(dpa).some((value) => value !== '') ||
              Object.values(dpaFieldErrors).some(Boolean)
            }
          >
            <fieldset className="flex flex-col gap-6">
              <legend className="mb-3 font-semibold">
                {m.school_dpa_optional()}
              </legend>
              <DpaInputs
                values={dpa}
                errors={dpaFieldErrors}
                onChange={setDpa}
              />
            </fieldset>
          </FieldMore>
          <InlineStatus tone="danger">{failure}</InlineStatus>
          <div>
            <Button type="submit" disabled={busy}>
              {busy ? m.school_new_busy() : m.school_new_submit()}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
