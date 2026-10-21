import { m } from '@gront-lys/i18n/messages'
import {
  Bullets,
  ContactEmail,
  LegalPage,
  LegalSection,
  Missing,
  OperatorFacts,
  ProcessorTable,
  SchoolRetention,
} from './legal'

// `/databehandleravtale` (spec 0027, AC-4): the agreement each school signs, in the order of
// GDPR art. 28 (3). The facts come from the code; the legal duties wait on the lawyer.
export function DpaPage() {
  return (
    <LegalPage
      title={m.processing_title()}
      lead={m.processing_lead()}
      showVersion
    >
      <LegalSection id="parter" title={m.processing_parties_title()}>
        <p>{m.processing_parties_text()}</p>
        <OperatorFacts />
        <p>{m.processing_parties_operator()}</p>
        <Missing>{m.processing_missing_operator_access()}</Missing>
      </LegalSection>
      <LegalSection id="behandlingen" title={m.processing_subject_title()}>
        <Bullets
          items={[
            m.processing_subject_what(),
            m.processing_subject_duration(),
            m.processing_subject_nature(),
            m.processing_subject_purpose(),
          ]}
        />
      </LegalSection>
      <LegalSection id="opplysninger" title={m.processing_categories_title()}>
        <h3 className="font-semibold">{m.processing_people_title()}</h3>
        <Bullets
          items={[
            m.processing_people_staff(),
            m.processing_people_students(),
            m.processing_people_others(),
          ]}
        />
        <h3 className="font-semibold">{m.processing_data_title()}</h3>
        <Bullets
          items={[
            m.processing_data_contact(),
            m.processing_data_employment(),
            m.processing_data_competence(),
            m.processing_data_health(),
            m.processing_data_cases(),
            m.processing_data_log(),
          ]}
        />
        <Missing>{m.processing_missing_health()}</Missing>
      </LegalSection>
      <LegalSection id="instrukser" title={m.processing_instructions_title()}>
        <Missing>{m.processing_missing_instructions()}</Missing>
      </LegalSection>
      <LegalSection
        id="taushetsplikt"
        title={m.processing_confidentiality_title()}
      >
        <Missing>{m.processing_missing_confidentiality()}</Missing>
      </LegalSection>
      <LegalSection id="sikkerhet" title={m.processing_security_title()}>
        <Bullets
          items={[
            m.processing_security_eu(),
            m.processing_security_encrypted(),
            m.processing_security_separate(),
            m.processing_security_two_factor(),
            m.processing_security_backup(),
            m.processing_security_logs(),
          ]}
        />
      </LegalSection>
      <LegalSection
        id="underleverandorer"
        title={m.processing_subprocessors_title()}
      >
        <p>{m.processing_subprocessors_text()}</p>
        <ProcessorTable />
        <Missing>{m.processing_missing_subprocessors()}</Missing>
      </LegalSection>
      <LegalSection id="rettigheter" title={m.processing_rights_title()}>
        <p>{m.processing_rights_text()}</p>
        <ContactEmail />
      </LegalSection>
      <LegalSection id="sikkerhetsbrudd" title={m.processing_breach_title()}>
        <Missing>{m.processing_missing_breach()}</Missing>
      </LegalSection>
      <LegalSection id="sletting" title={m.processing_deletion_title()}>
        <Bullets
          items={[
            m.legal_end_read_only(),
            m.legal_end_five_years(),
            m.legal_end_purge(),
          ]}
        />
        <Missing>{m.processing_missing_deletion()}</Missing>
        <h3 className="font-semibold">{m.processing_retention_title()}</h3>
        <SchoolRetention />
        <Missing>{m.legal_missing_mailjet_retention()}</Missing>
      </LegalSection>
      <LegalSection id="logg" title={m.processing_log_title()}>
        <p>{m.processing_log_what()}</p>
        <p>{m.processing_log_why()}</p>
        <p>{m.processing_log_how_long()}</p>
        <Missing>{m.processing_missing_log()}</Missing>
      </LegalSection>
      <LegalSection id="revisjon" title={m.processing_audit_title()}>
        <Missing>{m.processing_missing_audit()}</Missing>
      </LegalSection>
      <LegalSection id="varighet" title={m.processing_term_title()}>
        <Missing>{m.processing_missing_term()}</Missing>
      </LegalSection>
    </LegalPage>
  )
}
