import type { PrintFrameFacts } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Text, View } from '@react-pdf/renderer'
import { PrintFrame, printStyles, rowRuns } from './frame'
import type {
  ExecutionPrint,
  LinePrint,
  PlanPrint,
  TeacherPrint,
} from './plan-print'

// The annual plan's printout (spec 0036, AC-6, AC-7): page one's facts and method text, a block
// per teacher (with its executions only when asked for, issue 236), the removed lines, the teachers without a line, and the changes after the lock
// date. Every word comes from `planPrint`. React PDF lays out each block of text once, so a line
// and an execution are one block each with runs inside: a plan of 90 teachers stays well inside
// the render budget (AC-4).

const styles = {
  teacher: { marginTop: 12 },
  line: {
    marginTop: 6,
    paddingLeft: 8,
    borderLeftWidth: 1,
    borderLeftColor: 'silver',
  },
  execution: { marginTop: 4, paddingLeft: 10 },
  change: { marginBottom: 8 },
} as const

function Execution({ execution }: { readonly execution: ExecutionPrint }) {
  return (
    <View style={styles.execution} wrap={false}>
      <Text style={execution.withdrawn ? printStyles.struck : undefined}>
        <Text style={printStyles.strong}>{execution.head}</Text>
        {'\n'}
        {execution.note}
        {execution.lines.map((l) => `\n${l}`)}
      </Text>
      {execution.withdrawn ? <Text>{execution.withdrawn}</Text> : null}
    </View>
  )
}

function Line({
  line,
  executions,
}: {
  readonly line: LinePrint
  readonly executions: boolean
}) {
  return (
    <View style={styles.line}>
      <Text>
        <Text style={printStyles.strong}>{line.topic}</Text>
        {'\n'}
        <Text style={printStyles.muted}>{line.meta}</Text>
        {rowRuns(line.rows)}
      </Text>
      {!executions ? null : line.executions.length === 0 ? (
        <Text style={printStyles.muted}>{m.print_plan_no_executions()}</Text>
      ) : (
        line.executions.map((e, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a printed list never reorders.
          <Execution key={i} execution={e} />
        ))
      )}
    </View>
  )
}

function Teachers({
  teachers,
  executions,
}: {
  readonly teachers: readonly TeacherPrint[]
  readonly executions: boolean
}) {
  return teachers.map((t) => (
    <View key={t.memberId} style={styles.teacher}>
      <Text style={printStyles.subheading} minPresenceAhead={40}>
        {t.heading}
      </Text>
      {t.lines.map((l, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a printed list never reorders.
        <Line key={i} line={l} executions={executions} />
      ))}
    </View>
  ))
}

export function PlanDocument({
  print,
  facts,
  now,
}: {
  readonly print: PlanPrint
  readonly facts: PrintFrameFacts
  readonly now: Date
}) {
  return (
    <PrintFrame title={print.title} facts={facts} now={now}>
      <Text style={printStyles.title}>{print.title}</Text>
      <Text>{rowRuns(print.facts, false)}</Text>
      <Text style={printStyles.heading}>{m.plan_field_method()}</Text>
      <Text>{print.method}</Text>

      <Teachers teachers={print.teachers} executions={print.executions} />

      {print.removed.length > 0 ? (
        <>
          <Text style={printStyles.heading} minPresenceAhead={40}>
            {m.plan_removed_heading()}
          </Text>
          <Teachers teachers={print.removed} executions={print.executions} />
        </>
      ) : null}

      <Text style={printStyles.heading} minPresenceAhead={40}>
        {m.print_plan_without_heading()}
      </Text>
      {print.without.note ? (
        <Text style={printStyles.muted}>{print.without.note}</Text>
      ) : null}
      <Text>
        {print.without.names.length === 0
          ? m.print_plan_without_none()
          : print.without.names.join('\n')}
      </Text>

      <Text style={printStyles.heading} break>
        {m.print_plan_changes_heading()}
      </Text>
      {print.changes.length === 0 ? (
        <Text>{m.print_plan_changes_none()}</Text>
      ) : (
        print.changes.map((c, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: oldest first, never reordered.
          <Text key={i} style={styles.change} wrap={false}>
            <Text style={printStyles.muted}>{c.meta}</Text>
            {c.words.map((w) => `\n${w}`)}
            {c.reason ? `\n${c.reason}` : null}
          </Text>
        ))
      )}
    </PrintFrame>
  )
}
