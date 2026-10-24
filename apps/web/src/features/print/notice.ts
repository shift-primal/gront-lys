import { z } from 'zod'

// `?utskrift=` on a page with "Last ned PDF" (spec 0036, AC-2): the printout was throttled or
// failed, or the change notice's lines changed since the page loaded (spec 0038, AC-18), and the
// page says so above the button.
export const printNoticeSchema = z.enum(['for-mange', 'feil', 'endret'])

export type PrintNotice = z.infer<typeof printNoticeSchema>
