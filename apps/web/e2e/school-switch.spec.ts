import AxeBuilder from '@axe-core/playwright'
import {
  expect,
  open,
  schoolHome,
  signedInContext,
  test as signedOutTest,
  schoolTest as test,
} from './support/fixtures'

// One login across schools (scope #14): the top bar names the open school, the account menu
// switches to another school in the same session, and the inbox is per school.

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

test('the account menu switches school without a new sign in, and the top bar follows', async ({
  page,
  leader,
}) => {
  const [first, second] = leader.schools
  if (!first || !second) throw new Error('the leader fixture has two schools')
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, `/s/${first.slug}/innboks`)
  const banner = page.getByRole('banner')
  // Only what is shown counts: the phone line stays in the page, hidden, from 1024px.
  const shown = (text: string) =>
    banner.getByText(text, { exact: true }).filter({ visible: true })
  await expect(shown(first.name)).toBeVisible()
  await expect(shown('Faglig leder')).toBeVisible()

  await page.getByRole('button', { name: 'Konto' }).click()
  const switcher = page.getByRole('group', { name: 'Bytt skole' })
  await expect(
    switcher.getByRole('menuitemradio', { name: first.name }),
  ).toHaveAttribute('aria-checked', 'true')
  expect(await new AxeBuilder({ page }).withTags(wcag).analyze()).toMatchObject(
    { violations: [] },
  )
  await switcher.getByRole('menuitemradio', { name: second.name }).click()

  await expect(page).toHaveURL(new RegExp(`/s/${second.slug}/innboks$`))
  await expect(shown(second.name)).toBeVisible()
  await expect(shown('Trafikklærer')).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
  // The teacher's menu, not the leader's: no Personer in the second school.
  await expect(
    page
      .getByRole('navigation', { name: 'Hovedmeny' })
      .getByRole('link', { name: 'Personer' }),
  ).toHaveCount(0)

  // The same session opens the first school again.
  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitemradio', { name: first.name }).click()
  await expect(page).toHaveURL(new RegExp(`/s/${first.slug}/innboks$`))
  await expect(shown(first.name)).toBeVisible()
})

test('on a phone the top bar shows the school under the page title', async ({
  page,
  leader,
}) => {
  const [first] = leader.schools
  if (!first) throw new Error('the leader fixture has a school')
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, schoolHome(leader))
  const banner = page.getByRole('banner')
  await expect(banner).toContainText('Innboks')
  await expect(
    banner.getByText(first.name, { exact: true }).filter({ visible: true }),
  ).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})

test('the inbox is per school: a case in one school is not in the other', async ({
  page,
  leader,
  caseFile,
}) => {
  const reported = await caseFile()
  const [first] = leader.schools
  if (!first) throw new Error('the leader fixture has a school')
  await open(page, `/s/${reported.slug}/innboks`)
  await expect(page.getByRole('main')).toContainText('Glemte speilkontroll')

  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitemradio', { name: first.name }).click()
  await expect(page).toHaveURL(new RegExp(`/s/${first.slug}/innboks$`))
  await expect(page.getByRole('main')).not.toContainText('Glemte speilkontroll')
})

// Its own account, so the browser starts signed out, not with the shared leader's session.
signedOutTest(
  'a person in one school gets no switcher',
  async ({ browser, baseURL, data }) => {
    const school = await data.school()
    const account = await data.account()
    await data.member({
      schoolId: school.id,
      userId: account.userId,
      role: 'teacher',
    })
    const one = await signedInContext(browser, baseURL ?? '', account)
    await expect(one.page).toHaveURL(new RegExp(`/s/${school.slug}/innboks$`))
    await one.page.getByRole('button', { name: 'Konto' }).click()
    await expect(
      one.page.getByRole('menuitem', { name: 'Konto' }),
    ).toBeVisible()
    await expect(
      one.page.getByRole('group', { name: 'Bytt skole' }),
    ).toHaveCount(0)
    await one.context.close()
  },
)

signedOutTest(
  'outside a school the menu lists the schools as links, a closed one marked Nedlagt, kun lesing',
  async ({ browser, baseURL, data }) => {
    const running = await data.school()
    const closed = await data.school('closed')
    const account = await data.account()
    await data.member({ schoolId: running.id, userId: account.userId })
    await data.member({ schoolId: closed.id, userId: account.userId })
    const both = await signedInContext(browser, baseURL ?? '', account)
    await open(both.page, '/konto')
    await both.page.getByRole('button', { name: 'Konto' }).click()
    const schools = both.page.getByRole('group', { name: 'Bytt skole' })
    await expect(schools.getByRole('menuitemradio')).toHaveCount(0)
    await expect(
      schools.getByRole('menuitem', { name: closed.name }),
    ).toContainText('Nedlagt, kun lesing')
    await schools.getByRole('menuitem', { name: running.name }).click()
    await expect(both.page).toHaveURL(new RegExp(`/s/${running.slug}/innboks$`))
    await both.context.close()
  },
)
