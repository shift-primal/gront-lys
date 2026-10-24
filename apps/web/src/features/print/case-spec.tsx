import { canPrintCase } from '@gront-lys/core/access'
import { parseReference } from '@gront-lys/core/cases'
import { isPrintableCaseType, printFileName } from '@gront-lys/core/print'
import { findCaseByReference } from '@gront-lys/db'
import { z } from 'zod'
import { allCaseLines, caseByReferenceAction } from '#/features/cases/actions'
import { CaseDocument } from './case-document'
import { casePrint } from './case-print'
import type { PrintSpec } from './route'

// `/s/<slug>/utskrift/sak/<reference>` (spec 0036, AC-11 to AC-13): one avvik or TEA avvik for a
// leader of it, read as the case page reads it, with every line of its timeline. Anything else,
// a made up reference included, is not found. `notater=med` adds the internal notes.
export function casePrintSpec(
  reference: string,
): PrintSpec<{ readonly notater?: 'med' }> {
  return {
    kind: 'case',
    action: 'report.generate',
    form: z.object({ notater: z.literal('med').optional() }),
    page: (slug) => `/s/${slug}/saker/${encodeURIComponent(reference)}`,
    build: async (ctx, frame, now) => {
      const ref = parseReference(reference)
      if (!ref || !isPrintableCaseType(ref.type)) return undefined
      const caseId = await findCaseByReference(ctx.tx, {
        type: ref.type,
        number: ref.number,
      })
      if (!caseId) return undefined
      const all = await allCaseLines(ctx.tx, ctx.actor, caseId)
      if (!all || !canPrintCase(ctx.actor, all.target)) return undefined
      const page = await caseByReferenceAction({
        ...ctx,
        data: { slug: ctx.data.slug, reference },
      })
      if (!page.ok) return undefined
      const printed = page.value.reference
      return {
        fileName: printFileName(
          { kind: 'case', slug: ctx.data.slug, reference: printed },
          now,
        ),
        document: (
          <CaseDocument
            print={casePrint(page.value, all, {
              notes: ctx.data.notater === 'med',
            })}
            facts={frame}
            now={now}
          />
        ),
        printed: {
          kind: 'case_printed',
          caseId,
          withNotes: ctx.data.notater === 'med',
        },
      }
    },
  }
}
