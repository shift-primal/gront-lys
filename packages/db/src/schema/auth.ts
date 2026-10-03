import { accountEventKinds, signInFailedReasons } from '@gront-lys/core/auth'
import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { user } from './account.ts'
import { appRole, platformRole } from './roles.ts'
import { oneOf } from './sql.ts'

// Better Auth's tables (spec 0006). Global, with no school_id; the app role reaches them without
// RLS, like `user`. Ids come from Postgres, as Better Auth runs with `generateId: false`.
const authId = () => uuid('id').primaryKey().defaultRandom()

const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

// One row per signed in browser. `updated_at` moves at most every 5 minutes ("last active").
export const session = pgTable(
  'session',
  {
    id: authId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // Never sent to the browser except as the httpOnly cookie.
    token: text('token').notNull().unique('session_token_unique'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    ...timestamps(),
  },
  (t) => [index('session_user_id_idx').on(t.userId)],
)

// Better Auth's `account` model, renamed so it is never mistaken for a person's account.
export const authCredential = pgTable(
  'auth_credential',
  {
    id: authId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    // Better Auth's scrypt hash (`hashPassword` from better-auth/crypto).
    password: text('password'),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    scope: text('scope'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
      withTimezone: true,
    }),
    ...timestamps(),
  },
  (t) => [
    unique('auth_credential_provider_account_unique').on(
      t.providerId,
      t.accountId,
    ),
    index('auth_credential_user_id_idx').on(t.userId),
  ],
)

// Reset tokens: `identifier` is `reset-password:` plus the SHA-256 of `reset-password:<token>`
// (never the token itself), `value` the user id.
export const verification = pgTable(
  'verification',
  {
    id: authId(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ...timestamps(),
  },
  (t) => [index('verification_identifier_idx').on(t.identifier)],
)

// Better Auth's IP limits plus our own throttle keys (`signin-email-ip:`, `signin-email:`,
// `reset-email:`, each a keyed hash). For our keys `last_request` is the window start.
export const rateLimit = pgTable('rate_limit', {
  id: authId(),
  key: text('key').notNull().unique('rate_limit_key_unique'),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
})

// Sign ins, failures, sign outs, ended sessions and resets (AC-11). Append only for the app;
// only `auth_cleanup` on the platform role clears IP and browser after 90 days and deletes
// rows after 5 years (AC-12).
export const accountEvent = pgTable(
  'account_event',
  {
    id: authId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: accountEventKinds }).notNull(),
    reason: text('reason', { enum: signInFailedReasons }),
    // No foreign key: the session row is deleted long before the event.
    sessionId: uuid('session_id'),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('account_event_user_at_idx').on(t.userId, t.at.desc()),
    index('account_event_at_idx').on(t.at),
    check('account_event_kind_valid', oneOf('kind', accountEventKinds)),
    check(
      'account_event_reason_valid',
      sql`(kind = 'sign_in_failed') = (reason is not null) and (reason is null or ${oneOf('reason', signInFailedReasons)})`,
    ),
    pgPolicy('account_event_app_select', {
      for: 'select',
      to: appRole,
      using: sql`user_id = app_user_id()`,
    }),
    // Better Auth's hooks write before any context is set, so the insert is open by design.
    pgPolicy('account_event_app_insert', {
      for: 'insert',
      to: appRole,
      withCheck: sql`true`,
    }),
    pgPolicy('account_event_platform_select', {
      for: 'select',
      to: platformRole,
      using: sql`true`,
    }),
    pgPolicy('account_event_platform_update', {
      for: 'update',
      to: platformRole,
      using: sql`true`,
      withCheck: sql`true`,
    }),
    pgPolicy('account_event_platform_delete', {
      for: 'delete',
      to: platformRole,
      using: sql`true`,
    }),
  ],
)
