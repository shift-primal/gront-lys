// Sample data for `pnpm email:preview` (AC-10): invented values, never a real person or school.
export const previewAppUrl = 'http://localhost:3000'

export const previewData = {
  password_reset: {
    link: `${previewAppUrl}/tilbakestill-passord?token=eksempel-token-123`,
  },
  leader_invite: {
    schoolName: 'Eksempel Trafikkskole',
    link: `${previewAppUrl}/invitasjon#t=${'e'.repeat(43)}`,
  },
  member_invite: {
    schoolName: 'Eksempel Trafikkskole',
    role: 'teacher',
    link: `${previewAppUrl}/invitasjon#t=${'e'.repeat(43)}`,
  },
  two_factor_reset: {
    link: `${previewAppUrl}/logg-inn`,
  },
  email_change_approve: {
    link: `${previewAppUrl}/bekreft-epost?token=eksempel-token-456`,
  },
  email_change_confirm: {
    link: `${previewAppUrl}/bekreft-epost?token=eksempel-token-789`,
  },
  code_step_locked: {
    link: `${previewAppUrl}/glemt-passord`,
  },
  new_case: {
    schoolName: 'Eksempel Trafikkskole',
    caseType: 'tea_deviation',
    reference: 'TEA-12',
    dueOn: '2026-10-28',
    link: `${previewAppUrl}/s/eksempel/saker/TEA-12`,
  },
} as const
