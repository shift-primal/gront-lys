# 0032 verify: how to check each milestone

Run these against `pnpm dev` with the demo seed ([spec 0017](../0017-demo-seed.md)), signed in as each role, at 390px and 1280px, in light and dark. The automated part is `pnpm test` and `pnpm e2e`; the rest is by eye against [the prototype](../../design/sanntid/prototype.html).

## Every milestone

- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm e2e` pass; no test was loosened.
- The four named checks pass on every route (AC-26).
- `/impeccable audit`, `critique` and `polish` on the milestone's pages; no P0 or P1 left open.
- Keyboard only: every new control reachable, a visible ring that follows its shape, Escape closes menus and sheets, focus returns (AC-20, AC-27).
- Reduced motion on: nothing moves (AC-21).

## M1

- Tokens: `contrast.test.ts` lists the new pairs; no `--c-nav-current-bg`, `--fs-stat` or Public Sans left (AC-1, AC-2).
- Header on every signed in page: mark, wordmark, school and role, account menu with a working theme switch (AC-4, AC-5).
- Each role: the sidebar groups and the five tabs match AC-6 to AC-8; the current item is an outline, never a fill with a bar.
- I dag as the leader in each band state (make one case overdue, one due tomorrow, close them all): the band's word, sentence and counts match; the I dag count equals the rows in Neste (AC-9, AC-10).
- `/innboks` and `/s/<slug>` land on `/i-dag` (AC-23).

## M2

- Saker as leader, teacher and office: the same cases each role saw in the old five lists, no more; chips per role; Filtrer counts; "Vis flere" focus (AC-14).
- Open a case from I dag and from Saker on desktop: both land on `/saker/<ref>` (with `fra=i-dag` from I dag), the right list beside it, outline on the open row, the hint when none is open, a reload keeps both; a missing and a hidden reference read the same; an open edit asks before you leave (AC-16).
- Walk a TEA case to closed: the route advances, the sticky bar on a phone, the row folds out of Neste (AC-17, AC-18, AC-21).
- Each Meld form: only required fields visible, "Flere detaljer" opens on an error, the receipt band (AC-19, AC-20).
- Every old address in AC-23 with a filter lands on the mapped new one.

## M3

- Every school page in the row pattern or `Panel`; the matrices still compare across columns and stack on a phone (AC-11, AC-24).
- The teacher card beside Lærere on desktop (AC-16, AC-17).
- Phone test with the faglig leder in training; findings filed or fixed.

## M4

- Sign in, admin and public pages in the new look; public pages have no tab bar (AC-24).
- `pnpm email:preview`: every template in the new layout, light, the button in the primary colour (AC-25).
- No import of `Card`, `StatTile` or `IconTile` remains; `design.md`, the handoff README, `screens.md` and `PRODUCT.md` updated (AC-28).
- A manual `Check` run passes before the promote.
