import { describe, expect, it } from 'vitest'
import { browserLabel } from '../../src/auth/browser.ts'

const agents = {
  chromeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  edgeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
  operaMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 OPR/124.0.0.0',
  samsungAndroid:
    'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
  firefoxLinux:
    'Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
  chromeIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/141.0.0.0 Mobile/15E148 Safari/604.1',
  firefoxIpad:
    'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/143.0 Mobile/15E148 Safari/605.1.15',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15',
  edgeAndroid:
    'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36 EdgA/141.0.0.0',
}

describe('browserLabel (spec 0006, AC-10)', () => {
  it.each([
    [agents.chromeWindows, 'chrome', 'windows'],
    [agents.edgeWindows, 'edge', 'windows'],
    [agents.operaMac, 'opera', 'macos'],
    [agents.samsungAndroid, 'samsung', 'android'],
    [agents.firefoxLinux, 'firefox', 'linux'],
    [agents.safariIphone, 'safari', 'ios'],
    [agents.chromeIphone, 'chrome', 'ios'],
    [agents.firefoxIpad, 'firefox', 'ios'],
    [agents.safariMac, 'safari', 'macos'],
    [agents.edgeAndroid, 'edge', 'android'],
  ])('reads %s as %s on %s', (ua, browser, os) => {
    expect(browserLabel(ua)).toEqual({ browser, os })
  })

  it('answers other for an unknown or missing agent', () => {
    expect(browserLabel('curl/8.5.0')).toEqual({
      browser: 'other',
      os: 'other',
    })
    expect(browserLabel(undefined)).toEqual({ browser: 'other', os: 'other' })
  })
})
