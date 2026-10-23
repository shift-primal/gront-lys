import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  appCode,
  expect,
  freshIp,
  open,
  openReceiptCase,
  signedInContext,
  test,
  unfoldAll,
} from './support/fixtures'
import { settled } from './support/settled'

async function noAxeViolations(page: Page) {
  await settled(page)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

// Spec 0024, AC-1 to AC-3: the faglig leder removes a name typed into "Fakta" with "Fjern
// innhold". The session was last confirmed 11 minutes ago, so it asks "Bekreft at det er deg"
// first. The entry then reads "Innhold fjernet" with who, when and why. The reporter is never
// offered the button.
test('the faglig leder removes the text of an entry, with a reason', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  test.slow()
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  const base = `/s/${school.slug}`

  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher)
  const tp = asTeacher.page
  await open(tp, `${base}/meld/avvik`)
  await tp
    .getByLabel('Hva slags avvik?')
    .selectOption({ label: 'Nestenulykke' })
  await tp.getByLabel('Kort tittel').fill('Bremset sent')
  await tp.getByLabel('Hva skjedde?').fill('Elev E-4821 bremset for sent.')
  await tp.getByRole('button', { name: 'Meld avvik' }).click()
  await openReceiptCase(tp)
  await expect(tp.getByRole('button', { name: 'Fjern innhold' })).toHaveCount(0)

  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
  })
  const page = await context.newPage()
  await open(page, `${base}/saker/AVV-1`)
  // A record opens only its current step's sections (spec 0032, AC-17).
  await unfoldAll(page)
  const facts = page.getByRole('region', { name: 'Fakta' })
  await facts.getByLabel(/^Faktum/).fill('Ola Nordmann satt på i bilen.')
  await facts.getByRole('button', { name: 'Legg til' }).click()
  await expect(facts).toContainText('Ola Nordmann satt på i bilen.')

  await data.confirmSessions(leader.userId, 11)
  await facts.getByRole('button', { name: 'Fjern innhold' }).click()
  const dialog = page.getByRole('dialog', { name: 'Fjerne innholdet?' })
  await expect(dialog).toContainText('kan ikke hentes tilbake')
  await noAxeViolations(page)
  await dialog.getByRole('button', { name: 'Fjern innhold' }).click()
  await expect(dialog.getByText('Fyll ut dette feltet.')).toBeVisible()
  await dialog.getByLabel('Grunn').fill('Navn på en elev')
  await dialog.getByRole('button', { name: 'Fjern innhold' }).click()
  const stepUp = page.getByRole('dialog', { name: 'Bekreft at det er deg' })
  await stepUp
    .getByLabel('Kode fra appen eller gjenopprettingskode')
    .fill(appCode(leader) ?? '')
  await stepUp.getByRole('button', { name: 'Bekreft' }).click()
  await expect(page.getByText('Innholdet er fjernet')).toBeVisible()
  await expect(facts).not.toContainText('Ola Nordmann')
  await expect(facts).toContainText('Innhold fjernet')
  await expect(facts).toContainText('Fjernet av E2E Testesen')
  await expect(facts).toContainText('Grunn: Navn på en elev')
  await expect(
    facts.getByRole('button', { name: 'Fjern innhold' }),
  ).toHaveCount(0)
  await context.close()

  // The name is gone for the reporter too.
  await tp.reload()
  await expect(tp.getByText('Ola Nordmann')).toHaveCount(0)
  await asTeacher.context.close()
})
