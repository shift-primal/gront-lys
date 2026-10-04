// An invite token's shape (spec 0008): 32 random bytes as base64url, 43 characters. Kept apart
// from token.ts, which uses node:crypto, so the browser can check a token too.
export const inviteTokenPattern = /^[A-Za-z0-9_-]{43}$/
