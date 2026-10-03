import { createFileRoute } from '@tanstack/react-router'
import { Home } from '#/features/school/home'

export const Route = createFileRoute('/s/$schoolSlug/')({ component: Home })
