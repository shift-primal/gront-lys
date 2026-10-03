export const browsers = [
  'edge',
  'opera',
  'samsung',
  'firefox',
  'chrome',
  'safari',
  'other',
] as const

export type Browser = (typeof browsers)[number]

export const operatingSystems = [
  'windows',
  'macos',
  'ios',
  'android',
  'linux',
  'other',
] as const

export type OperatingSystem = (typeof operatingSystems)[number]

export type BrowserLabel = {
  readonly browser: Browser
  readonly os: OperatingSystem
}

// Tested in this order: Edge, Opera and Samsung also say Chrome, and Chrome also says Safari.
const browserRules: readonly (readonly [Browser, RegExp])[] = [
  ['edge', /\bEdg(?:e|A|iOS)?\//],
  ['opera', /\b(?:OPR|Opera)\//],
  ['samsung', /\bSamsungBrowser\//],
  ['firefox', /\b(?:Firefox|FxiOS)\//],
  ['chrome', /\b(?:Chrome|CriOS)\//],
  ['safari', /\bSafari\//],
]

// iOS before macOS: iPhone and iPad agents say "like Mac OS X". Android before Linux.
const osRules: readonly (readonly [OperatingSystem, RegExp])[] = [
  ['windows', /\bWindows\b/],
  ['ios', /\b(?:iPhone|iPad|iPod)\b/],
  ['macos', /\bMac OS X\b|\bMacintosh\b/],
  ['android', /\bAndroid\b/],
  ['linux', /\bLinux\b/],
]

// Browser and operating system for the session list (spec 0006, AC-10). Own rules, no library.
export function browserLabel(userAgent: string | undefined): BrowserLabel {
  const ua = userAgent ?? ''
  return {
    browser: browserRules.find(([, rule]) => rule.test(ua))?.[0] ?? 'other',
    os: osRules.find(([, rule]) => rule.test(ua))?.[0] ?? 'other',
  }
}
