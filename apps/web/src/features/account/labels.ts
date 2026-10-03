import type { Browser, OperatingSystem } from '@gront-lys/core/auth'
import type { MemberRole } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'

// Plain bokmål for the codes the account pages show; never a role code in the UI.
export function roleLabel(role: MemberRole): string {
  const labels: Record<MemberRole, () => string> = {
    faglig_leder: m.role_faglig_leder,
    deputy_lead: m.role_deputy_lead,
    teacher: m.role_teacher,
    office: m.role_office,
  }
  return labels[role]()
}

export function browserName(browser: Browser): string {
  const labels: Record<Browser, () => string> = {
    edge: m.browser_edge,
    opera: m.browser_opera,
    samsung: m.browser_samsung,
    firefox: m.browser_firefox,
    chrome: m.browser_chrome,
    safari: m.browser_safari,
    other: m.browser_other,
  }
  return labels[browser]()
}

export function osName(os: OperatingSystem): string {
  const labels: Record<OperatingSystem, () => string> = {
    windows: m.os_windows,
    macos: m.os_macos,
    ios: m.os_ios,
    android: m.os_android,
    linux: m.os_linux,
    other: m.os_other,
  }
  return labels[os]()
}
