# 0023. Verify plan

Back to [the spec](./index.md). Run with `/check verify approval period` against `pnpm dev` and the demo seed, at 390px and 1280px, signed in as the demo faglig leder and then a demo teacher.

1. **Period end** (AC-1, AC-2): on a teacher's card, open "Godkjenning og etterutdanning", type 31.12.2026 and save. The section shows "Periode: 01.01.2025 til 31.12.2026". Type 15.06.2027: the 31 December warning shows, the save still works. Change to 31.12.2031: "Periode: 01.01.2027 til 31.12.2031". Clear it with "Fjern datoen": "Ikke registrert".
2. **No period on the board** (AC-7): with no end date, "Klasser" lists the person with "Godkjenningsperioden er ikke registrert" in yellow, linking to the section.
3. **Health** (AC-3, AC-8): with end 31.12.2026 and today after 1 July 2026, "Helseattest" says "Leveres mellom 01.07.2026 og 31.12.2026" and the board shows yellow "Helseattesten skal leveres innen 31.12.2026". Record a delivery dated today: "Levert for denne perioden", and the gap goes. Record 15.03.2026: "Gjelder ikke denne perioden", and the yellow gap is back. A date after today is refused.
4. **Parts owed** (AC-4, AC-5): for a teacher with B and BE, the section lists "Generell del (5 dager)" and "Klasse BE (2 dager)"; for the faglig leder also "Faglig leder (3 dager)"; for a deputy lead no leader part. Record the general part today: "Fullført <date>". Record it again on the same date: "Denne delen er allerede registrert på denne datoen." Remove it after the confirm.
5. **Etterutdanning tones** (AC-9): with end 31.12.2026 (inside twelve months), each missing part shows a yellow line naming the part and the deadline. Set the end to 31.12.2025 (in the past): the lines turn red ("… ble ikke fullført i perioden som sluttet 31.12.2025"), as does the health line ("Helseattesten ble ikke levert …").
6. **New period** (AC-10): with the red lines from step 5, type 31.12.2030: the red lines go, the old rows no longer count, and what the new period owes shows yellow or nothing by date.
7. **Rule words** (AC-11, AC-12): each new line's rule text matches the spec and cites a paragraph; the scope note lists etterutdanning as checked.
8. **List** (AC-13): the teacher list's health column shows "Levert <date>" and "Skal leveres" or "Mangler" matching the board.
9. **Teacher view** (AC-14): as a teacher, "Mitt lærerkort" shows their own period, delivery and parts, read only. Opening another teacher's card (if reachable) shows none of it. A forged save from the teacher is refused.
10. **Leaving** (AC-15): set a teacher to "Sluttet": the health date is gone, the period and parts remain on the read only card.
11. **Competence list** (AC-17): "Legg til kompetanse" no longer offers "Etterutdanning".
12. **Accessibility**: axe on the card and the board at both widths, every new control reachable and labelled by keyboard, the dialogs trap and return focus.
