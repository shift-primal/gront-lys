# 0039. A lived in demo year: the demo seed tells a real school's year at Trafikkskole Nord

**Date**: 2026-10-24
**Status**: Accepted

## Summary

Today the demo looks like a school that started this morning: every case is dated the day the seed ran, has one or two steps and one line of text, every TEA error comes from Anders in class B, the plan has three lines for six teachers and its lock date is still ahead, and there is no medansvarlig, no meeting and almost no tiltak. This spec grows the seed ([spec 0017](../0017-demo-seed.md)) so Trafikkskole Nord has a year that already happened: last year's plan finished and closed, this year's plan made in January and locked on 15 January, a new teacher added after the lock with a reason, an MC medansvarlig, and cases from several people that play out over weeks through the app's own flows, each step on its own day. Same command, same guards, no migration, no new env variable.

## Requirements

**User stories**:
- As Kasper, I want the demo school to look like a real trafikkskole in the middle of its year, so that a demo, a usertest persona or my partner sees the work a faglig leder really meets.
- As a usertest persona, I want cases, plan lines and people with believable histories, so that what I judge is the app, not thin data.

**Acceptance criteria**:
- **AC-1** (spec 0017 holds): the guards, the fill in behaviour, the passwords, two factor, the admins and the edge cases of spec 0012 (Ola, Kari, Nils, Per, Vest, Øst, Fjord) stay exactly as spec 0017 says. A second run adds nothing. No real person's data; every account is `@example.no`, every student is an elevnummer, never a name.
- **AC-2** (the calendar): every date comes from `demoCalendar(today)` (pure, in `packages/db/src/seed/demo-calendar.ts`), with today the Oslo day of `now`: the plan year (this year), last year, the MC season year (this year from 16 August, else last year), and Jonas's start day (75 days ago, moved back to 21 November when it falls on 22 November to 22 January, then off a weekend to the Friday before, or to the Monday after when that Friday is before 23 January, so his lines land in the plan of the year he starts, after its lock date, and his first hospitering, counted on start day + 19, is counted before that year is closed on 12 December, also when either day moves off a weekend). A step day on a Saturday or Sunday moves to the Monday after, unless that Monday is after today; when an item's first day moves, its later `daysAgo` days move by as many days first (never past today), so "the next morning" stays the next morning. Nothing is ever dated after today, and nothing in this year's plan is dated before 1 January.
- **AC-3** (history is written on its own day): each demo event goes through the app's own core flow and db function with its own `now`, the day and the time of day the story gives (`at(day, 'HH:MM')` in Oslo time), in story order. A case's timeline, Logg and the printouts read as if the people did it on those days.
- **AC-4** (the people at Nord): beside today's members, Nord gets Kristian Moen (`kristian@example.no`, faglig medansvarlig for MC), Jonas Moe (`jonas@example.no`, a new teacher from Jonas's start day) and Mats Eide (no login, MC summer substitute from 1 June to 15 August of the season year, employment `left`, and deactivated on his last day once the story has run; Silje checked his approvals on 25 May). Silje's card shows 24 years as a teacher and 14 at Nord, Anders's 11. Each new person has a card: Kristian with the class A extension, more than three years of teaching in A and A2, his approval period ending 31 December this year with the A and A2 part of etterutdanning still owed; Jonas with fresh teacher training; Mats with his period and the A extension. Nord also offers A2 (from three years ago, seen in TEA). Kari stays deactivated, Per stays without login.
- **AC-5** (the medansvarlig): Kristian holds the MC deputy area, assigned two years ago by Silje with the practice confirmed by her, so his role is `deputy_lead`. He has class authorisations in A and A2, checked by Silje, valid to the end of his approval period. Silje no longer holds A: the school teaches A and A2 because Kristian is medansvarlig (tof § 6-6 (5)). The readiness board at Nord shows B, B78 and BE ready, A and A2 "Bør sjekkes" within 90 days of 31 December (Kristian's period end, the etterutdanning worry of the autumn), and C1 "Må fikses" (only Per's waiting authorisation, and not seen in TEA). Maria's BE authorisation waits for its first check ("Kontroller senere"), since no approval period can have ended before 31 December 2026 (tlf § 35, § 36).
- **AC-6** (last year's plan): Nord's plan for last year was made on 9 January and locked on 15 January, with a line for every teacher who taught that year, every line carried out on its day with a concrete note, except one closed with a gap reason, and the year closed on 12 December by Silje. Mats's line is in it when the season year is last year.
- **AC-7** (this year's plan): when today is 8 January or later, Nord's plan for this year was made on 8 January (lock date 15 January) with a line per teacher (the table in *The plan*); a line is carried out (an execution on its fixed day, with the line's note) only when that day is before today. Jonas's line is added seven days before his start day with the reason "Ny lærer fra <dato>", and one of Per's lines is moved with a reason, so the printout's "Endringer etter låsedatoen" lists them once those days have passed. Maria's control stays not done and is overdue from 1 July (task T3 records it).
- **AC-8** (deviations): Nord's avvik are the ones in *The cases*: reported by Anders, Maria, Jonas, Kristian, Line and Silje, each written through `deviationReport` and then, on their own days, the description fields (when it happened, how it was found, the vehicle), parties, statements, the assessment, notes, a tiltak or a meeting, the conclusion and the close, as the table says. They cover a near miss where the teacher had to brake (an internal avvik, Kasper 2026-10-24), a technical fault on a car, a teacher without first aid instructor approval teaching first aid, a privacy slip, a parent's complaint that turned out unfounded, a substitute teaching a class he was not approved for, a booking error and a course booked before its trinnvurdering. The texts never hold a student's name or a health detail about anyone (absence is "borte" or "hadde forfall").
- **AC-9** (TEA errors): Nord's TEA errors are the ones in *The cases*, across B, BE and A2, reported by teachers, Silje and Line (who takes the parent's call), and fixed in TSK by the teacher who held the lesson or by Silje, never by the office (Kasper's partner, 2026-10-24). No "Ikke meldt inn" is reported inside the four days (it is not an error yet). At least one error is new, one is past its four days and still being fixed, one waits for Silje's close, and two are closed with a final report shared with the reporter.
- **AC-10** (tiltak, meetings, hospitering): the tiltak, meetings and hospiteringer in *The cases* exist, linked as the table says: a staff meeting held with minutes, decisions and their tiltak, and read receipts from some participants; one meeting planned 12 days ahead; Silje's hospitering with Jonas done and counted on his line; Silje's MC hospitering with Anders, Kristian present, counted on his A line; and Maria's open hospitering waiting for her reflection.
- **AC-11** (what Silje's I dag shows): on the seed day, Silje's I dag holds about ten to fifteen items across its groups, at least one in each of "Må fikses", "Forfalt" and "Nye".
- **AC-12** (old ones go): the demo cases, the follow up, the hospitering, the TEA errors and the plan of spec 0017 whose story changes are removed from `demo-data.ts` (their keys are not reused). A database seeded before keeps them; a fresh one (`docker compose down -v`) has only the new story. Sør and Midt keep their data, and Midt stays thin on purpose (a new faglig leder, no plan this year).
- **AC-13** (quality): unit tests cover `demoCalendar` (season year either side of 16 August, Jonas's start day clamp, the weekend move, nothing after today), and the demo data's invariants (every reporter, owner and teacher is a member of the school; no TEA corrector is office; no case text holds a cast name as a student or a word from a short list of health words; every elevnummer is four digits). The integration test still runs the seed twice and the counts stay the same; it also checks that Nord's plan for last year is closed, that Kristian is `deputy_lead` with the MC area, and that Silje holds no A authorisation. `pnpm lint` and `pnpm typecheck` pass.

## Decision

**Chosen option**: write the demo year through the app's own flows, each step with its own backdated `now`, from a fixed story with dates from one pure calendar function.

- **Keep spec 0017's shape**: plain `readonly` data in `demo-data.ts`, the writes in `seed-demo.ts`, fixed ids from `demoCaseId(key)`. A case or plan already there is skipped whole, as today, so a replay never writes a step twice.
- **One calendar**: `demoCalendar(today)` returns `{ today, year, lastYear, seasonYear, jonasStart }` and `at(day, time)` turns an Oslo day and time into a `Date`. Every story date is either a fixed calendar day in a named year (`{ year: 'last' | 'this' | 'season', month, day }`), days before today (`{ daysAgo }`), or days from Jonas's start (`{ fromJonas }`); one resolver, `resolveDay`, turns each into an Oslo day and applies the weekend move. A step whose day is after today is not written, nor anything after it in the same case or plan.
- **Steps, not end states**: a demo case becomes a list of steps (`report`, `describe`, `parties`, `statement`, `assess`, `note`, `due`, `move`, `conclude`, `close`, `tiltak`, `meeting`, and the TEA and hospitering steps of spec 0017's writers), each with its own day and time and its actor (the reporter, Silje, Kristian or the owner of a tiltak). The writer walks them in order with `now = at(step.day, step.time)`. Today's `writeCase`, `writeTeaDeviation`, `writeHospitering` and `writePlan` become step runners over the same core calls they use now.
- **People and the deputy area** are written in `fillIn` on the owner connection like the other members: Kristian's `deputy_area_assignment` row (`area 'mc'`, `assigned_on` two years ago, `practice_confirmed_by_member_id` Silje) and his role `deputy_lead`, since the app's own `assignDeputyArea` always assigns today (spec 0015) and backfilling waits for the import (#34). A demo authorisation may say `validTo: 'periodEnd'` (the member's approval period end) instead of `validDays`.
- **Plans through `plans.ts`**: `createPlanRecord`, `addPlanLineRecord`, `changePlanLineRecord` (Per's move, with its reason), `addPlanExecutionRecord` and `closePlanRecord` (last year, with the gap reason), each with its own `now`. A hospitering line is ticked through `countHospiteringRecord`, as the app does (spec 0026).
- **No new schema, no migration, no env variable.** Spec number 0039 (0037 and 0038 are taken by other threads).

**Implementation skills**: `vitest` (`antfu/skills`, `.claude/skills/vitest/`).

## Feature design

### The cast at Nord

| Person | Login | Role | Teaches | Story |
|---|---|---|---|---|
| Silje Hauge | silje@ | faglig leder | B, BE, TGK, first aid | 14 years as leader, does the leader work between lessons and at the office |
| Kristian Moen | kristian@ | faglig medansvarlig (MC) | A, A2 | Runs the MC bane days, takes part in most of the MC follow up; his period ends 31 December this year |
| Anders Lie | anders@ | teacher | B, BE, A in summer | 11 years in, reports when asked |
| Maria Bakke | maria@ | teacher, substitute | B | Her BE waits for Silje's check |
| Jonas Moe | jonas@ | teacher, new | B | Started 75 days ago, close follow up |
| Per Hansen | none | teacher | B, C1 waiting | Has no førstehjelp instructor approval (the card warns) |
| Ola Nordmann | ola@ | teacher | B | Spec 0012's edge case, leader at Sør |
| Mats Eide | none | substitute, left | A, A2 | MC summer temp in the season year |
| Line Strand | line@ | office | none | Recruits students, books, takes the calls; never fixes TSK |

### The plan

Method text for both years (Silje's words): "Nye lærere får veiledningssamtale første uke, hospitering i kjøretime første måned og ny hospitering innen tre måneder. Erfarne lærere får minst én kontroll i året, enten hospitering i timen eller gjennomgang av elevmapper sammen med læreren (trinnvurderinger, tilrådninger og signaturer), og en samtale etterpå. Jeg er selv til stede i all veiledning og kontroll. I klasse A og A2 er faglig medansvarlig med i det meste, og alltid i det som gjelder klassen. Det som gjøres skrives inn samme dag, med dato og hva vi så og avtalte."

This year's lines (`this` year, executions only when the day is before today):

| Key | Teacher | Kind | Class | Topic | Period | Done |
|---|---|---|---|---|---|---|
| anders-mapper | Anders | control | B | Gjennomgang av elevmapper, trinn 2 og 3 | March | 18 March: "Gikk gjennom elevmappene til 10 elever sammen med Anders. Alle trinnvurderinger signert. To tilrådninger var ikke begrunnet; avtalt å skrive begrunnelse fra nå." |
| anders-mc | Anders | both | A | Sikkerhetskurs i presis kjøreteknikk, klasse A | June | through the MC hospitering when the season year is this year |
| maria-mapper | Maria | control | none | Gjennomgang av elevmapper | first half | never (overdue, task T3) |
| per-trinn4 | Per | guidance | B | Sikkerhetskurs på veg, trinn 4 | April, moved to October on 2 April with reason "Per er borte i april og mai." | none |
| ola-hosp | Ola | control | B | Hospitering i kjøretime trinn 3 | second half | 9 September: "Hospitering i kjøretime trinn 3, elev 3255, 45 min. God førsamtale med tydelig mål. Ola snakket mye under kjøringen; lite rom for elevens egen vurdering. Avtalt: flere spørsmål, mindre instruksjon." |
| kristian-bane | Kristian | guidance | A2 | Elevaktivitet, refleksjon og egenvurdering i banekurset, og føring i opplæringskort | June | 5 June: "Fulgte banedagen sammen med Kristian. Kristian viste oppsettet av bremseøvelsene. Refleksjonen etter øvelsene var for kort; avtalt å sette av 15 minutter til den." |
| jonas-ny | Jonas | both | B | Ny lærer: læreplanen for trinn 2, trinnvurdering og ruter | the month after his start | added 7 days before his start day with reason "Ny lærer fra <dato>"; done by the conversation on start day + 2 and the hospitering, held on start day + 18 and counted on + 19 |
| jonas-oppfolging | Jonas | control | B | Ny hospitering, trinn 3 | his start month + 2 | none yet |
| mats-mc | Mats | guidance | A2 | Sommervikar MC: oppstart og første banedag | June | 3 June of the season year when that is this year: "Oppstartsamtale og første banedag. Silje og Kristian til stede." Shows as `left`. |

Last year's plan: the same method; lines for Anders (control, done 14 April, and a hospitering 2 October), Maria (guidance as a new substitute, done 20 November), Per (control, done 11 March), Ola (control, done 3 June), Kristian (guidance A2, done 10 June) and, when the season year is last year, Mats; one more Per line "Hospitering trinn 3" never done, gap reason "Per var borte i november og desember. Hospiteringen er satt opp igjen i årets plan." Closed 12 December, 19:40.

### The cases

Days are `daysAgo` unless marked (season, plan or Jonas days). Times are Oslo. Each case keeps the category and severity the reporter gave unless a step changes it. Elevnummer runs from about 2900 (older students, later stages) to 3420 (the newest).

**Avvik (AVV)**

| Key | Reporter, day | What | Steps |
|---|---|---|---|
| nord-nestenulykke-rodt | Jonas, 6 days, 15:50 | near_miss, medium, B. "Elev 3388 på tidlig trinn 2 kjørte mot rødt i krysset Storgata og Grønnegata. Jeg bremset med dobbeltpedalen. Ruta gikk gjennom sentrum i ettermiddagsrushet." Occurred that day, found by own observation. | Silje 07:40 next day: handling, assessment "Ruta var for krevende for en elev tidlig i trinn 2. Ikke elevens feil, men valg av rute." finding `guidance_need`; tiltak to Jonas "Gå gjennom ruter for trinn 2 med Silje", due in 8 days. Open. |
| nord-bremselys-bil2 | Anders, 24 days, 08:10 | vehicle_incident, medium, vehicle "Bil 2". "Bremselyset bak til venstre virker ikke. Bilen står til det er fikset." | Silje 12:05: handling, note "Line har bestilt verksted i morgen." 23 days, 16:20: conclusion "Pæra er byttet på verkstedet. Bilen er i bruk igjen." `confirmed`, close. |
| nord-dobbeltpedal-bil3 | Maria, 2 days, 07:55 | vehicle_incident, critical, vehicle "Bil 3". "Dobbeltpedalen på passasjersiden er slakk og tar sent. Jeg har brukt bil 4 i dag. Bil 3 bør ikke brukes før den er sjekket." | Silje 09:30: handling, due in 2 days, assessment immediate action, finding `deviation`, note "Bil 3 er tatt ut av bruk. Line flytter timene." Open. |
| nord-forstehjelp-tgk | Line, 41 days, 10:15, found by office report | broken_routine, high. "Førstehjelpsdelen på trafikalt grunnkurs i går ble holdt av Per, fordi Silje var borte. Per har ikke instruktørgodkjenning i førstehjelp." | Silje 40 days: handling, parties ("Per Hansen, lærer" and "8 elever på kurset" as labels, since a member without login cannot be a party today), assessment finding `deviation`, immediate action, note "De åtte elevene meldes ikke inn med fullført trafikalt grunnkurs før de har tatt førstehjelpsdelen på nytt." 39 days: tiltak to Silje "Meld de åtte elevene på førstehjelpsdelen på neste trafikale grunnkurs" (done 30 days); tiltak to Silje "Meld Per på instruktørkurs i førstehjelp" (open, due in 20 days). 29 days: conclusion "Elevene tok førstehjelpsdelen på nytt på det neste ordinære trafikale grunnkurset, med godkjent instruktør, og er meldt inn etter det. Per underviser ikke førstehjelp før han har godkjenningen." (They retake the part on a regular course rather than a session made for them, since whether a separate session counts is not settled; see Follow-up.) `confirmed`, close. |
| nord-elevliste-epost | Line, 68 days, 13:40 | other, high, restricted audience. "Elevlista til trafikalt grunnkurs (navn og telefonnummer til 12 elever) ble sendt til feil mottaker i adressefeltet, en foresatt." | Silje 14:10 same day: handling, note "Har ringt mottakeren, som har slettet e-posten og bekreftet det skriftlig." 14:20: assessment, immediate action, a written risk assessment (what data and how many, no national id numbers or special categories, one known recipient who deleted it and confirmed in writing, no sign it went further, likelihood and consequence both low, "Hadde vi vært i tvil, skulle bruddet vært meldt til Datatilsynet"). 67 days: statement from Line; tiltak to Line "Send elevlister bare fra skolens administrasjonssystem, aldri som vedlegg" (done 60 days). 66 days: conclusion "Etter risikovurderingen i saken vil bruddet sannsynligvis ikke medføre risiko for elevene (GDPR art. 33 nr. 1). Derfor ikke meldt til Datatilsynet. Hva som skjedde, virkningene, vurderingen og tiltaket er dokumentert her (art. 33 nr. 5). Elevene varsles ikke, siden art. 34 bare gjelder høy risiko." `confirmed`, close. The outcome follows the documented assessment, not the deletion alone; Datatilsynet advises notifying when in doubt. |
| nord-klage-maria | Line, 33 days, 11:20, found by office report | other, medium, restricted. "En forelder ringte og sa at læreren kjeftet på eleven under kjøretimen i går, og at eleven gruer seg til neste time." Suggested affected: Maria. | Silje 32 days: handling, meeting with Maria (`clarification`) on 30 days, held, minutes "Maria forklarte at eleven kjørte for fort inn mot et gangfelt, og at hun sa fra tydelig." 28 days: statement from Maria; conclusion "Silje har snakket med eleven og forelderen. Klagen gjaldt en tydelig beskjed i en farlig situasjon. Ikke grunnlag for å si at Maria opptrådte feil." `not_confirmed`, close. |
| nord-vikar-be | Silje, season 1 July, 07:30, found by routine control | broken_routine, high, BE. "Mats kjørte en BE-time i går da Anders var borte. Mats er ikke godkjent for BE." | Silje same day: handling, parties ("Mats Eide, vikar" as a label, as for Per), assessment `deviation`. 3 July: conclusion "Timen var vanlig øvingskjøring, ikke obligatorisk opplæring, men ble gitt av en lærer uten BE-godkjenning. Eleven fikk ny time med Anders. Kontoret sjekker godkjenningene før en vikar settes opp." `confirmed`, close. |
| nord-bane-kjegler | Kristian, season 12 June, 18:30 | broken_routine, medium, A2. "MC-elev veltet i lav fart under bremseøvelsen på banen. Kjeglene sto for tett etter at vi la om øvelsen, og ingen sjekket oppsettet før vi startet. Øvelsen ble stoppet." | Silje 13 June: handling, raised to a meeting "Gjennomgang etter velt på banen" (`debrief`) with Kristian and Anders, held 15 June, one decision needing follow up: tiltak to Kristian "Sjekkliste for oppsett av bane, brukes før hver banedag" (done 20 June). 21 June: conclusion `confirmed`, close. |
| nord-dobbeltbooking | Line, 15 days, 09:05 | other, low. "Bil 1 var booket til to timer samtidig. Eleven måtte vente 40 minutter." | Silje 15:30 same day: closed from reported with reason "Feil i bookingen, rettet. Ingen videre tiltak." |
| nord-kurs-for-trinn3 | Anders, 1 day, 16:45 | broken_routine, medium, B. "Elev 3150 er booket på sikkerhetskurs på veg denne uka, men trinnvurderingen i trinn 3 er ikke gjort. Kurset må ikke starte før den er gjort og meldt inn." | Silje 1 day, 20:30: due in 3 days. New. |
| nord-morkekjoring | (spec 0017, unchanged) | | |
| nord-timeplan-tgk | (spec 0017, unchanged) | | |

**TEA errors**, titles built as the app builds them; the report day is the found day.

| Key | Reporter, day | Error, class | Training, TSK | Elevnr | Steps |
|---|---|---|---|---|---|
| nord-tea-trinn2-jonas | Line, 3 days, 09:20, found when the student could not book the next course | Ikke meldt inn, B | 8 days ago, none | 3311 | Silje 3 days, 12:00: start correcting, corrector Jonas. Open, past four days. |
| nord-tea-dato-bane | Anders, 2 days, 17:10 | Feil dato, B | 9 days ago (moved a week because of the weather), registered 8 days ago with the planned date | 3140 | Silje 1 day: correcting, corrector Anders; Anders 1 day, 18:00, saves the correction. Waits for Silje. |
| nord-tea-veg-forfall | Maria, 5 days, 15:30 | Feil kurs eller trinn, B | 12 days ago, registered 11 days ago. "Sikkerhetskurs på veg registrert som gjennomført, men eleven hadde forfall på landeveisdelen. Den må tas igjen før førerprøven." | 2960 | Silje 4 days: correcting, corrector Maria. Open. |
| nord-tea-feil-elev | Silje, 18 days, 07:35, weekly TEA check | Registrert på feil elev, B | 22 days, registered 21 days | 3051 | Silje corrects it herself 18 days, 12:10, investigation (two students with almost the same elevnummer), closed 17 days with final report "Rettet i TSK samme dag. Vi sjekker elevnummeret mot elevmappa før vi melder inn." shared. |
| nord-tea-dobbelt | Silje, 11 days, 07:30, weekly TEA check | Registrert dobbelt, BE | 13 days, registered 12 days | 3067 | Corrector Anders, corrected 10 days, Silje closes 9 days. |
| nord-tea-a2 | Kristian, season 21 August, 19:00 | Ikke meldt inn, A2 | season 14 August (a week before, so past the four days whatever the weekday), none | 2938 | Corrector Kristian 21 August, closed 22 August with investigation (`human_error`, "Banedagen ble avsluttet sent, og innmeldingen ble glemt.") and final report shared. |
| nord-tea-ny | Anders, today, 16:30 | Registrert på feil elev, BE | 1 day ago, registered 1 day ago | 3402 | New. |

**Tiltak, meetings, hospitering** (beside the ones made from cases above)

| Key | What |
|---|---|
| nord-larermote | Staff meeting (`all_staff`), organiser Silje, planned 60 days ago for 50 days ago, participants every active teacher, Kristian and Line. Agenda "Ny lærer Jonas. Sjekkliste for bane. Innmelding i TSK samme dag. Godkjenninger før vikarer settes opp. Etterutdanning før 31. desember." Held, minutes, two decisions needing follow up (tiltak to Anders "Melde inn i TSK samme dag som timen", done; tiltak to Silje "Lage oversikt over hvem som er godkjent for hvilke klasser, til kontoret", done), read receipts from Anders, Kristian and Line. |
| nord-larermote-neste | Staff meeting planned 12 days ahead, agenda "Planen for resten av året. Mørkekjøring. Ruter for trinn 2 (fra avviket med rødt lys)." |
| nord-tiltak-svv-jonas | Tiltak to Silje, made 10 days before Jonas's start, "Melde Jonas som ny lærer til Statens vegvesen", done 8 days before his start (tof § 5-3 (7)). |
| nord-tiltak-etterutdanning | Tiltak to Kristian, made 40 days ago, "Fullføre etterutdanning for klassegruppe A og A2 før 31. desember", with a description of why (his period ends, and with it the school's MC cover), open, due 1 December this year, before the period ends. |
| nord-hosp-jonas | Silje's hospitering of Jonas on his start day + 18 (closed and counted on + 19), B, purpose "Første hospitering for ny lærer: førsamtale, mål for timen og elevens egenvurdering." Observation, Jonas's reflection, joint closing, closed; counted on `jonas-ny`. |
| nord-hosp-anders-mc | Silje's hospitering of Anders on season 4 June, A, Kristian as co observer, purpose "Sikkerhetskurs i presis kjøreteknikk, klasse A." Observation "Bremseøvelsene godt gjennomført, refleksjonsdelen for kort.", reflection, closed; counted on `anders-mc` when the season year is this year. |
| nord-hosp-maria | Silje's hospitering of Maria 2 days ago, B, purpose "Trinn 2: kjøring i boligområde og elevens egenvurdering." Observation written, waiting for Maria's reflection. |

### Value sourcing

| Action | Value | Source |
|---|---|---|
| any demo step | its `now` | `at(resolveDay(step.day, demoCalendar(today)), step.time)` |
| plan for last year, this year | year, lock date 15 January, made 9 or 8 January | `demoCalendar` plus the fixed days above |
| Jonas's start, line day | `jonasStart`, `jonasStart − 7` | `demoCalendar` |
| season dates | `seasonYear` | `demoCalendar`: this year from 16 August, else last year |
| an authorisation's valid to | the member's period end, or `validDays` from today | `demo-data.ts` (`validTo: 'periodEnd'`) |
| a case's id, entry ids | `demoCaseId(key)`, `demoCaseId(key:step)` | spec 0017 |
| Kristian's area | `assigned_on` two years ago, confirmer Silje | `demo-data.ts`, written in `fillIn` |
| elevnummer, texts | the tables above | `demo-data.ts` |

### Key invariants

- Nothing is dated after today. A step whose day is after today is skipped, and so is everything after it in that case.
- Steps run in story order within a case and use the core flows, so every rule the app enforces (sections needed before a close, reasons after the lock, a meeting date before it is held) holds for the demo too. A rule that refuses a demo step is a bug in the story, fixed in the data.
- The office is never a TEA corrector and never decides; Silje decides every case at Nord.
- No case text names a student or holds a health detail about anyone.
- The case tables stamp `created_at` and `updated_at` with the database clock (`case_event` is append only), so a flow's `now` alone does not date a timeline ([issue 228](https://github.com/shift-primal/gront-lys-app/issues/228)). The seed marks the database clock after each app transaction, then in one owner transaction, with the case tables' triggers off inside it only, moves each transaction's rows to its moment and numbers each type's cases at Nord by date. Plans stamp with `now` already. Every moment is before the clock at the story's start, so a moved row is never read as a later step's.
- A step can still land before the step before it (a Saturday report and its Sunday step both moved to Monday); the step then follows a minute after, so a case's order always holds.

### Security model

Unchanged from spec 0017: the owner connection for people and classes, the app connection under RLS for every case and plan write, as the person who would do it in the app.

### Critical test scenarios

- Calendar: today 15 August gives season year last year, 16 August this year; Jonas's start day never lands on 22 November to 22 January; a Sunday step moves to Monday unless Monday is after today (**AC-2**).
- Seed twice on the test database: counts the same, no error from any flow (**AC-1**, **AC-3**).
- After the seed: last year's plan closed with one gap reason; Kristian `deputy_lead` with the MC area; Silje has no A authorisation (**AC-5**, **AC-6**).
- The demo data: every reporter and owner is a member of the case's school, no TEA corrector is office, no text holds a cast name for a student (**AC-8**, **AC-9**, **AC-13**).

## Build plan

1. `demo-calendar.ts` with `demoCalendar`, `resolveDay` and `at`, and its unit tests, satisfies **AC-2**, **AC-13**.
2. The cast: Kristian, Jonas, Mats, A2, the cards, the authorisations (with `validTo: 'periodEnd'`) and Kristian's deputy area in `demo-data.ts` and `fillIn`; Silje's A removed, Maria's BE waiting, satisfies **AC-4**, **AC-5**.
3. Plans as steps: last year's plan closed and this year's plan with the moves after the lock, through `plans.ts`, satisfies **AC-6**, **AC-7**.
4. Cases as steps: the step runner for avvik, then TEA, tiltak, meetings and hospitering, with the story tables as data; the old keys removed, satisfies **AC-3**, **AC-8**, **AC-9**, **AC-10**, **AC-12**.
5. The data invariants test, the integration test additions, and a look at Silje's I dag on a fresh seed at phone width, satisfies **AC-11**, **AC-13**.

## Consequences

**Positive**:
- A demo, a persona or a faglig leder sees the work as it really is: people, history, the plan's year, the printout's appendix, the autumn's etterutdanning worry.
- Every built flow runs in the seed, so a flow that breaks shows up as a seed failure on the next run.

**Negative / tradeoffs**:
- The seed gets longer and slower (a few hundred transactions instead of about fifty).
- A database seeded before keeps the old cases beside the new ones; a clean demo needs a fresh database. Staging keeps both until Kasper resets it.
- Seasonal dates mean the MC story sits in last year's plan until 16 August.
- About ten avvik in ten weeks and seven TEA errors in three weeks is more than a school of eight teachers would have (the faglig leder agent's estimate is one to three avvik a month; Kasper's partner, 2026-10-25: a late TSK registration almost every week, but avvik are rarely written down). Nord is a showcase, dense on purpose so every inbox group and case state has something, not a statistically typical year; the usertest personas are told so (`session.md`). A second school with a typical year is [issue 233](https://github.com/shift-primal/gront-lys-app/issues/233).

**Neutral**:
- The usertest task bank (`tasks.md`) names seed facts; it is updated in the usertest milestone that follows this one, not here.

## Follow-up

- The usertest milestone (personas that work like real faglige ledere) updates `tasks.md` and `practice.md` to this story.
- Staging reset to the new demo, at release time, Kasper's call.
- A member without login (Per, Mats) cannot be named as a party or suggested affected on an avvik, though such a teacher is often the one it is about; the story uses labels. An app gap: [issue 225](https://github.com/shift-primal/gront-lys-app/issues/225).
- Open with Statens vegvesen (the faglig leder agent could not settle it): does a separate first aid session for eight students count as "tilsvarende kurs" under tof § 7-4 (2)? The demo avoids the question: the students retake the part on the next regular trafikalt grunnkurs. Nothing in the app depends on it.
- Nord's routines (the teacher who held the lesson or Silje fixes TSK, Silje closes every avvik, a complaint goes to a meeting with the teacher) are one plausible school's, from Kasper's partner; schools differ, and the app must not assume them. The usertest personas are told the same (`practice.md`).

## Rationale

See [rationale.md](rationale.md).
