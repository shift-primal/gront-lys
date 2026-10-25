import AxeBuilder from '@axe-core/playwright'
import type { Browser, Page } from '@playwright/test'
import type { E2eData } from './support/db'
import { expect, freshIp, type Leader, open, test } from './support/fixtures'
import { settled } from './support/settled'

async function noAxeViolations(page: Page) {
  await settled(page)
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
  await expect(classes.getByText('Ikke sett i TEA')).toBeVisible()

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
    confirm.getByText('kommer det på neste endringsmelding', {
      exact: false,
    }),
  ).toBeVisible()
  await noAxeViolations(page)
  await confirm.getByRole('button', { name: 'Avbryt' }).click()
  // A reload brings the unsaved number back (spec 0040); cancelling it leaves the saved one.
  await open(page, `/s/${school.slug}/skole`)
  await expect(identity.getByLabel('Organisasjonsnummer')).toHaveValue(
    '923 456 783',
  )
  await identity.getByRole('button', { name: 'Avbryt' }).click()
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

// Spec 0011, AC-5 to AC-7 and AC-12: the notice hint on the two reportable sections, the
// contact note, "Samme som forretningssted" copying the saved place of business, a contact
// save, and "Fjern datoen" on a class already seen in TEA.
test('the postal address copies the place of business, and a TEA date can be cleared', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const { context, page } = await schoolPage(browser, baseURL, leader, data)
  const hint =
    'Endringer i foretaksnavn, organisasjonsnummer eller forretningssted kan være meldepliktige og bør da meldes skriftlig til Statens vegvesen straks (trafikkopplæringsforskriften § 5-3 (6)).'
  await expect(
    section(page, 'Navn og godkjenning').getByText(hint),
  ).toBeVisible()
  await expect(section(page, 'Forretningssted').getByText(hint)).toBeVisible()
  await expect(section(page, 'Postadresse').getByText(hint)).toHaveCount(0)

  const visit = section(page, 'Forretningssted')
  await visit.getByRole('button', { name: 'Endre' }).click()
  await visit.getByLabel('Adresse', { exact: true }).fill('Storgata 1')
  await visit.getByLabel('Postnummer', { exact: true }).fill('0150')
  await visit.getByLabel('Sted', { exact: true }).fill('Oslo')
  await visit.getByRole('button', { name: 'Lagre' }).click()
  await expect(visit.getByText('Storgata 1')).toBeVisible()

  const postal = section(page, 'Postadresse')
  await postal.getByRole('button', { name: 'Endre' }).click()
  await postal
    .getByRole('button', { name: 'Samme som forretningssted' })
    .click()
  await expect(postal.getByLabel('Adresse', { exact: true })).toHaveValue(
    'Storgata 1',
  )
  await expect(postal.getByLabel('Postnummer', { exact: true })).toHaveValue(
    '0150',
  )
  await postal.getByLabel('Adresse', { exact: true }).fill('Postboks 7')
  await postal.getByRole('button', { name: 'Lagre' }).click()
  await expect(postal.getByText('Postboks 7')).toBeVisible()
  // Nothing is linked: the place of business keeps its own street.
  await expect(visit.getByText('Storgata 1')).toBeVisible()

  const contact = section(page, 'Kontakt')
  await expect(
    contact.getByText(
      'Faglig leder er skolens kontaktperson mot Statens vegvesen (trafikkopplæringsforskriften § 6-6). Dette er skolens kontakt for alt annet.',
    ),
  ).toBeVisible()
  await contact.getByRole('button', { name: 'Endre' }).click()
  await contact.getByLabel('Telefon').fill('12')
  await contact.getByRole('button', { name: 'Lagre' }).click()
  await expect(contact.getByText('Ugyldig telefonnummer')).toBeVisible()
  await contact.getByLabel('Telefon').fill('22 33 44 55')
  await contact.getByLabel('E-post').fill('Post@Skolen.no')
  await contact.getByRole('button', { name: 'Lagre' }).click()
  await expect(contact.getByText('22334455')).toBeVisible()
  await expect(contact.getByText('post@skolen.no')).toBeVisible()

  const classes = section(page, 'Klasser skolen tilbyr')
  await classes.getByRole('button', { name: 'Legg til klasse' }).click()
  const add = page.getByRole('dialog', { name: 'Legg til klasse' })
  await add.getByRole('combobox').selectOption('B')
  await add.getByRole('button', { name: 'Legg til' }).click()
  await classes.getByRole('button', { name: 'Sett i TEA for Klasse B' }).click()
  const first = page.getByRole('dialog', { name: /Sett i TEA/ })
  await expect(first.getByRole('button', { name: 'Fjern datoen' })).toHaveCount(
    0,
  )
  await first.getByRole('button', { name: 'Lagre' }).click()
  await expect(classes.getByText(/Sett i TEA \d/)).toBeVisible()

  await classes.getByRole('button', { name: 'Sett i TEA for Klasse B' }).click()
  await page
    .getByRole('dialog', { name: /Sett i TEA/ })
    .getByRole('button', { name: 'Fjern datoen' })
    .click()
  await expect(classes.getByText('Ikke sett i TEA')).toBeVisible()
  await context.close()
})

// Spec 0011, AC-1: the page and its menu link are for the active faglig leder only; a teacher
// gets not found, and a closed school shows its leader the page with no edit buttons.
test('a teacher gets not found, and a closed school is read only', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-forwarded-for': freshIp() },
  })
  const page = await context.newPage()
  // The worker's leader is a teacher in their second school.
  const asTeacher = leader.schools[1]?.slug ?? ''
  await open(page, `/s/${asTeacher}`)
  await expect(page.getByRole('link', { name: 'Skolen' })).toHaveCount(0)
  const answer = await page.goto(`/s/${asTeacher}/skole`)
  expect(answer?.status()).toBe(404)
  await expect(
    page.getByRole('heading', { name: 'Fant ikke siden' }),
  ).toBeVisible()

  const closed = await data.school('closed')
  await data.member({ schoolId: closed.id, userId: leader.userId })
  await open(page, `/s/${closed.slug}/skole`)
  await expect(
    page.getByRole('heading', { name: 'Skolen', level: 1 }),
  ).toBeVisible()
  await expect(
    page.getByText('Skolen er avsluttet.', { exact: false }),
  ).toBeVisible()
  await expect(page.getByText('910000004')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Endre' })).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Legg til klasse' }),
  ).toHaveCount(0)
  await context.close()
})
