import { expect, open, signedInContext, test } from './support/fixtures'

// Spec 0007, AC-1, AC-3, AC-9, AC-10, AC-16: a teacher reports, the faglig leder sees it waiting,
// starts handling with a note, closes it, and the inbox is empty. A second school's faglig leder
// sees none of it.
test('a report goes through the inbox to closed, and another school sees nothing', async ({
  browser,
  baseURL,
  data,
}) => {
  // Several people sign in and walk the whole thread.
  test.slow()
  const school = await data.school()
  const other = await data.school()
  const leader = await data.account()
  const teacher = await data.account()
  const stranger = await data.account()
  await data.member({ schoolId: school.id, userId: leader.userId })
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  await data.member({ schoolId: other.id, userId: stranger.userId })
  const base = `/s/${school.slug}`
  const title = 'Glemte speilkontroll i rundkjøring'

  // The teacher reports, gets the receipt and opens the new case from it (spec 0032, AC-19).
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher)
  await open(asTeacher.page, `${base}/meld/avvik`)
  // The vehicle is asked only for a vehicle incident (spec 0018, AC-3), behind "Flere detaljer"
  // with the other optional fields (spec 0032, AC-20).
  const kind = asTeacher.page.getByLabel('Hva slags avvik?')
  await kind.selectOption({ label: 'Feil eller skade på kjøretøy' })
  await asTeacher.page.getByRole('button', { name: /Flere detaljer/ }).click()
  await asTeacher.page.getByLabel('Kjøretøy').fill('Bil 3')
  await kind.selectOption({ label: 'Nestenulykke' })
  await expect(asTeacher.page.getByLabel('Kjøretøy')).toHaveCount(0)
  await asTeacher.page.getByLabel('Kort tittel').fill(title)
  await asTeacher.page
    .getByLabel('Hvordan ble det oppdaget?')
    .selectOption({ label: 'Egen observasjon' })
  await asTeacher.page
    .getByLabel('Hva skjedde?')
    .fill('Elev E-4821 glemte speilet før feltskifte.')
  await asTeacher.page
    .getByLabel('Hvor alvorlig er det?')
    .selectOption({ label: 'Høy' })
  await asTeacher.page.getByRole('button', { name: 'Meld avvik' }).click()
  await expect(
    asTeacher.page.getByRole('heading', { name: 'Avvik AVV-1 er meldt' }),
  ).toBeFocused()
  await asTeacher.page.getByRole('link', { name: 'Åpne saken' }).click()
  await asTeacher.page.waitForURL(`**${base}/saker/AVV-1`)
  await expect(
    asTeacher.page.getByRole('heading', { level: 1, name: title }),
  ).toBeVisible()
  const what = asTeacher.page.getByRole('region', { name: 'Hva det gjelder' })
  await expect(what).toContainText('Egen observasjon')
  await expect(what).not.toContainText('Bil 3')
  await expect(
    asTeacher.page.getByText('Saken er meldt, og faglig leder følger den opp.'),
  ).toBeVisible()
  // A reporter is offered no moves.
  await expect(
    asTeacher.page.getByRole('button', { name: 'Start behandling' }),
  ).toHaveCount(0)
  await asTeacher.context.close()

  // The faglig leder sees it waiting, and starts handling it with a note.
  const asLeader = await signedInContext(browser, baseURL ?? '', leader)
  const page = asLeader.page
  await open(page, base)
  await page.waitForURL(`**${base}/i-dag`)
  // The count beside I dag is the one case in Neste (AC-7; spec 0032, AC-10).
  await expect(
    page
      .getByRole('navigation', { name: 'Hovedmeny' })
      // The hidden count is its own span, so Chrome joins the name with a space.
      .getByRole('link', { name: /^I dag ?, 1 venter på deg$/ }),
  ).toBeVisible()
  const waiting = page.getByRole('region', { name: 'Neste' })
  await expect(waiting).toContainText('Venter på din vurdering.')
  // The row is one link named by its reference, title, reason and countdown.
  await waiting
    .getByRole('link', { name: new RegExp(`^AVV-1: ${title}`) })
    .click()
  await page.waitForURL(`**${base}/saker/AVV-1?fra=i-dag`)
  await expect(page).toHaveTitle('Sak AVV-1 – Grønt Lys')
  // The severity sits in "Ansvar og frist", folded under the step's sections (spec 0032, AC-17).
  await page.getByRole('button', { name: 'Ansvar og frist' }).click()
  await expect(page.getByText('Høy', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Start behandling' }).click()
  const start = page.getByRole('dialog', { name: 'Start behandling' })
  await start.getByLabel('Notat').fill('Tar det opp med læreren i morgen.')
  await start.getByRole('button', { name: 'Start behandling' }).click()
  await expect(start).toBeHidden()
  // Historikk is folded, last (spec 0032, AC-17).
  await page.getByRole('button', { name: 'Historikk' }).click()
  const history = page.getByRole('list').filter({ hasText: 'Meldte avviket' })
  await expect(history).toContainText('Flyttet saken til Under behandling')
  await expect(history).toContainText(
    'Notat: Tar det opp med læreren i morgen.',
  )

  // The item now reads as in handling, under Senere: nothing asks of the leader now.
  await open(page, `${base}/i-dag`)
  await expect(page.getByText('Ingenting venter på deg nå.')).toBeVisible()
  await page.getByText('Senere', { exact: true }).click()
  await expect(page.getByRole('main')).toContainText(
    'Belys saken og skriv konklusjonen.',
  )

  // Closing from handling needs the conclusion first (spec 0018, AC-11): the dialog says so and
  // links to the section in place of the close button.
  await open(page, `${base}/saker/AVV-1`)
  await page.getByRole('button', { name: 'Lukk saken' }).click()
  const close = page.getByRole('dialog', { name: 'Lukk saken' })
  await expect(close).toContainText('Skriv konklusjonen før du lukker saken.')
  await expect(close.getByRole('button', { name: 'Lukk saken' })).toHaveCount(0)
  await close.getByRole('link', { name: 'Gå til konklusjonen' }).click()
  await expect(close).toBeHidden()
  await expect(page.locator('#del-conclusion')).toBeFocused()
  const conclusion = page.getByRole('region', { name: 'Konklusjon' })
  await conclusion.getByRole('button', { name: 'Endre' }).click()
  await conclusion.getByLabel('Konklusjonen din').fill('Bekreftet.')
  await conclusion.getByLabel('Utfall').selectOption({ label: 'Bekreftet' })
  await conclusion.getByRole('button', { name: 'Lagre' }).click()
  await expect(conclusion).toContainText('Bekreftet.')

  // Closing it takes it out of the inbox. With the conclusion written, "Lukk saken" is the main
  // action again.
  await expect(
    page.getByRole('button', { name: 'Skriv konklusjonen' }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Lukk saken' }).click()
  await expect(close).toContainText('forsvinner fra I dag')
  await close.getByRole('button', { name: 'Lukk saken' }).click()
  await expect(close).toBeHidden()
  await expect(
    page.getByText('Saken er lukket.', { exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Historikk' }).click()
  await expect(page.getByText('Lukket saken')).toBeVisible()
  await open(page, `${base}/i-dag`)
  await expect(page.getByText('Ingenting venter på deg nå.')).toBeVisible()
  // Senere keeps only the plan's own dates (spec 0034, AC-4), never the closed case.
  await page.getByText('Senere', { exact: true }).click()
  await expect(page.getByRole('main')).not.toContainText('AVV')
  await asLeader.context.close()

  // Another school's faglig leder: an empty inbox, not found on the school, and in their own
  // school the case pane says it found nothing (spec 0032, AC-16).
  const asStranger = await signedInContext(browser, baseURL ?? '', stranger)
  await open(asStranger.page, `/s/${other.slug}/i-dag`)
  await expect(
    asStranger.page.getByText('Ingenting venter på deg nå.'),
  ).toBeVisible()
  await open(asStranger.page, `${base}/saker/AVV-1`)
  await expect(
    asStranger.page.getByRole('heading', { name: 'Fant ikke siden' }),
  ).toBeVisible()
  // A school that did not open has no shell to keep: the plain page, back to the front page
  // (spec 0032, AC-5), and nothing of the school's name or nav.
  await expect(
    asStranger.page.getByRole('link', { name: 'Til forsiden' }),
  ).toBeVisible()
  await expect(
    asStranger.page.getByRole('link', { name: 'Til I dag' }),
  ).toHaveCount(0)
  await expect(asStranger.page.getByRole('main')).not.toContainText(school.name)
  await open(asStranger.page, `/s/${other.slug}/saker/AVV-1`)
  await expect(
    asStranger.page.getByRole('heading', { name: 'Fant ikke saken' }),
  ).toBeVisible()
  await asStranger.context.close()
})

// Spec 0007, AC-6: going back to I dag in the app after closing a case never shows the cached
// list with the closed case in it. The server is slowed down so a stale list would show.
test('the inbox never shows a case you just closed', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const teacher = await data.account()
  await data.member({ schoolId: school.id, userId: leader.userId })
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  const base = `/s/${school.slug}`
  const title = 'Tre elever i bilen på mørkekjøringen'

  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher)
  await open(asTeacher.page, `${base}/meld/avvik`)
  await asTeacher.page
    .getByLabel('Hva slags avvik?')
    .selectOption({ label: 'Brutt rutine' })
  await asTeacher.page.getByLabel('Kort tittel').fill(title)
  await asTeacher.page.getByLabel('Hva skjedde?').fill('Elev E-1002.')
  await asTeacher.page.getByRole('button', { name: 'Meld avvik' }).click()
  await expect(
    asTeacher.page.getByRole('link', { name: 'Åpne saken' }),
  ).toBeVisible()
  await asTeacher.context.close()

  // Into the case from the inbox, so the inbox stays in the router's cache.
  const asLeader = await signedInContext(browser, baseURL ?? '', leader)
  const page = asLeader.page
  await open(page, `${base}/i-dag`)
  const waiting = page.getByRole('link', {
    name: new RegExp(`^AVV-1: ${title}`),
  })
  await waiting.click()
  await page.waitForURL(`**${base}/saker/AVV-1?fra=i-dag`)
  await page.getByRole('button', { name: 'Lukk uten behandling' }).click()
  const close = page.getByRole('dialog', { name: 'Lukk uten behandling' })
  // A close straight from "Meldt" says why (spec 0018, AC-11).
  await close.getByRole('button', { name: 'Lukk uten behandling' }).click()
  await expect(close.getByText('Fyll ut dette feltet.')).toBeVisible()
  await close
    .getByLabel('Hvorfor lukkes saken uten behandling?')
    .fill('Meldt to ganger')
  await close.getByRole('button', { name: 'Lukk uten behandling' }).click()
  await expect(close).toBeHidden()
  await page.getByRole('button', { name: 'Historikk' }).click()
  await expect(page.getByText('Lukket saken')).toBeVisible()

  await page.route('**/_serverFn/**', async (route) => {
    await new Promise((done) => setTimeout(done, 2000))
    await route.continue()
  })
  await page
    .getByRole('navigation', { name: 'Hovedmeny' })
    .getByRole('link', { name: /^I dag/ })
    .click()
  const empty = page.getByText('Ingenting venter på deg nå.')
  // The first inbox that renders must already be the fresh one; a retrying check would let a
  // stale list pass once the reload lands. The wait covers two slowed calls in a row (the
  // layout's, then the inbox's), each slower again from a CI runner far from the database.
  await expect(empty.or(waiting)).toBeVisible({ timeout: 20_000 })
  expect(await waiting.count(), 'the closed case shows in the inbox').toBe(0)
  await page.unrouteAll({ behavior: 'wait' })
  await asLeader.context.close()
})
