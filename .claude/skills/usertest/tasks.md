# Task bank

Real situations from the faglig leder's year, written the way the person meets them, never as instructions for the app. The runner gives a persona only the **Situasjon** text. **For the runner** stays out of the persona's prompt: it says what the task touches and what done looks like, so the runner can judge "task done" and spot where the persona went off the intended path.

Each task names the persona it fits best, but any faglig leder persona can take a leader task. Before you use a task, check in `docs/scope/index.md` that the features it touches are `done`; a task on a planned feature tests nothing. Add new tasks here as features land, and keep each one a situation, not a script.

The demo data comes from the seed (spec 0017), so what a task finds depends on the seed's dates: run the seed on the day, or start fresh (see SKILL.md).

## Leader tasks

### T1 Morgensjekk
**Persona:** Silje, phone.
**Situasjon:** Du sitter i bilen og har ti minutter før neste kjøretime. Finn ut hva som haster i dag, og ta unna det viktigste du rekker.
**For the runner:** the I dag inbox, its ranking and reasons, opening one item and acting on it (a deviation's assessment, a TEA step). Done: she names what is most urgent and finishes one action on it.

### T2 Tilsyn om tre uker
**Persona:** Silje, tablet (her Thursday hour), or Erik.
**Situasjon:** Statens vegvesen har varslet tilsyn om tre uker. De vil se planen for veiledning og kontroll, hva som faktisk er gjort med hver lærer, og hvem som er godkjent for hvilke klasser. Finn ut hva du kan vise fram, og hva du må rydde i før de kommer.
**For the runner:** årsplan and its executions, the readiness board (`laerere/klasser`), teacher cards, approvals, the log. Done: a list of what is ready and what is missing that matches the seed's gaps (a late plan line, an unconfirmed class C1, the health certificate warnings).

### T3 Før inn en kontroll
**Persona:** Silje, phone.
**Situasjon:** I går gikk du gjennom elevmappene til Maria Bakke sammen med henne. Alt så bra ut, bortsett fra at to elever manglet signatur på trinnvurderingen. Før det inn der det hører hjemme, så det er dokumentert til tilsynet.
**For the runner:** recording an execution on Maria's plan line in the årsplan (spec 0026 executions), with date and content. Done: the line counts as done, with her note.

### T4 Feil i TSK
**Persona:** Silje, phone.
**Situasjon:** Anders sier at sikkerhetskurs på bane for elev 3104 ble registrert i TSK på 12.10, men kurset ble flyttet til 19.10 på grunn av været. Sørg for at det blir rettet og dokumentert innen fristen.
**For the runner:** a TEA case, new from Meld or an existing TEA item in the inbox, worked through its steps, and the four day deadline shown. Done: a TEA case exists with the error and a correction step done.

### T5 Helseattesten
**Persona:** Silje, phone.
**Situasjon:** Du har en følelse av at helseattesten til en av lærerne går ut snart. Finn ut hvem det gjelder, når, og hva du gjør med det.
**For the runner:** the teacher list and cards, the health certificate warnings (one ending within six months, one already ended), and any follow up (tiltak) she makes. Done: she names both teachers and their dates.

### T6 Første uke som faglig leder
**Persona:** Erik, tablet.
**Situasjon:** Dette er din første uke som faglig leder på Trafikkskole Midt. Få oversikt: er skolen i orden slik den står nå, og hva bør du gjøre de neste månedene?
**For the runner:** the I dag page, school information, the readiness board, the teacher list, the årsplan (missing or thin at Midt). Done: an honest picture of the school and a short to do list he believes.

### T7 Lag årsplanen
**Persona:** Erik, tablet.
**Situasjon:** Du har ingen plan for veiledning og kontroll for lærerne dine i år. Lag den, slik du ville vist den fram på et tilsyn.
**For the runner:** creating plan lines for each teacher, the method text, the lock date. Watch whether he understands the lock date and the "slik gjennomføres" text, and whether the plan matches what he thinks tilsynet wants. Done: one line per teacher who teaches, and the method filled in.

### T8 Godkjenningen til en lærer
**Persona:** Erik, tablet.
**Situasjon:** Eieren spør om Ida faktisk er godkjent for klasse C, som skolen nå tilbyr. Finn ut om hun er det, og sørg for at det er dokumentert.
**For the runner:** the teacher card, approval periods (`laerere/godkjenninger`), class authorisations on the readiness board. Done: he gives an answer and knows where the proof sits.

### T9 Planlegg en hospitering
**Persona:** Silje, phone, then Anders (T11).
**Situasjon:** Du vil hospitere i en kjøretime hos Anders neste uke. Sett det opp så han vet om det, og så det teller i årsplanen når det er gjort.
**For the runner:** Meld, hospitering, the observer and the observed teacher, the link to the plan line. Done: a HOS case exists for Anders with a date. Run T11 next with Anders for the teacher's side, then Silje again to close it.

### T10 Et avvik kommer inn
**Persona:** Silje, phone, after Anders has done T12.
**Situasjon:** Anders har meldt noe fra en kjøretime i dag. Se på det og bestem hva som skal skje videre.
**For the runner:** the new deviation in I dag, assessment, any follow up or meeting, closing with a reason. Done: a decision with a reason is on the case.

### T14 Din uke
**Persona:** Silje or Erik.
**Situasjon:** Tenk på en vanlig uke som faglig leder. Velg to ting du faktisk måtte ha gjort denne uka (fra det du vet om jobben din), si hva de er, og gjør dem i Grønt Lys.
**For the runner:** the persona picks from `practice.md` and their persona file, so this finds the jobs the task bank did not think of. Note what they chose; a choice the app has no place for is the strongest finding a run can give.

## Teacher tasks

### T11 Din del av hospiteringen
**Persona:** Anders, phone, after T9.
**Situasjon:** Silje hospiterte hos deg i går. Hun har bedt deg skrive noen ord om hvordan du syns timen gikk.
**For the runner:** the teacher's inbox item, the reflection section, that it never overwrites her observation. Done: his reflection is saved and he knows she can see it.

### T12 Meld et avvik
**Persona:** Anders, phone.
**Situasjon:** Noe skjedde i en kjøretime i dag som Silje vil at skal meldes. Velg en hendelse som kunne skjedd deg (fra det du vet om jobben), og meld den slik du faktisk ville gjort det fra bilen.
**For the runner:** Meld, avvik, the privacy hint (no student names), the receipt. Done: a receipt, and no student name in the text.

### T13 Ditt lærerkort
**Persona:** Anders, phone.
**Situasjon:** Silje sier du må sjekke at alt stemmer på kortet ditt i appen. Gjør det.
**For the runner:** `mitt-laererkort`, what a teacher can see and change, whether expiry dates make sense to him.

## Suggested runs

- **Quick (two personas in parallel, different schools):** T1 with Silje, T6 with Erik.
- **Real week:** T14 with Silje and T14 with Erik, in parallel.
- **Tilsyn:** T2 with Silje and T2 with Erik, then compare: does the app serve the expert and the beginner alike?
- **Round trip (one after the other, same school):** T12 Anders, T10 Silje, T9 Silje, T11 Anders.
