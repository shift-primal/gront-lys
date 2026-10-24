import type { PrintFrameFacts } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Text, View } from '@react-pdf/renderer'
import type { ApprovalsGroup, ApprovalsPrint } from './approvals-print'
import { PrintFrame, printStyles, rule } from './frame'

// The approvals matrix as a printout (spec 0036, AC-14): A4 landscape, a row per person, a column
// per class, each cell's state and date in words, and "Uten undervisningsrett" with its reason.

const styles = {
  table: { marginTop: 12 },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: rule,
    paddingVertical: 4,
  },
  name: { width: 130, paddingRight: 6 },
  cell: { flex: 1, paddingRight: 6, fontSize: 8.5 },
  period: { width: 80, fontSize: 8.5 },
} as const

function Group({ group }: { readonly group: ApprovalsGroup }) {
  return (
    <View style={styles.table}>
      <View style={styles.row} fixed>
        <Text style={[styles.name, printStyles.strong]}>
          {m.matrix_col_person()}
        </Text>
        {group.columns.map((c) => (
          <Text key={c} style={[styles.cell, printStyles.strong]}>
            {c}
          </Text>
        ))}
        {group.withPeriod ? (
          <Text style={[styles.period, printStyles.strong]}>
            {m.matrix_col_period()}
          </Text>
        ) : null}
      </View>
      {group.rows.map((row) => (
        <View key={row.memberId} style={styles.row} wrap={false}>
          <Text style={styles.name}>
            <Text style={printStyles.strong}>{row.name}</Text>
            {`\n${row.role}`}
          </Text>
          {row.cells.map((cell, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: one cell per column, in column order.
            <Text key={i} style={styles.cell}>
              {cell.join('\n')}
            </Text>
          ))}
          {group.withPeriod ? (
            <Text style={styles.period}>{row.period}</Text>
          ) : null}
        </View>
      ))}
    </View>
  )
}

export function ApprovalsDocument({
  print,
  facts,
  now,
}: {
  readonly print: ApprovalsPrint
  readonly facts: PrintFrameFacts
  readonly now: Date
}) {
  return (
    <PrintFrame
      title={print.title}
      facts={facts}
      now={now}
      orientation="landscape"
    >
      <Text style={printStyles.title}>{print.title}</Text>
      {print.groups.map((group, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the groups follow the column order.
        <View key={i} break={i > 0}>
          <Group group={group} />
        </View>
      ))}
    </PrintFrame>
  )
}
