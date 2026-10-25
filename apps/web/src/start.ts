import {
  sentryGlobalFunctionMiddleware,
  sentryGlobalRequestMiddleware,
} from '@sentry/tanstackstart-react'
import { createStart } from '@tanstack/react-start'
import { cspMiddleware } from '#/features/shell/csp'
import { csrfMiddleware } from '#/features/shell/csrf'

export const startInstance = createStart(() => ({
  requestMiddleware: [
    sentryGlobalRequestMiddleware,
    csrfMiddleware,
    cspMiddleware,
  ],
  functionMiddleware: [sentryGlobalFunctionMiddleware],
}))
