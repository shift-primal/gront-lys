# 0032 child: the Sanntid tokens

## Summary

These are the values `packages/ui/src/styles/tokens.css` takes in M1, light and dark. They keep today's role names (`--c-bg`, `--c-primary`, and so on) where the role survives, add the roles the new look needs (header, kinds, Meld, elevation, motion), and retire the ones it drops. Every text pair was checked for WCAG AA before the prototypes were built; the build adds each new pair to `contrast-pairs.ts` so the test keeps checking it.

## Colour

Green is the main colour, for actions and the current place only. Red, amber and green fills belong to status. Kinds use hues that are never a status. In dark mode no surface carries green: the ground, panels, lines and header are a neutral charcoal, and green appears only on accents. In light mode the neutrals lean faintly toward the green.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--c-bg` | `#f4f7f5` | `#0f1214` | Page ground |
| `--c-surface` | `#ffffff` | `#171b1e` | Rows, panels, sheets |
| `--c-text` | `#132019` | `#e8ecee` | Text |
| `--c-text-muted` | `#52615a` | `#a5adb3` | Second lines, hints, labels |
| `--c-border` | `#e1e8e4` | `#272d31` | Hairlines (decoration) |
| `--c-border-control` | `#7a8a82` | `#6a737a` | Input and control borders (3 to 1) |
| `--c-hover` (new) | `#edf3f0` | `#1d2226` | Row and menu hover, pressed row |
| `--c-note` (new) | `#e6efea` | `#1a1f22` | Quiet note strips |
| `--c-primary` | `#007450` | `#4cc99a` | Main buttons, pressed chips, current item outline, links |
| `--c-primary-hover` | `#005e41` | `#5ad3a3` | |
| `--c-primary-active` | `#004a33` | `#3fbf8a` | |
| `--c-on-primary` | `#ffffff` | `#0b1511` | Text on primary |
| `--c-checked` | `#007450` | `#4cc99a` | Checked checkbox, radio, switch |
| `--c-on-checked` | `#ffffff` | `#0b1511` | |
| `--c-meld` (new) | `#007450` | `#4cc99a` | The Meld button (tab bar and sidebar) |
| `--c-on-meld` (new) | `#ffffff` | `#0b1511` | |
| `--c-focus` | `#2f6bc4` | `#7fa9ee` | Focus ring (blue, so it never blends into a green button) |
| `--c-focus-offset` | `#f4f7f5` | `#0f1214` | |
| `--c-link` | `#007450` | `#4cc99a` | |
| `--c-link-visited` | `#005e41` | `#7fd9b3` | |
| `--c-head` (new) | `#e6f2ec` | `#1a1f23` | Header band |
| `--c-head-text` (new) | `#132019` | `#e8ecee` | |
| `--c-head-text-muted` (new) | `#52615a` | `#a5adb3` | School name and role line |
| `--c-head-border` (new) | `#cfe2d8` | `#2b3237` | Header hairline, account button border |
| `--c-head-hover` (new) | `#d6eadf` | `#22282c` | |
| `--c-mark-tile` (new) | `#132019` | `#0f1214` | The mark's square, dark in both themes so the lens glows |
| `--c-lens` (new) | `#3bd17f` | `#3bd17f` | The lit lens (decorative, never text) |
| `--c-lens-glow` (new) | `#3bd17f73` | `#3bd17f73` | Its glow |
| `--c-ok` | `#1f6e43` | `#7fd6a2` | Status text and icon |
| `--c-ok-bg` | `#ddf1e5` | `#163526` | Status fill (band, chip) |
| `--c-ok-bd` | `#9ed3b3` | `#2c5c40` | Status hairline |
| `--c-warning` | `#8a5a00` | `#f2c76b` | |
| `--c-warning-bg` | `#fbe7b6` | `#3a2d0e` | |
| `--c-warning-bd` | `#e8c567` | `#6b5520` | |
| `--c-danger` | `#b3261e` | `#f2a097` | |
| `--c-danger-bg` | `#fbe3e0` | `#3d1a17` | |
| `--c-danger-bd` | `#efa59c` | `#7a3a33` | |
| `--c-danger-hover` | `#962018` | `#f5b3ab` | Danger button hover |
| `--c-on-danger` | `#ffffff` | `#2a0d0a` | |
| `--c-info` | `#35527a` | `#a9c2e8` | Neutral information (Ny, Til kontroll) |
| `--c-info-bg` | `#e3eaf4` | `#1b2940` | |
| `--c-info-bd` | `#a9bcd8` | `#3a5378` | |
| `--c-kind-avv` (new) | `#2f63b8` | `#2b5cad` | Avvik badge |
| `--c-kind-tea` (new) | `#a12f6c` | `#97295f` | TEA-avvik badge (berry, off the danger red) |
| `--c-kind-til` (new) | `#4a4eb0` | `#4448a5` | Tiltak badge |
| `--c-kind-hos` (new) | `#7243a8` | `#683c9e` | Hospitering badge |
| `--c-kind-mot` (new) | `#0e6678` | `#0c5e6f` | Møte badge |
| `--c-kind-plan` (new) | `#4a5873` | `#455270` | Årsplan badge (slate, off the ok green) |
| `--c-on-kind` (new) | `#ffffff` | `#ffffff` | Badge text (every kind is at least 5.8 to 1) |
| `--c-disabled-bg` | `#edf3f0` | `#1d2226` | Exempt from contrast, still readable |
| `--c-disabled-text` | `#6e7c75` | `#7c858b` | |
| `--c-backdrop` | `#0f121473` | `#00000099` | Behind dialogs and sheets |
| `--c-qr-ink`, `--c-qr-paper` | unchanged | unchanged | |

Retired: `--c-nav-current-bg` (the current item is an outline now) and `--c-mark` (the mark is the tile and lens above).

Measured (light / dark): text 15.6 / 14.6, muted on surface 6.5 / 7.6, primary with white 5.8, dark primary with its dark text 9.0, primary on surface in dark 8.4, border control on surface 3.6 / 3.6, focus on bg 4.8 / 7.3, status text on its fill 5.3 / 7.7 (ok), 4.9 / 8.4 (warning), 5.3 / 7.6 (danger), 6.6 / 8.1 (info), kind badges with white 5.8 to 7.2 (light) and 6.5 to 7.8 (dark), header text 14.6 / 14.0.

## Type

Figtree variable, self hosted through `@fontsource-variable/figtree` (replaces `@fontsource-variable/public-sans`). Seven sizes and one label style, and only these:

| Token | Size | Use |
|---|---|---|
| `--fs-xs` | 0.75rem (12px) | Countdown prefix ("om", "frist"), tab labels, route stop labels, facts labels |
| `--fs-sm` | 0.875rem (14px) | Second lines, hints, counts, meta |
| `--fs-base` | 1rem (16px) | Body, row titles, inputs (never below, so phones do not zoom) |
| `--fs-lg` | 1.125rem (18px) | Wordmark, sheet titles, a countdown that is a word or date |
| `--fs-xl` | 1.375rem (22px) | The status band's lead sentence, the big Frist in a facts strip |
| `--fs-2xl` | 1.625rem (26px) | Page `h1`, the countdown number |
| `--fs-3xl` | 2rem (32px) | Public page titles only |
| `--fs-label` | 0.8125rem (13px) | Section labels and kind badges: weight 700; section labels in capitals with `--ls-label` 0.08em |

Weights 400, 500, 600, 700. Body line height 1.5, headings 1.25, `h1` letter spacing -0.01em. Counts and countdowns use tabular figures. Retired: `--fs-nav`, `--fs-topbar`, `--fs-h1`, `--fs-stat`.

## Space, size and shape

- Spacing: Tailwind's 4px step (`--space-unit`), used as 4, 8, 12, 16, 20, 24, 32, 40, 48. Fields sit 24px apart; a form's submit row 32px below the last field.
- Gutter `--gutter`: 16px on a phone, 24px from 768px, 32px from 1024px (unchanged).
- `--control-h`: 48px below 1024px, 40px from 1024px (was 44 and 36 at 768px).
- `--row-h` (new): 72px, the minimum height of a list row.
- `--size-meld` (new): 48px, the round Meld button; `--size-mark` (new): 32px in the header.
- Sidebar `--size-sidebar`: 240px, and `--size-sidebar-h` high: the window less the header, which stays in view from 1024px (added in the M1 polish, so the sidebar's Konto foot is never below the fold). Split view columns: list 5fr, record 6fr. `--size-split-h` (new, critique 2026-10-23): the split's height, the window less the header (the panes take back the page's own space above and below), so the list's edge runs from the header to the bottom of the screen.
- Widths: content runs the full column (the M1 call, now also for wide public pages; `--width-page` retired 2026-10-23); `--width-text` 40rem for forms; `--width-prose` (new) 65ch for a paragraph of running text (legal pages, the landing).
- Radius: rows, panels, bands and folds are square (0). `--r-badge` (new) 4px for kind badges and status chips; `--r-control` 6px for buttons, inputs, chips, menus items; `--r-overlay` (replaces `--r-card`) 8px for menus, dialogs and the top corners of a sheet; `--r-mark` (new) 7px for the mark's tile; avatars and the Meld button are round. Retired: `--r-card`, `--r-tile`.

## Elevation

| Token | Light | Dark | Use |
|---|---|---|---|
| `--sh-raised` (new) | `0 1px 2px #13201910, 0 2px 8px #13201914` | `0 1px 2px #00000066, 0 2px 8px #0000004d` | The Meld button, a pressed row |
| `--sh-bar` (new) | `0 -1px 2px #1320190a, 0 -4px 16px #1320190f` | `0 -1px 2px #0000004d, 0 -4px 16px #0000004d` | Tab bar and sticky action bar (shadow upward) |
| `--sh-pane` (new, polish 2026-10-23) | `inset 6px 0 10px -8px #1320190d` | `inset 6px 0 10px -8px #00000059` | The list's edge shading a record open beside it (`pane-under`) |
| `--sh-overlay` (replaces `--sh-popover`, `--sh-dialog`) | `0 2px 6px #13201914, 0 12px 32px #13201929` | `0 2px 6px #00000066, 0 12px 32px #00000080` | Menus, sheets, dialogs, toasts |

Flat is the default: rows, panels and bands use hairlines and no shadow.

## Motion

| Token | Value | Use |
|---|---|---|
| `--motion-fast` (new) | 120ms | Hover, press, colour changes |
| `--motion-base` (replaces `--motion-duration`) | 200ms | Fold chevron, chips, toast arriving |
| `--motion-slow` (new) | 320ms | Route line advancing, a row folding away when it leaves a list |
| `--motion-ease` | `cubic-bezier(0.2, 0.7, 0.2, 1)` | One ease out curve for all of it |

Everything is off under `prefers-reduced-motion: reduce`.
