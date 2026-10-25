import { renderToBuffer } from '@react-pdf/renderer'
import { extractText, getDocumentProxy } from 'unpdf'
import { describe, expect, it } from 'vitest'
import { PlanDocument } from '#/features/print/plan-document'
import type { PlanPrint } from '#/features/print/plan-print'

// Spec 0036, AC-4: a plan ten times the demo seed's (about nine teachers) renders well inside
// the 20 second budget, and every teacher gets onto paper.
const teachers = 90

const print: PlanPrint = {
  title: 'Plan for veiledning og kontroll 2026',
  executions: true,
  facts: [{ label: 'Låsedato', value: '1. februar 2026' }],
  method: 'Nye lærere følger jeg tett det første året. '.repeat(8),
  teachers: Array.from({ length: teachers }, (_, t) => ({
    memberId: `m${t}`,
    heading: `Lærer nummer ${t}, lærer`,
    lines: Array.from({ length: 3 }, (_, l) => ({
      topic: `Linje ${l} for lærer ${t}`,
      meta: 'Mars · Veiledning og kontroll · Klasse B',
      rows: [
        { label: 'Formål', value: 'Rutine' },
        { label: 'Status', value: 'Gjennomført' },
      ],
      executions: Array.from({ length: 2 }, (_, e) => ({
        head: `${e + 1}. mars 2026 · Hospitering i timen`,
        note: 'Fulgte en time i bykjøring og gikk gjennom opplæringskortet etterpå.',
        lines: [
          'Utført av Kari Nordmann',
          'Bekreftet av Kari Nordmann 3.3.2026',
        ],
        withdrawn: undefined,
      })),
    })),
  })),
  removed: [],
  without: { names: [], note: undefined },
  changes: Array.from({ length: 50 }, (_, c) => ({
    meta: `15.02.2026 11:0${c % 10} · Kari Nordmann, faglig leder`,
    words: ['Endret linjen:', 'Hva det gjelder: Trinn 4 → Trinn 4 i by'],
    reason: 'Grunn: Flyttet etter sykdom',
  })),
}

describe('the plan document', () => {
  it(`renders ${teachers} teachers inside the budget`, async () => {
    const started = Date.now()
    const bytes = await renderToBuffer(
      <PlanDocument
        print={print}
        now={new Date('2026-04-02T08:12:00Z')}
        facts={{
          schoolName: 'Nord Trafikkskole AS',
          orgNumber: '910000004',
          downloader: { name: 'Kari Nordmann', role: 'faglig_leder' },
          leaderName: 'Kari Nordmann',
        }}
      />,
    )
    const ms = Date.now() - started
    expect(ms).toBeLessThan(20_000)
    const { text } = await extractText(
      await getDocumentProxy(new Uint8Array(bytes)),
      { mergePages: true },
    )
    expect(text).toContain(`Lærer nummer ${teachers - 1}, lærer`)
  }, 30_000)
})
