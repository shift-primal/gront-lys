import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { totpFor, wrongCode } from '../tests/support/totp'
import { expect, open, signInWithForm, test } from './support/fixtures'

// Each step of the setup and the code step is its own view, so each gets the axe run (AC-17).
async function noAxeViolations(page: Page) {
  await page.waitForTimeout(200)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

// Spec 0014, milestone 1: a faglig leder without two factor is held at the setup, turns it on
// with a real code, keeps the recovery codes, and from then on signs in with a code.
test('a faglig leder sets up two factor, saves the recovery codes, and signs in with a code (AC-1 to AC-4)', async ({
  browser,
  baseURL,
  page,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  await data.member({
    schoolId: school.id,
    userId: account.userId,
    twoFactor: false,
  })

  await open(page, '/logg-inn')
  await signInWithForm(page, account)
  await expect(page).toHaveURL(/\/konto\/to-trinn$/)
  await expect(
    page.getByText('Rollen din krever to-trinns innlogging'),
  ).toBeVisible()

  // Every school page sends the account back here until two factor is on.
  await open(page, `/s/${school.slug}/innboks`)
  await expect(page).toHaveURL(/\/konto\/to-trinn$/)

  await page.getByLabel('Passord', { exact: true }).fill('feil-passord-her')
  await page.getByRole('button', { name: 'Fortsett' }).click()
  await expect(page.getByRole('alert')).toHaveText('Feil passord')
  await page.getByLabel('Passord', { exact: true }).fill(account.password)
  await page.getByRole('button', { name: 'Fortsett' }).click()

  await expect(
    page.getByRole('img', { name: /QR-kode for autentiseringsappen/ }),
  ).toBeVisible()
  const key = (
    await page
      .getByText('Nøkkel for å skrive inn for hånd')
      .locator('xpath=following-sibling::p')
      .innerText()
  ).replace(/\s+/g, '')
  const link = `otpauth://totp/x?secret=${key}`
  await noAxeViolations(page)

  const code = page.getByLabel('3. Skriv inn koden fra appen')
  await code.fill(wrongCode(totpFor(link)))
  await page.getByRole('button', { name: 'Slå på' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Koden stemmer ikke. Sjekk at klokken på telefonen er riktig.',
  )
  await code.fill(totpFor(link))
  await page.getByRole('button', { name: 'Slå på' }).click()

  await expect(
    page.getByRole('heading', { name: 'Gjenopprettingskoder' }),
  ).toBeFocused()
  await expect(
    page
      .getByRole('list', { name: 'Gjenopprettingskodene dine' })
      .getByRole('listitem'),
  ).toHaveCount(10)
  await noAxeViolations(page)
  const done = page.getByRole('button', { name: 'Fortsett' })
  await expect(done).toBeDisabled()
  await page.getByLabel('Jeg har lagret kodene').check()
  await done.click()
  await expect(page).toHaveURL(new RegExp(`/s/${school.slug}/innboks$`))

  // A new browser: the password alone makes no session; the code does.
  const context = await browser.newContext({ baseURL, locale: 'nb-NO' })
  const other = await context.newPage()
  await open(other, '/logg-inn')
  await other.getByLabel('E-post').fill(account.email)
  await other.getByLabel('Passord', { exact: true }).fill(account.password)
  await other.getByRole('button', { name: 'Logg inn' }).click()
  await expect(
    other.getByRole('heading', { name: 'Skriv inn koden fra appen' }),
  ).toBeVisible()
  await expect(other.getByLabel('Kode fra appen')).toBeFocused()
  await noAxeViolations(other)
  expect(await data.sessionCount(account.userId)).toBe(1)
  await other.getByLabel('Kode fra appen').fill(totpFor(link))
  await other.getByRole('button', { name: 'Logg inn' }).click()
  await expect(other).toHaveURL(new RegExp(`/s/${school.slug}/innboks$`))
  await context.close()
})
