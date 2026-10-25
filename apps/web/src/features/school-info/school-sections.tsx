import {
  schoolAddressFields,
  schoolAddressParts,
  schoolContactFields,
  schoolIdentityFields,
} from '@gront-lys/core/tenancy'
import type { SchoolInfo } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Dialog } from '@gront-lys/ui/dialog'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { useForm, useStore } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { type ReactNode, useRef, useState } from 'react'
import type { z } from 'zod'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import { EditableSection } from '#/features/shell/editable-section'
import {
  savePostalAddress,
  saveSchoolContact,
  saveSchoolIdentity,
  saveVisitAddress,
} from './server'
import { TextField } from './text-field'
import { sectionResult } from './words'

// The four sections of "Skolen" (spec 0011, AC-2): each reads on its own and saves on its own, with
// only its own fields. The page's `version` goes with the save (AC-9); a sibling's save reloads
// the page and so brings the new one.

type IdentityInput = z.input<typeof schoolIdentityFields>
type AddressInput = z.input<typeof schoolAddressFields>
type ContactInput = z.input<typeof schoolContactFields>

const empty = (value: string | undefined) => value ?? ''
const shown = (value: string | undefined) => value ?? m.schoolinfo_not_filled()

function ReadCard({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) {
  return <SectionBlock title={title}>{children}</SectionBlock>
}

const notice = () => (
  <InlineStatus tone="info">{m.schoolinfo_notice_hint()}</InlineStatus>
)

// "Navn og godkjenning" (AC-3, AC-4, AC-7).
export function IdentitySection({
  schoolSlug,
  info,
  readOnly,
}: {
  readonly schoolSlug: string
  readonly info: SchoolInfo
  readonly readOnly: boolean
}) {
  const router = useRouter()
  const startOf = (i: SchoolInfo): IdentityInput => ({
    displayName: i.displayName,
    legalName: empty(i.legalName),
    orgNumber: i.orgNumber,
    approvalReference: empty(i.approvalReference),
  })
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const [asking, setAsking] = useState<((yes: boolean) => void) | undefined>()
  const form = useForm({
    defaultValues: startOf(info),
    validators: { onSubmit: schoolIdentityFields },
    onSubmit: async ({ value }) => {
      const parsed = schoolIdentityFields.parse(value)
      // A new number can mean a new company (AC-4): only "Endre" saves.
      if (parsed.orgNumber !== info.orgNumber) {
        const yes = await new Promise<boolean>((resolve) =>
          setAsking(() => resolve),
        )
        setAsking(undefined)
        if (!yes) {
          answer.current = { ok: false, kind: 'error', message: '' }
          return
        }
      }
      const sent = await saveSchoolIdentity({
        data: { ...value, slug: schoolSlug, version: draft.base() },
      }).catch(() => undefined)
      answer.current = sectionResult(sent)
      if (answer.current.ok) {
        form.reset({
          displayName: parsed.displayName,
          legalName: empty(parsed.legalName),
          orgNumber: parsed.orgNumber,
          approvalReference: empty(parsed.approvalReference),
        })
        await router.invalidate()
      }
    },
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const draft = useDraft<number>({
    formKey: draftKeys.schoolSection('identity'),
    form,
    base: info.version,
    enabled: !readOnly,
  })

  async function save(): Promise<SectionSaveResult> {
    answer.current = undefined
    await form.handleSubmit()
    return (
      answer.current ?? {
        ok: false,
        kind: 'error',
        // An invalid form already shows its own words beside the fields.
        message: form.state.isValid ? m.admin_failed() : '',
      }
    )
  }

  const read = () => (
    <div className="flex flex-col gap-4">
      <DescriptionList
        items={[
          { term: m.schoolinfo_field_display_name(), detail: info.displayName },
          {
            term: m.schoolinfo_field_legal_name(),
            detail: shown(info.legalName),
          },
          { term: m.school_field_org_number(), detail: info.orgNumber },
          {
            term: m.schoolinfo_field_approval(),
            detail: shown(info.approvalReference),
          },
        ]}
      />
      {notice()}
    </div>
  )

  if (readOnly) {
    return <ReadCard title={m.schoolinfo_identity_heading()}>{read()}</ReadCard>
  }

  return (
    <>
      <EditableSection
        title={m.schoolinfo_identity_heading()}
        isDirty={dirty}
        labels={{ edit: m.schoolinfo_edit() }}
        renderRead={read}
        renderEdit={() => (
          <div className="flex flex-col gap-4">
            <form.Field name="displayName">
              {(field) => (
                <TextField
                  field={field}
                  label={m.schoolinfo_field_display_name()}
                  required
                  maxLength={120}
                />
              )}
            </form.Field>
            <form.Field name="legalName">
              {(field) => (
                <TextField
                  field={field}
                  label={m.schoolinfo_field_legal_name()}
                  hint={m.schoolinfo_field_legal_name_hint()}
                  maxLength={200}
                />
              )}
            </form.Field>
            <form.Field name="orgNumber">
              {(field) => (
                <TextField
                  field={field}
                  label={m.school_field_org_number()}
                  required
                  maxLength={20}
                  inputMode="numeric"
                />
              )}
            </form.Field>
            <form.Field name="approvalReference">
              {(field) => (
                <TextField
                  field={field}
                  label={m.schoolinfo_field_approval()}
                  hint={m.schoolinfo_field_approval_hint()}
                  maxLength={100}
                />
              )}
            </form.Field>
            {notice()}
          </div>
        )}
        restored={draft.restored}
        onSave={save}
        onKeepMine={() => {
          draft.againstNewest()
          return save()
        }}
        onCancel={() => form.reset(startOf(info))}
      />
      <Dialog
        open={asking !== undefined}
        onOpenChange={(open) => {
          if (!open) asking?.(false)
        }}
        title={m.schoolinfo_org_confirm_title()}
        description={m.schoolinfo_org_confirm_body()}
        footer={
          <>
            <Button variant="secondary" onClick={() => asking?.(false)}>
              {m.schoolinfo_cancel()}
            </Button>
            <Button onClick={() => asking?.(true)}>
              {m.schoolinfo_org_confirm_yes()}
            </Button>
          </>
        }
      />
    </>
  )
}

// "Forretningssted" and "Postadresse" (AC-5, AC-7): all three parts or none. The postal one can
// copy the saved place of business; nothing is linked afterwards.
export function AddressSection({
  schoolSlug,
  info,
  readOnly,
  kind,
}: {
  readonly schoolSlug: string
  readonly info: SchoolInfo
  readonly readOnly: boolean
  readonly kind: 'visit' | 'postal'
}) {
  const router = useRouter()
  const saved =
    kind === 'visit'
      ? {
          street: info.visitStreet,
          postcode: info.visitPostcode,
          city: info.visitCity,
        }
      : {
          street: info.postalStreet,
          postcode: info.postalPostcode,
          city: info.postalCity,
        }
  const startOf = (a: {
    readonly street?: string | undefined
    readonly postcode?: string | undefined
    readonly city?: string | undefined
  }): AddressInput => ({
    street: empty(a.street),
    postcode: empty(a.postcode),
    city: empty(a.city),
  })
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  // "All three or none" belongs to no field, and a form level issue would poison TanStack's field
  // check for good, so this one lives here and clears on the next save.
  const [partly, setPartly] = useState(false)
  const form = useForm({
    defaultValues: startOf(saved),
    validators: { onSubmit: schoolAddressParts },
    onSubmit: async ({ value }) => {
      const whole = schoolAddressFields.safeParse(value)
      setPartly(!whole.success)
      if (!whole.success) {
        answer.current = { ok: false, kind: 'error', message: '' }
        return
      }
      const parsed = whole.data
      const send = kind === 'visit' ? saveVisitAddress : savePostalAddress
      const sent = await send({
        data: { ...value, slug: schoolSlug, version: draft.base() },
      }).catch(() => undefined)
      answer.current = sectionResult(sent)
      if (answer.current.ok) {
        form.reset(startOf(parsed))
        await router.invalidate()
      }
    },
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const draft = useDraft<number>({
    formKey: draftKeys.schoolSection(kind),
    form,
    base: info.version,
    enabled: !readOnly,
  })
  const title =
    kind === 'visit'
      ? m.schoolinfo_visit_heading()
      : m.schoolinfo_postal_heading()

  async function save(): Promise<SectionSaveResult> {
    answer.current = undefined
    await form.handleSubmit()
    return (
      answer.current ?? {
        ok: false,
        kind: 'error',
        // An invalid form already shows its own words beside the fields.
        message: form.state.isValid ? m.admin_failed() : '',
      }
    )
  }

  const read = () => (
    <div className="flex flex-col gap-4">
      <DescriptionList
        items={[
          { term: m.schoolinfo_field_street(), detail: shown(saved.street) },
          {
            term: m.schoolinfo_field_postcode(),
            detail: shown(saved.postcode),
          },
          { term: m.schoolinfo_field_city(), detail: shown(saved.city) },
        ]}
      />
      {kind === 'visit' ? notice() : null}
    </div>
  )

  if (readOnly) return <ReadCard title={title}>{read()}</ReadCard>

  return (
    <EditableSection
      title={title}
      isDirty={dirty}
      labels={{ edit: m.schoolinfo_edit() }}
      renderRead={read}
      renderEdit={() => (
        <div className="flex flex-col gap-4">
          <InlineStatus tone="danger">
            {partly ? m.schoolinfo_error_address_incomplete() : undefined}
          </InlineStatus>
          {kind === 'postal' ? (
            <div>
              <Button
                variant="secondary"
                onClick={() =>
                  form.reset(
                    startOf({
                      street: info.visitStreet,
                      postcode: info.visitPostcode,
                      city: info.visitCity,
                    }),
                    { keepDefaultValues: true },
                  )
                }
              >
                {m.schoolinfo_same_as_visit()}
              </Button>
            </div>
          ) : null}
          <form.Field name="street">
            {(field) => (
              <TextField
                field={field}
                label={m.schoolinfo_field_street()}
                maxLength={200}
                autoComplete={
                  kind === 'visit' ? 'section-visit street-address' : 'off'
                }
              />
            )}
          </form.Field>
          <form.Field name="postcode">
            {(field) => (
              <TextField
                field={field}
                label={m.schoolinfo_field_postcode()}
                maxLength={4}
                inputMode="numeric"
              />
            )}
          </form.Field>
          <form.Field name="city">
            {(field) => (
              <TextField
                field={field}
                label={m.schoolinfo_field_city()}
                maxLength={100}
              />
            )}
          </form.Field>
          {kind === 'visit' ? notice() : null}
        </div>
      )}
      restored={draft.restored}
      onSave={save}
      onKeepMine={() => {
        draft.againstNewest()
        return save()
      }}
      onCancel={() => {
        setPartly(false)
        form.reset(startOf(saved))
      }}
    />
  )
}

// "Kontakt" (AC-6): each of the three optional on its own.
export function ContactSection({
  schoolSlug,
  info,
  readOnly,
}: {
  readonly schoolSlug: string
  readonly info: SchoolInfo
  readonly readOnly: boolean
}) {
  const router = useRouter()
  const startOf = (i: SchoolInfo): ContactInput => ({
    name: empty(i.contactName),
    phone: empty(i.contactPhone),
    email: empty(i.contactEmail),
  })
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: startOf(info),
    validators: { onSubmit: schoolContactFields },
    onSubmit: async ({ value }) => {
      const parsed = schoolContactFields.parse(value)
      const sent = await saveSchoolContact({
        data: { ...value, slug: schoolSlug, version: draft.base() },
      }).catch(() => undefined)
      answer.current = sectionResult(sent)
      if (answer.current.ok) {
        form.reset({
          name: empty(parsed.name),
          phone: empty(parsed.phone),
          email: empty(parsed.email),
        })
        await router.invalidate()
      }
    },
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const draft = useDraft<number>({
    formKey: draftKeys.schoolSection('contact'),
    form,
    base: info.version,
    enabled: !readOnly,
  })

  async function save(): Promise<SectionSaveResult> {
    answer.current = undefined
    await form.handleSubmit()
    return (
      answer.current ?? {
        ok: false,
        kind: 'error',
        // An invalid form already shows its own words beside the fields.
        message: form.state.isValid ? m.admin_failed() : '',
      }
    )
  }

  const read = () => (
    <div className="flex flex-col gap-4">
      <DescriptionList
        items={[
          {
            term: m.schoolinfo_field_contact_name(),
            detail: shown(info.contactName),
          },
          {
            term: m.schoolinfo_field_phone(),
            detail: shown(info.contactPhone),
          },
          {
            term: m.schoolinfo_field_email(),
            detail: shown(info.contactEmail),
          },
        ]}
      />
      <p className="text-sm text-text-muted">{m.schoolinfo_contact_note()}</p>
    </div>
  )

  if (readOnly) {
    return <ReadCard title={m.schoolinfo_contact_heading()}>{read()}</ReadCard>
  }

  return (
    <EditableSection
      title={m.schoolinfo_contact_heading()}
      isDirty={dirty}
      labels={{ edit: m.schoolinfo_edit() }}
      renderRead={read}
      renderEdit={() => (
        <div className="flex flex-col gap-4">
          <form.Field name="name">
            {(field) => (
              <TextField
                field={field}
                label={m.schoolinfo_field_contact_name()}
                maxLength={120}
              />
            )}
          </form.Field>
          <form.Field name="phone">
            {(field) => (
              <TextField
                field={field}
                label={m.schoolinfo_field_phone()}
                maxLength={25}
                type="tel"
                inputMode="tel"
              />
            )}
          </form.Field>
          <form.Field name="email">
            {(field) => (
              <TextField
                field={field}
                label={m.schoolinfo_field_email()}
                maxLength={254}
                type="email"
                inputMode="email"
              />
            )}
          </form.Field>
          <p className="text-sm text-text-muted">
            {m.schoolinfo_contact_note()}
          </p>
        </div>
      )}
      restored={draft.restored}
      onSave={save}
      onKeepMine={() => {
        draft.againstNewest()
        return save()
      }}
      onCancel={() => form.reset(startOf(info))}
    />
  )
}
