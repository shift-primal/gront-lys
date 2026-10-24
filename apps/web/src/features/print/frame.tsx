import type { PrintFrameFacts } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import { Fragment, type ReactNode } from 'react'
import { auditRoleWord, auditTime } from '#/features/audit/words'
import { printFont, registerPrintFonts } from './fonts'

// The frame every printout shares (spec 0036, AC-8): a header with the school and the title, a
// footer with who printed it when and "Side x av y", "Ikke arkivert utskrift", and a signature
// block closing the last page. Black on white, statuses always in words. React PDF styles
// through `style` objects, so this folder is exempt from the inline style lint rules.

export const ink = 'black'
export const muted = 'dimgray'
export const rule = 'silver'

// No `lineHeight` anywhere: React PDF then takes twice as long and blanks the `render` text
// that holds the page numbers.
export const printStyles = StyleSheet.create({
  page: {
    fontFamily: printFont,
    fontSize: 10,
    color: ink,
    backgroundColor: 'white',
    paddingTop: 72,
    paddingBottom: 64,
    paddingHorizontal: 48,
  },
  header: {
    position: 'absolute',
    top: 28,
    left: 48,
    right: 48,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 0.5,
    borderBottomColor: rule,
    paddingBottom: 6,
    fontSize: 8.5,
  },
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 48,
    right: 48,
    borderTopWidth: 0.5,
    borderTopColor: rule,
    paddingTop: 6,
    fontSize: 8,
    color: muted,
  },
  title: { fontSize: 16, fontWeight: 600, marginBottom: 8 },
  heading: { fontSize: 12.5, fontWeight: 600, marginTop: 16, marginBottom: 6 },
  subheading: { fontSize: 11, fontWeight: 600, marginTop: 10, marginBottom: 4 },
  strong: { fontWeight: 600 },
  muted: { color: muted },
  paragraph: { marginBottom: 4 },
  struck: { textDecoration: 'line-through' },
  signature: { marginTop: 32, flexDirection: 'row', gap: 32 },
  signatureField: { flexGrow: 1, flexBasis: 0 },
  signatureLine: {
    borderBottomWidth: 0.75,
    borderBottomColor: ink,
    height: 32,
    marginBottom: 4,
  },
})

// "Formål Rutine", one per line, as runs inside one text block: React PDF lays out each block
// once, so fewer blocks render faster. `after` starts a new line after what comes before.
export function rowRuns(
  rows: readonly { readonly label: string; readonly value: string }[],
  after = true,
) {
  return rows.map((r, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list, never reordered; labels repeat.
    <Fragment key={`${i}:${r.label}`}>
      {after || i > 0 ? '\n' : null}
      <Text style={printStyles.strong}>{r.label}</Text> {r.value}
    </Fragment>
  ))
}

// "Kari Nordmann, faglig leder", or "Slettet bruker" for an anonymised member.
export function personWithRole(
  name: string | undefined,
  role: Parameters<typeof auditRoleWord>[0] | undefined,
): string {
  if (!name) return m.audit_deleted_user()
  return role ? `${name}, ${auditRoleWord(role)}` : name
}

export function PrintFrame({
  title,
  facts,
  now,
  orientation = 'portrait',
  children,
}: {
  readonly title: string
  readonly facts: PrintFrameFacts
  readonly now: Date
  readonly orientation?: 'portrait' | 'landscape'
  readonly children: ReactNode
}) {
  registerPrintFonts()
  const when = auditTime(now.toISOString())
  const downloader = facts.downloader.name ?? m.audit_deleted_user()
  const role = auditRoleWord(facts.downloader.role)
  return (
    <Document title={title} language="nb">
      <Page size="A4" orientation={orientation} style={printStyles.page}>
        <View style={printStyles.header} fixed>
          <View>
            <Text style={printStyles.strong}>{facts.schoolName}</Text>
            <Text>{m.print_org_number({ number: facts.orgNumber })}</Text>
          </View>
          <Text style={printStyles.strong}>{title}</Text>
        </View>
        {children}
        <View style={printStyles.signature} wrap={false}>
          <View style={printStyles.signatureField}>
            <View style={printStyles.signatureLine} />
            <Text>{m.print_signature_date()}</Text>
          </View>
          <View style={printStyles.signatureField}>
            <View style={printStyles.signatureLine} />
            <Text>{m.print_signature_sign()}</Text>
            <Text>
              {facts.leaderName
                ? m.print_signature_leader({ name: facts.leaderName })
                : m.print_signature_no_leader()}
            </Text>
          </View>
        </View>
        <View style={printStyles.footer} fixed>
          <Text
            fixed
            render={({ pageNumber, totalPages }) =>
              m.print_footer({
                when,
                name: downloader,
                role,
                page: String(pageNumber),
                pages: String(totalPages),
              })
            }
          />
          <Text>{m.print_not_archived()}</Text>
        </View>
      </Page>
    </Document>
  )
}
