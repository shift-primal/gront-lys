// A browser a persona keeps open for a whole session, the way a person keeps one tab open.
// `start` launches Chromium and signs in a demo account (password, then the demo authenticator
// code); each `do` reconnects to the same tab, runs a few actions, and prints what the screen
// shows; `stop` closes it. Run through varlock so DEMO_PASSWORD and the dev env are set:
//
//   pnpm --loglevel silent usertest:browse start <session> <email> [phone|tablet|tablet-landscape|desk]
//   pnpm --loglevel silent usertest:browse do <session> '<json action or array of actions>'
//   pnpm --loglevel silent usertest:browse stop <session>
//
// Local dev only: the demo seed (spec 0017) must have run, and the dev server must be up.

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { demoTotpKey } from '../../../packages/db/src/seed/demo-key.ts'
import { totpCode } from '../../../apps/web/tests/support/totp.ts'

const baseURL = process.env.USERTEST_URL ?? 'http://localhost:3000'
const root = resolve('docs/reviews/usertest')
// Phones and tablets carry about 95 percent of the use (Kasper, 2026-10-24); desk is for a check.
const devices = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  'tablet-landscape': { width: 1180, height: 820 },
  desk: { width: 1366, height: 900 },
}
// The roles a person can click, tried in this order when an action names no role.
const clickable = [
  'link',
  'button',
  'tab',
  'menuitem',
  'option',
  'checkbox',
  'radio',
  'switch',
  'combobox',
  'treeitem',
]

const [command, name, ...rest] = process.argv.slice(2)
if (!command || !name) fail('usage: start|do|stop <session> ...')
const dir = join(root, name)
const stateFile = join(dir, 'session.json')

if (command === 'start') await start(rest[0], rest[1] ?? 'phone')
else if (command === 'do') await act(rest.join(' '))
else if (command === 'stop') await stop()
else fail(`unknown command ${command}`)
// The CDP socket would keep node alive; closing it only disconnects, the tab stays open.
process.exit(0)

async function start(email, device) {
  if (!email) fail('start needs an email, like silje@example.no')
  const size = devices[device]
  if (!size) fail(`device is one of ${Object.keys(devices).join(', ')}, not ${device}`)
  const password = process.env.DEMO_PASSWORD
  if (!password) fail('DEMO_PASSWORD is unset: run through `pnpm -s usertest:browse`')
  // A restart keeps counting steps, so the screenshots of an earlier device are not overwritten.
  const before = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')).step : 0
  if (existsSync(stateFile)) await stop(true)
  mkdirSync(dir, { recursive: true })

  const port = await freePort()
  const browser = spawn(
    executable(),
    [
      '--headless=new',
      // Playwright's own default too; Chromium refuses to start as root without it.
      '--no-sandbox',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${join(dir, 'profile')}`,
      `--window-size=${size.width},${size.height}`,
      '--lang=nb-NO',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    // The date fields follow the browser's own language, which on Linux comes from LANG.
    {
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, LANG: 'nb_NO.UTF-8', LANGUAGE: 'nb_NO:nb' },
    },
  )
  browser.unref()
  writeFileSync(
    stateFile,
    JSON.stringify({ pid: browser.pid, port, device, email, step: before }),
  )

  const { session, page } = await connect()
  await open(page, '/logg-inn')
  // The profile may still be signed in from an earlier start: then the app sends the person on.
  if (!(await page.getByLabel('E-post').isVisible())) {
    await report(session, page, [])
    return
  }
  await page.getByLabel('E-post').fill(email)
  await page.getByLabel('Passord', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Logg inn' }).click()
  const code = page.getByLabel('Kode fra appen')
  await code
    .or(page.getByRole('alert').filter({ hasText: /\S/ }))
    .or(page.locator('main:not(:has(form))'))
    .first()
    .waitFor()
  if (await code.isVisible()) {
    await code.fill(totpCode(Buffer.from(demoTotpKey(password), 'utf8')))
    await page.getByRole('button', { name: 'Logg inn' }).click()
  }
  await page.waitForURL((url) => !url.pathname.startsWith('/logg-inn'), {
    timeout: 15_000,
  })
  await settle(page)
  await report(session, page, [])
}

async function act(json) {
  let actions
  try {
    actions = [JSON.parse(json)].flat()
  } catch {
    fail(`actions must be JSON, got: ${json}`)
  }
  const { session, page } = await connect()
  const errors = []
  page.on('pageerror', (err) => errors.push(`page error: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`)
  })
  // A printout (a PDF) arrives as a download: keep it in the session folder, as the person would.
  const downloads = []
  page.on('download', (download) => {
    const file = join(dir, 'printouts', download.suggestedFilename())
    mkdirSync(join(dir, 'printouts'), { recursive: true })
    downloads.push(download.saveAs(file).then(() => `saved printout: ${file}`))
  })
  let shot = 'view'
  for (const action of actions) {
    try {
      shot = (await run(page, action)) ?? shot
    } catch (err) {
      // The person is stuck here: say what failed, then show where they are.
      errors.push(`could not ${JSON.stringify(action)}: ${firstLines(err)}`)
      break
    }
  }
  if (downloads.length === 0) await page.waitForTimeout(500)
  for (const saved of await Promise.allSettled(downloads)) {
    errors.push(saved.status === 'fulfilled' ? saved.value : `printout failed: ${saved.reason}`)
  }
  await report(session, page, errors, shot)
}

async function run(page, action) {
  const scope = action.within
    ? page.getByRole(action.within.role ?? 'region', {
        name: action.within.name,
        exact: true,
      })
    : page
  if ('goto' in action) {
    await open(page, action.goto)
  } else if ('click' in action) {
    const target = await clickTarget(scope, action)
    const before = page.url()
    await target.click()
    // A link moves on its own time; wait for the new address before reading the page.
    await page.waitForURL((url) => url.href !== before, { timeout: 1_500 }).catch(() => {})
    await settle(page)
  } else if ('fill' in action) {
    await pick(scope.getByLabel(action.fill, { exact: true }), action).fill(
      String(action.with ?? ''),
    )
  } else if ('select' in action) {
    await pick(scope.getByLabel(action.select, { exact: true }), action).selectOption({
      label: action.option,
    })
  } else if ('check' in action || 'uncheck' in action) {
    // Base UI draws radios and checkboxes as buttons with a role, so click by role and name.
    const label = action.check ?? action.uncheck
    let box = scope.getByRole('radio', { name: label, exact: true })
    if ((await box.count()) === 0) {
      box = scope.getByRole('checkbox', { name: label, exact: true })
    }
    box = pick(box, action)
    const on = (await box.getAttribute('aria-checked')) === 'true'
    if (on !== ('check' in action)) await box.click()
    await settle(page)
  } else if ('press' in action) {
    await page.keyboard.press(action.press)
    await settle(page)
  } else if ('type' in action) {
    await page.keyboard.type(String(action.type))
  } else if ('scroll' in action) {
    const by = { down: 0.8, up: -0.8 }[action.scroll]
    if (by === undefined) await page.evaluate(() => window.scrollTo(0, 0))
    else await page.evaluate((f) => window.scrollBy(0, window.innerHeight * f), by)
  } else if ('back' in action) {
    await page.goBack()
    await settle(page)
  } else if ('leave' in action) {
    // The person puts the phone away and comes back: a phone browser often reloads the tab, so
    // only what the app saved (or kept itself) is still there.
    await page.reload()
    await settle(page)
  } else if ('wait' in action) {
    await page.waitForTimeout(Math.min(Number(action.wait), 10_000))
  } else if ('shot' in action) {
    return action.shot === 'full' ? 'full' : 'view'
  } else {
    throw new Error('unknown action')
  }
  return undefined
}

// With no role given, the first clickable role that has an element of exactly this name.
async function clickTarget(scope, action) {
  if (action.role) {
    return pick(scope.getByRole(action.role, { name: action.click, exact: true }), action)
  }
  for (const role of clickable) {
    const found = scope.getByRole(role, { name: action.click, exact: true })
    if ((await found.count()) > 0) return pick(found, action)
  }
  return pick(scope.getByText(action.click, { exact: true }), action)
}

function pick(locator, action) {
  return action.nth === undefined ? locator : locator.nth(action.nth)
}

async function open(page, path) {
  await page.goto(new URL(path, baseURL).href)
  await settle(page)
}

// Interactive once TanStack Start has hydrated and removed its bootstrap object.
async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page
    .waitForFunction(() => !('$_TSR' in window), undefined, { timeout: 10_000 })
    .catch(() => {})
}

// What the person sees now: where they are, a screenshot to look at, and the page's
// accessibility tree (the text, headings, fields and buttons as a screen reader gets them).
async function report(session, page, errors, shot = 'view') {
  session.step += 1
  writeFileSync(stateFile, JSON.stringify(session))
  const file = join(dir, `step-${String(session.step).padStart(2, '0')}.png`)
  await page.screenshot({ path: file, fullPage: shot === 'full' })
  const scrolled = await page.evaluate(() => ({
    y: Math.round(window.scrollY),
    height: document.documentElement.scrollHeight,
    view: window.innerHeight,
  }))
  const tree = await page.locator('body').ariaSnapshot()
  console.log(`url: ${page.url().replace(baseURL, '')}`)
  console.log(`title: ${await page.title()}`)
  console.log(
    `screen: ${session.device}, scrolled ${scrolled.y} of ${scrolled.height} px, ${scrolled.view} px visible`,
  )
  console.log(`screenshot: ${file}`)
  for (const error of errors) console.log(`error: ${error}`)
  console.log('page:')
  console.log(tree)
}

async function connect() {
  if (!existsSync(stateFile)) fail(`no session ${name}: run start first`)
  const session = JSON.parse(readFileSync(stateFile, 'utf8'))
  let browser
  for (let tries = 0; ; tries++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${session.port}`)
      break
    } catch (err) {
      if (tries > 20) throw err
      await new Promise((done) => setTimeout(done, 250))
    }
  }
  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? (await context.newPage())
  // Headless Chromium will not make a window narrower than 500 px, and an emulated size lasts
  // only as long as the connection, so every connection sets it again.
  await page.setViewportSize(devices[session.device])
  // A person gives up on a missing button long before Playwright's 30 seconds.
  page.setDefaultTimeout(8_000)
  // Norwegian dates and Oslo time, as on the persona's own phone.
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setLocaleOverride', { locale: 'nb-NO' }).catch(() => {})
  await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Oslo' }).catch(() => {})
  return { session, page }
}

async function stop(quiet = false) {
  if (!existsSync(stateFile)) {
    if (!quiet) console.log(`no session ${name}`)
    return
  }
  const { pid } = JSON.parse(readFileSync(stateFile, 'utf8'))
  try {
    process.kill(-pid)
  } catch {
    try {
      process.kill(pid)
    } catch {}
  }
  rmSync(stateFile)
  if (!quiet) console.log(`stopped ${name}; screenshots stay in ${dir}`)
}

// Playwright's own Chromium, or the one a cloud container ships when its version differs.
function executable() {
  const own = chromium.executablePath()
  if (process.env.USERTEST_CHROMIUM) return process.env.USERTEST_CHROMIUM
  if (existsSync(own)) return own
  if (existsSync('/opt/pw-browsers/chromium')) return '/opt/pw-browsers/chromium'
  fail(`no Chromium at ${own}: run \`pnpm --filter web exec playwright install chromium\``)
}

function freePort() {
  return new Promise((done, failed) => {
    const server = createServer()
    server.unref()
    server.on('error', failed)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => done(port))
    })
  })
}

function firstLines(err) {
  return String(err?.message ?? err)
    .split('\n')
    .slice(0, 6)
    .join('\n')
}

function fail(message) {
  console.error(message)
  process.exit(1)
}
