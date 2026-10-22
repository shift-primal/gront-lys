// Which design token each part of an email takes (spec 0009, AC-2). Token names are the
// `--c-` names in packages/ui/src/styles/tokens.css, without the prefix, light mode only: mail
// apps have no CSS variables and their dark modes differ, so emails use one light design.
// To change a colour, change the token in tokens.css (or point a role at another token here),
// then run `pnpm email:colors`. A test fails until the generated values match.
export const emailColorRoles = {
  page: 'bg',
  card: 'surface',
  text: 'text',
  muted: 'text-muted',
  // The header band, as the app's header (spec 0032, AC-25), with the mark's tile and lens.
  head: 'head',
  headText: 'head-text',
  headBorder: 'head-border',
  markTile: 'mark-tile',
  lens: 'lens',
  button: 'primary',
  buttonText: 'on-primary',
  link: 'link',
  rule: 'border',
} as const

export type EmailColorRole = keyof typeof emailColorRoles

// Every text and background pair an email shows; each must reach 4.5 to 1 (WCAG AA).
export const emailContrastPairs: readonly {
  readonly fg: EmailColorRole
  readonly bg: EmailColorRole
  readonly use: string
}[] = [
  { fg: 'text', bg: 'card', use: 'body text' },
  { fg: 'headText', bg: 'head', use: 'the wordmark' },
  { fg: 'buttonText', bg: 'button', use: 'button text' },
  { fg: 'muted', bg: 'card', use: 'link hint and footer' },
  { fg: 'link', bg: 'card', use: 'the link written out' },
]
