import { teaDeviation } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { FactsStrip } from '@gront-lys/ui/facts-strip'
import { Field } from '@gront-lys/ui/field'
import { FieldMore } from '@gront-lys/ui/field-more'
import { Input } from '@gront-lys/ui/input'
import { KindBadge } from '@gront-lys/ui/kind-badge'
import { ReceiptBand } from '@gront-lys/ui/receipt-band'
import { RouteLine } from '@gront-lys/ui/route-line'
import { SectionBlock, SectionFold } from '@gront-lys/ui/section-block'
import { stepLabel } from '#/features/cases/labels'
import { Group } from './group'

const steps = Object.keys(teaDeviation.steps)
  .filter((step) => step !== 'cancelled')
  .map((key) => ({ key, label: stepLabel('tea_deviation', key) }))

// The record parts (spec 0032, AC-17 to AC-20, AC-28): the facts strip, the route line at a step,
// the blocks folded and open, "Flere detaljer" and the receipt band. The action bar is the main
// button as the record shows it; below 1024px it sits fixed above the tab bar.
export function RecordGroup() {
  return (
    <Group title={m.styleguide_record()}>
      <div className="-mx-6 flex flex-col gap-5 px-gutter">
        <FactsStrip
          facts={[
            {
              label: m.case_fact_due(),
              value: m.styleguide_record_due(),
              sub: m.styleguide_record_due_date(),
              tone: 'warning',
            },
            { label: m.case_fact_owner(), value: m.styleguide_person() },
            { label: m.case_fact_step(), value: m.styleguide_record_step() },
          ]}
        />
        <RouteLine
          label={m.case_route_label()}
          steps={steps}
          current="correcting"
        />
        <div>
          <Button>{m.styleguide_record_action()}</Button>
        </div>
        <div className="flex flex-col">
          <SectionFold defaultOpen>
            <SectionBlock
              title={m.styleguide_record_title()}
              action={<Button variant="ghost">{m.ui_edit()}</Button>}
            >
              <p>{m.styleguide_fold_text()}</p>
            </SectionBlock>
          </SectionFold>
          <SectionFold defaultOpen={false}>
            <SectionBlock title={m.case_history_heading()}>
              <p>{m.styleguide_fold_text()}</p>
            </SectionBlock>
          </SectionFold>
        </div>
        <form className="flex max-w-text flex-col gap-6">
          <FieldMore label={m.meld_more()} note={m.meld_more_optional()}>
            <Field label={m.styleguide_record_field()}>
              <Input />
            </Field>
          </FieldMore>
        </form>
        <ReceiptBand
          badge={<KindBadge kind="tea" code="TEA 3" />}
          heading={m.tea_done({ reference: 'TEA-3' })}
          text={<p>{m.meld_receipt_followed()}</p>}
          actions={
            <>
              <Button>{m.meld_receipt_open()}</Button>
              <Button variant="secondary">{m.meld_receipt_list()}</Button>
            </>
          }
        />
      </div>
    </Group>
  )
}
