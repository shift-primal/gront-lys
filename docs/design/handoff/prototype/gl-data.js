// Prototype data for Grønt Lys. Made-up school, pseudonymous students.
window.GL = (function () {
  const P = {
    check: [['path', { d: 'M20 6 9 17l-5-5' }]],
    alert: [['circle', { cx: 12, cy: 12, r: 10 }], ['line', { x1: 12, x2: 12, y1: 8, y2: 12 }], ['line', { x1: 12, x2: 12.01, y1: 16, y2: 16 }]],
    tri: [['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }], ['path', { d: 'M12 9v4' }], ['path', { d: 'M12 17h.01' }]],
    info: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 16v-4' }], ['path', { d: 'M12 8h.01' }]],
    circle: [['circle', { cx: 12, cy: 12, r: 9 }]],
    home: [['path', { d: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' }], ['path', { d: 'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }]],
    inbox: [['polyline', { points: '22 12 16 12 14 15 10 15 8 12 2 12' }], ['path', { d: 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' }]],
    cal: [['path', { d: 'M8 2v4' }], ['path', { d: 'M16 2v4' }], ['rect', { width: 18, height: 18, x: 3, y: 4, rx: 2 }], ['path', { d: 'M3 10h18' }]],
    users: [['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }], ['circle', { cx: 9, cy: 7, r: 4 }], ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }], ['path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }]],
    flag: [['path', { d: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z' }], ['line', { x1: 4, x2: 4, y1: 22, y2: 15 }]],
    list: [['path', { d: 'm3 17 2 2 4-4' }], ['path', { d: 'm3 7 2 2 4-4' }], ['path', { d: 'M13 6h8' }], ['path', { d: 'M13 12h8' }], ['path', { d: 'M13 18h8' }]],
    file: [['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }], ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }], ['path', { d: 'M16 13H8' }], ['path', { d: 'M16 17H8' }], ['path', { d: 'M10 9H8' }]],
    archive: [['rect', { width: 20, height: 5, x: 2, y: 3, rx: 1 }], ['path', { d: 'M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8' }], ['path', { d: 'M10 12h4' }]],
    grid: [['rect', { width: 7, height: 7, x: 3, y: 3, rx: 1 }], ['rect', { width: 7, height: 7, x: 14, y: 3, rx: 1 }], ['rect', { width: 7, height: 7, x: 14, y: 14, rx: 1 }], ['rect', { width: 7, height: 7, x: 3, y: 14, rx: 1 }]],
    search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.3-4.3' }]],
    bell: [['path', { d: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9' }], ['path', { d: 'M10.3 21a1.94 1.94 0 0 0 3.4 0' }]],
    menu: [['path', { d: 'M4 6h16' }], ['path', { d: 'M4 12h16' }], ['path', { d: 'M4 18h16' }]],
    x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
    chevR: [['path', { d: 'm9 18 6-6-6-6' }]],
    chevL: [['path', { d: 'm15 18-6-6 6-6' }]],
    sun: [['circle', { cx: 12, cy: 12, r: 4 }], ['path', { d: 'M12 2v2' }], ['path', { d: 'M12 20v2' }], ['path', { d: 'm4.93 4.93 1.41 1.41' }], ['path', { d: 'm17.66 17.66 1.41 1.41' }], ['path', { d: 'M2 12h2' }], ['path', { d: 'M20 12h2' }], ['path', { d: 'm6.34 17.66-1.41 1.41' }], ['path', { d: 'm19.07 4.93-1.41 1.41' }]],
    moon: [['path', { d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' }]],
    monitor: [['rect', { width: 20, height: 14, x: 2, y: 3, rx: 2 }], ['path', { d: 'M8 21h8' }], ['path', { d: 'M12 17v4' }]],
    plus: [['path', { d: 'M5 12h14' }], ['path', { d: 'M12 5v14' }]],
    clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['polyline', { points: '12 6 12 12 16 14' }]],
    download: [['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }], ['polyline', { points: '7 10 12 15 17 10' }], ['path', { d: 'M12 15V3' }]],
    eye: [['path', { d: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
    panel: [['rect', { width: 18, height: 18, x: 3, y: 3, rx: 2 }], ['path', { d: 'M9 3v18' }]],
    shield: [['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }], ['path', { d: 'm9 12 2 2 4-4' }]],
    arrowR: [['path', { d: 'M5 12h14' }], ['path', { d: 'm12 5 7 7-7 7' }]],
    user: [['path', { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' }], ['circle', { cx: 12, cy: 7, r: 4 }]],
    msg: [['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }]],
    more: [['circle', { cx: 12, cy: 12, r: 1 }], ['circle', { cx: 19, cy: 12, r: 1 }], ['circle', { cx: 5, cy: 12, r: 1 }]],
    lock: [['rect', { width: 18, height: 11, x: 3, y: 11, rx: 2 }], ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }]],
  };

  const USERS = {
    leder: { name: 'Ingrid Solheim', role: 'Faglig leder', ini: 'IS' },
    med: { name: 'Tor Eriksen', role: 'Faglig medansvarlig', ini: 'TE' },
    laerer: { name: 'Maria Haugen', role: 'Trafikklærer', ini: 'MH' },
    kontor: { name: 'Lene Dahl', role: 'Kontor', ini: 'LD' },
  };

  const NAV = {
    leder: ['board', 'inbox', 'plan', 'teachers', 'dev', 'routines', 'reports', 'styleguide'],
    med: ['board', 'inbox', 'plan', 'teachers', 'dev', 'routines'],
    laerer: ['inbox', 'report', 'me'],
    kontor: ['inbox', 'report', 'routines'],
  };

  const TNAME = { ingrid: 'Ingrid Solheim', tor: 'Tor Eriksen', maria: 'Maria Haugen', jonas: 'Jonas Berg', sara: 'Sara Lie', ahmed: 'Ahmed Rahimi', kari: 'Kari Nilsen', erik: 'Erik Moe' };

  const INBOX = [
    { id: 'c41', rank: 1, ref: '2026-041', kind: 'TEA-avvik', zone: 'dev', area: 'Klasse B', title: 'Feil kjøretime registrert i TEA', reason: 'Må meldes til Statens vegvesen innen fire dager. Fristen er i morgen.', tone: 'warning', status: '1 dag igjen', action: 'Behandle', page: true, owner: 'Ingrid Solheim', due: '3. oktober', for: ['leder'] },
    { id: 't-jonas', rank: 2, kind: 'Lærer', zone: 'teachers', area: 'Jonas Berg', title: 'Oppfriskningskurs for Jonas Berg', reason: 'Fristen var 15. september. Jonas kan ikke undervise før kurset er registrert.', tone: 'danger', status: 'Forfalt for 17 dager', action: 'Registrer kurs', teacher: 'jonas', owner: 'Ingrid Solheim', due: '15. september', for: ['leder'] },
    { id: 'p-sara', rank: 3, kind: 'Veiledning', zone: 'plan', area: 'Sara Lie', title: 'Veiledning av Sara Lie, 3. kvartal', reason: 'Planlagt 30. september. Ikke registrert som gjennomført.', tone: 'danger', status: 'Forfalt for 2 dager', action: 'Registrer gjennomført', teacher: 'sara', owner: 'Ingrid Solheim', due: '30. september', for: ['leder'] },
    { id: 'c47', rank: 4, ref: '2026-047', kind: 'Avvik', zone: 'dev', area: 'Øvingsbil EV 40312', title: 'Skade på øvingsbil ved rygging', reason: 'Meldt av Kari Nilsen i dag kl. 08.12. Venter på din vurdering.', tone: 'info', status: 'Nytt', action: 'Vurder', owner: 'Ingrid Solheim', due: 'Ingen frist', for: ['leder', 'med'], facts: [['Kjøretøy', 'EV 40312'], ['Personskade', 'Nei']], tl: [{ when: 'I dag kl. 08.12', who: 'Kari Nilsen', text: 'Meldte avvik: Skade bak til venstre etter rygging på øvingsplassen. Ingen ble skadet.' }] },
    { id: 'r-backup', rank: 5, kind: 'Rutine', zone: 'routines', area: 'Lene Dahl', title: 'Kontroll av sikkerhetskopi, oktober', reason: 'Bekreft at siste sikkerhetskopi kan åpnes og leses.', tone: 'warning', status: 'Frist 7. okt', action: 'Bekreft', routine: 'backup', owner: 'Lene Dahl', due: '7. oktober', for: ['leder', 'kontor'] },
    { id: 'h-12', rank: 6, ref: '2026-044', kind: 'Hospitering', zone: 'plan', area: 'Maria Haugen og Kari Nilsen', title: 'Hospitering: Maria Haugen hos Kari Nilsen', reason: 'Observasjon og refleksjon er skrevet. Din kommentar mangler.', tone: 'warning', status: 'Frist 9. okt', action: 'Skriv kommentar', caseAction: 'Skriv kommentar', page: true, teacher: 'kari', owner: 'Ingrid Solheim', due: '9. oktober', for: ['leder'], tl: [{ when: '22. sep', who: 'Maria Haugen', text: 'Skrev observasjon.' }, { when: '28. sep', who: 'Kari Nilsen', text: 'Skrev refleksjon.' }] },
    { id: 'a-ahmed', rank: 7, kind: 'Godkjenning', zone: 'teachers', area: 'Ahmed Rahimi', title: 'Bekreft klasse BE for Ahmed Rahimi', reason: 'Ahmed har lastet opp nytt kursbevis. Sjekk det og bekreft.', tone: 'info', status: 'Venter på deg', action: 'Bekreft', auth: true, teacher: 'ahmed', owner: 'Ingrid Solheim', due: 'Ingen frist', for: ['leder'] },
    { id: 'k-d', rank: 8, kind: 'Klasse', zone: 'classes', area: 'Klasse D', title: 'Bekreft at klasse D vises i TEA', reason: 'Klassen ble lagt til 21. september. Sjekk TEA og skriv inn datoen.', tone: 'warning', status: 'Frist 21. okt', action: 'Registrer dato', owner: 'Tor Eriksen', due: '21. oktober', for: ['leder', 'med'] },
    { id: 'm-dev', rank: 9, ref: '2026-036', kind: 'Tiltak', zone: 'meet', area: 'Avvik 2026-036', title: 'Ny rutine for å avlyse timer ved glatt føre', reason: 'Tiltak etter avviket «Glatt føre, time ble ikke avlyst».', tone: 'warning', status: 'Frist 15. okt', action: 'Merk som ferdig', owner: 'Tor Eriksen', due: '15. oktober', for: ['leder', 'med'] },
    { id: 't-erik', rank: 10, kind: 'Lærer', zone: 'teachers', area: 'Erik Moe', title: 'Helseattest for Erik Moe utløper', reason: 'Gjelder klasse C og CE. Attesten utløper 30. oktober.', tone: 'warning', status: 'Om 28 dager', action: 'Registrer ny attest', teacher: 'erik', owner: 'Tor Eriksen', due: '30. oktober', for: ['leder', 'med'] },
    { id: 'r-plan', rank: 11, kind: 'Rutine', zone: 'routines', area: 'Hele skolen', title: 'Attester undervisningsplanen for høsten', reason: 'Gjøres hvert halvår. Bekreft at planen er gjennomgått.', tone: 'warning', status: 'Frist 31. okt', action: 'Attester', routine: 'uplan', owner: 'Ingrid Solheim', due: '31. oktober', for: ['leder'] },
    { id: 'm-14', rank: 12, ref: '2026-045', kind: 'Møte', zone: 'meet', area: 'Alle lærere', title: 'Lærermøte 14. oktober', reason: 'Agendaen har to punkter. Legg til flere før møtet.', tone: 'neutral', status: 'Planlagt', action: 'Åpne', caseAction: 'Legg til punkt', page: true, owner: 'Ingrid Solheim', due: '14. oktober', for: ['leder', 'med'], facts: [['Agenda', 'Ny rutine ved glatt føre. Hospitering i høst.']] },
    { id: 'm-plan', rank: 13, kind: 'Veiledning', zone: 'plan', area: 'Erik Moe', title: 'Veiledning av Erik Moe, 4. kvartal', reason: 'Planlagt 12. november. Avtal tid med Erik.', tone: 'neutral', status: 'Planlagt', action: 'Åpne', caseAction: 'Registrer gjennomført', page: true, teacher: 'erik', owner: 'Tor Eriksen', due: '12. november', for: ['med'] },
    { id: 'l-ref', rank: 1, kind: 'Møte', zone: 'meet', title: 'Les referatet fra lærermøtet 16. september', reason: 'Bekreft at du har lest det.', tone: 'info', status: 'Venter på deg', action: 'Bekreft lest', owner: 'Maria Haugen', due: 'Ingen frist', for: ['laerer'] },
    { id: 'l-aid', rank: 2, kind: 'Kurs', zone: 'teachers', title: 'Last opp nytt førstehjelpskurs', reason: 'Kurset ditt går ut 1. november. Last opp beviset når du har tatt nytt kurs.', tone: 'warning', status: 'Frist 1. nov', action: 'Last opp bevis', teacher: 'maria', owner: 'Maria Haugen', due: '1. november', for: ['laerer'] },
    { id: 'l-hosp', rank: 3, ref: '2026-044', kind: 'Hospitering', zone: 'plan', title: 'Hospitering hos Kari Nilsen', reason: 'Observasjonen din er levert. Venter på kommentar fra faglig leder.', tone: 'neutral', status: 'Levert', action: 'Åpne', page: true, owner: 'Maria Haugen', due: '9. oktober', for: ['laerer'] },
    { id: 'k-arch', rank: 2, kind: 'Rutine', zone: 'routines', title: 'Arkiver signerte kontrakter for september', reason: 'Skann og last opp kontraktene som ble signert i september.', tone: 'warning', status: 'Frist 10. okt', action: 'Bekreft', routine: 'contracts', owner: 'Lene Dahl', due: '10. oktober', for: ['kontor'] },
  ];

  const UPCOMING = [
    { title: 'Oppfriskningskurs for Tor Eriksen', when: '1. desember', icon: 'users' },
    { title: 'Årsoppsummering for 2026', when: '15. desember', icon: 'list' },
    { title: 'Lås årsplanen for 2027', when: '31. januar', icon: 'cal' },
  ];

  const TEACHERS = [
    { id: 'ingrid', name: 'Ingrid Solheim', ini: 'IS', title: 'Faglig leder', classes: ['B', 'BE', 'B96', 'A', 'A2'], email: 'ingrid.solheim@fjordlys.no', phone: '412 34 567', since: '1. august 2014', refLast: '14. mars 2023', refNext: '14. mars 2028', healthUntil: 'Ikke krav for klassene', aidUntil: '3. juni 2027', teach: { tgk: true, tim: true, aid: true }, cells: { auth: ['ok', 'I orden'], ref: ['ok', 'I orden'], health: ['neutral', 'Ikke krav'], aid: ['ok', 'I orden'], plan: ['neutral', 'Ikke krav'] }, next: '', nextOk: 'Førstehjelp 3. juni 2027' },
    { id: 'tor', name: 'Tor Eriksen', ini: 'TE', title: 'Faglig medansvarlig, tunge klasser', classes: ['C', 'CE', 'D'], email: 'tor.eriksen@fjordlys.no', phone: '934 56 120', since: '15. januar 2017', refLast: '1. desember 2021', refNext: '1. desember 2026', healthUntil: '12. mai 2028', aidUntil: '20. april 2027', teach: { tgk: false, tim: true, aid: false }, cells: { auth: ['ok', 'I orden'], ref: ['warning', 'Frist 1. des'], health: ['ok', 'I orden'], aid: ['ok', 'I orden'], plan: ['ok', '2 av 3'] }, next: 'Oppfriskning 1. des', nextOk: 'Oppfriskning 1. des' },
    { id: 'maria', name: 'Maria Haugen', ini: 'MH', title: 'Trafikklærer', classes: ['B', 'A', 'A2'], email: 'maria.haugen@fjordlys.no', phone: '986 12 334', since: '3. mars 2019', refLast: '10. oktober 2024', refNext: '10. oktober 2029', healthUntil: 'Ikke krav for klassene', aidUntil: '1. november 2026', teach: { tgk: true, tim: false, aid: true }, cells: { auth: ['ok', 'I orden'], ref: ['ok', 'I orden'], health: ['neutral', 'Ikke krav'], aid: ['warning', 'Utløper 1. nov', 'l-aid'], plan: ['ok', '3 av 3'] }, next: 'Førstehjelp 1. nov', nextOk: 'Oppfriskning okt. 2029' },
    { id: 'jonas', name: 'Jonas Berg', ini: 'JB', title: 'Trafikklærer', classes: ['B', 'B96'], email: 'jonas.berg@fjordlys.no', phone: '477 80 219', since: '12. august 2020', refLast: '15. september 2021', refNext: '15. september 2026', healthUntil: 'Ikke krav for klassene', aidUntil: '8. februar 2027', teach: { tgk: true, tim: false, aid: false }, cells: { auth: ['ok', 'I orden'], ref: ['danger', 'Forfalt 15. sep', 't-jonas'], health: ['neutral', 'Ikke krav'], aid: ['ok', 'I orden'], plan: ['ok', '2 av 3'] }, next: 'Oppfriskning, forfalt 15. sep', nextOk: 'Veiledning 17. nov' },
    { id: 'sara', name: 'Sara Lie', ini: 'SL', title: 'Trafikklærer', classes: ['B'], email: 'sara.lie@fjordlys.no', phone: '915 44 702', since: '1. februar 2023', refLast: 'Ingen ennå', refNext: '1. februar 2028', healthUntil: 'Ikke krav for klassene', aidUntil: '14. mars 2027', teach: { tgk: true, tim: false, aid: false }, cells: { auth: ['ok', 'I orden'], ref: ['ok', 'I orden'], health: ['neutral', 'Ikke krav'], aid: ['ok', 'I orden'], plan: ['danger', 'Forfalt 30. sep', 'p-sara'] }, next: 'Veiledning, forfalt 30. sep', nextOk: 'Førstehjelp mars 2027' },
    { id: 'ahmed', name: 'Ahmed Rahimi', ini: 'AR', title: 'Trafikklærer', classes: ['B', 'BE'], email: 'ahmed.rahimi@fjordlys.no', phone: '462 09 881', since: '5. januar 2022', refLast: '5. januar 2022', refNext: '5. januar 2027', healthUntil: 'Ikke krav for klassene', aidUntil: '30. august 2027', teach: { tgk: true, tim: true, aid: false }, cells: { auth: ['info', 'BE venter', 'a-ahmed'], ref: ['ok', 'I orden'], health: ['neutral', 'Ikke krav'], aid: ['ok', 'I orden'], plan: ['ok', '2 av 3'] }, next: 'Bekreft klasse BE', nextOk: 'Oppfriskning 5. jan' },
    { id: 'kari', name: 'Kari Nilsen', ini: 'KN', title: 'Trafikklærer', classes: ['B', 'C'], email: 'kari.nilsen@fjordlys.no', phone: '928 37 615', since: '20. april 2016', refLast: '20. april 2024', refNext: '20. april 2029', healthUntil: '2. september 2029', aidUntil: '11. november 2027', teach: { tgk: false, tim: true, aid: true }, cells: { auth: ['ok', 'I orden'], ref: ['ok', 'I orden'], health: ['ok', 'I orden'], aid: ['ok', 'I orden'], plan: ['warning', 'Hospitering 9. okt', 'h-12'] }, next: 'Hospitering 9. okt', nextOk: 'Kontroll 24. nov' },
    { id: 'erik', name: 'Erik Moe', ini: 'EM', title: 'Trafikklærer', classes: ['C', 'CE'], email: 'erik.moe@fjordlys.no', phone: '401 72 556', since: '8. oktober 2018', refLast: '8. oktober 2023', refNext: '8. oktober 2028', healthUntil: '30. oktober 2026', aidUntil: '2. mai 2027', teach: { tgk: false, tim: false, aid: false }, cells: { auth: ['ok', 'I orden'], ref: ['ok', 'I orden'], health: ['warning', 'Utløper 30. okt', 't-erik'], aid: ['ok', 'I orden'], plan: ['ok', '2 av 3'] }, next: 'Helseattest 30. okt', nextOk: 'Veiledning 12. nov' },
  ];

  const COLS = [['auth', 'Klassegodkjenning'], ['ref', 'Oppfriskning'], ['health', 'Helseattest'], ['aid', 'Førstehjelp'], ['plan', 'Veiledning 2026']];

  const CLASSES = [
    { c: 'B', n: '6 lærere', dep: 'Ingrid Solheim' },
    { c: 'BE', n: '2 lærere', dep: 'Ingrid Solheim', tone: 'info', tw: 'Én godkjenning venter', cid: 'a-ahmed' },
    { c: 'B96', n: '2 lærere', dep: 'Ingrid Solheim' },
    { c: 'A', n: '2 lærere', dep: 'Ingrid Solheim' },
    { c: 'A2', n: '2 lærere', dep: 'Ingrid Solheim' },
    { c: 'C', n: '3 lærere', dep: 'Tor Eriksen' },
    { c: 'CE', n: '2 lærere', dep: 'Tor Eriksen' },
    { c: 'D', n: '1 lærer', dep: 'Tor Eriksen', tone: 'warning', tw: 'Ikke bekreftet i TEA', cid: 'k-d' },
  ];

  // [teacher, type, quarter, date, tone, inbox case]
  const PLAN = [
    ['tor', 'Veiledning', 1, '12. mar', 'ok'], ['tor', 'Kontroll', 2, '18. jun', 'ok'], ['tor', 'Veiledning', 4, '20. okt', 'neutral'],
    ['maria', 'Veiledning', 1, '6. feb', 'ok'], ['maria', 'Kontroll', 2, '14. mai', 'ok'], ['maria', 'Hospitering', 3, '22. sep', 'ok'],
    ['jonas', 'Veiledning', 2, '9. apr', 'ok'], ['jonas', 'Kontroll', 3, '26. aug', 'ok'], ['jonas', 'Veiledning', 4, '17. nov', 'neutral'],
    ['sara', 'Veiledning', 1, '28. jan', 'ok'], ['sara', 'Kontroll', 2, '11. jun', 'ok'], ['sara', 'Veiledning', 3, '30. sep', 'danger', 'p-sara'],
    ['ahmed', 'Veiledning', 1, '19. mar', 'ok'], ['ahmed', 'Kontroll', 3, '15. sep', 'ok'], ['ahmed', 'Kontroll', 4, '8. des', 'neutral'],
    ['kari', 'Veiledning', 1, '25. feb', 'ok'], ['kari', 'Hospitering', 4, '9. okt', 'warning', 'h-12'], ['kari', 'Kontroll', 4, '24. nov', 'neutral'],
    ['erik', 'Veiledning', 2, '20. mai', 'ok'], ['erik', 'Kontroll', 3, '13. aug', 'ok'], ['erik', 'Veiledning', 4, '12. nov', 'neutral', 'm-plan'],
  ];

  const DEVS = [
    { id: 'c41', ref: '2026-041', type: 'TEA', title: 'Feil kjøretime registrert i TEA', who: 'Elev E-4821', stage: 'Vurderes', key: 'assess', tone: 'warning', status: '1 dag igjen', owner: 'Ingrid Solheim', date: '29. sep' },
    { id: 'c47', ref: '2026-047', type: 'Generelt', title: 'Skade på øvingsbil ved rygging', who: 'Øvingsbil EV 40312', stage: 'Nytt', key: 'new', tone: 'info', status: 'Nytt', owner: 'Ingrid Solheim', date: '2. okt' },
    { id: 'm-dev', ref: '2026-036', type: 'Generelt', title: 'Glatt føre, time ble ikke avlyst', who: 'Klasse B', stage: 'Tiltak', key: 'action', tone: 'warning', status: 'Tiltak innen 15. okt', owner: 'Tor Eriksen', date: '8. sep' },
    { id: 'd39', ref: '2026-039', type: 'TEA', title: 'Trinnvurdering ført på feil elev', who: 'Elev E-3307', stage: 'Lukket', key: 'closed', tone: 'ok', status: 'Meldt i tide', owner: 'Ingrid Solheim', date: '14. sep' },
    { id: 'd31', ref: '2026-031', type: 'Generelt', title: 'Kontrakt mangler signatur', who: 'Elev E-3112', stage: 'Lukket', key: 'closed', tone: 'ok', status: 'Lukket', owner: 'Lene Dahl', date: '21. aug' },
    { id: 'd28', ref: '2026-028', type: 'TEA', title: 'Feil klasse registrert på kjøretime', who: 'Elev E-2954', stage: 'Lukket', key: 'closed', tone: 'ok', status: 'Meldt i tide', owner: 'Ingrid Solheim', date: '2. aug' },
  ];

  const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const ROUT = [
    { id: 'backup', name: 'Kontroll av sikkerhetskopi', freq: 'Hver måned', owner: 'Lene Dahl', last: 'Bekreftet 4. sep av Lene Dahl', next: '7. okt', tone: 'warning', status: 'Frist om 5 dager', inbox: 'r-backup', months: ALL_MONTHS, steps: ['Åpne siste sikkerhetskopi', 'Sjekk at elevmappene kan leses', 'Skriv ned datoen på kopien'] },
    { id: 'contracts', name: 'Arkivering av elevkontrakter', freq: 'Hver måned', owner: 'Lene Dahl', last: 'Bekreftet 3. sep av Lene Dahl', next: '10. okt', tone: 'warning', status: 'Frist om 8 dager', inbox: 'k-arch', months: ALL_MONTHS, steps: ['Skann signerte kontrakter', 'Last dem opp i elevmappen', 'Makuler papirkopiene'] },
    { id: 'uplan', name: 'Attestasjon av undervisningsplan', freq: 'Hvert halvår', owner: 'Ingrid Solheim', last: 'Bekreftet 28. apr av Ingrid Solheim', next: '31. okt', tone: 'warning', status: 'Frist om 29 dager', inbox: 'r-plan', months: [4, 10], steps: ['Les planen for hver klasse', 'Sjekk at den følger læreplanen', 'Bekreft for skolen'] },
    { id: 'vehicle', name: 'Kontroll av øvingskjøretøy', freq: 'Hvert kvartal', owner: 'Tor Eriksen', last: 'Bekreftet 30. sep av Tor Eriksen', next: '31. des', tone: 'ok', status: 'I orden', months: [3, 6, 9, 12], steps: ['Sjekk EU-kontroll for hvert kjøretøy', 'Sjekk forsikringen', 'Sjekk dobbeltpedalen'] },
    { id: 'gdpr', name: 'Sletting av gamle elevdata', freq: 'Hvert halvår', owner: 'Lene Dahl', last: 'Bekreftet 2. jun av Lene Dahl', next: '1. des', tone: 'ok', status: 'I orden', months: [6, 12], steps: ['Finn elevdata som ikke lenger skal lagres', 'Slett dataene', 'Skriv ned hvor mange som ble slettet'] },
    { id: 'manual', name: 'Gjennomgang av kvalitetshåndboken', freq: 'Hvert år', owner: 'Ingrid Solheim', last: 'Bekreftet 10. nov 2025 av Ingrid Solheim', next: '15. nov', tone: 'ok', status: 'I orden', months: [11], steps: ['Les gjennom håndboken', 'Oppdater det som er endret', 'Del den med lærerne'] },
    { id: 'summary', name: 'Årsoppsummering', freq: 'Hvert år', owner: 'Ingrid Solheim', last: 'Bekreftet 14. des 2025 av Ingrid Solheim', next: '15. des', tone: 'ok', status: 'I orden', months: [12], steps: ['Se gjennom årsplanen', 'Se gjennom avvik og tiltak', 'Lag rapporten'] },
  ];

  const DOCS = [
    { id: 'd1', name: 'Avviksrapport, sak 2026-039 (TEA)', type: 'Avvik', date: '18. sep 2026', y: 2026, size: '164 kB', by: 'Ingrid Solheim' },
    { id: 'd2', name: 'Referat fra lærermøte 16. september', type: 'Møte', date: '17. sep 2026', y: 2026, size: '98 kB', by: 'Ingrid Solheim' },
    { id: 'd3', name: 'Kontroll av sikkerhetskopi, september', type: 'Rutine', date: '4. sep 2026', y: 2026, size: '41 kB', by: 'Lene Dahl' },
    { id: 'd4', name: 'Endringsmelding til Statens vegvesen, august', type: 'Melding', date: '29. aug 2026', y: 2026, size: '72 kB', by: 'Ingrid Solheim' },
    { id: 'd5', name: 'Attestasjon av undervisningsplan, vår', type: 'Rutine', date: '28. apr 2026', y: 2026, size: '55 kB', by: 'Ingrid Solheim' },
    { id: 'd6', name: 'Årsplan 2026 for veiledning og kontroll', type: 'Årsplan', date: '31. jan 2026', y: 2026, size: '212 kB', by: 'Ingrid Solheim' },
    { id: 'd7', name: 'Årsoppsummering 2025', type: 'Årsoppsummering', date: '14. des 2025', y: 2025, size: '340 kB', by: 'Ingrid Solheim' },
    { id: 'd8', name: 'Årsplan 2025, lukket', type: 'Årsplan', date: '15. des 2025', y: 2025, size: '198 kB', by: 'Ingrid Solheim' },
    { id: 'd9', name: 'Avviksrapport, sak 2025-022', type: 'Avvik', date: '3. okt 2025', y: 2025, size: '120 kB', by: 'Ingrid Solheim' },
  ];

  const DEV_MONTHS = ['N', 'D', 'J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O'];
  const DEV_GEN = [1, 0, 2, 1, 0, 1, 2, 0, 1, 1, 2, 1];
  const DEV_TEA = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1];

  return { P, USERS, NAV, TNAME, INBOX, UPCOMING, TEACHERS, COLS, CLASSES, PLAN, DEVS, ROUT, DOCS, DEV_MONTHS, DEV_GEN, DEV_TEA };
})();
