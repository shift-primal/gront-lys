import {
  sentryGlobalFunctionMiddleware,
  sentryGlobalRequestMiddleware,
} from '@sentry/tanstackstart-react'
import { createStart } from '@tanstack/react-start'
import { cspMiddleware } from '#/features/shell/csp'

export const startInstance = createStart(() => ({
  requestMiddleware: [sentryGlobalRequestMiddleware, cspMiddleware],
  functionMiddleware: [sentryGlobalFunctionMiddleware],
}))
