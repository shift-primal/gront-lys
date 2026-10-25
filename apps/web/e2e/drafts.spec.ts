import type { Page } from '@playwright/test'
import {
  expect,
  open,
  openReceiptCase,
  signedInContext,
  test,
  unfold,
} from './support/fixtures'

const restoredLine =
  'Teksten du ikke hadde lagret er hentet tilbake. Lagre for å beholde den.'

async function report(page: Page, base: string, title: string) {
  await open(page, `${base}/meld/avvik`)
  await page
    .getByLabel('Hva slags avvik?')
    .selectOption({ label: 'Nestenulykke' })
  await page.getByLabel('Kort tittel').fill(title)
  await page.getByLabel('Hva skjedde?').fill('Elev E-4821 glemte speilet.')
  await page.getByRole('button', { name: 'Meld avvik' }).click()
  await openReceiptCase(page)
}

// A reload as a phone does it when it puts the tab away and the person comes back.
async function reload(page: Page) {
  await page.reload()
  await page.waitForFunction(() => !('$_TSR' in window))
  await page.waitForLoadState('networkidle')
}

// Spec 0040, AC-1, AC-2, AC-5, AC-6: the conclusion Silje lost in the usertest comes back after a
// reload, open, with its line; Lagre removes the draft; a draft someone else saved over shows the
// conflict instead of writing over.
test('a case section keeps its unsaved text through a reload', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const base = `/s/${school.slug}`

  const asLeader = await signedInContext(browser, baseURL ?? '', leader)
  const page = asLeader.page
  await page.setViewportSize({ width: 390, height: 844 })
  await report(page, base, 'Speilet ble glemt')
  const address = page.url()

  const conclusion = page.getByRole('region', { name: 'Konklusjon' })
  await unfold(page, 'Konklusjon')
  await conclusion.getByRole('button', { name: 'Endre' }).click()
  await conclusion
    .getByLabel('Konklusjonen din')
    .fill('Eleven sjekket ikke speilet før filskifte.')
  await reload(page)

  // Open again, with the text and the line, and focus left alone.
  await expect(conclusion.getByLabel('Konklusjonen din')).toHaveValue(
    'Eleven sjekket ikke speilet før filskifte.',
  )
  await expect(conclusion).toContainText(restoredLine)
  await expect(conclusion.getByLabel('Konklusjonen din')).not.toBeFocused()

  // Someone else saves the conclusion meanwhile: the draft's save answers with the conflict.
  const other = await signedInContext(browser, baseURL ?? '', leader)
  await open(other.page, address)
  const theirs = other.page.getByRole('region', { name: 'Konklusjon' })
  await unfold(other.page, 'Konklusjon')
  await theirs.getByRole('button', { name: 'Endre' }).click()
  // The other tab shares the browser's storage only within one context; this one starts empty.
  await expect(theirs).not.toContainText(restoredLine)
  await theirs.getByLabel('Konklusjonen din').fill('Avklart med eleven.')
  await theirs.getByLabel('Utfall').selectOption({ label: 'Bekreftet' })
  await theirs.getByRole('button', { name: 'Lagre' }).click()
  // Saved, not just typed: a controlled textarea's text is in the region at once, and closing
  // the context before the save lands would cancel it.
  await expect(theirs.getByRole('button', { name: 'Endre' })).toBeVisible()
  await expect(theirs).toContainText('Avklart med eleven.')
  await other.context.close()

  await conclusion.getByLabel('Utfall').selectOption({ label: 'Bekreftet' })
  await conclusion.getByRole('button', { name: 'Lagre' }).click()
  await expect(conclusion).toContainText(
    'Noen andre har endret saken mens du skrev.',
  )
  await conclusion.getByRole('button', { name: 'Behold mine' }).click()
  await expect(conclusion).toContainText(
    'Eleven sjekket ikke speilet før filskifte.',
  )
  await expect(conclusion).not.toContainText(restoredLine)

  // Saved: a reload shows the read view, with no draft left.
  await reload(page)
  await unfold(page, 'Konklusjon')
  await expect(conclusion.getByRole('button', { name: 'Endre' })).toBeVisible()
  await expect(conclusion).not.toContainText(restoredLine)
  const left = await page.evaluate(() =>
    Object.keys(window.localStorage).filter((key) =>
      key.startsWith('gl_draft:'),
    ),
  )
  expect(left).toEqual([])
  await asLeader.context.close()
})

function draftKeys(page: Page) {
  return page.evaluate(() =>
    Object.keys(window.localStorage).filter((key) =>
      key.startsWith('gl_draft:'),
    ),
  )
}

// Spec 0040, AC-3, AC-7: Meld keeps what was typed through a reload, a submit then makes one
// case, and sign out removes every draft in the browser.
test('Meld keeps its text through a reload, and sign out removes drafts', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const base = `/s/${school.slug}`

  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    leader,
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, `${base}/meld/avvik`)
  await page
    .getByLabel('Hva slags avvik?')
    .selectOption({ label: 'Nestenulykke' })
  await page.getByLabel('Kort tittel').fill('Nesten påkjørt syklist')
  await page.getByLabel('Hva skjedde?').fill('Eleven så ikke syklisten.')
  await reload(page)

  await expect(page.getByLabel('Kort tittel')).toHaveValue(
    'Nesten påkjørt syklist',
  )
  await expect(page.getByLabel('Hva skjedde?')).toHaveValue(
    'Eleven så ikke syklisten.',
  )
  await expect(page.getByText(restoredLine)).toBeVisible()
  await page.getByRole('button', { name: 'Meld avvik' }).click()
  await openReceiptCase(page)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Nesten påkjørt syklist',
  )
  expect(await draftKeys(page)).toEqual([])

  // A draft left on a case, then sign out: nothing stays in the browser.
  const description = page.getByRole('region', { name: 'Hva det gjelder' })
  await unfold(page, 'Hva det gjelder')
  await description.getByRole('button', { name: 'Endre' }).click()
  await description.getByLabel('Beskrivelse').fill('Syklisten kom fra høyre.')
  await expect.poll(() => draftKeys(page)).toHaveLength(1)
  page.on('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitem', { name: 'Logg ut' }).click()
  await page.waitForURL(/\/logg-inn/)
  expect(await draftKeys(page)).toEqual([])
  await context.close()
})

// Spec 0040, AC-4, AC-5: a plan line dialog with a draft opens again after a reload, for the same
// line, with the text; Avbryt removes the draft.
test('a plan dialog opens again with its draft after a reload', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const teacher = await data.account()
  const memberId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Nordmann',
  })
  const year = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' })
      .format(new Date())
      .slice(0, 4),
  )
  await data.planLine({
    schoolId: school.id,
    year,
    memberId,
    topic: 'Årlig oppfølging',
  })

  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    leader,
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, `/s/${school.slug}/arsplan`)
  const group = page.getByRole('list', { name: 'Linjene for Kari Nordmann' })
  await group
    .getByRole('button', { name: 'Flere valg: Årlig oppfølging' })
    .click()
  await page.getByRole('menuitem', { name: 'Endre linje' }).click()
  const change = page.getByRole('dialog', { name: 'Endre linje' })
  await change.getByLabel('Hva det gjelder').fill('Kjøring i by')
  await reload(page)

  await expect(change).toBeVisible()
  await expect(change.getByLabel('Hva det gjelder')).toHaveValue('Kjøring i by')
  await expect(change).toContainText(restoredLine)
  await change.getByRole('button', { name: 'Avbryt' }).click()
  await expect(change).toBeHidden()
  expect(await draftKeys(page)).toEqual([])
  await reload(page)
  await expect(change).toBeHidden()
  await context.close()
})

// Spec 0040, AC-4: a dialog that holds its own open state ("Meld fra om et problem" in the shell)
// opens again after a reload with its text; sending removes the draft.
test('the problem report opens again with its text after a reload', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  await data.member({ schoolId: school.id, userId: leader.userId })

  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    leader,
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, `/s/${school.slug}/i-dag`)
  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitem', { name: 'Meld fra om et problem' }).click()
  const dialog = page.getByRole('dialog', { name: 'Meld fra om et problem' })
  const text = dialog.getByRole('textbox', { name: 'Hva skjedde?' })
  await text.fill('Knappen Lagre svarte ikke.')
  await reload(page)

  await expect(dialog).toBeVisible()
  await expect(text).toHaveValue('Knappen Lagre svarte ikke.')
  await expect(dialog).toContainText(restoredLine)
  await dialog.getByRole('button', { name: 'Send' }).click()
  await expect(dialog).toBeHidden()
  expect(await draftKeys(page)).toEqual([])
  await context.close()
})

// Spec 0040, AC-6: a draft keeps the version it was first typed against. The stale answer
// reloads the page's data, and text typed after it, then a reload, still shows the conflict
// instead of saving over the other person's text.
test('a draft that met a conflict still shows it after a reload', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  await data.member({ schoolId: school.id, userId: leader.userId })

  const asLeader = await signedInContext(browser, baseURL ?? '', leader)
  const page = asLeader.page
  await page.setViewportSize({ width: 390, height: 844 })
  await report(page, `/s/${school.slug}`, 'Blinklyset ble glemt')
  const address = page.url()
  const conclusion = page.getByRole('region', { name: 'Konklusjon' })
  await unfold(page, 'Konklusjon')
  await conclusion.getByRole('button', { name: 'Endre' }).click()
  await conclusion.getByLabel('Konklusjonen din').fill('Eleven glemte blinken.')

  const other = await signedInContext(browser, baseURL ?? '', leader)
  await open(other.page, address)
  const theirs = other.page.getByRole('region', { name: 'Konklusjon' })
  await unfold(other.page, 'Konklusjon')
  await theirs.getByRole('button', { name: 'Endre' }).click()
  await theirs.getByLabel('Konklusjonen din').fill('Avklart med eleven.')
  await theirs.getByLabel('Utfall').selectOption({ label: 'Bekreftet' })
  await theirs.getByRole('button', { name: 'Lagre' }).click()
  // Saved, not just typed: a controlled textarea's text is in the region at once, and closing
  // the context before the save lands would cancel it.
  await expect(theirs.getByRole('button', { name: 'Endre' })).toBeVisible()
  await expect(theirs).toContainText('Avklart med eleven.')
  await other.context.close()

  await conclusion.getByLabel('Utfall').selectOption({ label: 'Bekreftet' })
  await conclusion.getByRole('button', { name: 'Lagre' }).click()
  const conflict = 'Noen andre har endret saken mens du skrev.'
  await expect(conclusion).toContainText(conflict)
  await conclusion
    .getByLabel('Konklusjonen din')
    .fill('Eleven glemte blinken i rundkjøringen.')
  await reload(page)

  await expect(conclusion.getByLabel('Konklusjonen din')).toHaveValue(
    'Eleven glemte blinken i rundkjøringen.',
  )
  await conclusion.getByRole('button', { name: 'Lagre' }).click()
  await expect(conclusion).toContainText(conflict)
  await asLeader.context.close()
})
