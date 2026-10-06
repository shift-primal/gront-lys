import AxeBuilder from '@axe-core/playwright'
import type { Browser, Page } from '@playwright/test'
import type { E2eData } from './support/db'
import { expect, freshIp, type Leader, open, test } from './support/fixtures'

async function noAxeViolations(page: Page) {
  // Overlays fade in over 150ms; read contrast from the settled state.
  await page.waitForTimeout(200)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

// A school of its own where the worker's leader is faglig leder, so one test's classes and
// saves never show in another's.
async function schoolPage(
  browser: Browser,
  baseURL: string | undefined,
  leader: Leader,
  data: E2eData,
  viewport?: { width: number; height: number },
) {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-forwarded-for': freshIp() },
    ...(viewport ? { viewport } : {}),
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/skole`)
  return { school, context, page }
}

const section = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true })

// Spec 0011, the happy path (AC-2, AC-3, AC-5, AC-10 to AC-13, AC-16): the leader fills in a
// section, saves the place of business, adds class B, marks it seen in TEA, removes it with a
// reason and finds it under "Vis tidligere klasser", on a phone.
test('a faglig leder keeps the school information and the classes on a phone', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const { context, page } = await schoolPage(browser, baseURL, leader, data, {
    width: 390,
    height: 844,
  })
  await expect(
    page.getByRole('heading', { name: 'Skolen', level: 1 }),
  ).toBeVisible()
  await noAxeViolations(page)

  const identity = section(page, 'Navn og godkjenning')
  await identity.getByRole('button', { name: 'Endre' }).click()
  await identity.getByLabel('Foretaksnavn').fill('Nord Trafikkskole AS')
  await identity.getByRole('button', { name: 'Lagre' }).click()
  await expect(identity.getByText('Lagret')).toBeVisible()
  await expect(identity.getByText('Nord Trafikkskole AS')).toBeVisible()

  const visit = section(page, 'Forretningssted')
  await visit.getByRole('button', { name: 'Endre' }).click()
  await visit.getByLabel('Adresse', { exact: true }).fill('Storgata 1')
  await visit.getByRole('button', { name: 'Lagre' }).click()
  await expect(
    visit.getByText(
      'Fyll ut adresse, postnummer og sted, eller la alle stå tomme',
    ),
  ).toBeVisible()
  await visit.getByLabel('Postnummer', { exact: true }).fill('0150')
  await visit.getByLabel('Sted', { exact: true }).fill('Oslo')
  await visit.getByRole('button', { name: 'Lagre' }).click()
  await expect(visit.getByText('Storgata 1')).toBeVisible()

  const classes = section(page, 'Klasser skolen tilbyr')
  await expect(
    classes.getByText('Skolen har ikke registrert noen klasser ennå.'),
  ).toBeVisible()
  await classes.getByRole('button', { name: 'Legg til klasse' }).click()
  const add = page.getByRole('dialog', { name: 'Legg til klasse' })
  await add.getByRole('combobox').selectOption('B')
  await noAxeViolations(page)
  await add.getByRole('button', { name: 'Legg til' }).click()
  await expect(classes.getByText('Ikke bekreftet i TEA')).toBeVisible()

  await classes.getByRole('button', { name: 'Sett i TEA for Klasse B' }).click()
  const tea = page.getByRole('dialog', { name: /Sett i TEA/ })
  await expect(
    tea.getByText('Det er TEA som gjelder, ikke registreringen her.'),
  ).toBeVisible()
  await tea.getByRole('button', { name: 'Lagre' }).click()
  await expect(classes.getByText(/Sett i TEA \d/)).toBeVisible()

  await classes.getByRole('button', { name: 'Fjern Klasse B' }).click()
  const remove = page.getByRole('dialog', { name: /Fjern klasse/ })
  await remove.getByRole('button', { name: 'Fjern', exact: true }).click()
  await expect(remove.getByText('Fyll ut dette feltet.')).toBeVisible()
  await remove.getByLabel('Begrunnelse').fill('Lagt til ved en feil')
  await noAxeViolations(page)
  await remove.getByRole('button', { name: 'Fjern', exact: true }).click()
  await expect(
    classes.getByText('Skolen har ikke registrert noen klasser ennå.'),
  ).toBeVisible()
  await classes.getByLabel('Vis tidligere klasser').check()
  await expect(
    classes.getByText('Begrunnelse: Lagt til ved en feil'),
  ).toBeVisible()
  await context.close()
})

// Spec 0011, AC-4: a changed org number asks first; "Avbryt" saves nothing, "Endre" saves.
test('a changed organisasjonsnummer asks before it saves', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const { school, context, page } = await schoolPage(
    browser,
    baseURL,
    leader,
    data,
  )
  const identity = section(page, 'Navn og godkjenning')
  await identity.getByRole('button', { name: 'Endre' }).click()
  await identity.getByLabel('Organisasjonsnummer').fill('123456789')
  await identity.getByRole('button', { name: 'Lagre' }).click()
  await expect(identity.getByText('Ugyldig organisasjonsnummer')).toBeVisible()

  await identity.getByLabel('Organisasjonsnummer').fill('923 456 783')
  await identity.getByRole('button', { name: 'Lagre' }).click()
  const confirm = page.getByRole('dialog', {
    name: 'Endre organisasjonsnummer?',
  })
  await expect(
    confirm.getByText('Et nytt organisasjonsnummer kan bety et nytt foretak.', {
      exact: false,
    }),
  ).toBeVisible()
  await noAxeViolations(page)
  await confirm.getByRole('button', { name: 'Avbryt' }).click()
  await open(page, `/s/${school.slug}/skole`)
  await expect(identity.getByText('910000004')).toBeVisible()

  await identity.getByRole('button', { name: 'Endre' }).click()
  await identity.getByLabel('Organisasjonsnummer').fill('923456783')
  await identity.getByRole('button', { name: 'Lagre' }).click()
  await page
    .getByRole('dialog', { name: 'Endre organisasjonsnummer?' })
    .getByRole('button', { name: 'Endre' })
    .click()
  await expect(identity.getByText('923456783')).toBeVisible()
  await context.close()
})
