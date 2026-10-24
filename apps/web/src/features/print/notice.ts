import { z } from 'zod'

// `?utskrift=` on a page with "Last ned PDF" (spec 0036, AC-2): the printout was throttled or
// failed, and the page says so above the button.
export const printNoticeSchema = z.enum(['for-mange', 'feil'])

export type PrintNotice = z.infer<typeof printNoticeSchema>
