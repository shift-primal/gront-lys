// Sample data for `pnpm email:preview` (AC-10): invented values, never a real person or school.
export const previewAppUrl = 'http://localhost:3000'

export const previewData = {
  password_reset: {
    link: `${previewAppUrl}/tilbakestill-passord?token=eksempel-token-123`,
  },
} as const
