import { m } from '@gront-lys/i18n/messages'
import { Link } from '@tanstack/react-router'
import {
  Bullets,
  ContactEmail,
  LegalPage,
  LegalSection,
  Missing,
  OperatorFacts,
} from './legal'
import { productTerms } from './terms'

const number = new Intl.NumberFormat('nb-NO')

// `/vilkar` (spec 0027, AC-3): the terms of use between Grønt Lys and the school. The numbers
// in operation, price and termination are the operator's choices (`terms.ts`), each a
// "Mangler" box until set; liability is Kasper's decision on issue 120.
export function TermsPage() {
  return (
    <LegalPage title={m.terms_title()} lead={m.terms_lead()}>
      <LegalSection id="tjenesten" title={m.terms_service_title()}>
        <p>{m.terms_service_text()}</p>
      </LegalSection>
      <LegalSection id="parter" title={m.terms_parties_title()}>
        <p>{m.terms_parties_text()}</p>
        <OperatorFacts />
        <p>{m.terms_parties_owner()}</p>
      </LegalSection>
      <LegalSection id="kontoer" title={m.terms_accounts_title()}>
        <Bullets
          items={[
            m.terms_accounts_leader(),
            m.terms_accounts_own(),
            m.terms_accounts_two_factor(),
          ]}
        />
        <p>{m.terms_accounts_misuse()}</p>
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
        <Term
          value={productTerms.uptimeTarget}
          missing={m.terms_missing_uptime()}
          text={(n) => m.terms_operation_uptime({ percent: number.format(n) })}
        />
        <Term
          value={productTerms.maintenanceNoticeDays}
          missing={m.terms_missing_maintenance()}
          text={(n) =>
            n === 1
              ? m.terms_operation_maintenance_one()
              : m.terms_operation_maintenance_many({ days: number.format(n) })
          }
        />
        <p>{m.terms_operation_outage()}</p>
        <p>{m.terms_operation_support()}</p>
        <ContactEmail />
        <Term
          value={productTerms.supportReplyDays}
          missing={m.terms_missing_support()}
          text={(n) =>
            n === 1
              ? m.terms_operation_reply_one()
              : m.terms_operation_reply_many({ days: number.format(n) })
          }
        />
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
        <Term
          value={productTerms.monthlyPrice}
          missing={m.terms_missing_price()}
          text={(n) => m.terms_price_amount({ price: number.format(n) })}
        />
        <Term
          value={productTerms.paymentDays}
          missing={m.terms_missing_payment()}
          text={(n) => m.terms_price_invoice({ days: number.format(n) })}
        />
        <p>{m.terms_price_change()}</p>
        <Term
          value={productTerms.noticeMonths}
          missing={m.terms_missing_notice()}
          text={(n) =>
            n === 1
              ? m.terms_notice_one()
              : m.terms_notice_many({ months: number.format(n) })
          }
        />
        <p>{m.terms_notice_end()}</p>
      </LegalSection>
      <LegalSection id="ansvar" title={m.terms_liability_title()}>
        <p>{m.terms_liability_aid()}</p>
        <Bullets
          items={[
            m.terms_liability_cap(),
            m.terms_liability_indirect(),
            m.terms_liability_intent(),
          ]}
        />
        <p>{m.terms_liability_gdpr()}</p>
        <p>{m.terms_liability_force()}</p>
      </LegalSection>
      <LegalSection id="endringer" title={m.terms_changes_title()}>
        <p>{m.terms_changes_text()}</p>
      </LegalSection>
      <LegalSection id="lovvalg" title={m.terms_law_title()}>
        <p>{m.terms_law_text()}</p>
      </LegalSection>
    </LegalPage>
  )
}

// A sentence that names one of the operator's numbers, or its "Mangler" box while unset.
function Term({
  value,
  missing,
  text,
}: {
  readonly value: number | undefined
  readonly missing: string
  readonly text: (value: number) => string
}) {
  return value === undefined ? (
    <Missing>{missing}</Missing>
  ) : (
    <p>{text(value)}</p>
  )
}
