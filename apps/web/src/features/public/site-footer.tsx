import { m } from '@gront-lys/i18n/messages'
import { Link } from '@tanstack/react-router'

// The footer of every page outside a school, so privacy, terms and the agreement are one click
// from the sign in page (spec 0027, AC-10).
export function SiteFooter() {
  return (
    <footer className="border-t border-border px-gutter py-4">
      <nav
        aria-label={m.public_footer_label()}
        className="mx-auto flex w-full max-w-page flex-wrap gap-x-6 text-sm"
      >
        <Link to="/personvern" className="inline-flex min-h-11 items-center">
          {m.privacy_nav()}
        </Link>
        <Link to="/vilkar" className="inline-flex min-h-11 items-center">
          {m.terms_nav()}
        </Link>
        <Link
          to="/databehandleravtale"
          className="inline-flex min-h-11 items-center"
        >
          {m.processing_nav()}
        </Link>
      </nav>
    </footer>
  )
}
