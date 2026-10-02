import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { X } from '@gront-lys/ui/icons'
import { Input, Textarea } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Radio, RadioGroup } from '@gront-lys/ui/radio-group'
import { Select } from '@gront-lys/ui/select'
import { Switch } from '@gront-lys/ui/switch'
import type { ReactNode } from 'react'

function Group({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 className="text-xl">{title}</h2>
      {children}
    </section>
  )
}

export function Styleguide() {
  return (
    <div data-styleguide className="flex flex-col gap-8">
      <PageHeader title={m.styleguide_title()} lead={m.styleguide_lead()} />
      <Group title={m.styleguide_buttons()}>
        <div className="flex flex-wrap gap-3">
          <Button>{m.styleguide_button_primary()}</Button>
          <Button variant="secondary">{m.styleguide_button_secondary()}</Button>
          <Button variant="ghost">{m.styleguide_button_ghost()}</Button>
          <Button variant="danger">{m.styleguide_button_danger()}</Button>
          <Button disabled>{m.styleguide_button_disabled()}</Button>
          <Button
            iconOnly
            variant="secondary"
            aria-label={m.styleguide_button_icon()}
          >
            <Icon icon={X} />
          </Button>
        </div>
      </Group>

      <Group title={m.styleguide_forms()}>
        <div className="grid gap-6 md:grid-cols-2">
          <Field
            label={m.styleguide_field_name()}
            hint={m.styleguide_field_name_hint()}
            required
          >
            <Input name="name" autoComplete="given-name" />
          </Field>
          <Field
            label={m.styleguide_field_email()}
            error={m.styleguide_field_email_error()}
          >
            <Input name="email" type="email" defaultValue="ola@" />
          </Field>
          <Field
            label={m.styleguide_field_note()}
            hint={m.styleguide_field_note_hint()}
          >
            <Textarea name="note" />
          </Field>
          <Field
            label={m.styleguide_field_choose()}
            error={m.styleguide_field_choose_error()}
            required
          >
            <Select name="school" defaultValue="">
              <option value="" disabled>
                {m.styleguide_field_choose()}
              </option>
              <option value="oslo">{m.styleguide_field_choose_a()}</option>
              <option value="bergen">{m.styleguide_field_choose_b()}</option>
            </Select>
          </Field>
          <Field label={m.styleguide_field_disabled()} disabled>
            <Input name="locked" defaultValue="Ola" />
          </Field>
          <Field label={m.styleguide_field_choose()}>
            <Select name="school2" defaultValue="oslo">
              <option value="oslo">{m.styleguide_field_choose_a()}</option>
              <option value="bergen">{m.styleguide_field_choose_b()}</option>
            </Select>
          </Field>
          <Field layout="inline" label={m.styleguide_field_consent()}>
            <Checkbox name="consent" />
          </Field>
          <Field layout="inline" label={m.styleguide_field_consent()}>
            <Checkbox name="consent-on" defaultChecked />
          </Field>
          <Field
            layout="inline"
            label={m.styleguide_field_consent()}
            error={m.styleguide_field_consent_error()}
          >
            <Checkbox name="consent-error" />
          </Field>
          <Field layout="inline" label={m.styleguide_field_consent()} disabled>
            <Checkbox name="consent-disabled" />
          </Field>
          <Field
            layout="inline"
            label={m.styleguide_field_notify()}
            hint={m.styleguide_field_notify_hint()}
          >
            <Switch name="notify" />
          </Field>
          <Field layout="inline" label={m.styleguide_field_notify()}>
            <Switch name="notify-on" defaultChecked />
          </Field>
          <Field layout="inline" label={m.styleguide_field_notify()} disabled>
            <Switch name="notify-disabled" />
          </Field>
          <Field layout="group" label={m.styleguide_field_role()} required>
            <RadioGroup name="role" defaultValue="a">
              <Radio value="a" label={m.styleguide_field_role_a()} />
              <Radio value="b" label={m.styleguide_field_role_b()} />
              <Radio value="c" label={m.styleguide_field_role_c()} />
            </RadioGroup>
          </Field>
          <Field
            layout="group"
            label={m.styleguide_field_role()}
            error={m.styleguide_field_role_error()}
          >
            <RadioGroup name="role-error">
              <Radio value="a" label={m.styleguide_field_role_a()} />
              <Radio value="b" label={m.styleguide_field_role_b()} />
            </RadioGroup>
          </Field>
        </div>
      </Group>
    </div>
  )
}
