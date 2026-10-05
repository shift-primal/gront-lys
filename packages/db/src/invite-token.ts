import { createHash, getRandomValues } from 'node:crypto'

// An invite link's token (spec 0008): 32 random bytes as base64url, 43 characters, 256 bits.
// Only its SHA-256 is stored; the raw token lives in the link's fragment and request bodies, and
// for an emailed invite only in the worker's memory while it sends (spec 0009, AC-13). Shared
// by the web app and the worker, so both make the same format.
export function newInviteToken(): string {
  return Buffer.from(getRandomValues(new Uint8Array(32))).toString('base64url')
}

export function inviteTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

// `<origin>/invitasjon#t=<token>`: a fragment is never sent to a server, so the token stays out
// of access logs, proxies, Sentry and referrers.
export function inviteLink(baseURL: string, token: string): string {
  return `${new URL('/invitasjon', baseURL).toString()}#t=${token}`
}
