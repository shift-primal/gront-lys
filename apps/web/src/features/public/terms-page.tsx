import { m } from '@gront-lys/i18n/messages'
import { Link } from '@tanstack/react-router'
import {
  Bullets,
  LegalPage,
  LegalSection,
  Missing,
  OperatorFacts,
} from './legal'

// `/vilkar` (spec 0027, AC-3): the terms of use between Grønt Lys and the school. Price,
// termination, liability and venue wait on the lawyer as "Mangler" boxes.
export function TermsPage() {
  return (
    <LegalPage title={m.terms_title()} lead={m.terms_lead()}>
      <LegalSection id="tjenesten" title={m.terms_service_title()}>
        <p>{m.terms_service_text()}</p>
      </LegalSection>
      <LegalSection id="parter" title={m.terms_parties_title()}>
        <p>{m.terms_parties_text()}</p>
        <OperatorFacts />
        <Missing>{m.terms_missing_parties()}</Missing>
      </LegalSection>
      <LegalSection id="kontoer" title={m.terms_accounts_title()}>
        <Bullets
          items={[
            m.terms_accounts_leader(),
            m.terms_accounts_own(),
            m.terms_accounts_two_factor(),
          ]}
        />
        <Missing>{m.terms_missing_accounts()}</Missing>
      </LegalSection>
      <LegalSection id="data" title={m.terms_data_title()}>
        <p>
          {m.terms_data_text()}{' '}
          <Link
            to="/databehandleravtale"
            className="underline underline-offset-2"
          >
            {m.processing_nav()}
          </Link>
          .
        </p>
      </LegalSection>
      <LegalSection id="drift" title={m.terms_operation_title()}>
        <Missing>{m.terms_missing_operation()}</Missing>
      </LegalSection>
      <LegalSection id="avslutning" title={m.terms_end_title()}>
        <Bullets
          items={[
            m.legal_end_read_only(),
            m.legal_end_five_years(),
            m.legal_end_purge(),
          ]}
        />
      </LegalSection>
      <LegalSection id="pris" title={m.terms_price_title()}>
        <Missing>{m.terms_missing_price()}</Missing>
      </LegalSection>
      <LegalSection id="ansvar" title={m.terms_liability_title()}>
        <Missing>{m.terms_missing_liability()}</Missing>
      </LegalSection>
      <LegalSection id="endringer" title={m.terms_changes_title()}>
        <Missing>{m.terms_missing_changes()}</Missing>
      </LegalSection>
      <LegalSection id="lovvalg" title={m.terms_law_title()}>
        <Missing>{m.terms_missing_law()}</Missing>
      </LegalSection>
    </LegalPage>
  )
}
