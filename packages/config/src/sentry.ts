import { scrubDeep } from './scrub.ts'

// Sentry v11's defaults collect cookies, headers, bodies and local variables.
// We send stack traces only: no personal data leaves the app.
export const sentryDataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  genAI: { inputs: false, outputs: false },
  graphQL: { document: false, variables: false },
}

// For `beforeSend` and `beforeBreadcrumb`: a URL with `?token=` (the reset link) is scrubbed
// wherever it appears, in the request, the transaction name or a breadcrumb.
export function scrubSentry<T>(item: T): T {
  return scrubDeep(item)
}
