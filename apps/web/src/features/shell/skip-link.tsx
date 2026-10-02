import { m } from '@gront-lys/i18n/messages'

export const MAIN_ID = 'main'

export function SkipLink() {
  return (
    <a
      href={`#${MAIN_ID}`}
      className="sr-only rounded-control bg-surface px-4 py-2 text-text underline focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
    >
      {m.skip_to_content()}
    </a>
  )
}
