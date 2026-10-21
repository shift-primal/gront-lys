import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  expect,
  open,
  schoolHome,
  schoolTest as test,
} from './support/fixtures'

// "Meld fra om et problem" (spec 0031): from the account menu on any signed in page, inside a
// school and outside one. Without a Sentry DSN the dev server logs the report's ids (AC-8).

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

async function openReport(page: Page) {
  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitem', { name: 'Meld fra om et problem' }).click()
  const dialog = page.getByRole('dialog', { name: 'Meld fra om et problem' })
  await expect(dialog).toBeVisible()
  return dialog
}

test('a report from a school page asks for the text, sends, and confirms with a toast', async ({
  page,
  leader,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, `${schoolHome(leader)}/innboks`)
  const dialog = await openReport(page)
  await expect(dialog).toContainText(
    'Vi sender med hvilken side du er på og hvilken skole du har åpen.',
  )
  const text = dialog.getByRole('textbox', { name: 'Hva skjedde?' })
  await expect(text).toHaveAccessibleDescription(/Ikke skriv navn/)

  await dialog.getByRole('button', { name: 'Send' }).click()
  await expect(dialog).toContainText('Fyll ut dette feltet.')
  expect(await new AxeBuilder({ page }).withTags(wcag).analyze()).toMatchObject(
    { violations: [] },
  )
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  await text.fill('Innboksen viser ikke den nye saken.')
  await dialog
    .getByRole('checkbox', { name: 'Jeg vil ha svar på e-post' })
    .check()
  await dialog.getByRole('button', { name: 'Send' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Takk! Meldingen er sendt.')).toBeVisible()
  await expect(page.getByText('Vi svarer deg på e-post.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Konto' })).toBeFocused()
})

test('a report from Konto, outside a school, sends with the account only', async ({
  page,
}) => {
  await open(page, '/konto')
  const dialog = await openReport(page)
  await dialog
    .getByRole('textbox', { name: 'Hva skjedde?' })
    .fill('Jeg finner ikke hvor jeg bytter passord.')
  await dialog.getByRole('button', { name: 'Send' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Takk! Meldingen er sendt.')).toBeVisible()
  await expect(page.getByText('Vi ser på det så snart vi kan.')).toBeVisible()
})

test('Avbryt forgets the text, so the next report starts empty', async ({
  page,
  leader,
}) => {
  await open(page, `${schoolHome(leader)}/innboks`)
  let dialog = await openReport(page)
  await dialog.getByRole('textbox', { name: 'Hva skjedde?' }).fill('Halvferdig')
  await dialog.getByRole('button', { name: 'Avbryt' }).click()
  await expect(dialog).toHaveCount(0)
  dialog = await openReport(page)
  await expect(
    dialog.getByRole('textbox', { name: 'Hva skjedde?' }),
  ).toHaveValue('')
})
