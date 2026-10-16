import type { Page } from '@playwright/test'
import { expect, open, signedInContext, test } from './support/fixtures'

async function report(page: Page, base: string, title: string) {
  await open(page, `${base}/meld-avvik`)
  await page
    .getByLabel('Hva slags avvik?')
    .selectOption({ label: 'Nestenulykke' })
  await page.getByLabel('Kort tittel').fill(title)
  await page.getByLabel('Hva skjedde?').fill('Elev E-4821 glemte speilet.')
  await page.getByRole('button', { name: 'Meld avvik' }).click()
  await page.waitForURL(`**${base}/sak/AVV-*`)
}

function facts(page: Page) {
  return page.getByRole('region', { name: 'Ansvar og frist' })
}

function history(page: Page) {
  return page.getByRole('list').filter({ hasText: 'Meldte avviket' })
}

// Spec 0007, AC-9, AC-11, AC-12, AC-14: the faglig leder edits "Ansvar og frist" (a moved due
// date asks for a reason), cancels and reopens from "Flere valg"; the reporter edits only the
// description.
test('the case page edits its fields and description, and cancels and reopens', async ({
  browser,
  baseURL,
  data,
}) => {
  // Several people sign in and walk the whole thread.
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

  // The reporter may edit the description, and nothing else.
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher)
  const tp = asTeacher.page
  await report(tp, base, 'Kjørte på rødt')
  const description = tp.getByRole('region', { name: 'Hva det gjelder' })
  await description.getByRole('button', { name: 'Rediger' }).click()
  await description
    .getByLabel('Beskrivelse')
    .fill('Elev E-4821 kjørte på rødt i krysset.')
  await description
    .getByLabel('Hvordan ble det oppdaget?')
    .selectOption({ label: 'Under hospitering' })
  await description.getByRole('button', { name: 'Lagre' }).click()
  await expect(description).toContainText('kjørte på rødt i krysset')
  await expect(description).toContainText('Under hospitering')
  await expect(history(tp)).toContainText('Oppdaterte beskrivelsen')
  await expect(facts(tp)).toHaveCount(0)
  await expect(tp.getByRole('button', { name: 'Flere valg' })).toHaveCount(0)
  await asTeacher.context.close()

  const asLeader = await signedInContext(browser, baseURL ?? '', leader)
  const page = asLeader.page
  await open(page, `${base}/sak/AVV-1`)

  // Severity and a first due date: no reason asked.
  await facts(page).getByRole('button', { name: 'Rediger' }).click()
  await facts(page).getByLabel('Alvorlighet').selectOption({ label: 'Høy' })
  // The leader sets the category (spec 0018, AC-1).
  await facts(page)
    .getByLabel('Hva slags')
    .selectOption({ label: 'Brutt rutine' })
  await facts(page).getByLabel('Frist', { exact: true }).fill('2026-12-01')
  await expect(facts(page).getByLabel('Hvorfor flyttes fristen?')).toHaveCount(
    0,
  )
  await facts(page).getByRole('button', { name: 'Lagre' }).click()
  await expect(facts(page)).toContainText('1. desember')
  await expect(history(page)).toContainText(
    'Endret alvorlighet fra Ikke satt til Høy',
  )
  await expect(history(page)).toContainText('Satte frist 1. desember')
  await expect(history(page)).toContainText(
    'Endret hva slags fra Nestenulykke til Brutt rutine',
  )

  // Moving it asks why, and the reason shows on the timeline.
  await facts(page).getByRole('button', { name: 'Rediger' }).click()
  await facts(page).getByLabel('Frist', { exact: true }).fill('2026-12-15')
  await facts(page).getByRole('button', { name: 'Lagre' }).click()
  await expect(facts(page).getByText('Fyll ut dette feltet.')).toBeVisible()
  await facts(page)
    .getByLabel('Hvorfor flyttes fristen?')
    .fill('Venter på svar fra eleven')
  await facts(page).getByRole('button', { name: 'Lagre' }).click()
  await expect(history(page)).toContainText(
    'Flyttet fristen fra 1. desember til 15. desember: Venter på svar fra eleven',
  )

  // Cancel with a reason, then reopen.
  await page.getByRole('button', { name: 'Flere valg' }).click()
  await page.getByRole('menuitem', { name: 'Avbryt saken' }).click()
  const cancel = page.getByRole('dialog', { name: 'Avbryt saken' })
  await cancel.getByRole('button', { name: 'Avbryt saken' }).click()
  await expect(cancel.getByText('Fyll ut dette feltet.')).toBeVisible()
  await cancel.getByLabel('Grunn').fill('Meldt to ganger')
  await cancel.getByRole('button', { name: 'Avbryt saken' }).click()
  await expect(cancel).toBeHidden()
  await expect(history(page)).toContainText('Avbrøt saken: Meldt to ganger')
  await expect(
    page.getByText('Saken er avbrutt.', { exact: true }),
  ).toBeVisible()
  // A cancelled case is frozen: nothing to edit, only reopen.
  await expect(
    facts(page).getByRole('button', { name: 'Rediger' }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Flere valg' }).click()
  await expect(
    page.getByRole('menuitem', { name: 'Avbryt saken' }),
  ).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Åpne saken igjen' }).click()
  const reopen = page.getByRole('dialog', { name: 'Åpne saken igjen' })
  await reopen.getByLabel('Grunn').fill('Var en annen hendelse')
  await reopen.getByRole('button', { name: 'Åpne saken igjen' }).click()
  await expect(reopen).toBeHidden()
  await expect(history(page)).toContainText(
    'Åpnet saken igjen: Var en annen hendelse',
  )
  await expect(page.getByRole('button', { name: 'Lukk saken' })).toBeVisible()
  await asLeader.context.close()
})

// Spec 0007, AC-13: two people have the case open. One gives it to someone else; the other saves
// the severity, is told someone changed it, keeps their input, and the second save goes through
// without undoing the owner change.
test('a stale save keeps the input and goes through the second time', async ({
  browser,
  baseURL,
  data,
}) => {
  // Several people sign in and walk the whole thread.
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

  const one = await signedInContext(browser, baseURL ?? '', leader)
  await report(one.page, base, 'Feil skilt')
  const two = await signedInContext(browser, baseURL ?? '', leader)
  await open(two.page, `${base}/sak/AVV-1`)

  // The second tab starts editing the severity first.
  await facts(two.page).getByRole('button', { name: 'Rediger' }).click()
  await facts(two.page)
    .getByLabel('Alvorlighet')
    .selectOption({ label: 'Kritisk' })

  // Meanwhile the first tab gives the case to the teacher.
  await facts(one.page).getByRole('button', { name: 'Rediger' }).click()
  const owner = facts(one.page).getByLabel('Ansvarlig')
  const current = await owner.inputValue()
  const values = await owner
    .locator('option')
    .evaluateAll((options) =>
      options.map((o) => (o as HTMLOptionElement).value),
    )
  await owner.selectOption(values.find((v) => v !== current) ?? '')
  await facts(one.page).getByRole('button', { name: 'Lagre' }).click()
  const gave = history(one.page).getByText('Ga saken til')
  await expect(gave).toHaveCount(1)

  // The second tab saves and is told; its input stays.
  await facts(two.page).getByRole('button', { name: 'Lagre' }).click()
  await expect(
    facts(two.page).getByText('Noen andre har endret saken mens du skrev.', {
      exact: false,
    }),
  ).toBeVisible()
  await expect(facts(two.page).getByLabel('Alvorlighet')).toHaveValue(
    'critical',
  )
  await expect(history(two.page).getByText('Ga saken til')).toHaveCount(1)
  await facts(two.page).getByRole('button', { name: 'Se endringene' }).click()
  await expect(facts(two.page)).toContainText('Endret siden du åpnet saken')

  // Saving again goes through, and the owner change stays.
  await facts(two.page).getByRole('button', { name: 'Behold mine' }).click()
  await expect(history(two.page)).toContainText(
    'Endret alvorlighet fra Ikke satt til Kritisk',
  )
  // Only the severity was sent: the owner change is not undone.
  await expect(history(two.page).getByText('Ga saken til')).toHaveCount(1)
  await expect(history(two.page).getByText(/^Endret alvorlighet/)).toHaveCount(
    1,
  )
  await one.context.close()
  await two.context.close()
})
