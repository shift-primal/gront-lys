# Features: Core ideas

The ideas the rest of Grønt Lys is built around. See [the product idea](../index.md#the-product-idea).

### F-085 One inbox for everything · first release
**Job:** answer "what needs me today?" in one place.
**What Grønt Lys does:** the start page after sign in. One ranked list of items from every source: compliance gaps (F-088), deadlines (follow ups, plan lines, routines, recertifications, the four day TSK rule), new reports (office, deviations, feedback), and cases waiting on me. Each item states why it's here ("overdue 12 days", "waiting for your conclusion", "new from office") and has one main action. You can snooze an item, hand it to a deputy lead, or open it. Upcoming items sit in a lower section.
**Rules:** repeated alerts update one item instead of stacking. It does the jobs of a dashboard queue, a work list, a new items panel, an agenda and a notification list (F-010, F-011, F-012, F-015, F-016).

### F-086 Search and command palette · first release
**Job:** jump to any person, vehicle or case, or start any action, from the keyboard.
**What Grønt Lys does:** a search field in the header, and Ctrl+K anywhere. Type a name, a registration number, a case reference or an action ("new meeting"). Results are grouped by type.
**Rules:** results respect access rights; a hidden case never shows, not even as a count.

### F-087 One case model · first release
**Job:** make every kind of case behave the same way.
**What Grønt Lys does:** follow ups, general deviations, TEA deviations, office reports, meetings, hospitering and vehicle actions share one spine: reference, type, title, owner, severity (one scale for all), stage (a shared set, with type specific steps), due date, class, people involved, links, and one append only timeline. Type specific sections sit on top (hospitering voices, TEA verification, meeting minutes).
**Rules:** seven kinds of case would drift apart in status words and severity scales if each had its own. One spine keeps them aligned, so counts, reports and search stay correct across all of them. See [spec 0003](../../specs/0003-case-model/index.md).

### F-088 Compliance readiness board · first release
**Job:** know in one glance whether the school is lawfully set up, and what to fix.
**What Grønt Lys does:** one computation over classes offered, faglig leder and deputy lead cover, confirmed authorisations, TEA confirmation, recertification dates, health certificates, first aid, routines, and changes not yet reported to the authority. A grid of classes and people, each cell green, yellow or red, where every red cell links to the exact field that fixes it. A summary sits on top of the inbox, and each gap is an inbox item.
**Rules:** it covers the school check (F-007) and class coverage (F-071), so there is one answer, never two that disagree. It warns; it never blocks.

### F-089 Guided school setup · next
**Job:** take a new school from empty to inspection ready.
**What Grønt Lys does:** on first sign in for a new school, then a progress card until it's done: school information → classes offered → add teachers → confirm authorisations → assign deputy leads → fixed routines → first annual plan → first report. Each step shows what's left.

### F-090 Phone capture for teachers and office · next
**Job:** let the people in the car and at the desk report and write their part quickly.
**What Grønt Lys does:** a small set of phone pages: report a deviation, report a TEA error, write my observation or reflection, confirm I read the minutes. Short forms with smart defaults (me, today, my classes, my vehicle), the student number and health data guards built in, and a receipt.
**Rules:** works at 390px wide and fully by keyboard, like every page.

### F-091 Time limited read access for inspectors · later
**Job:** let an inspector look at selected evidence without a pile of PDFs.
**What Grønt Lys does:** open. As an option next to the inspection package (F-065), the leader would pick a package, an inspector's email and an end date. The inspector would get read only access to exactly those reports and cases, and every view would be logged.
**Rules:** by default evidence leaves only as a PDF the school sends itself. Giving outside access is a real design choice; see the [open design questions](../index.md#open-design-questions).
