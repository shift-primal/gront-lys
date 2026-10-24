import type { PrintFrameFacts } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Text, View } from '@react-pdf/renderer'
import type { CasePrint, TimedPrint } from './case-print'
import { PrintFrame, printStyles, rowRuns } from './frame'

// One avvik or TEA avvik as a printout (spec 0036, AC-13): the facts, each section the reader may
// read, the entries, the people, and "Hendelser" oldest first. Every word comes from `casePrint`.

const styles = {
  section: { marginTop: 4 },
  item: { marginBottom: 6 },
} as const

function Timed({ items }: { readonly items: readonly TimedPrint[] }) {
  return items.map((item, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: oldest first, never reordered.
    <Text key={i} style={styles.item} wrap={false}>
      <Text style={printStyles.muted}>{item.meta}</Text>
      {`\n${item.text}`}
      {item.extra.map((e) => `\n${e}`)}
    </Text>
  ))
}

export function CaseDocument({
  print,
  facts,
  now,
}: {
  readonly print: CasePrint
  readonly facts: PrintFrameFacts
  readonly now: Date
}) {
  return (
    <PrintFrame title={print.title} facts={facts} now={now}>
      <Text style={printStyles.title}>{print.title}</Text>
      <Text>{rowRuns(print.facts, false)}</Text>

      {print.sections.map((section) => (
        <View key={section.heading} style={styles.section}>
          <Text style={printStyles.heading} minPresenceAhead={40}>
            {section.heading}
          </Text>
          {section.text ? <Text>{section.text}</Text> : null}
          {section.rows.length > 0 ? (
            <Text>
              {rowRuns(
                section.rows.map((r) => ({ label: r.term, value: r.detail })),
                section.text !== undefined,
              )}
            </Text>
          ) : null}
        </View>
      ))}

      {print.entries.map((section) => (
        <View key={section.heading} style={styles.section}>
          <Text style={printStyles.heading} minPresenceAhead={40}>
            {section.heading}
          </Text>
          {section.items.length === 0 ? (
            <Text>{m.case_entries_empty()}</Text>
          ) : (
            <Timed items={section.items} />
          )}
        </View>
      ))}

      {print.people.length > 0 ? (
        <>
          <Text style={printStyles.heading} minPresenceAhead={40}>
            {m.case_people_heading()}
          </Text>
          <Text>{rowRuns(print.people, false)}</Text>
        </>
      ) : null}

      <Text style={printStyles.heading} minPresenceAhead={40}>
        {m.print_case_events_heading()}
      </Text>
      {print.events.length === 0 ? (
        <Text>{m.print_case_events_none()}</Text>
      ) : (
        <Timed items={print.events} />
      )}
    </PrintFrame>
  )
}
