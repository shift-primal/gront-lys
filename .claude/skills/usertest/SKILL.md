---
name: usertest
allowed-tools: Bash, Read, Grep, Glob, Write, Agent
description: "Run /usertest to have faglig leder personas use the running app for a real task and report whether it makes sense and fits how they work: flow, wording, trust, missing steps, legal doubts. Local dev only, on the demo seed. Optional arguments: a persona (silje, erik, anders, kristian, line) and a task id from tasks.md, or a suggested run (quick, silje's week, tilsynet kommer, round trip). Not a test suite and not a code review."
---

## Output style (plain words, no dashes, no hyphens)

<!-- OUTPUT-STYLE:START -->
Write everything this skill produces, files and messages alike, in plain simple language. Talk to the reader as `you`, warm and direct like a colleague, and present every step as a recommendation they may run or skip, never an order. Keep technical terms that carry real meaning; explain each in plain words. Never use a dash or a hyphen as punctuation: no em dash, no en dash, and no hyphenated compounds. Write `read only`, not `read-only`. Say it in simple words, or reword the sentence. Code, file paths, command flags, and values other skills match on keep their hyphens. Use short sentences, commas, or parentheses. Clear beats clever.
<!-- OUTPUT-STYLE:END -->

## What this skill does

A moderated usability test with AI personas. Each persona is a person in the job (a seasoned faglig leder, a new one, a teacher, the office) who gets one real situation from their week, writes down how they handle it today, then tries it in the running app, looking at every screen and thinking aloud. Like the real job, it happens in short gaps: a task can carry a time budget and an interruption, and each persona has points where they give up and go back to paper. In the "tilsynet kommer" run, an inspector from Statens vegvesen judges what the faglig leder can show. You, the runner, set up the app, hand out the tasks, check what the personas report, and give Kasper one ranked report.

It answers "does this make sense to the person who has to use it, and does it follow how they actually work?". It is not `/test` (no test files) and not `/check` (no diff, no code review). Bugs found on the way are reported, never fixed here; a real one goes to `/debug` later.

The personas share one body of job knowledge, `practice.md`: why a faglig leder would want a tool at all, their year, and the real avvik, TEA errors and hospitering notes they write, each tied to the law where one applies. When a task needs content, a persona types a real case from it, so the test shows whether the app's fields fit real cases.

What it cannot do: a persona is a model playing a role. Its sense of how the work is done today comes from its persona file and the (praksis) lines in `practice.md`, which are guesses until someone in the job checks them (the (bekreftet) lines are checked). Treat every finding that rests on "how faglige ledere work" as a hypothesis until a real faglig leder confirms it, and list those assumptions in the report. Findings about wording, findability and flow inside the app stand on their own.

## Asks vs acts

- **Acts** when given a persona and a task, or a suggested run: straight to Step 1.
- **Asks** once, with no arguments: which run (the suggested runs in `tasks.md`, or a persona and task). Recommend the quick run.
- **Asks** before anything that wipes local data (`docker compose down -v`).
- **Never** files GitHub issues on its own. The report ends with proposed issues; Kasper picks.

## Artifact ownership

- Writes `docs/reviews/usertest-<date>.md` and the persona folders under `docs/reviews/usertest/` (screenshots, each persona's report). `docs/reviews` is not committed.
- Owns `practice.md`, `tasks.md`, `session.md` and `browse.mjs` in this folder, and the persona files `.claude/agents/faglig-leder-silje.md`, `faglig-leder-erik.md`, `trafikklaerer-anders.md`, `medansvarlig-kristian.md`, `kontor-line.md` and `tilsyn-svv.md`.
- Changes no app code, test or doc.

## The people

| Persona | File | Signs in as | School | Device |
|---|---|---|---|---|
| Silje, experienced faglig leder | `.claude/agents/faglig-leder-silje.md` | `silje@example.no` | Trafikkskole Nord (full demo data) | phone and tablet |
| Erik, new faglig leder | `.claude/agents/faglig-leder-erik.md` | `erik@example.no` | Trafikkskole Midt (thin data) | phone |
| Anders, trafikklærer | `.claude/agents/trafikklaerer-anders.md` | `anders@example.no` | Trafikkskole Nord | tablet and phone |
| Kristian, faglig medansvarlig for MC | `.claude/agents/medansvarlig-kristian.md` | `kristian@example.no` | Trafikkskole Nord | phone |
| Line, kontor | `.claude/agents/kontor-line.md` | `line@example.no` | Trafikkskole Nord | desk |
| Tone Vik, tilsyn from Statens vegvesen | `.claude/agents/tilsyn-svv.md` | never signs in | judges Nord's documentation | reads screenshots and printouts |

Phones and tablets carry about 95 percent of the real use (Kasper, 2026-10-24), so the leaders and the teacher run on `phone`, `tablet` or `tablet-landscape`. Silje takes the phone in the car and the tablet for her Thursday hour; Anders the tablet in the car for longer jobs and the phone for a quick report. Kristian works from the phone, in the evening. The office is the one desk user: Line runs on `desk`. Use `desk` for anyone else only to check that a finding also holds there (Kasper's split, 2026-10-24).

The office never registers or fixes anything in TSK: the faglig leder and the teachers do (Kasper's partner, 2026-10-24). A task that hands the office a TSK fix tests the wrong job.

The legal expert, `.claude/agents/faglig-leder.md`, is not a tester. You use it in Step 4 to check legal doubts.

## Step 1: set up the app

Local only: the demo seed and a dev server, no secrets. Staging is out of scope (its Cloudflare token and demo password must not reach an agent's context, and personas would leave data in a shared environment).

1. Postgres: `docker compose up -d`. In a cloud container start Docker first (`dockerd > /tmp/dockerd.log 2>&1 &`).
2. Migrations and demo data: `pnpm db:setup && pnpm db:seed`. The seed fills in only what is missing, so it is safe on a database you already use. Nord's story (spec 0039) is dated back from the day the seed first ran on that database, so on an old database it has aged, and a database seeded before spec 0039 also keeps the old demo cases beside the story. The tasks assume a fresh one. For a fresh demo, ask Kasper before `docker compose down -v` on his machine (it wipes everything local); in a cloud container the database is yours to wipe. Then `docker compose up -d` and run the two commands again.
3. The app: `pnpm dev` in the background (web on :3000 plus the worker), then wait until `curl -s localhost:3000/api/health` answers `{"status":"ok"}`. Reuse a dev server that is already up.
4. Try the helper once: `pnpm --loglevel silent usertest:browse start smoke silje@example.no phone`, look at the screenshot it names, then `... stop smoke`. If Chromium is missing, run `pnpm --filter web exec playwright install chromium` (or set `USERTEST_CHROMIUM` to a Chromium binary).

## Step 2: pick the tasks

Read `tasks.md`. Take the run Kasper named, or the quick run. For each task, check in `docs/scope/index.md` that the features it touches are `done`; skip a task on a planned feature and say so. If Kasper describes a situation that is not in the bank, write it as a new task in the same shape (a Norwegian situation the persona meets, plus runner notes) and add it to `tasks.md`.

Personas in different schools can run at the same time. Personas in the same school run one after the other when one's task reads what the other wrote (the round trip). Give each run its own session name, like `silje-t1`.

## Step 3: run the personas

Start each persona as a subagent. Locally, use its agent type (`faglig-leder-silje`). In a cloud thread, project agents may not load as agent types; then start a `general-purpose` agent and open its prompt with "Read `.claude/agents/<file>`, `.claude/skills/usertest/session.md` and `.claude/skills/usertest/practice.md` first, and become that person for the whole session." Either way the prompt holds only:

- the session name, the email and the device from the table above,
- the task's id, title and **Situasjon** text, word for word, and its **Tid** and **Avbrudd** lines when it has them,
- nothing from **For the runner**, no hint about where to click, and no spec or scope text.

For a run over several tasks with one persona (Silje's week), keep one session name for the whole run and send the tasks one at a time to the same persona (SendMessage to the agent you started), each with its day ("Det er torsdag kveld, du sitter på kontoret med iPaden."), so what she did on Monday is still there on Thursday.

Run them in the background and wait. A persona returns its report as its final answer (the shape is in `session.md`) and leaves screenshots in `docs/reviews/usertest/<session>/`. Save each report as `docs/reviews/usertest/<session>/report.md`.

### The "tilsynet kommer" run

Silje and the inspector, one round at a time, the runner in between. The inspector never uses the app; she reads what Silje shows.

1. **Varsel.** Start the inspector (`tilsyn-svv`, or a `general-purpose` agent told to read `.claude/agents/tilsyn-svv.md` first) with job 1, the notice. Save it as `docs/reviews/usertest/<session>/varsel.md`.
2. **Gathering.** Run T18 with Silje (tablet), the notice word for word as her **Situasjon**. She saves printouts and screenshots in her session folder; a printout that opens as a PDF is saved there too (note its path in her report).
3. **Gjennomgang.** Give the inspector job 2 with the session folder: Silje's report, screenshots and printouts. She answers item by item and asks three or four follow up questions.
4. **Follow up.** Send the questions to Silje (the same agent, the same browser session), word for word, as what the inspector asks across the table. She shows each answer in the app.
5. **Konklusjon.** Give the inspector job 3 with Silje's answers. Her report (avvik and merknader, and the English section on where the tool helped or got in the way) goes into your report under its own heading, and her points about the tool become findings like any other.

The inspector judges against the rules in `docs/legal/`; still send each of her avvik to the legal expert in Step 4 before it reaches Kasper.

## Step 4: check what they report

Before anything reaches Kasper:

1. **Read each report against its screenshots.** Open the screenshots behind every severity 3 or 4 finding and confirm the screen shows what the persona says. Drop a finding the screenshots contradict, and say you dropped it.
2. **Legal doubts go to the legal expert.** Send each one to the `faglig-leder` agent (in a cloud thread, a `general-purpose` agent told to read `.claude/agents/faglig-leder.md` first and answer as it), with the persona's words and the screen. Keep a doubt only when the agent finds the rule in `docs/legal/`; otherwise list it as "not a legal rule" so a practice wish is not mistaken for a duty.
3. **Bugs:** reproduce each one once with the helper (your own session). Keep it as a bug only if it reproduces; note the steps.
4. **Compare with For the runner:** where a persona missed the intended path, that is a finding about the app (the path was not findable), not about the persona.

## Step 5: the report

Write `docs/reviews/usertest-<YYYY-MM-DD>.md`:

```markdown
# Usertest <date>: <run name>

Personas and tasks, with "task done" for each, and the commit tested (`git rev-parse --short HEAD`).

## What matters most
Three to five sentences: where the app fits the real work, where it does not, and the single change that would help most.

## Findings
One table, deduplicated across personas and ranked by severity, then by how many personas hit it:
| # | Kind | Severity | Who hit it | Where | What happens | Better | Proposed issue title |

## Legal doubts, checked
Each doubt, the legal expert's verdict and the § it rests on, or "not a legal rule".

## Verdicts
Each persona's verdict in one or two lines, quoted.

## Keep
What worked, so a later change does not break it.

## Assumptions to check with a real faglig leder
The practice assumptions behind findings (persona files and the (praksis) lines in practice.md), as questions Kasper can ask. When one is confirmed or corrected, update `practice.md`.

## Time, interruptions and give ups
Per persona: steps used against the time budget, each interruption and whether typed text survived, and every "her ville jeg gitt opp". A give up is the strongest signal a run gives; rank its finding at least 3.

## Tilsyn (only for the tilsynet kommer run)
The inspector's avvik and merknader, checked by the legal expert, and what she said about the tool.

## Persona reports
Links to each `docs/reviews/usertest/<session>/report.md`.
```

Stop every browser session you started (`usertest:browse stop <session>`), and stop the dev server if you started it.

## Step 6: hand it over

Tell Kasper in a few lines: the most important finding, how many findings at each severity, and the path to the report. Then ask which findings should become issues, and with which label (`launch` or `after launch`). File only the ones he picks, each with the screen, the persona's words and the screenshot path in the body (the screenshots stay local, so describe what they show).

## Gotchas

- The helper keeps one Chromium per session, running in the background, so state carries over between `do` calls just as one browser tab would. `stop` closes it; a forgotten session keeps running until the machine restarts.
- Headless Chromium will not make a window narrower than 500 px; the helper emulates 390 by 844 for `phone` on every call, so trust the screenshot.
- Sign in counts against the per IP limit (five a minute). Start personas a few seconds apart.
- Two personas in the same school see each other's changes. Keep parallel runs in different schools.
- The demo seed's case dates age from the day it first ran. Note the seed's age in the report when a finding is about deadlines, and prefer a fresh seed.
- The MC part of the story (bane days, Mats's summer, Kristian's checks) sits in this year from 16 August, else in last year's closed plan; a task about the MC season reads different in spring.
- `{"leave": true}` reloads the page. A form that keeps its text over a reload does so on purpose; one that loses it is a finding, not a helper bug.
