import { z } from 'zod'

// The reads nothing else records (spec 0016, AC-5, AC-6), and the tilsyn printouts (spec 0036,
// AC-15). They also generate the CHECK.
export const auditEventKinds = [
  'school_opened',
  'audit_log_viewed',
  'teacher_card_viewed',
  'plan_printed',
  'case_printed',
  'approvals_printed',
  // The change notice letter (spec 0038, AC-20).
  'change_notice_printed',
] as const
export const auditEventKindSchema = z.enum(auditEventKinds)
export type AuditEventKind = z.infer<typeof auditEventKindSchema>

// A printout is a disclosure: every download is a row, kept five years like a change (spec 0036,
// AC-15, AC-16). Migration 0043 holds the same list in the read once index, the trigger and the
// prune.
export const printedAuditKinds = [
  'plan_printed',
  'case_printed',
  'approvals_printed',
  'change_notice_printed',
] as const satisfies readonly AuditEventKind[]
export type PrintedAuditKind = (typeof printedAuditKinds)[number]
// The reads recorded once per session.
export type ReadAuditKind = Exclude<AuditEventKind, PrintedAuditKind>

// The five logs the viewer reads side by side, by the one letter code the query and the cursor
// carry (spec 0016, Feature design): member_event, school_event, case_event, platform_event and
// audit_event.
export const auditSources = ['m', 's', 'c', 'p', 'a'] as const
export const auditSourceSchema = z.enum(auditSources)
export type AuditSource = z.infer<typeof auditSourceSchema>

// The "Område" filter (AC-4): one area per source, plus every area at once.
export const auditAreas = [
  'people',
  'school',
  'cases',
  'support',
  'access',
] as const
export const auditAreaSchema = z.enum(auditAreas)
export type AuditArea = z.infer<typeof auditAreaSchema>

const areaBySource: Readonly<Record<AuditSource, AuditArea>> = {
  m: 'people',
  s: 'school',
  c: 'cases',
  p: 'support',
  a: 'access',
}

export function areaOf(source: AuditSource): AuditArea {
  return areaBySource[source]
}

export function sourcesOf(area: AuditArea | undefined): readonly AuditSource[] {
  return area
    ? auditSources.filter((s) => areaBySource[s] === area)
    : auditSources
}

// Entries per page (AC-1).
export const auditPageSize = 50
