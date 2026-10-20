// The colour pairs the contrast test checks in both modes (spec 0005, AC-1).
// Names are token names without the `--c-` prefix. `min` is 4.5 for text and 3 for borders, rings and icons.
export type ContrastPair = {
  readonly fg: string
  readonly bg: string
  readonly min: 4.5 | 3
  readonly use: string
}

export const contrastPairs: readonly ContrastPair[] = [
  { fg: 'text', bg: 'bg', min: 4.5, use: 'body text on the page' },
  { fg: 'qr-ink', bg: 'qr-paper', min: 4.5, use: 'a QR code, both themes' },
  { fg: 'text', bg: 'surface', min: 4.5, use: 'body text on a card' },
  { fg: 'text-muted', bg: 'bg', min: 4.5, use: 'muted text on the page' },
  { fg: 'text-muted', bg: 'surface', min: 4.5, use: 'muted text on a card' },
  { fg: 'on-primary', bg: 'primary', min: 4.5, use: 'primary button text' },
  { fg: 'on-primary', bg: 'primary-hover', min: 4.5, use: 'primary hover' },
  { fg: 'on-primary', bg: 'primary-active', min: 4.5, use: 'primary active' },
  { fg: 'on-danger', bg: 'danger', min: 4.5, use: 'danger button text' },
  { fg: 'on-danger', bg: 'danger-hover', min: 4.5, use: 'danger hover' },
  { fg: 'link', bg: 'bg', min: 4.5, use: 'link on the page' },
  { fg: 'link', bg: 'surface', min: 4.5, use: 'link on a card' },
  { fg: 'link-visited', bg: 'bg', min: 4.5, use: 'visited link on the page' },
  {
    fg: 'link-visited',
    bg: 'surface',
    min: 4.5,
    use: 'visited link on a card',
  },
  { fg: 'ok', bg: 'ok-bg', min: 4.5, use: 'ok badge' },
  { fg: 'warning', bg: 'warning-bg', min: 4.5, use: 'warning badge' },
  {
    fg: 'danger',
    bg: 'danger-bg',
    min: 4.5,
    use: 'danger badge and error text',
  },
  { fg: 'danger', bg: 'bg', min: 4.5, use: 'error text on the page' },
  { fg: 'danger', bg: 'surface', min: 4.5, use: 'error text on a card' },
  { fg: 'info', bg: 'info-bg', min: 4.5, use: 'info badge' },
  { fg: 'ok', bg: 'bg', min: 4.5, use: 'ok text and icons on the page' },
  { fg: 'ok', bg: 'surface', min: 4.5, use: 'ok text and icons on a card' },
  { fg: 'warning', bg: 'bg', min: 4.5, use: 'warning text on the page' },
  { fg: 'warning', bg: 'surface', min: 4.5, use: 'warning text on a card' },
  { fg: 'info', bg: 'bg', min: 4.5, use: 'info text on the page' },
  { fg: 'info', bg: 'surface', min: 4.5, use: 'info text on a card' },
  {
    fg: 'text',
    bg: 'nav-current-bg',
    min: 4.5,
    use: 'current navigation item',
  },
  { fg: 'border-control', bg: 'bg', min: 3, use: 'control border on the page' },
  {
    fg: 'border-control',
    bg: 'surface',
    min: 3,
    use: 'control border on a card',
  },
  { fg: 'focus', bg: 'bg', min: 3, use: 'focus ring on the page' },
  { fg: 'focus', bg: 'surface', min: 3, use: 'focus ring on a card' },
  {
    fg: 'focus',
    bg: 'focus-offset',
    min: 3,
    use: 'focus ring against its gap',
  },
  {
    fg: 'checked',
    bg: 'surface',
    min: 3,
    use: 'checked checkbox, switch and radio on a card',
  },
  {
    fg: 'checked',
    bg: 'bg',
    min: 3,
    use: 'checked checkbox, switch and radio on the page',
  },
  {
    fg: 'checked',
    bg: 'nav-current-bg',
    min: 3,
    use: 'border of a chosen radio card',
  },
  {
    fg: 'on-checked',
    bg: 'checked',
    min: 3,
    use: 'the tick and the switch knob on a checked fill',
  },
]
