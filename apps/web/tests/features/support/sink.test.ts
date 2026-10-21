import { describe, expect, it } from 'vitest'
import { logSink } from '../../../src/features/support/sink.ts'

// Spec 0031, AC-8: without Sentry the report is one line of ids, never the text, page or address.
describe('logSink', () => {
  it('logs ids and the length only', async () => {
    const lines: Record<string, unknown>[] = []
    const sink = logSink({ info: (fields) => lines.push(fields) })
    const sent = await sink.send({
      message: 'Ola Nordmann fikk feil',
      url: '/s/skole/sak/AV-1',
      email: 'ola@example.no',
      tags: {
        area: 'school',
        account_id: 'u1',
        school: 'skole',
        school_id: 's1',
        member_id: 'm1',
        role: 'teacher',
      },
    })
    expect(sent).toBe(true)
    expect(lines).toEqual([
      {
        event: 'problem_report',
        area: 'school',
        schoolId: 's1',
        memberId: 'm1',
        role: 'teacher',
        length: 22,
        wantsReply: true,
      },
    ])
    expect(JSON.stringify(lines)).not.toMatch(/Ola|AV-1|example/)
  })
})
