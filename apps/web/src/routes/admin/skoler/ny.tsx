import { createFileRoute } from '@tanstack/react-router'
import { NewSchoolPage } from '#/features/admin/new-school-page'

export const Route = createFileRoute('/admin/skoler/ny')({
  component: NewSchoolPage,
})
