# Task bank

Real situations from the faglig leder's year, written the way the person meets them, never as instructions for the app. The runner gives a persona only the **Situasjon** text, plus the **Tid** and **Avbrudd** lines when a task has them. **For the runner** stays out of the persona's prompt: it says what the task touches and what done looks like, so the runner can judge "task done" and spot where the persona went off the intended path.

Each task names the persona it fits best, but any faglig leder persona can take a leader task. Before you use a task, check in `docs/scope/index.md` that the features it touches are `done`; a task on a planned feature tests nothing. Add new tasks here as features land, and keep each one a situation, not a script.

**The demo story.** Trafikkskole Nord's data is a lived in year (spec 0039): every date is counted back from the day the seed first ran on that database, so run it fresh on the day (see SKILL.md). What the runner notes below call "the seed" is that story: last year's plan closed in December, this year's plan locked on 15 January with Jonas's lines added later, Kristian Moen as MC medansvarlig (`kristian@example.no`, period ends 31 December, MC etterutdanning owed), Jonas Moe new about ten weeks ago, Mats Eide a summer substitute who has left, and avvik, TEA errors, tiltak, meetings and hospiteringer from the last weeks. Case numbers follow the dates, so the newest case of a type has the highest number. A seed run on an old database keeps that database's older demo rows too.

**Tid and Avbrudd.** A task may give the persona a time budget ("Tid: ti minutter i bilen") and an interruption ("Avbrudd: …"). Both go in the prompt word for word; `session.md` tells the persona how to handle them. Use them on leader and teacher tasks: they find the screens that only work if nothing breaks in.

## Leader tasks

### T1 Morgensjekk
**Persona:** Silje, phone.
**Situasjon:** Det er mandag, du sitter i bilen utenfor huset til første elev. Finn ut hva som haster i dag, og ta unna det viktigste du rekker.
**Tid:** ti minutter, så kommer eleven.
**Avbrudd:** Etter at du har åpnet den første saken, ringer Line: en mor er sint fordi sønnen ikke får bestilt banekurs. Si at du ringer tilbake, legg fra deg telefonen, og fortsett der du var.
**For the runner:** the I dag inbox at Nord: "Må fikses" (C1, Per's førstehjelp), "Forfalt" (a TEA error past its four days, a plan line behind), new avvik and TEA errors, the dual pedal on bil 3 due today. Done: she names what is most urgent, finishes one action on it, and finds her way back after the call. Note whether anything she had typed was lost.

### T2 Tilsyn om tre uker
**Persona:** Silje, tablet (her Thursday hour), or Erik, phone.
**Situasjon:** Statens vegvesen har varslet tilsyn om tre uker. De vil se planen for veiledning og kontroll, hva som faktisk er gjort med hver lærer, og hvem som er godkjent for hvilke klasser. Finn ut hva du kan vise fram, og hva du må rydde i før de kommer.
**Tid:** en time.
**For the runner:** årsplan and its executions (this year and last year's closed plan with its gap reason), "Endringer etter låsedatoen", the readiness board (`laerere/klasser`), teacher cards, approvals, the printouts, the log. Done for Silje: a list of what is ready and what is missing that matches the seed (Maria's control behind, C1 not covered, A and A2 needing a check before Kristian's period ends, Per's missing førstehjelp approval, Maria's BE waiting for its check, Kristian in the MC follow up). For the full inspector version, run T18.

### T3 Før inn en kontroll
**Persona:** Silje, phone.
**Situasjon:** I går gikk du gjennom elevmappene til Maria Bakke sammen med henne. Alt så bra ut, bortsett fra at to elever manglet signatur på trinnvurderingen. Før det inn der det hører hjemme, så det er dokumentert til tilsynet.
**Tid:** fem minutter mellom to kjøretimer.
**For the runner:** recording an execution on Maria's overdue plan line ("Gjennomgang av elevmapper", first half) with date and content. Done: the line counts as done, with her note.

### T4 Rettet i TSK
**Persona:** Silje, phone.
**Situasjon:** Anders sier at han har rettet datoen i TSK for sikkerhetskurset på bane til elev 3140, som ble flyttet en uke på grunn av været. Sjekk at det stemmer, og gjør deg ferdig med saken.
**For the runner:** the TEA case "Feil dato, B" waiting for the faglig leder with Anders's correction saved; checking it, adding a cause if she wants, closing it, the final report. Done: the case is closed. Watch whether she understands that she is the one who closes it, and whether she finds where Anders wrote what he did.

### T5 Helseattesten
**Persona:** Silje, phone.
**Situasjon:** Du har en følelse av at noe går ut for en av lærerne før nyttår: helseattest, godkjenning eller etterutdanning. Finn ut hvem det gjelder, hva, og hva du gjør med det.
**For the runner:** the teacher list and cards, the readiness board, approval periods ending 31 December this year (Maria, Anders, Kristian) and what each still owes, and any tiltak she makes. Done: she names the people and what they owe.

### T6 Første uke som faglig leder
**Persona:** Erik, phone.
**Situasjon:** Dette er din første uke som faglig leder på Trafikkskole Midt. Få oversikt: er skolen i orden slik den står nå, og hva bør du gjøre de neste månedene?
**For the runner:** the I dag page, school information, the readiness board, the teacher list, the årsplan (none at Midt). Done: an honest picture of the school and a short to do list he believes.

### T7 Lag årsplanen
**Persona:** Erik, phone.
**Situasjon:** Du har ingen plan for veiledning og kontroll for lærerne dine i år. Lag den, slik du ville vist den fram på et tilsyn.
**Tid:** en kveld i sofaen, en time.
**For the runner:** creating plan lines for each teacher, the method text, the lock date. Watch whether he understands the lock date and the "slik gjennomføres" text, and whether the plan matches what he thinks tilsynet wants. Done: one line per teacher who teaches, and the method filled in.

### T8 Godkjenningen til en lærer
**Persona:** Erik, phone.
**Situasjon:** Eieren spør om Ida faktisk er godkjent for klasse C, som skolen nå tilbyr. Finn ut om hun er det, og sørg for at det er dokumentert.
**For the runner:** the teacher card, approval periods (`laerere/godkjenninger`), class authorisations on the readiness board. Done: he gives an answer and knows where the proof sits.

### T9 Planlegg en hospitering
**Persona:** Silje, phone, then Anders (T11).
**Situasjon:** Du vil hospitere i en kjøretime hos Anders neste uke. Sett det opp så han vet om det, og så det teller i årsplanen når det er gjort.
**For the runner:** Meld, hospitering, the observer and the observed teacher, the link to the plan line. Done: a HOS case exists for Anders with a date. Run T11 next with Anders for the teacher's side, then Silje again to close it.

### T10 Et avvik kommer inn
**Persona:** Silje, phone, after Anders has done T12.
**Situasjon:** Anders har meldt noe fra en kjøretime i dag. Se på det og bestem hva som skal skje videre.
**Tid:** ti minutter.
**For the runner:** the new deviation in I dag, assessment, any follow up or meeting, closing with a reason. Done: a decision with a reason is on the case.

### T14 Din uke
**Persona:** Silje or Erik.
**Situasjon:** Tenk på en vanlig uke som faglig leder. Velg to ting du faktisk måtte ha gjort denne uka (fra det du vet om jobben din), si hva de er, og gjør dem i Grønt Lys.
**For the runner:** the persona picks from `practice.md` and their persona file, so this finds the jobs the task bank did not think of. Note what they chose; a choice the app has no place for is the strongest finding a run can give.

### T18 Tilsynet kommer
**Persona:** Silje, tablet, with the inspector (`tilsyn-svv`). Run it as SKILL.md's "Tilsynet kommer" run.
**Situasjon:** (the inspector's notice, word for word, from round 1) Du har fått dette varselet fra Statens vegvesen. Gjør klart det de ber om, slik du ville tatt det med på møtet: skriv ut eller ta skjermbilder av det du vil vise.
**Tid:** to torsdagskvelder, en time hver.
**For the runner:** the printouts (årsplan, a case, the approvals matrix), the readiness board, the teacher cards, last year's closed plan and its gap reason, Kristian's part in the MC follow up, the TEA errors and how they were fixed. Done: every item on the notice has something to show, or Silje says plainly what she lacks. The inspector's verdict in round 3 is the real result.

### T19 Medansvarlig før nyttår
**Persona:** Silje, phone.
**Situasjon:** Kristian har ikke fullført etterutdanningen for MC, og godkjenningen hans går ut 31. desember. Uten ham kan dere ikke kjøre A og A2 til våren. Finn ut hvor det står, hva som faktisk mangler, og sørg for at det blir fulgt opp.
**For the runner:** Kristian's card (approval period, the MC part owed), the readiness board (A and A2 "Bør sjekkes"), the medansvarlig area, the existing tiltak "Fullføre etterutdanning for klassegruppe A og A2 før 31. desember". Done: she finds the open tiltak (or makes one) and knows what A and A2 depend on.

### T20 Den nye læreren
**Persona:** Silje, tablet.
**Situasjon:** Jonas har vært hos dere i rundt ti uker. Er oppfølgingen hans der den skal være etter planen, og hva er neste steg?
**Tid:** tjue minutter på torsdagskvelden.
**For the runner:** Jonas's two plan lines (one done through the conversation and the counted hospitering, "Ny hospitering, trinn 3" still open), the hospitering HOS with his reflection, the near miss avvik he reported and its tiltak about routes for trinn 2, the SVV notice tiltak. Done: she can say what is done, what is next, and when.

### T21 Nestenulykken
**Persona:** Silje, phone.
**Situasjon:** Jonas meldte fra forrige uke om en elev på tidlig trinn 2 som kjørte mot rødt i sentrum, og at han måtte bremse. Du tok saken og satte opp et tiltak. Se om det har skjedd noe siden, og avslutt det som kan avsluttes.
**Avbrudd:** Når du er midt i å skrive, banker neste elev på vinduet. Legg fra deg telefonen, og fortsett etter timen.
**For the runner:** the near miss avvik in handling, its tiltak to Jonas ("Gå gjennom ruter for trinn 2 med Silje") still open, closing an avvik needs a conclusion. Watch whether she treats it as an internal avvik about route choice, not a student's mistake, and whether her typing survives the interruption. Done: a conclusion she believes, or a clear reason it stays open.

## Teacher tasks

### T11 Din del av hospiteringen
**Persona:** Anders, tablet, after T9.
**Situasjon:** Silje hospiterte hos deg i går. Hun har bedt deg skrive noen ord om hvordan du syns timen gikk.
**For the runner:** the teacher's inbox item, the reflection section, that it never overwrites her observation. Done: his reflection is saved and he knows she can see it.

### T12 Meld et avvik
**Persona:** Anders, phone.
**Situasjon:** Noe skjedde i en kjøretime i dag som Silje vil at skal meldes. Velg en hendelse som kunne skjedd deg (fra det du vet om jobben), og meld den slik du faktisk ville gjort det fra bilen.
**Tid:** to minutter, mellom to elever.
**For the runner:** Meld, avvik, the privacy hint (no student names), the receipt. Done: a receipt, and no student name in the text.

### T13 Ditt lærerkort
**Persona:** Anders, tablet.
**Situasjon:** Silje sier du må sjekke at alt stemmer på kortet ditt i appen. Gjør det.
**For the runner:** `mitt-laererkort`, what a teacher can see and change, whether expiry dates make sense to him (his period ends 31 December this year, with etterutdanning owed).

### T16 Du skal rette i TSK
**Persona:** Anders, tablet, after Silje has started the correction on the newest TEA error and named him (T4 or the runner as Silje).
**Situasjon:** Silje sier at du registrerte trinnvurderingen i trinn 2 for en BE-elev på feil elev i går, og at du må rette det i TSK. Du har allerede rettet det i TSK i kveld, 19.40. Si fra i Grønt Lys at det er gjort.
**For the runner:** the teacher's I dag item for the TEA error "Registrert på feil elev, BE", the correction section with date and who registered it, "Send til faglig leder". Done: the case is at the faglig leder with his correction. Watch whether he understands what he must fill in and that Silje decides the rest.

### T17 Bilen med feil
**Persona:** Anders, phone.
**Situasjon:** Du har akkurat oppdaget at blinklyset foran til høyre på bil 1 ikke virker. Du har neste elev om fem minutter. Gjør det du skal.
**Tid:** fem minutter.
**For the runner:** Meld, avvik, a car fault (teknisk avvik), the vehicle field, severity. Done: an avvik naming the car, before the time is up.

## Medansvarlig tasks

### T23 Medansvarlig for MC
**Persona:** Kristian, phone.
**Situasjon:** Silje har bedt deg begynne å bruke Grønt Lys. Se hva hun venter på fra deg, bekreft det du var med på i MC-oppfølgingen, og finn ut om du og skolen er klare til å kjøre A og A2 når sesongen starter i april.
**Tid:** tjue minutter på sofaen søndag kveld.
**For the runner:** Kristian's I dag (`deputy_lead`, area MC), Min plan (his own A2 line, and the lines where he was present: Anders's A hospitering, Mats's start, the bane day notes) with "Bekreft at dette stemmer", Mitt kort (period ends 31 December, the A and A2 part of etterutdanning owed, the helseattest window), the open tiltak "Fullføre etterutdanning for klassegruppe A og A2 før 31. desember". The medansvarlig has no class board and sees no MC cases today ([issue 249](https://github.com/shift-primal/gront-lys-app/issues/249)), so expect him to give up on the season question; note where. Done: his executions are confirmed, he can say what he lacks and by when, and either answers the season question or names where he gave up.

## Office tasks

### T15 En forelder ringer
**Persona:** Line, desk.
**Situasjon:** Moren til elev 3374 ringer, irritert. Datteren får ikke bestilt banekurset, fordi trinnvurderingen i trinn 2 ikke står i TSK. I bookingsystemet ser du at timen var hos Maria for seks dager siden. Gjør det du ville gjort, og sørg for at Silje og Maria får vite det.
**For the runner:** Meld, TEA-avvik ("Ikke meldt inn"), the elevnummer field (no name), the teacher who held the lesson, the four day deadline already passed, the receipt. Line reports; she must not be asked to fix TSK. Done: a TEA case with elevnummer 3374 and Maria as the teacher, no student name anywhere.

### T22 Bilen som ikke startet
**Persona:** Line, desk.
**Situasjon:** Ola ringte klokka sju: bil 4 starter ikke, og han har tatt bil 1. Du har flyttet to timer og bestilt verksted til i morgen. Sørg for at Silje får vite det, slik at det er skrevet ned.
**For the runner:** Meld, avvik from the office, a car fault reported for a teacher, the vehicle field. Watch which kind she picks and whether the app lets her say "Ola fant det" without making her the one who decides. Done: an avvik Silje will see.

## Suggested runs

- **Quick (two personas in parallel, different schools):** T1 with Silje, T6 with Erik.
- **Silje's week (one persona, one browser session, in this order):** T1 (Monday morning, with its interruption), T21 (Tuesday between lessons), T3 (Wednesday), T20 and T19 (Thursday evening on the tablet). One session name for the whole week, so what she did on Monday is there on Thursday. Give her the tasks one at a time, each with its day; stop the week where she gives up for good.
- **Tilsynet kommer (Silje and the inspector, one after the other):** T18; see SKILL.md.
- **Tilsyn compare:** T2 with Silje and T2 with Erik, then compare: does the app serve the expert and the beginner alike?
- **Round trip (one after the other, same school):** T12 Anders, T10 Silje, T9 Silje, T11 Anders.
- **TSK round trip (same school):** Silje starts the correction on the newest TEA error and names Anders (T4 style, or the runner does it), then T16 Anders, then T4 with Silje to close it.
- **Medansvarlig (same school, one after the other):** T19 with Silje, then T23 with Kristian: does what she set up reach him, and do they see the same picture?
- **Office (same school, one after the other):** T15 Line, then T1 with Silje to see what reached her; T22 Line, then T17 with Anders.
