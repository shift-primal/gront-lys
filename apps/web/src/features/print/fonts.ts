import { Font } from '@react-pdf/renderer'
import regular from './fonts/Figtree-Regular.ttf?inline'
import semiBold from './fonts/Figtree-SemiBold.ttf?inline'

// Figtree for every printout (spec 0036, AC-8): one full TTF per weight, Latin and Latin Extended,
// so "Dvořák" and "Łukasz" render. Inlined as data URLs, so the server bundle carries them and
// nothing is read from disk or the network at render time. OFL, see fonts/OFL.txt.
export const printFont = 'Figtree'

let registered = false

export function registerPrintFonts(): void {
  if (registered) return
  Font.register({
    family: printFont,
    fonts: [
      { src: regular, fontWeight: 400 },
      { src: semiBold, fontWeight: 600 },
    ],
  })
  // Bokmål words break at spaces only: React PDF's English hyphenation would split them wrongly.
  Font.registerHyphenationCallback((word) => [word])
  registered = true
}
