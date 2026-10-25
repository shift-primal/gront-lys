import { m } from '@gront-lys/i18n/messages'
import { Link } from '@tanstack/react-router'
import {
  AccountRetention,
  Bullets,
  ContactEmail,
  LegalPage,
  LegalSection,
  Missing,
  OperatorFacts,
  ProcessorTable,
} from './legal'

// `/personvern` (spec 0027, AC-2): the privacy notice for account data, where Grønt Lys is
// controller, in the order of GDPR art. 13. What is still missing is a "Mangler" box.
export function PrivacyPage() {
  return (
    <LegalPage title={m.privacy_title()} lead={m.privacy_lead()}>
      <LegalSection id="ansvarlig" title={m.privacy_controller_title()}>
        <p>{m.privacy_controller_text()}</p>
        <OperatorFacts />
        <p>
          {m.privacy_controller_school()}{' '}
          <Link
            to="/databehandleravtale"
            className="underline underline-offset-2"
          >
            {m.processing_nav()}
          </Link>
          .
        </p>
      </LegalSection>
      <LegalSection id="opplysninger" title={m.privacy_data_title()}>
        <Bullets
          items={[
            m.privacy_data_name(),
            m.privacy_data_password(),
            m.privacy_data_two_factor(),
            m.privacy_data_sessions(),
            m.privacy_data_events(),
            m.privacy_data_email(),
            m.privacy_data_last_school(),
            m.privacy_data_problem_report(),
          ]}
        />
      </LegalSection>
      <LegalSection id="formal" title={m.privacy_purpose_title()}>
        <Bullets
          items={[
            m.privacy_purpose_sign_in(),
            m.privacy_purpose_email(),
            m.privacy_purpose_abuse(),
            m.privacy_purpose_support(),
          ]}
        />
        <p>{m.privacy_basis_text()}</p>
      </LegalSection>
      <LegalSection id="mottakere" title={m.privacy_recipients_title()}>
        <p>{m.privacy_recipients_text()}</p>
        <ProcessorTable />
        <p>{m.privacy_recipients_pwned()}</p>
      </LegalSection>
      <LegalSection id="overforing" title={m.privacy_transfer_title()}>
        <p>{m.privacy_transfer_text()}</p>
        <p>{m.privacy_transfer_basis()}</p>
      </LegalSection>
      <LegalSection id="lagring" title={m.privacy_retention_title()}>
        <AccountRetention />
        <Missing>{m.legal_missing_mailjet_retention()}</Missing>
      </LegalSection>
      <LegalSection id="rettigheter" title={m.privacy_rights_title()}>
        <p>{m.privacy_rights_lead()}</p>
        <Bullets
          items={[
            m.privacy_rights_access(),
            m.privacy_rights_correct(),
            m.privacy_rights_delete(),
            m.privacy_rights_restrict(),
            m.privacy_rights_object(),
          ]}
        />
        <p>{m.privacy_rights_how()}</p>
        <ContactEmail />
        <p>{m.privacy_rights_deadline()}</p>
        <p>{m.privacy_rights_limits()}</p>
        <p>{m.privacy_rights_school()}</p>
      </LegalSection>
      <LegalSection id="klage" title={m.privacy_complaint_title()}>
        <p>
          {m.privacy_complaint_text()}{' '}
          <a
            href="https://www.datatilsynet.no"
            className="underline underline-offset-2"
          >
            {m.privacy_complaint_link()}
          </a>
          .
        </p>
      </LegalSection>
      <LegalSection id="krav" title={m.privacy_required_title()}>
        <p>{m.privacy_required_text()}</p>
      </LegalSection>
      <LegalSection id="informasjonskapsler" title={m.privacy_cookies_title()}>
        <Bullets
          items={[
            m.privacy_cookies_session(),
            m.privacy_cookies_two_factor(),
            m.privacy_cookies_trusted(),
            m.privacy_cookies_theme(),
            m.privacy_cookies_drafts(),
          ]}
        />
        <p>{m.privacy_cookies_none()}</p>
      </LegalSection>
      <LegalSection id="automatiserte" title={m.privacy_automated_title()}>
        <p>{m.privacy_automated_text()}</p>
      </LegalSection>
      <LegalSection id="endringer" title={m.privacy_changes_title()}>
        <p>{m.privacy_changes_text()}</p>
      </LegalSection>
    </LegalPage>
  )
}
