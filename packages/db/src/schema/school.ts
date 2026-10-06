import { schoolStatuses } from '@gront-lys/core/tenancy'
import { sql } from 'drizzle-orm'
import {
  char,
  check,
  date,
  pgPolicy,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'
import { id, standardColumns } from './columns.ts'
import { appRole, platformRole } from './roles.ts'
import { oneOf } from './sql.ts'

// The tenant itself: its key is `id`, not `school_id`.
export const school = pgTable(
  'school',
  {
    id: id(),
    slug: text('slug').notNull().unique('school_slug_unique'),
    displayName: text('display_name').notNull(),
    orgNumber: char('org_number', { length: 9 }).notNull(),
    legalName: text('legal_name'),
    approvalReference: text('approval_reference'),
    visitStreet: text('visit_street'),
    visitPostcode: text('visit_postcode'),
    visitCity: text('visit_city'),
    postalStreet: text('postal_street'),
    postalPostcode: text('postal_postcode'),
    postalCity: text('postal_city'),
    contactName: text('contact_name'),
    contactPhone: text('contact_phone'),
    contactEmail: text('contact_email'),
    status: text('status', { enum: schoolStatuses })
      .notNull()
      .default('active'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    // The data processing agreement (GDPR art. 28, spec 0008): all three or none.
    dpaSignedOn: date('dpa_signed_on'),
    dpaVersion: text('dpa_version'),
    dpaSignedBy: text('dpa_signed_by'),
    ...standardColumns(),
  },
  () => [
    check(
      'school_slug_format',
      sql`slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 48`,
    ),
    check('school_org_number_valid', sql`is_valid_org_number(org_number)`),
    check('school_visit_postcode_format', sql`visit_postcode ~ '^\\d{4}$'`),
    check('school_postal_postcode_format', sql`postal_postcode ~ '^\\d{4}$'`),
    check(
      'school_visit_address_complete',
      sql`(visit_street is null and visit_postcode is null and visit_city is null) or (visit_street is not null and visit_postcode is not null and visit_city is not null)`,
    ),
    check(
      'school_postal_address_complete',
      sql`(postal_street is null and postal_postcode is null and postal_city is null) or (postal_street is not null and postal_postcode is not null and postal_city is not null)`,
    ),
    check('school_status_valid', oneOf('status', schoolStatuses)),
    check(
      'school_closed_at_matches_status',
      sql`(closed_at is not null) = (status = 'closed')`,
    ),
    check(
      'school_dpa_complete',
      sql`(dpa_signed_on is null) = (dpa_version is null) and (dpa_signed_on is null) = (dpa_signed_by is null)`,
    ),
    check(
      'school_dpa_lengths',
      sql`length(dpa_version) between 1 and 40 and length(dpa_signed_by) between 1 and 120`,
    ),
    // With no school set, an account sees only the schools where it is an active member.
    pgPolicy('school_app_select', {
      for: 'select',
      to: appRole,
      using: sql`id = app_school_id() or (app_school_id() is null and exists (select 1 from member m where m.school_id = school.id and m.user_id = app_user_id() and m.status = 'active'))`,
    }),
    pgPolicy('school_app_update', {
      for: 'update',
      to: appRole,
      using: sql`id = app_school_id()`,
      withCheck: sql`id = app_school_id()`,
    }),
    pgPolicy('school_platform_all', {
      for: 'all',
      to: platformRole,
      using: sql`true`,
      withCheck: sql`true`,
    }),
    // A closed school row is never updated again, only deleted by the purge (owner).
    pgPolicy('school_app_open_update', {
      as: 'restrictive',
      for: 'update',
      to: appRole,
      using: sql`status <> 'closed'`,
      withCheck: sql`true`,
    }),
    pgPolicy('school_platform_open_update', {
      as: 'restrictive',
      for: 'update',
      to: platformRole,
      using: sql`status <> 'closed'`,
      withCheck: sql`true`,
    }),
  ],
)
