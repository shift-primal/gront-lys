import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { Callout } from '@gront-lys/ui/callout'
import { Card } from '@gront-lys/ui/card'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Dialog } from '@gront-lys/ui/dialog'
import { Drawer } from '@gront-lys/ui/drawer'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { X } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@gront-lys/ui/menu'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Radio, RadioGroup } from '@gront-lys/ui/radio-group'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { Select } from '@gront-lys/ui/select'
import { Skeleton } from '@gront-lys/ui/skeleton'
import { Switch } from '@gront-lys/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@gront-lys/ui/tabs'
import { toast } from '@gront-lys/ui/toast'
import { useState } from 'react'
import { EditableSection } from '#/features/shell/editable-section'
import {
  ColoursGroup,
  IconsGroup,
  ScreenPatternsGroup,
  StatusGroup,
  SurfacesGroup,
  TypeGroup,
} from './design-groups'
import { Group } from './group'
import { RecordGroup } from './record-group'
import { SanntidGroup } from './sanntid-group'

function Overlays() {
  const [dialog, setDialog] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [drawer, setDrawer] = useState(false)
  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={() => setDialog(true)}>
          {m.styleguide_dialog_open()}
        </Button>
        <Button variant="secondary" onClick={() => setDirty(true)}>
          {m.styleguide_dialog_dirty_open()}
        </Button>
        <Button variant="secondary" onClick={() => setDrawer(true)}>
          {m.styleguide_drawer_open()}
        </Button>
        <Menu>
          <MenuTrigger>{m.styleguide_menu_button()}</MenuTrigger>
          <MenuContent>
            <MenuItem>{m.styleguide_menu_item_a()}</MenuItem>
            <MenuItem>{m.styleguide_menu_item_b()}</MenuItem>
            <MenuItem>{m.styleguide_menu_item_c()}</MenuItem>
          </MenuContent>
        </Menu>
        <Button
          variant="secondary"
          onClick={() =>
            toast({
              title: m.styleguide_toast_title(),
              description: m.styleguide_toast_text(),
            })
          }
        >
          {m.styleguide_toast_button()}
        </Button>
      </div>
      <Dialog
        open={dialog}
        onOpenChange={setDialog}
        title={m.styleguide_dialog_title()}
        description={m.styleguide_dialog_text()}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(false)}>
              {m.styleguide_button_secondary()}
            </Button>
            <Button variant="danger" onClick={() => setDialog(false)}>
              {m.styleguide_dialog_confirm()}
            </Button>
          </>
        }
      />
      <Dialog
        open={dirty}
        onOpenChange={setDirty}
        title={m.styleguide_dialog_dirty_title()}
        description={m.styleguide_dialog_dirty_text()}
        holdsUnsavedInput
        footer={
          <>
            <Button variant="secondary" onClick={() => setDirty(false)}>
              {m.styleguide_button_secondary()}
            </Button>
            <Button onClick={() => setDirty(false)}>
              {m.styleguide_button_primary()}
            </Button>
          </>
        }
      >
        <Field label={m.styleguide_dialog_dirty_field()}>
          <Textarea name="remark" />
        </Field>
      </Dialog>
      <Drawer
        open={drawer}
        onOpenChange={setDrawer}
        title={m.styleguide_drawer_title()}
        side="right"
      >
        <p>{m.styleguide_drawer_text()}</p>
      </Drawer>
    </>
  )
}

type Scenario = 'ok' | 'error' | 'conflict'

// One section with a save that answers as chosen, so every state can be seen and tested by hand.
function SectionDemo() {
  const [saved, setSaved] = useState<string>(m.styleguide_section_name_value())
  const [draft, setDraft] = useState(saved)
  const [scenario, setScenario] = useState<Scenario>('ok')

  function answer(): Promise<SectionSaveResult> {
    return new Promise((resolve) => {
      setTimeout(() => {
        if (scenario === 'error') {
          resolve({
            ok: false,
            kind: 'error',
            message: m.styleguide_section_error(),
          })
        } else if (scenario === 'conflict') {
          resolve({
            ok: false,
            kind: 'stale',
            renderTheirs: () => (
              <>
                <h3 className="font-semibold">
                  {m.styleguide_section_theirs_title()}
                </h3>
                <p>{m.styleguide_section_theirs_value()}</p>
              </>
            ),
          })
        } else {
          setSaved(draft)
          resolve({ ok: true })
        }
      }, 300)
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label={m.styleguide_section_scenario()} className="max-w-text">
        <Select
          name="scenario"
          value={scenario}
          onChange={(event) => setScenario(event.target.value as Scenario)}
        >
          <option value="ok">{m.styleguide_section_scenario_ok()}</option>
          <option value="error">{m.styleguide_section_scenario_error()}</option>
          <option value="conflict">
            {m.styleguide_section_scenario_conflict()}
          </option>
        </Select>
      </Field>
      <EditableSection
        title={m.styleguide_section_title()}
        isDirty={draft !== saved}
        renderRead={() => (
          <dl>
            <dt className="text-sm text-text-muted">
              {m.styleguide_section_name_label()}
            </dt>
            <dd>{saved}</dd>
          </dl>
        )}
        renderEdit={() => (
          <Field label={m.styleguide_section_name_label()}>
            <Input
              name="school-name"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </Field>
        )}
        onSave={answer}
        onKeepMine={() => {
          setSaved(draft)
          return Promise.resolve({ ok: true })
        }}
        onCancel={() => setDraft(saved)}
      />
    </div>
  )
}

export function Styleguide() {
  return (
    <div data-styleguide className="flex flex-col gap-8">
      <PageHeader title={m.styleguide_title()} lead={m.styleguide_lead()} />
      <ColoursGroup />
      <StatusGroup />
      <TypeGroup />
      <SurfacesGroup />
      <SanntidGroup />
      <RecordGroup />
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

      <Group title={m.styleguide_overlays()}>
        <Overlays />
        <Tabs defaultValue="a">
          <TabsList label={m.styleguide_tabs_label()}>
            <TabsTab value="a">{m.styleguide_tab_a()}</TabsTab>
            <TabsTab value="b">{m.styleguide_tab_b()}</TabsTab>
            <TabsTab value="c">{m.styleguide_tab_c()}</TabsTab>
          </TabsList>
          <TabsPanel value="a">{m.styleguide_tab_panel_a()}</TabsPanel>
          <TabsPanel value="b">{m.styleguide_tab_panel_b()}</TabsPanel>
          <TabsPanel value="c">{m.styleguide_tab_panel_c()}</TabsPanel>
        </Tabs>
        <div className="flex flex-col gap-2">
          <InlineStatus tone="ok">{m.styleguide_status_ok()}</InlineStatus>
          <InlineStatus tone="info">{m.styleguide_status_info()}</InlineStatus>
          <InlineStatus tone="warning">
            {m.styleguide_status_warning()}
          </InlineStatus>
          <InlineStatus tone="danger">
            {m.styleguide_status_danger()}
          </InlineStatus>
          <Callout label={m.legal_missing()}>{m.styleguide_callout()}</Callout>
        </div>
      </Group>
      <Group title={m.styleguide_patterns()}>
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="sr-only">{m.styleguide_badges()}</h3>
          <Badge tone="ok">{m.styleguide_badge_ok()}</Badge>
          <Badge tone="warning">{m.styleguide_badge_warning()}</Badge>
          <Badge tone="danger">{m.styleguide_badge_danger()}</Badge>
          <Badge tone="info">{m.styleguide_badge_info()}</Badge>
          <Badge tone="neutral">{m.styleguide_badge_neutral()}</Badge>
        </div>
        <Card>
          <h3 className="text-lg">{m.styleguide_card_title()}</h3>
          <p className="mt-2 text-text-muted">{m.styleguide_card_text()}</p>
        </Card>
        <Table caption={m.styleguide_table_caption()}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>{m.styleguide_table_name()}</TableHeaderCell>
              <TableHeaderCell>{m.styleguide_table_status()}</TableHeaderCell>
              <TableHeaderCell>{m.styleguide_table_date()}</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow>
              <TableCell header label={m.styleguide_table_name()}>
                {m.styleguide_table_row_a()}
              </TableCell>
              <TableCell label={m.styleguide_table_status()}>
                <Badge tone="ok">{m.styleguide_badge_ok()}</Badge>
              </TableCell>
              <TableCell label={m.styleguide_table_date()}>
                {m.styleguide_table_date_a()}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell header label={m.styleguide_table_name()}>
                {m.styleguide_table_row_b()}
              </TableCell>
              <TableCell label={m.styleguide_table_status()}>
                <Badge tone="warning">{m.styleguide_badge_warning()}</Badge>
              </TableCell>
              <TableCell label={m.styleguide_table_date()}>
                {m.styleguide_table_date_b()}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell header label={m.styleguide_table_name()}>
                {m.styleguide_table_row_c()}
              </TableCell>
              <TableCell label={m.styleguide_table_status()}>
                <Badge tone="danger">{m.styleguide_badge_danger()}</Badge>
              </TableCell>
              <TableCell label={m.styleguide_table_date()}>
                {m.styleguide_table_date_c()}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <EmptyState
          heading={m.styleguide_empty_heading()}
          headingLevel={3}
          text={m.styleguide_empty_text()}
          action={<Button>{m.styleguide_empty_action()}</Button>}
        />
        <Skeleton className="h-12" />
        <SectionDemo />
      </Group>
      <ScreenPatternsGroup />
      <IconsGroup />
    </div>
  )
}
