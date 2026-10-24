// Transactional email (spec 0009). These lists also generate the `email_delivery` CHECKs.

// A closed list: adding a template means its schema, its React component, its messages, and
// its value here (the migration that adds it widens the CHECK).
export const emailTemplates = [
  'password_reset',
  'leader_invite',
  'member_invite',
  // Spec 0014, AC-15: the notice that a leader or support turned two factor off.
  'two_factor_reset',
  // Spec 0014, AC-10, AC-15: changing the sign in email, to the old address, then the new one.
  'email_change_approve',
  'email_change_confirm',
  // Spec 0014, AC-3, AC-15: the warning that the code step locked after many wrong codes.
  'code_step_locked',
  // Spec 0037, AC-1: someone other than the faglig leder reported an avvik or a TEA avvik.
  'new_case',
] as const

export type EmailTemplate = (typeof emailTemplates)[number]

// Where one email is. Moves only along the transition table in spec 0009.
export const deliveryStatuses = [
  'queued',
  'sent',
  'delivered',
  'bounced',
  'complained',
  'failed',
] as const

export type DeliveryStatus = (typeof deliveryStatuses)[number]

// Set exactly when `status` is `failed`.
export const deliveryFailReasons = [
  'provider_rejected',
  'attempts_exhausted',
  'transport_disabled',
  'invite_superseded',
  // The link was not on the app's own origin, so nothing was sent.
  'link_refused',
] as const

export type DeliveryFailReason = (typeof deliveryFailReasons)[number]
