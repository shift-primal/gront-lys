import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  expect,
  freshIp,
  open,
  signedInContext,
  test,
} from './support/fixtures'
import { settled } from './support/settled'

async function noAxeViolations(page: Page) {
  await settled(page)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

const osloToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' }).format(
    new Date(),
  )

// A native form post's download: its file name, and that it is a PDF.
async function downloads(page: Page, button: ReturnType<Page['getByRole']>) {
  const download = page.waitForEvent('download')
  await button.click()
  const file = await download
  const bytes = await readFile(await file.path())
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  return file.suggestedFilename()
}

// Spec 0038 (AC-2, AC-3, AC-7 to AC-11, AC-13, AC-18 to AC-20, AC-22), on a phone: the leader
// finds the reminder on Skolen, confirms the starting point, sees a new teacher as a line and on
// the board, dismisses it and takes that back, adds a change by hand, downloads the letter, marks
// it sent, downloads it again from the history, and finds both downloads in the Logg.
test('a faglig leder keeps the change notice to Statens vegvesen on a phone', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-forwarded-for': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/skole`)
  const section = page.getByRole('region', {
    name: 'Endringsmelding til Statens vegvesen',
  })
  await expect(
    section.getByText('Endringsmelding er ikke satt opp.'),
  ).toBeVisible()
  await section.getByRole('link', { name: 'Åpne endringsmeldingen' }).click()
  await expect(
    page.getByRole('heading', { name: 'Endringsmelding', level: 1 }),
  ).toBeVisible()
  await noAxeViolations(page)

  await page.getByRole('button', { name: 'Bekreft utgangspunkt' }).click()
  const startDialog = page.getByRole('dialog', { name: 'Bekreft utgangspunkt' })
  await expect(
    startDialog.getByText('faglig leder og faglig medansvarlige'),
  ).toBeVisible()
  await noAxeViolations(page)
  await startDialog.getByRole('button', { name: 'Bekreft' }).click()
  await expect(page.getByText('Ingen endringer å melde.')).toBeVisible()
  await expect(
    page.getByText(/^Utgangspunkt bekreftet \d.* av E2E Testesen$/),
  ).toBeVisible()

  // A teacher starts after the starting point.
  const kari = await data.account()
  await data.member({
    schoolId: school.id,
    userId: kari.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Nordmann',
  })
  await open(page, `/s/${school.slug}/laerere/klasser`)
  await expect(
    page.getByText('1 endring skal meldes til Statens vegvesen'),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Gå til endringsmeldingen' }).click()
  await expect(
    page.getByText(
      'Lærere som begynner eller slutter, innen to uker (§ 5-3 (7))',
    ),
  ).toBeVisible()
  await expect(page.getByText('Kari Nordmann begynner som lærer')).toBeVisible()
  await expect(page.getByText(/^Frist \d/)).toBeVisible()
  await noAxeViolations(page)

  await page
    .getByRole('button', {
      name: 'Skal ikke meldes: Kari Nordmann begynner som lærer',
    })
    .click()
  const dismiss = page.getByRole('dialog', { name: 'Skal ikke meldes' })
  await expect(
    dismiss.getByText('skal du heller ikke melde at personen slutter', {
      exact: false,
    }),
  ).toBeVisible()
  await dismiss.getByRole('button', { name: 'Lagre' }).click()
  await expect(dismiss.getByText('Fyll ut dette feltet.')).toBeVisible()
  await dismiss.getByLabel('Begrunnelse').fill('Registrert ved en feil')
  await noAxeViolations(page)
  await dismiss.getByRole('button', { name: 'Lagre' }).click()
  await expect(
    page.getByText('Begrunnelse: Registrert ved en feil'),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Merk som sendt' }),
  ).toBeDisabled()
  await page
    .getByRole('button', { name: 'Angre: Kari Nordmann begynner som lærer' })
    .click()
  await expect(
    page.getByRole('button', {
      name: 'Skal ikke meldes: Kari Nordmann begynner som lærer',
    }),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Legg til annen endring' }).click()
  const add = page.getByRole('dialog', { name: 'Legg til annen endring' })
  await add.getByLabel('Hva gjelder det?').selectOption('opening_hours_changed')
  await add.getByLabel('Beskrivelse').fill('Åpent til 18 på torsdager')
  await noAxeViolations(page)
  await add.getByRole('button', { name: 'Legg til' }).click()
  await expect(
    page.getByText('Ny åpningstid: Åpent til 18 på torsdager'),
  ).toBeVisible()
  await expect(page.getByText('Ingen frist')).toBeVisible()

  // AC-18: the letter as a PDF, with the privacy hint beside the button.
  const today = osloToday()
  await expect(
    page.getByText(
      'PDF-en kan inneholde personopplysninger. Del den bare med Statens vegvesen eller andre som skal ha den.',
    ),
  ).toBeVisible()
  expect(
    await downloads(
      page,
      page.getByRole('button', { name: 'Last ned brev (PDF)' }),
    ),
  ).toBe(`${school.slug}-endringsmelding-${today}.pdf`)

  await page.getByRole('button', { name: 'Merk som sendt' }).click()
  const send = page.getByRole('dialog', { name: 'Merk som sendt' })
  await send.getByRole('button', { name: 'Merk som sendt' }).click()
  await expect(send.getByText('Kryss av når brevet er sendt')).toBeVisible()
  await send.getByLabel('Brevet er sendt til Statens vegvesen').check()
  await noAxeViolations(page)
  await send.getByRole('button', { name: 'Merk som sendt' }).click()
  await expect(page.getByText('Ingen endringer å melde.')).toBeVisible()
  await expect(page.getByText(/^Sendt \d.*, 2 endringer$/)).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Last ned brev (PDF)' }),
  ).toHaveCount(0)

  // AC-19: the sent letter again, from its row in the history.
  expect(
    await downloads(
      page,
      page.getByRole('button', { name: /^Last ned endringsmeldingen sendt / }),
    ),
  ).toBe(`${school.slug}-endringsmelding-${today}.pdf`)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true)
  await noAxeViolations(page)

  // A letter whose lines changed comes back to the page with its notice.
  await open(page, `/s/${school.slug}/skole/endringsmelding?utskrift=endret`)
  await expect(
    page.getByText('Endringene har endret seg. Last inn siden på nytt.'),
  ).toBeVisible()
  await noAxeViolations(page)

  // AC-20: both downloads under "Innsyn og tilgang", linked to the page.
  const [y, mo, d] = today.split('-')
  await open(page, `/s/${school.slug}/logg?innsyn=vis`)
  await expect(
    page.getByText('Skrev ut endringsmeldingen', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText(`Skrev ut endringsmeldingen sendt ${d}.${mo}.${y}`),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Endringsmelding' }).first(),
  ).toHaveAttribute('href', `/s/${school.slug}/skole/endringsmelding`)
  await context.close()
})

// AC-1: a teacher gets the not found page.
test('the change notice is the faglig leder’s alone', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    teacher,
  )
  await open(page, `/s/${school.slug}/skole/endringsmelding`)
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(
    'Endringsmelding',
  )
  await context.close()
})
