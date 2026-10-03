import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { signOut } from '#/features/auth/client'

// /ingen-skole: nothing to open yet, with "Logg ut" and a link to Konto (spec 0006, AC-16).
// The system admin lands here too until #10 adds the admin area.
export function NoSchool() {
  return (
    <>
      <PageHeader title={m.no_school_title()} lead={m.no_school_lead()} />
      <Card className="flex flex-wrap items-center gap-4">
        <Button variant="secondary" onClick={() => void signOut()}>
          {m.sign_out()}
        </Button>
        <Link to="/konto">{m.no_school_account()}</Link>
      </Card>
    </>
  )
}
