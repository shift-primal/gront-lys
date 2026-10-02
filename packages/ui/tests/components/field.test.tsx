import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Checkbox } from '../../src/components/checkbox'
import { Field } from '../../src/components/field'
import { Input, Textarea } from '../../src/components/input'
import { Radio, RadioGroup } from '../../src/components/radio-group'
import { Select } from '../../src/components/select'
import { Switch } from '../../src/components/switch'
import { type UiStrings, UiStringsProvider } from '../../src/strings'

const strings: UiStrings = {
  required: 'REQ',
  close: 'CLOSE',
  loading: 'LOADING',
  notifications: 'NOTIFICATIONS',
  edit: 'EDIT',
  save: 'SAVE',
  cancel: 'CANCEL',
  saved: 'SAVED',
  seeChanges: 'SEE',
  keepMine: 'KEEP',
}

function html(node: ReactNode) {
  return renderToStaticMarkup(
    <UiStringsProvider strings={strings}>{node}</UiStringsProvider>,
  )
}

function attr(markup: string, tag: string, name: string) {
  const match = new RegExp(`<${tag}[^>]*?\\s${name}="([^"]*)"`).exec(markup)
  return match?.[1]
}

describe('Field', () => {
  it('links the label, the hint and the error to the control', () => {
    const out = html(
      <Field
        label="E-post"
        hint="Slik: navn@firma.no"
        error="Skriv en gyldig e-post"
      >
        <Input name="email" />
      </Field>,
    )
    const id = attr(out, 'input', 'id')
    expect(id).toBeTruthy()
    expect(out).toContain(`<label for="${id}"`)
    const described = attr(out, 'input', 'aria-describedby') ?? ''
    expect(described.split(' ')).toHaveLength(2)
    for (const ref of described.split(' ')) expect(out).toContain(`id="${ref}"`)
    expect(attr(out, 'input', 'aria-invalid')).toBe('true')
  })

  it('starts an error with an icon and the words of the error, in a live region', () => {
    const out = html(
      <Field label="Navn" error="Navn mangler">
        <Input />
      </Field>,
    )
    expect(out).toMatch(/<p[^>]*role="alert"[^>]*><svg[^>]*aria-hidden="true"/)
    expect(out).toContain('<span>Navn mangler</span>')
  })

  it('says Påkrevd in text for a required control', () => {
    const out = html(
      <Field label="Navn" required>
        <Input />
      </Field>,
    )
    expect(out).toContain('REQ')
    expect(attr(out, 'input', 'aria-required')).toBe('true')
  })

  it('has no aria-invalid and no description when there is nothing to say', () => {
    const out = html(
      <Field label="Navn">
        <Input />
      </Field>,
    )
    expect(attr(out, 'input', 'aria-invalid')).toBeUndefined()
    expect(attr(out, 'input', 'aria-describedby')).toBeUndefined()
  })

  it('labels a textarea and a select too', () => {
    const area = html(
      <Field label="Notat">
        <Textarea />
      </Field>,
    )
    expect(area).toContain(`<label for="${attr(area, 'textarea', 'id')}"`)
    const pick = html(
      <Field label="Velg">
        <Select>
          <option value="a">A</option>
        </Select>
      </Field>,
    )
    expect(pick).toContain(`<label for="${attr(pick, 'select', 'id')}"`)
  })

  it('puts the label after a checkbox and a switch (inline)', () => {
    const box = html(
      <Field label="Godta" layout="inline">
        <Checkbox />
      </Field>,
    )
    expect(box.indexOf('<input')).toBeLessThan(box.indexOf('<label'))
    expect(box).toContain(`<label for="${attr(box, 'input', 'id')}"`)
    const sw = html(
      <Field label="Varsler" layout="inline">
        <Switch />
      </Field>,
    )
    expect(sw).toContain('role="switch"')
  })

  it('makes a radio group a labelled radiogroup', () => {
    const out = html(
      <Field label="Rolle" layout="group" error="Velg en rolle" required>
        <RadioGroup name="role">
          <Radio value="a" label="A" />
          <Radio value="b" label="B" />
        </RadioGroup>
      </Field>,
    )
    expect(out).toContain('role="radiogroup"')
    const labelledBy = attr(out, 'div', 'aria-labelledby')
    expect(out).toContain(`<span id="${labelledBy}"`)
    expect(out.match(/type="radio"/g)).toHaveLength(2)
    expect(out).toContain('aria-invalid="true"')
  })

  it('refuses a control outside a Field', () => {
    expect(() => html(<Input />)).toThrow(/inside a Field/)
  })
})
