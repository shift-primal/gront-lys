import type { PrintFrameFacts } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Text, View } from '@react-pdf/renderer'
import { ink, PrintFrame, printStyles } from './frame'
import type {
  NoticePrint,
  NoticePrintLine,
  NoticePrintStaff,
} from './notice-print'

// The change notice to Statens vegvesen as a letter (spec 0038, AC-18, AC-19): A4 portrait in the
// printouts' frame, the addresses, then the three groups, each left out when empty, and the
// frame's signature block. Every word comes from `noticePrint`.

const styles = {
  address: { marginTop: 4 },
  item: { marginBottom: 6 },
  blank: {
    borderBottomWidth: 0.75,
    borderBottomColor: ink,
    width: 160,
    height: 14,
  },
  blankRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    marginBottom: 4,
  },
} as const

function Lines({
  heading,
  lines,
}: {
  readonly heading: string
  readonly lines: readonly NoticePrintLine[]
}) {
  if (lines.length === 0) return null
  return (
    <View>
      <Text style={printStyles.heading} minPresenceAhead={40}>
        {heading}
      </Text>
      {lines.map((line, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the lines' own order, never reordered.
        <Text key={i} style={styles.item} wrap={false}>
          {line.text}
          <Text style={printStyles.muted}>{`\n${line.date}`}</Text>
        </Text>
      ))}
    </View>
  )
}

function Staff({ staff }: { readonly staff: readonly NoticePrintStaff[] }) {
  if (staff.length === 0) return null
  return (
    <View>
      <Text style={printStyles.heading} minPresenceAhead={60}>
        {m.notice_print_staff()}
      </Text>
      {staff.map((person) => (
        <View key={person.key} style={styles.item} wrap={false}>
          <Text>
            <Text style={printStyles.strong}>{m.notice_print_name()}</Text>{' '}
            {person.name}
          </Text>
          <View style={styles.blankRow}>
            <Text style={printStyles.strong}>
              {m.notice_print_birth_number()}
            </Text>
            <View style={styles.blank} />
          </View>
          <Text>
            {person.change}
            {person.classes ? `\n${person.classes}` : null}
          </Text>
        </View>
      ))}
    </View>
  )
}

export function NoticeDocument({
  print,
  facts,
  now,
}: {
  readonly print: NoticePrint
  readonly facts: PrintFrameFacts
  readonly now: Date
}) {
  return (
    <PrintFrame title={print.title} facts={facts} now={now}>
      <Text style={printStyles.title}>{print.title}</Text>
      {print.sent ? (
        <Text style={printStyles.paragraph}>
          <Text style={printStyles.strong}>{print.sent.on}</Text>
          <Text style={printStyles.muted}>{`\n${print.sent.note}`}</Text>
        </Text>
      ) : null}
      <Text style={styles.address}>{`${print.to}\n${print.from}`}</Text>
      <Lines heading={m.notice_print_straks()} lines={print.straks} />
      <Staff staff={print.staff} />
      <Lines heading={m.notice_print_other()} lines={print.other} />
    </PrintFrame>
  )
}
