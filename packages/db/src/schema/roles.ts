import { pgRole } from 'drizzle-orm/pg-core'

// Created by SQL in the migrations (NOLOGIN; passwords come from docs/runbooks/database-roles.md).
export const appRole = pgRole('gront_lys_app').existing()
export const platformRole = pgRole('gront_lys_platform').existing()
