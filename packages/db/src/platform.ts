import { eq } from 'drizzle-orm'
import { createPooledDb, type Db } from './client.ts'
import { school } from './schema/index.ts'

// The platform role (DATABASE_URL_PLATFORM): school details and member counts, never names.
export function createPlatformDb(url: string, options: { max?: number } = {}) {
  return createPooledDb(url, options)
}

// Cron fan out: list ids here, then queue one job per school that runs through withSchoolJob.
export async function listSchoolIds(
  platformDb: Db,
  input: { status: 'active' | 'suspended' },
): Promise<string[]> {
  const rows = await platformDb
    .select({ id: school.id })
    .from(school)
    .where(eq(school.status, input.status))
  return rows.map((r) => r.id)
}
