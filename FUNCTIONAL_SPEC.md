# Глина — Functional Specification

**Version:** v1.60.0 · `atelie-v136`
**Last revised:** November 2026
**Live:** https://tskovacheva.github.io/atelie-app/
**Repo:** github.com/tskovacheva/atelie-app

> A description of what the application does, module by module. It describes the
> built state; planned work lives in [`ROADMAP.md`](ROADMAP.md).

---

## 1. Purpose and scope

**Глина** ("Clay") is a record-keeping application for a working ceramic
studio. It tracks the life of handmade ceramic work — from raw material through
forming, decoration, and firing, to the finished piece — plus the glaze recipes,
materials, and test results that feed into it.

**Audience.** Built in and for one studio (Crafty Place, Vlado Trichkov,
Bulgaria). Since October 2026 it is being prepared as an application for other
ceramicists, planned at glina.crafty.place, without losing the depth of the
original tool; whether it will be free or paid is not decided. The preparation
plan (tests, migrations, modules, neutral starter data, safe import, privacy
policy, bilingual interface) is in [`ROADMAP.md`](ROADMAP.md), part Ж.

**Kind of tool.** Closer to a studio notebook than to management software. It
records what happened. It does not schedule, cost, invoice, or optimise. There is
no sales, customer, order, or commission tracking, and none is planned.

**Distinguishing characteristics.**

- Most pottery software assumes an electric kiln and a linear bisque → glaze →
  done workflow. This application treats alternative firing (raku, pit, barrel,
  saggar, sawdust, soda, salt, obvara, чушкопек) as first-class.
- A piece's history is an event stream, not a status field.
- Raw dug clay is modelled as a material with a processing biography of its own,
  before it can be used.
- Custom clay bodies are compositions with a traceable lineage.
- A firing is a record in its own right — one event, many pieces.

**Language.** Bulgarian UI. Interface text goes through a dictionary (`DICT`,
`t()`), prepared for a second language; author text (names, notes, articles) is
never translated.

---

## 2. Technical architecture

| Aspect | Choice |
|---|---|
| Form factor | Progressive Web App, installed on Android via Chrome |
| Code | `index.html` (~9,700 lines, 0.56 MB): inline CSS + vanilla JS, no framework; plus native ES modules (`app.js`, `core/`, `calc/`, `domain/`) — see *Modules* below |
| Build step | None. What is edited is what runs; GitHub Pages serves it. |
| Supporting files | `sw.js` (service worker), `app.webmanifest`, icons, `seed/guides.json` (built-in library), `validate.js` and `tests/` (not used at runtime) |
| Hosting | GitHub Pages, static |
| Backend | None. No server. Optional sync to the user's own Google Drive (v1.54.0). |
| Offline | Full, and required. The application never depends on the network. |

### Storage

- **Store:** IndexedDB, key `atelie_idb`. Library articles live separately under
  `atelie_userlib`.
- **Access pattern:** an in-memory cache (`_storageCache`) is hydrated at boot by
  `bootStorage()`. Reads are synchronous against the cache; writes are async to
  IndexedDB. This keeps a synchronous API (`safeLoadJSON` / `safeSaveJSON`) over
  an async store, avoiding a full async refactor.
- **localStorage** is a fallback used only where IndexedDB is unavailable. It
  holds no live data on a device where IndexedDB works.

The migration from localStorage to IndexedDB (v1.5.0) was driven by a real
ceiling: photos are stored as base64 inside the DB object, and localStorage's
UTF-16 encoding doubled their cost. The database had reached 1.99 MB, of which
~98% was images, against a 5 MB limit. localStorage cannot serve as a mirror for
the same reason.

**Failure handling.** A flag (`atelie_idb_active`) records that IndexedDB is the
live store. If IndexedDB later fails to open on such a device, the application
reports that storage is unavailable and refuses to write, rather than presenting
an empty or stale database as current. Recovery is by restart, or by restoring a
backup.

**Persistence and eviction protection (v1.16.2).** Browser storage is
"best-effort" by default: the browser — Android especially, for an installed PWA —
may evict IndexedDB under memory pressure or after inactivity. This once wiped a
device between sessions (storage dropped from 2.40 MB to 0.42 MB), looking exactly
like a reverted backup. Two defences now exist:

- `navigator.storage.persist()` is requested at startup, asking the browser not to
  evict without permission. For an installed PWA this is almost always granted.
  It is best-effort itself, so it is backed by:
- A **data-shrink safety net.** A fingerprint of record counts (pieces, materials,
  recipes, tests, runs, profiles) is written to localStorage after every save —
  localStorage survives an IndexedDB eviction. On open, if the total has collapsed
  to under half of the last-seen count (and at least six records are gone), the app
  warns loudly and prompts a restore from backup **before** any new data is entered
  on top of the reverted state. The last-good fingerprint is kept, not overwritten,
  so the warning persists across reopens until data is restored.

Neither is a substitute for regular exported backups, which remain the real
guarantee.

**Never overwrite on doubt (v1.27.1).** A data-loss incident in October 2026 showed
that the defences above could be defeated by the app itself. The whole database is
one large value (`atelie_v6`, several MB). When it could not be read — Chrome on
Android occasionally fails to read large IndexedDB values — the read error was
treated as "no data", `load()` seeded the starter set and saved it **over** the real
record. The safety net stayed silent because `load()` saved before the check ran,
and the save moved the fingerprint to the empty state. Since v1.27.1:

- Reads distinguish *absent* from *unreadable* (`_idbGetStrict`). An unreadable key
  is retried once; if it still fails the app enters the broken state (no writes at
  all, an explicit message), never the empty state. A boot failure does the same.
- A record that is present but not valid JSON is never overwritten: a copy is kept
  under `atelie_v6_unreadable_<timestamp>` and the app stops.
- The shrink check runs **before** the first save on open. It also fires when any
  single collection loses more than half (≥5 before), because the 45 starter
  materials and 5 recipes otherwise mask the loss of every piece, and whenever
  `atelie_v6` is missing on a device whose fingerprint shows data.
- While data looks collapsed (`_dataCollapsed`) the fingerprint and the auto-archive
  are frozen, and the starter set is not saved. The user either imports a backup or
  explicitly confirms starting over.
- The auto-archive never overwrites its file on its own with fewer than half the
  records it last wrote (`atelie_auto_total`); from a button press it asks first.
- IndexedDB writes count as done on `transaction.oncomplete`, not request success.
- The storage label shows whether persistent storage was granted.

**Per-record storage (v1.28.0).** The single large value is gone. Each record is
its own key in the same `kv` store: `rec:<collection>:<id>` (pieces, recipes,
materials, tests, firingProfiles, firingRuns, series), plus `rec:meta` holding
`_migrations` and the order of records in each collection, and `atelie_layout`, a
marker written only after a verified migration. The in-memory `DB` is unchanged,
so nothing outside the storage layer notices.

- A save serialises the DB, compares each key with what is confirmed on disk
  (`_recDisk`), and writes only the changed keys and deletions in one transaction.
  Editing a piece writes that piece's key alone.
- Photos stay inside their record (an image-heavy piece is still a large value),
  but a failed read now costs one record, not the database.
- A record that cannot be read on open is skipped, reported, never deleted or
  overwritten, and comes back on the next open if it reads again. A key that is not
  in the order list is appended, never dropped. Only shared keys (meta, marker,
  legacy) failing still put the app in the broken state.
- Migration on the first open of v1.28: write all records, read every key back and
  compare string for string, then write the marker. Any failure leaves the app on
  the old layout with `atelie_v6` intact; leftovers of an interrupted attempt are
  deleted in the next attempt's transaction, so deleted records cannot reappear.
- `atelie_v6` is kept untouched as a fallback for 7 days after migration, then
  removed automatically — unless some record was unreadable on that open, in which
  case it stays, as the only place that record could be recovered from.
- New installs start on the per-record layout directly. The localStorage fallback
  (no IndexedDB) still uses the single value.

### Schema version and migrations (v1.30.0)

`SCHEMA_VERSION` is the version of the data format. It is written into `rec:meta`
(`schema`) and into every backup (`schemaVersion`) — one number for both. It
changes only when a migration changes the format, not with every app version;
v1.30.0 was 4; v1.31.0 is 5 (identity: codes and unit numbers); v1.32.0 is 6 (backup gains a `kilns` section).

The three historical migrations (v1.3.2, v1.4.2.3, v1.15.0) stay in
`runMigrations()` as they were. New ones are registered in `_SCHEMA_MIGRATIONS` as
`{id, schema, about, select(db), apply(rec, db)}` and run by
`_runSchemaMigrations()` after `load()`, before the first render:

- **Only additive.** A migration adds; it never deletes or rewrites a value on a
  guess.
- **Snapshot first.** Before touching anything it writes a copy of exactly the
  records it selected (`snap:<id>:<collection>:<record id>`) in one transaction and
  waits for it to complete. No confirmed snapshot, no migration.
- **Once.** Applied migrations are logged in `DB._migrations[id]` with the time,
  the number of records changed and the snapshot expiry.
- **Fails safe.** If `apply` throws half-way, the touched records are restored
  from the snapshot and the chain stops; the app opens on the unmigrated data.
- **Reversible.** `_restoreMigrationSnapshot(id)` puts the snapshotted records
  back (from the console, if a migration turns out wrong). Snapshots expire after
  7 days (`_dropOldSnapshots`).
- **Rollback.** Because fields are only ever added, the previous release reads
  data written by this one. The test suite opens such data in the previous
  releases (`tests/previous/`) and back again.
- Data stamped with a newer schema than the app knows still opens, with a console
  warning.

The first migration is `2026-10-identity` (v1.31.0, schema 5): codes for pieces and
series by creation date, unit numbers for split pieces by split order; counts and
stages untouched. The same fill also runs on every open and after an import, for
records made by an older version after a rollback.

### Kilns (v1.32.0)

A registry under the „Пещи“ tab of the firings screen (first tab; the screen still
opens on runs). A kiln: chamber (round Ø or rectangular w × depth, inner height),
volume, power, max temperature, the „12 o'clock“ reference for layouts, a
"dimensions checked" flag; shelf types (round, half, rectangular; size, thickness,
count), available post heights and post thickness; default gaps (bisque, glaze,
other) and clearance under the shelf above. Preset: Kittec CB 80 Double (Ø51 × 38
cm, 79 l, 3.6 kW). Warnings, not blocks: shelf larger than the chamber, missing
height or thickness. Stored in its own key `atelie_kilns` (not `rec:` records) so an
older version neither reads nor deletes it; backups carry `kilns`. From v1.32.0 the
record writer deletes only keys of collections it knows. Runs do not use kilns yet
(v1.33.0).

Save and delete wait for the write to be confirmed (v1.32.2). The list in memory
changes only after success; on failure (or broken storage) the form stays open with
an error inside it and nothing is changed.

### Kiln plan (v1.33.0)

**v1.41.0.** The app opens on „Моето ателие“; the bottom bar is Ателие · Изделия · Материали · Изпичания · Рецепти · Тестове; „Библиотека“ (guides, archive, backup) opens from the home quick actions and returns with „‹ Ателие“ (the bar keeps „Ателие“ lit). Filters in Изделия, Рецепти, Материали and Тестове: one model — „Филтри (n)“ button on every width, panel with „Готово“, groups, „Изчисти“/„Покажи“, active chips; on <960px a full-screen sheet that Back closes, on ≥960px a card under the toolbar (the list and two-panel detail stay). Изпичания keeps its state chips and kiln selector. New test photos are stored up to 1600px at JPEG 0.82; all other photos 800px/0.75; existing photos are not re-encoded and „Прекомпресирай“ treats test photos with the 1600px limit (only over 600 KB). Firing form: tabs Основни / Реално и метод / Бележки и снимки; profile form: Основни / Сегменти и крива; firing step and mass forms grouped with section headers; validation switches to the tab of the field. On ≥900px every form is a centred dialog up to 720px wide.

**v1.42.0.** Materials, recipes, tests, firings and profiles get `archivedAt` like pieces: the first „Архивирай“ hides the record from active lists and from pickers for new choices (a record that already points to it keeps it, marked „(в архива)“); nothing that links to it changes. „Архив (n)“ above each list shows the archive; the detail shows a banner and „Върни от архива“. Permanent delete is offered only for an archived record, with the dependency list. Archiving a recipe version asks separately about its other versions; tests are never touched. One clay/mass picker for pieces, series and tests: Глини, Маси, then „Стари имена (без материал)“ (names used in records plus built-in names without a matching material); a record naming an existing material keeps its stored value; new choices store the material id. A legacy name in a detail offers „Свържи с материал“ (existing material or a new one, this record or all records with that name, with confirmation). Drafts: the main forms autosave to localStorage (`glina.draft.*`, separate from the data) while they have changes; closing the form in the app clears the draft; after a reload the form and the home screen offer „Възстанови“/„Изхвърли“, with a warning if the record was saved after the draft. Photos stay out of the draft when the data lives in localStorage or the draft would exceed ~600 KB.

**v1.43.0.** Series detail, „Бройки“: every physical unit /n is a selectable chip (tap, or type numbers such as „1-15, 20“; „Неотделени“, „Изчисти“); a unit of a split piece selects all units of that piece. Each chip shows the real state: undivided/split stage, „в план“, „в пещта“, outcome, „в архива“. Summary: total = undivided + split; in process / ready / broken / scrapped; archived (of the split). Actions on the selection, each with a preview: „Отдели“ (mo-split now takes exact numbers, one group or one record per unit; empty numbers = the lowest free, as before; already split numbers are refused), „Промени етап“ and „Счупено“ (date, optional note, optional archive; undivided units are split first — one record each or one group — and get a dated stage step), „Архивирай“ / „Върни от архива“ (only the selected), „Добави към изпичане“ (only the selected numbers, existing plan logic). Units in a planned firing are offered removal from the plan; units in a loaded or completed firing are not changed there — a notice is shown. Numbers, `nextUnitNo` and `retiredUnits` are never changed; the series history is not touched. Yield: archived units without an outcome are not „in process“.

**v1.44.0.** Tapping a unit selects exactly that number, also inside a split group (a colour bar marks group members; the selection bar names the group and offers „Цялата група“). „Раздели групата“ splits selected numbers off a split piece: one, several (one record each or one new group), or the whole group into single records (the old record keeps the first number). Each new record copies the group's fields and photos, its own steps as copies (`copiedFrom`), gets `splitFrom {piece, units, at}`; series steps still reach it by unit; a firing step from a plan is copied only when the plan holds one of its numbers; plan entries `{kind:"piece", id:group, unit}` for those numbers are re-pointed to the new record — unit, result, note and photos unchanged; the group keeps its id, its history and the rest of its numbers (`units`, `qty` reduced). Stage, „Счупено“ and archive on part of a group split as part of the action, in the same preview. A firing result „Счупено“ for one numbered unit of a group splits only that unit. Refused with the reason, nothing written: a record without unit numbers, an archived group, or a firing that holds the group without numbers. The whole operation is applied atomically (rolled back on error). Numbers, `nextUnitNo`, `retiredUnits` and totals never change.

**v1.45.0 (phase 3).** Calculator „Глина и свиване“ (Library → Tools, and „⚖️ Калкулатор“ in the size tab of the piece/series form), pure functions in `calc/clay.js`. Clay amount: shapes cylinder, bowl (spherical-cap wall, thicker base Ø⅓), plate (base Ø60 %, frustum rim), rectangular vessel, slab, or a manual amount for complex forms; sizes in cm, wall/base in mm, comma or point; missing wall/base/density become ranges (wall 5–8 mm, slab 7–10, base = wall + 2 mm, density 1.8–2.0 g/cm³); losses 5–20 %; sizes measured dry or fired are scaled back to the made size by the shrinkage (unknown → 10–14 % assumed); result in grams rounded to 10 as a range, per piece and total for a count, with the assumptions listed; out-of-range input is refused. Shrinkage: drying relative to the plastic length, firing relative to the dry length, total = 1 − (1−d)(1−f); forward (made → dry → fired) and back (wanted fired → made); source: a body test of the chosen mass (date and °C; preselected only when its tests share one temperature; nothing is averaged), the material's stated shrinkage (marked unverified), or manual (marked approximate). Piece/series: the calculator starts from the record's sizes, stage, wall/base, clay, count and real start mass; nothing is written without a button — „Запази прогнозата“ puts `clayEst {lo, hi, shape, manual, at}` (per piece) into the form, „Приложи размерите при изработване“ fills the sizes (asks before replacing) with stage „Сурово“; `startMass` remains the real amount and `weight` the current weight. The detail shows the estimate (series: per piece and total) and the real amount with the difference in g and % from the middle and whether it is in range. `clayEst` is owned by the piece/series form (cleared with „Махни прогнозата“) and copied to split pieces.

**v1.45.1.** A missing shrinkage component is never zero. `_toWetFactor(stage, s)` returns `{f:[lo,hi], exact, missing}`: dry sizes need the drying share (only firing or only the total known → drying 4–8 %); bisque sizes = dry plus up to 2 % (capped by the measured firing shrinkage); fired sizes need both parts or the total (one part known → the other 4–8 %). Non-exact factors widen the clay range, are named in the assumptions and flag the estimate „Ориентировъчно“. In the shrinkage tool one known component gives ranges for the affected sizes, the source is shown as „Частично (измерено)“, and „Приложи размерите“ is refused until both parts or the total are known.

**v1.46.0 (Огнена скала).** Implements the approved spec „Глина — Огнена скала“: raw materials carry `raw.carbonate` (none/weak/strong; empty = unknown), `carbonateGrain`, `carbonateNote`; a mass's carbonate is computed (`_massCarbonate`): one component ≈100 % inherits, a mix with a calcareous component is „possible“ with that component's share (never the component's level for the whole mix), CaCO3 by formula counts as strong. Run detail (Подготовка): „Съвместимост на зареждането“ and „Огнена скала“ over the same clay groups (plan units, attached pieces, tests). Compatibility per clay: the bisque or final-firing value as entered, `fireMeta` (kind maker/own/approx, status, source, note, optional `rateMax`/`holdMin`/`coolMax`), result Потвърдено / По непотвърдени данни / Потенциален конфликт / Неизвестно; confirmed-only intersection and a separate one with unconfirmed values; the contradicting pair when there is none; no average; single values stay points; single-fire uses final-firing data as orientation only (never positive); non-kiln methods give no categorical verdict. Profile segments are checked only against documented limits; a segment without rate or free cooling is unknown. Fire scale: mini-scale with the peak (open methods: a ±100 °C band labelled conditional), probable stages, the seven rules per clay group. Body tests: `slake`, `fractureCore`, `fractureRim`, `limeChecks[]` (+1/+7/+30 days suggested, computed; filter „Чака проверка“); observations shown apart from the interpretation chip (`_testFireStage`, „вероятно…“, relative to ≥3 tests of the same mass). Mass detail: water absorption and total shrinkage vs °C from its tests. Library → Tools → „Огнена скала“. Masses get bisque/final temperatures and `fireMeta`. Nothing computed is stored; schemaVersion stays 6; no migration.

**v1.46.1.** The cooling limit `coolMax {from, to, max}` is matched with its bounds normalized (either order), only against descending profile segments after the peak; a segment that crosses part of the interval counts; free cooling (no rate) stays unknown.

**v1.46.2.** Firing detail: a compact „Програма и съвместимост“ block above the tabs in every state — planned profile, its set peak, the firing type and the short `_rnCompat()` verdict; tapping opens the segments (rate, target, hold, cooling, curve, estimated duration) or the existing detailed analysis. The started program is stored only when the user confirms it: `run.ranProgram {as: planned|other|manual, profileId?, name, ramps? (snapshot), peak?, note?, at}` — the planned profile and the history are not rewritten; the recorded peak (`peakTemp`) stays separate. A re-fire does not copy it.

**v1.46.3.** The confirmed program counts as different when it is another profile, a manual program, or its snapshot no longer equals the planned profile's segments (e.g. the profile was edited later) — regardless of the peak; then the block says the check is by the planned profile and, when the program has a peak, adds a separate verdict `_rnCompat(r, ranProgram)` (its snapshot peak and segments, `peakSrc: 'ran'`). „Сегменти“ opens the snapshot for every confirmed choice.

**v1.47.0.** Quick piece entry is a compact mode of the same piece form (`mo-piece`, `savePiece`): hidden fields `pi-qk` (new|made), `pi-qk-full`, `pi-qk-unk` keep the mode in drafts. „Започвам ново“: name, clay, count, date, photo. „Вече изработено“: + real stage, the stage date, note — saved as one dated `stage` step; „Изпечено“ needs a firing type and is saved as one `firing` step `{firingPurpose}` with no run and no method. Clay: search by name and manufacturer, recently used (by record creation) offered, never preselected; „Неизвестна“ leaves the field empty; legacy names stay as is. „Запази и добави още“ reopens empty in the same mode with an explicit „Пак „…““ choice. Opened from „+“, „Моето ателие“, a material (clay prefilled) or a recipe (glaze prefilled). A second „Запази“ after the form closed is ignored. No schema change.

**v1.47.1.** The full fire scale (Library → Tools) is HTML, not SVG: one row per stage (name, range, reduction shift, clay type as a word tag) and an 18 px bar on a shared 0–1300 °C axis with 200 °C gridlines; the bar is the matching slice of the heat gradient. On narrow screens the name sits above the bar; no horizontal scroll. Tapping a row highlights it and its card. The mini scale in firings and steps is unchanged.

**v1.48.0 (Е7 + Е8, stage 1).** English interface, switched in Library („Език · Language“), stored in `localStorage.atelie_lang`, applied at boot and on switch (current screen and open detail redraw). `DICT.en` covers every key of `DICT.bg`. Labels assembled in JS and static HTML labels without a key use the Bulgarian text as the key: `tx(bg)` / `txf(bg,{n})` return it unchanged in Bulgarian and the `EN_TX` entry in English; static elements carry `data-tx` (`data-txp/-txt/-txa` for placeholder/title/aria-label) and keep the original in `data-bg`. Built-in values stored as Bulgarian text (technique options, standard categories) are translated only on display via `tv()`; translated `<option>`s have explicit values, so saved data never depend on the language. `_sizeLabel` writes h/d/cm in English. Covered in stage 1: navigation, „Моето ателие“, the catalog (gallery, list, filters), piece and series detail, units, splitting, quick and full piece form, process steps. Not translated by design: names, notes, all user data, guides, fire-scale texts. Firings/kilns, materials/recipes/tests and tools follow in later stages.

**v1.48.1.** `FIRE_SCALE` stages carry `kind`: `general` (free water, dehydroxylation, quartz), `cond` (organics — when present; carbonates and Ca-silicates — calcareous), `body` (the three vitrification stages: intervals from studied low-fired clays, each body has its own). `_fireStages` keeps `body` stages out of passed/active/ahead and returns them in `body` with their position against the literature interval; the run detail shows them apart with `FIRE_BODY_NOTE`, the standalone step adds „встъкляването зависи от масата“. Sources: Maniatis & Tite 1981 only for low-fired calcareous/non-calcareous clays and Ca-silicates; advanced vitrification is general knowledge, body-dependent. The full scale is grouped „Общи процеси / При определен състав / Встъкляване — зависи от масата“. Intervals, lime-popping rules and load compatibility are unchanged.

**v1.49.0 (Е8, stage 2).** English for firings, kilns, profiles, the kiln plan (levels, scheme, exact), the program/compatibility block and its modals, run results and „At the kiln“. Values inside module messages (kiln plan checks, kiln warnings, compatibility requirements and reasons, the run change log) are translated by `txn()`: numbers become `#` and names in „…“ become „@“ in the key, then are put back. The compatibility verdict is phrased in English from its code and rows (`_lcVt`), without changing `domain/fire.js`. `domain/kiln.js` and `domain/profile.js` write h/cm/L and h/min in English. Stored values stay as before: run results and cone results keep their Bulgarian value (explicit `<option value>`), wrapping keys, and the change log is written in Bulgarian and shown translated. Terminology: „Separate units“ (отделяне на бройки), stage „Bisque-fired“ (the firing itself stays „Bisque“).

**v1.50.0 (Е8, stage 3).** English for materials (catalog, groups, stock, detail, clay bodies, raw materials and their processing history, firing temperatures and carbonates), recipes (catalog, detail, mixing, versions, form), tests (catalog, detail, comparison, lime-popping checks, form) and the low-stock alerts. Values stored as the text or value of a list option (test surface, flow, defects, plasticity, deformation, sound, legacy lime results) are shown translated by `tvd()` (reverse lookup of the option or dictionary text); free text stays as typed. Material and recipe names, notes, formulas and the seed materials are data and are not translated.

**v1.60.0.** Glaze cost. `domain/cost.js` (pure): `matPricePerG` reads the material's `cost` with `costUnit` `kg` or `g` (any other unit, an empty or missing price → no price, never zero); `costOfGrams(grams, mats)` sums priced grams and lists the rest; `recCost(ings, mats, base)` gives € per 100 g dry mix (base + additives) and for a batch of `base` g. The recipe detail shows it under the composition (`#drec-cost`, redrawn by `calcG`): full → the amount; some ingredients unpriced → „поне …“ with their share of the mix and their names (each opens the material). The batch modal shows the cost of its real grams at current prices. Water and shipping are not counted. Nothing is stored; a new material price shows at once.

**v1.59.0.** Glaze → pieces and tests. `_glzUses(set)` (set of `rec:`/`mat:` refs) is derived on open, never stored: a series when its own decoration step uses one of the refs (or its planned glaze does) and it still has unsplit units; a piece or split piece by its decoration steps — a split piece through `_effectiveEvents`, so it follows the v1.58.1 split rule — or by its planned glaze (`recipe`/`material`, shown greyed as „планирана“); a test by `recipeId`/`materialId`. `_glzListHtml` groups by clay (largest group first) and shows per row the photo, the kind (series with unsplit count / split „от серията“ / test), stage, the date applied, the batch, the version chip (the refs of the set, e.g. „v3 + v4“) and the other refs of the same step („с …“; another version of the same line as „v4“). The recipe's „Изделия и тестове с тази глазура“ uses the whole lineage by default; „Само vN“ (`RD_GLZ_ALL`, session only) limits it and the „Тестове“ section to this version. A glaze material (`cat` glaze/engobe/underglaze, not used as a clay) shows the same list with its tests; its „Тестове“ then keeps only body tests. The pieces catalog has a „Глазура“ filter (`PC.glazes`, keys `lin:<lineageId>` / `mat:<id>` from `_glzKeysOf`; a series matches by itself or its split pieces); „С глазура/Без глазура“ read the same keys. Oxides and other non-glaze materials in a step are not filter keys.

**v1.58.2.** Load compatibility names the pieces. `_rnCompat` adds `who` (clay key → labels of the pieces, split members and tests from `_runClayGroups`; a planned unit that belongs to a split member is labelled with the member's name). Each row in the compatibility detail lists them; the conflict verdict (`_lcVt`, both languages) names them per clay — up to 3, then „и още N“. Display only; `domain/fire.js` is unchanged.

**v1.58.1.** A split piece is distinguishable from the moment it is split: shared stage, decoration and progress steps recorded after that do not reach it through `_effectiveEvents`; shared firings still do (a series goes into the kiln whole; plan units restrict them). The split moment is `seriesSplitAt` (kept by sub-splits) or the piece's `createdAt`; a shared step compares by its `createdAt` when present (new steps get one), otherwise by day — a step dated the split day still reaches. Pieces without a split moment behave as before. A step on a series with split members shows who it reaches (or that it reaches no piece when all are split).

**v1.58.0.** Group action. „Избери“ in the pieces catalog turns taps into selection (cards, rows and split members of an expanded series; `PC.sel`, not stored). „Стъпка за избраните“ opens the step chooser limited to stage and decoration (firing stays with runs) and the usual dialog titled for N records; defaults use the least advanced live stage among the selected. On save each record gets its own copy (new ids) of the step; a series gets one shared step and a selected split member of a selected series is skipped, since the shared step reaches it; the optional stage step is added only where the record is behind it. Series members are recomputed. Selection ends after saving; cancelling the chooser or the dialog restores the normal single-record flow.

**v1.57.0.** A new decoration step offers „Отбележи и етап“: one save writes the decoration and, after it, a stage step with the same date (today when the date is empty). It is ticked with „Глазирано“ when the technique is glaze and the record is not yet glazed, otherwise off; editing a step never adds one. „На етап“ defaults to the record's current stage. For every selected recipe that has batches the step stores the batch used, `data.batches` {recipeId: batchId} (default: newest not used up; „— без партида —“ allowed). The recipe's batch list shows „за N изделия“ and the batch form „Нанесена на: …“ (derived by scanning decoration steps); the piece's decoration row shows „партида <date>“. A step on a series recomputes its split members at once.

**v1.56.0.** Decoration steps are the source for what a piece was glazed with: the recipe's „Изделия с тази глазура“ and a material's „Изделия“ also list pieces and series whose own decoration steps reference it (`rec:` / `mat:`), marked „глазирано <date>“ or „планирана“; the piece/series „Материали и техника“ lists the decoration steps (technique, materials as links, application, coverage, coats, date; a split member includes the series' steps, tagged „от серията“). The form field is relabelled „Планирана глазура“. Coverage gains „Отвътре“ / „Отвън“. A series with no unsplit units takes its stage from its members — the least advanced live member, or the most common outcome when all have one (`_seriesStageFromMembers`, run from `recomputePieceStage` and migration v1.56.0); with unsplit units nothing changes.

**v1.55.0.** Recipe batches — „Приготви“ records what was really mixed; see „Batches“ under Recipes.

**v1.54.1.** The Drive sync box is drawn at start, not only on a language switch.

**v1.54.0.** Optional Google Drive sync — Send / Take between one person's devices; see „Drive sync“.

**v1.53.0.** Stock check in the batch calculator and in „Приготви“ — read-only.

**v1.52.0.** Recipe import from Glazy YAML and Глина files with a preview; additives above the base; material `aliases`; recipe export as JSON and YAML; „Източник“ in the recipe detail.

**v1.51.0 (Е8, stage 4 — complete).** English for the Library (backup, auto-backup, device storage analysis, article form), „About and help“, the SG calculator, the clay amount and shrinkage calculator (shapes, errors, estimates), the frame of the fire scale, drafts, the new-version bar, relative dates and the storage/boot warnings. Switching the language also redraws the auto-backup box, the backup reminder and the storage label. The whole interface is now bilingual; by decision the guides, the fire-scale stage texts and the seed materials/recipes stay in Bulgarian, and user data are never translated.

**v1.40.4.** Adding a piece or series to an earlier firing (from the firing or as a step in the piece): the firing step gets the firing's end date (an own step of the same day is taken over); if the record's stage is held by the form (no dated stage-moving steps) and is ahead of what the firing gives or is an outcome, it is first written as a stage step dated today, so the older firing does not move it back; a stage behind it moves forward; dated newer steps keep winning by date. A record cannot get a second step for the same firing. Piece detail: the clay/mass is a link. Firing detail: the profile is a link; profile detail lists its firings. Firing lists show codes next to names. A test linked to a firing takes its empty date, profile, peak and hold from it (in the form and when attached from the firing). Mass/clay detail: „+ Тест на маса“, „+ Изделие“; glaze test detail: „Нова версия на рецептата“ (over the test). Taking a test out of a firing asks; ending a firing without pieces or tests warns.

**v1.40.3.** Every firing documents its units, with or without a kiln plan: result, note (colours, marks, surface, effects), wrapping and additives/saggar contents (`plan.members[].wrap`, `.prep`), up to 4 result photos (`.photos`). Without a kiln (pit, barrel, raku, obvara, saggar, sawdust, toaster, other) there are no levels/shelves/posts: „+ Добави“ lists pieces and free series units, „Зареждане“ shows „Подготовка по бройки“; a stateless past firing without a kiln counts as completed and new members get a linked firing step at once. Old firings without a plan show their attached pieces (with the old step's wrapping/details/result) as units; they are written into `plan.members` only on the first change, the old step data is kept. Run form by method: no hold/cones/profile without a kiln, temperature „measured, if any“; raku (reduction medium, minutes, cooling), obvara (mixture, dipping, after-treatment), saggar (contents, wrapping) in `run.alt`; type defaults to „Алтернативно“. The firing is the record: the piece history shows the unit's result and opens the firing on „Резултати“ at that unit; a linked firing step hides its own result fields; a new firing step offers „+ Ново изпичане от тази стъпка“ (wrapping/details/result go to the unit). Old standalone steps are unchanged.

**v1.40.2.** A series unit marked „Счупено“ in the firing results offers to separate it as its own piece (same unit number, qty 1, stage step „Счупено“ dated with the firing end); an already separated unit is marked like a piece; separated units are not offered for later firings. „Приключено“/„Прекъснато“ open a date dialog (default: the firing date; not before it, not in the future); that date becomes `endedAt` and the date of the firing step. Deleting a material also counts tests that use it as ready glaze or as the mass of a body test.

**v1.40.1.** Navigation: every link to a related record opens it on top of the current one; only the top detail is visible (on ≥1100px it takes the right panel next to the list when a two-panel detail is under it); browser Back, the gesture and the in-app back button close one step and show the previous detail with its record and scroll position. Picking a record in a list replaces the chain (one step). Changing screen closes all open details. Forms open over the detail and return to it after saving; an unsaved form asks on every Back and on ×/Откажи/tap outside, and the browser warns before closing the page. „+ Тест“ and „+ Изделие“ from a recipe preselect that exact version; glaze lists show recipes with their version.

**v1.40.0.** Tests: gallery (default, uncropped photos, „без снимка“) or compact list; kind chips; filters recipe/glaze/mass, clay, temperature, surface, defects (Няма / with a defect / not recorded), rating, photo; sort newest / rating / recipe / temperature; on ≥1100px the test opens beside the list. Detail: large photo with thumbnails, kind and recipe-version tag (current / older, with a note), result tiles, missing data listed; body section from `_shrinkPcts` / `_poroPct` with zero/impossible measurements explained; links to the exact recipe version, ready glaze, mass, profile, run, pieces with that recipe. „Сравни“: 2–4 tests, view only, differences highlighted, „Само разликите“, common fields for mixed kinds, groups of two on a phone; „Сравни с подобни“ picks tests of the same recipe (any version), glaze or mass. An empty field is „не е отбелязано“, never „Няма“; „Без дефекти“ means `def === 'Няма'`. Editor in four tabs; measurements accept a comma and must be numbers ≥ 0; a select value outside the list is kept on edit.

**v1.39.0.** Materials: groups (categories + Wishlist) as chips with counts; views List (default, grouped by category), Cards, Stock (empty/zero/low first, threshold mark; masses and Wishlist out); filters stock (low or 0 / enough / not entered), in recipes, chemical analysis, cost; sort name / low stock / changed / recipe count; on ≥1100px the material opens beside the list. Detail: category, stock against the threshold, warnings (empty vs 0 kept apart), „В рецепти“ by share, characteristics by category, mass composition, raw origin and process biography, notes, chemistry, masses, pieces (clay or ready glaze), tests. „Промени количеството“ edits only `stock` and `alertAt`. Editor in four tabs; food safety shown as Да / Не / Не е посочено (stored `yes`/`no`/empty unchanged); chemistry values must be 0–100 (comma or point), an invalid one stops the save with an error on the field.

**v1.38.0.** Recipes: catalog as cards or list, filters (type, temperature band, cone, with/without tests, contains ingredient, favourites, all versions), active chips, sort (changed / name / temperature); on ≥1100px the recipe opens beside the list. Detail: composition always shown with batch grams (% of the batch, existing calculator); sum ≠ 100% shows a warning and the real total, nothing is normalized; sections Тестове / Бележки / Версии (with the composition change against the previous version) / Изделия. „Приготви“: full-screen weighing list, ticks are not stored. Editor in three tabs; a partly filled ingredient row is an error on that row (a fully empty row is ignored). Versions and the guard for linked tests unchanged.

**v1.37.0.** Firings: registry with state chips (+ „За документиране“), search, kiln filter, sort; groups Предстоящи / Заредени / Минали; on ≥1100px the run opens beside the list. Run detail: state path and actions, „Какво остава“ (attention / optional, by method — no cones for pit/barrel etc.; advice only), tabs Подготовка / Зареждане / Резултати; kiln and profile chosen in a sheet; load tab shows the plan's own side view and checks. „До пещта“: one plan member per screen (series units by number), skip, back, clear, optional auto-advance with „Отмени“; writes `result`/`resultNote` through the existing functions. Piece photo shown whole (contain on a blurred fill).

**v1.36.0.** Catalog: gallery/list, multi-value filters (kind, stage, category, clay, technique, glaze/photo, archive), active chips, sort; a series is one record that expands to its parts; view and filters kept (`glina.catalog`). Detail photo capped, beside the header on wide screens, with arrows and a large view. „Моето ателие“ (`#sc-home`): quick actions, units by stage, planned/loaded runs, bone-dry/glazed not yet in an active plan, recently changed.

**v1.35.2.** The new-version notice is a bar (`#upd-bar`) with „Обнови“ (reload; asks first if an open form has unsaved changes) and „По-късно“ (hide for this session).

**v1.35.1.** Piece and series detail: header (code, type, categories, stage, size, clay), „Последно“ with a shortcut, collapsible sections; „Добави в план на изпичане“ adds plan members. Piece form in four tabs (show/hide only).

**v1.35.0 — after.** `run.state` planned / loaded / completed / interrupted (none = completed); `loadedAt`, `endedAt`; loading creates firing steps from the plan (`data.fromPlan`, series with `data.units`; an unlinked step of the same day is adopted, `adoptedByPlan`); only a completed run moves the stage; `members[].result/resultNote`, `levels[].cone/coneResult/photosAfter`; `corrections[] {at, what, from, to, reason}`; `refireOf`.

**v1.34.2.** The plan shows one level at a time, chosen by tabs; in „Нива“ the top view is read-only.

**v1.34.1.** Plan members whose size differs from the current record (and was not edited in the plan) are offered a refresh; a split unit without its own size takes the series size. „Предложи нива“ leaves out pieces without height or base, naming them. The run detail lists plan members not yet in the run as „Планирано“. Standard categories: Съдове за храна, Музикални инструменти, Декорация, Скулптура, Бижута, Тестови образци, Друго.

**Depths (v1.34.0).** `config.mode`: none = „Нива“ (levels only), `scheme` =
„Схема“ (top view, tap and drag; suggested spots shown dashed until stored),
`exact` = „Точно“ (x, y, rotation for pieces, shelf instances and posts; nudges).
Coordinates are optional and relative to the chamber centre (x toward 3 o'clock,
y toward 12). A positioned piece is checked against the shelves (outer edge: error;
the joint of two halves: warning), the gap, other pieces and posts; a piece without
a place by height only. Several shelves per level (two halves, or more); in
„Схема“ the posts of the level below follow the shelves. Switching back to „Нива“
keeps the places.

From v1.33.2 the run detail is grouped Подготовка / Зареждане / Резултати, with the plan as a card in Зареждане; the piece editor is grouped Основни данни / Материали и техника / Размери и физически характеристики / Допълнителна информация, and „Тип“ is labelled „Вид изделие“ (field `type` unchanged).

Depth „Нива“ of the kiln module: which piece goes on which level and whether it
fits. A section in the run detail („План на пещта“: kiln · levels · pieces ·
problems) opens a separate screen. No coordinates are stored; pieces are not
touched — the plan lives in the run, so the stage moves only through firing steps,
as before.

- **Data (optional, on the run):** `kilnId`; `config {floorH, gap, clear,
  levels:[{id, shelves:[{ref, x, y, rot}], postH, photos:[id]}]}` — levels bottom
  to top, `postH` = posts standing on that level (none on the top one);
  `plan.members:[{id, ref:{kind:'piece'|'series', id, unit?|idx?}, name, code,
  unitLabel, level, h, shape, d | w × depth, s, src}]` — one member per physical
  piece (a series unit, or each of a piece's qty), sizes copied at the time
  (structured size from v1.31.1, else parsed from the text) and editable in the
  plan; `s` is the substrate under the piece (stand, bisque ring), added to its
  height. No schema change; older versions keep the fields on edit (merge).
- **Defaults:** gap from the kiln's gaps by the run's purpose; clearance from the
  kiln; floor posts 0.
- **Height:** z₁ = p₀; zᵢ₊₁ = zᵢ + tᵢ + pᵢ; room above level i is pᵢ, above the top
  level H − (zₙ + tₙ); a piece fits if h + s + c ≤ room. Shown per level and as a
  sum to the lid, plus a side view.
- **Room on the shelf:** each level tries to place its pieces (with the gap and the
  posts) without saving positions — „✓ Плоча: всички N имат място“ or „✗ Не се
  събират: …“; pieces without a base size are named as unchecked.
- **„Предложи нива“:** assumptions first (shelf, thickness, floor posts, gap,
  clearance, available posts and their sums, H), then levels with posts, every
  problem and every unplaced piece with a reason, and on shortage one way out
  (gap 0, or without the piece that is in the way). „Приеми нивата“ replaces the
  levels; photos stay on the level with the same number.
- **Posts from the plan:** a new height (and optional count, `posts.counts`) is added
  to the kiln only on a second, confirming tap.
- **Level photos:** Blobs in the IndexedDB database `atelie_photos` (store `blobs`),
  apart from `atelie_idb`; the level keeps ids. Backups carry them as data URLs in
  `planPhotos`; import adds the missing ones. Deleting a level deletes its photos.

### Basic characteristics (v1.31.1)

Optional, structured, next to the old free-text `dimensions` and `weight` (kept):
`size {h, w, depth, at, approx}` in cm (no depth = round, `w` is the diameter; `at`
the stage when measured), `startMass` g (for a series: per piece; copied to a split
part), `wall` and `base` mm, `categories[]` (several; `type` stays free text).
Nothing is derived from the free text unless „Попълни от текста“ is pressed. The
kiln planner uses `size` first, then the text. No migration.

### Identity (v1.31.0)

- **Code** `GL-<year>-<n>` (`GL-2026-014`) on every standalone piece and series,
  given at creation in order, never reused. A split piece has no code of its own:
  it shows the series code + its unit numbers (`GL-2026-014/3`, `…/1–4`), derived.
- **Unit numbers.** A series keeps `nextUnitNo` and `retiredUnits`; a split piece
  keeps `units`. A split takes the lowest free numbers; lowering the count retires
  the highest unsplit ones; raising it adds new numbers after the last. A number is
  never given twice.
- **Piece → series.** A standalone piece's editor has „Брой“; more than 1 turns the
  record into a series with the same id and code; its steps, photos and firings
  become shared by all units.
- **Take out of the series** copies the shared steps into the piece (`copiedFrom`),
  keeps its code and numbers (`fromSeries`), and lowers the series count.
- **Archive.** Delete archives (`archivedAt`): hidden from the list, kept in firings,
  series and yield. The „Архив“ filter shows archived records with „Върни“ and
  „Изтрий завинаги“.

### Modules (v1.30.0)

Modularisation is gradual. New code is born as a native ES module; old code moves
when it is touched. `index.html` loads `app.js` as a module, which imports the
modules and, while the classic code still calls their functions by name, puts them
on `window` (the bridge). The bridge shrinks module by module as callers become
modules themselves.

| Module | Contents |
|---|---|
| `core/merge.js` | `_mergeEdit`, `_EDIT_OWNS` — edits merge into the stored record (see §9) |
| `calc/shrink.js` | `_shrinkPcts`, `_poroPct` — body-test shrinkage and absorption |
| `domain/profile.js` | `_fpRamps`, `_fpPeak`, `_fpDuration`, `_fmtDuration`, `_numOrNull` — firing programme |
| `domain/kilnplan.js` | kiln loading geometry from the prototype (`stack`, `check`, `planLevels`, `postCombos`, `autoArrange`…) with the substrate (`effH`), and adapters `_planSetup`, `_planRun`, `_planGap`, `_planMeasures`, `_planRoom`; bridged as one namespace `window.KilnPlan` (v1.33.0) |
| `domain/kiln.js` | kiln registry: `KILN_PRESETS`, `_kilnNew`, `_kilnSummary`, `_shelvesSummary`, `_postSizesNorm`, `_kilnWarnings` (v1.32.0) |
| `domain/traits.js` | size, categories, kiln size: `_readSize`, `_sizeLabel`, `_parseDims`, `_catsNorm`, `_kilnSize` (v1.31.1) |
| `domain/units.js` | codes and unit numbers: `_nextCode`, `_assignCodes`, `_seriesFreeUnits`, `_allocUnits`, `_countChange`, `_unitsLabel`, `_migrateSeriesUnits` (v1.31.0) |

Modules run after the page is parsed. Boot waits for the bridge before it loads any
data; if it does not arrive within 8 seconds (a file missing after an upload), the
app says so, enters the broken state and writes nothing. Every module and every
`seed/*.json` must be listed in `sw.js` `PRECACHE_URLS`, or it would silently stop
updating offline — `validate.js` checks this.

**One version of the code (v1.32.1).** The service worker serves `.js`, `.json` and
the manifest network-first, like the page; the cache is only the offline fallback.
(Until v1.32.0 they were cache-first, so the first open after an update could pair
the new `index.html` with the old `app.js` — in v1.31.1 that crashed the list of
pieces and was reported as a storage problem, with the data intact.) `app.js` sets
`window.__glinaModulesVersion`; if it differs from `APP_VERSION`, boot clears the
caches (when online) and reloads once; if it still differs, the app says the update
did not load fully, enters the broken state and writes nothing. A code error during
boot is reported as such (reason `code`), not as a storage failure. From v1.33.1 the
worker fetches the page and code with `cache: 'no-cache'` (GitHub Pages lets the
browser keep files 10 minutes), and the stale-module reload first refetches the page,
`app.js` and its imports with `cache: 'reload'` and waits for a new worker to activate.

### Photos

Stored inline as base64 JPEG data URLs, resized client-side to **max 800px** on
the long edge at **quality 0.75**. No external image hosting.

Capacity by entity:

| Entity | Photos |
|---|---|
| Piece, piece event, test, raw-material process event, firing run | up to 5 |
| Recipe, material (all categories) | 1 |

### Data root

```js
DB = { pieces, recipes, materials, tests, firingProfiles, firingRuns, series, _migrations }
```

Every entity is a plain array of plain objects. No state layer, ORM, or reactive
system. Schema changes are additive and backward-compatible — older records
simply lack newer fields and are read with defaults.

### Conventions

- IDs are opaque strings from `uid()`
- Cross-entity references are prefixed strings: `mat:<id>`, `rec:<id>`, resolved
  by `_resolveMaterialRef()`
- Stage values are normalised through `normalizeStageValue()` (legacy
  `greenware` → `wet`, `glaze-fired` → `finished`)
- Related-record lists are **derived, never stored** — no reverse foreign keys
- `APP_VERSION` and `CACHE_NAME` are bumped together on every deploy

### Single-owner rule

Where two mechanisms could write the same value, exactly one owns it at any
moment, and the owner is determined by the data rather than by the UI. This
applies in three places:

| Value | Owner |
|---|---|
| `piece.stage` | the Процес events (stage steps AND typed firings) when any exist; the Add/Edit dropdown when none do |
| `series.stage` | the same rule, applied to the series' own events |
| a step being written | the open detail decides — series if one is open, otherwise the piece (`_evSubject`) |
| firing method / temperature / atmosphere on an event | the linked firing run when `firingRunId` is set; the event itself when it isn't |
| a recipe's composition as a test saw it | the specific recipe version the test points to |

---

## 3. Изделия (Pieces)

The primary module.

### Entity

```
id, name*, photos[] (max 5), type, clay, technique,
recipe, material, bisqueTemp, glazeTemp, date, stage, notes, events[]
```

- `type` — free text with autocomplete from previously used values (vase, cup,
  musical instrument…). Deliberately not a fixed list.
- `technique` — fixed list: throwing, coiling, slabs, hand-building, mould,
  kurinuki, other
- `clay` — a material reference (clays or mass category) or a free-text legacy
  name
- Two temperatures rather than one — a piece is fired at least twice

### Stages

Seven ordered values, each describing the physical state of the clay:

| Stage | `value` | Meaning |
|---|---|---|
| Сурово | `wet` | wet, workable — just formed |
| Кожна влажност | `leather-hard` | firm but still damp — trimming, handles, burnishing |
| Сухо | `bone-dry` | fully dry, fragile — before the first firing |
| Бисквит | `bisque` | first firing done, porous — ready to glaze |
| Глазирано | `glazed` | glaze applied, **not yet fired** |
| Изпечено | `fired` | out of the kiln — **may still be worked on** |
| Готово | `finished` | she has decided the piece is done |

Shown as a seven-dot indicator with a stage label in the piece detail, and as a
badge in the list. The indicator is **display only**.

### Outcomes (v1.19.0)

`Готово` is not the only way a piece ends. Four **terminal states** sit alongside
the seven stages, stored in the same `piece.stage` field so the piece keeps one
owner for its state and one badge in the list:

| Outcome | `value` | Meaning |
|---|---|---|
| Счупено | `broken` | it broke — at any stage, from wet to fired |
| Бракувано | `scrapped` | it survived but was rejected |
| Подарено | `gifted` | it left the studio as a gift |
| Продадено | `sold` | it left the studio sold |

Failure is data: which body cracks, which glaze crawls. Gifted and sold are not
sales records — no buyer, no price, no date of sale. They are the fact that the
object is no longer in the studio, and nothing more. Anything beyond that label
is customer/order tracking, which is out of scope permanently.

`isTerminalStage(value)` answers whether a state closes the piece. A terminal
piece shows its outcome badge instead of the dot indicator, because the dots draw
a path and an outcome is a stop. The record stays in the list and stays
filterable. Outcomes are chosen from the same places a stage is — the Add/Edit
dropdown when it owns the stage, and a Процес stage step when the events do.

**Two principles govern the last stages:**

- **Fired ≠ finished.** A firing describes the clay (it came out of the kiln), not
  her decision (she is done). So `Изпечено` exists as a distinct state between
  `Глазирано` and `Готово` — after firing she may wax, lacquer, or re-glaze. A
  firing never lands a piece at `Готово`.
- **`Готово` is never automatic.** It is always a manual choice, recorded when she
  decides the piece is complete.

**Pieces may skip stages.** A pit firing on bare bisque goes
`Бисквит → Изпечено`, skipping `Глазирано`. The order is a scale, not a required
path.

## Series (v1.20.0)

Ten plates of the same kind move through one process — bisque together, decorated
together, glaze-fired together — yet they diverge: one is yellow, another blue, a
third cracks while drying. A series is therefore **a shared process over several
real pieces**, not a piece with a quantity.

```
series: id, name, type, clay, technique, dimensions, weight, notes, date,
        recipe, material, bisqueTemp, glazeTemp,
        count, photos[] (<=5), events[], stage, createdAt, updatedAt
```

`events[]` has exactly the same shape as `piece.events[]`, so
`recomputePieceStage`, `getTimelineEvents`, `getLatestPhoto` and `eventIcon` all
operate on a series unchanged. Its `photos[]` are the shots of the whole batch.

A piece gains three optional fields — `seriesId`, `qty` (default 1), `seriesNo`.
Absent, they mean today's behaviour exactly; nothing migrates.

**The member list is derived**, never stored: `_seriesMembers` scans `seriesId`,
`_seriesSplitCount` sums their `qty`, and `_seriesRemaining` is
`count - split`. The undifferentiated remainder is not a record at all. This is
the same policy by which a firing run finds its pieces.

**Entry is one field.** The Add Piece dialog has a Брой input. Left at 1 it makes
a piece; raised above 1 it makes a series. There is no second button and no second
flow — `savePiece` branches on `editKind` and the count.

**In the list** a series is one card carrying a Серия row with its count, opening
its own screen (`det-series`). That screen is deliberately narrower than a piece's:
a batch has no related tests and no per-piece divergence yet.

**Deleting a series does not cascade.** Members lose `seriesId` and survive as
standalone pieces, mirroring how deleting a firing run detaches rather than
destroys.

### Splitting and the merged timeline (v1.21.0)

A piece is split off the moment it becomes distinguishable, not before. The split
carries a **count**, because "4 yellow ones" is one decision, not four. Splitting
again from a member subdivides it — 4 yellow, one of which breaks, becomes 3 + 1.
One gesture, applied recursively.

The split inherits the series' identity (type, clay, technique, glaze,
temperatures, dimensions) but **not its events**. Copying the shared process would
create a second owner for it. Instead `_effectiveEvents(piece)` merges at read
time: shared events (shallow-copied and flagged `_fromSeries`) followed by the
piece's own. `recomputePieceStage`, `getTimelineEvents` and `getLatestPhoto` all
read through it, so a shared glaze firing moves the member's stage and a member
with no photos of its own shows the batch shot.

Shared rows appear in the member's Процес with an "от серията" tag and no edit or
delete buttons — they are edited only from the series screen, where they belong.

**After the split (v1.58.1).** Shared stage, decoration and progress steps recorded
after the piece was split do not reach it; shared firings do. See the v1.58.1 note.

**The brake.** A piece with a terminal state stops absorbing shared events: shared
events dated after the *earliest* own terminal stage step are dropped from the
merge. Without it, the plate that broke at bisque would be glaze-fired along with
the rest. Undated shared events pass through — having no place in the order, they
cannot be "after" anything.

**Mixed stage.** `_seriesStageSummary` tallies every member by `qty` plus the
undifferentiated remainder at the series' own stage. One value means the normal dot
indicator; more than one shows the breakdown with counts, since "смесен" alone says
nothing. Outcomes sort last.

**Merging back is not offered.** Splitting records a decision already taken on the
clay. A data-entry mistake is removed by deleting the piece. "Извади от серията"
exists separately: it detaches a piece into a standalone record, keeping its own
events and dropping the shared ones.

### Firing a series, and yield (v1.22.0)

`_runPieces` scans series alongside pieces, so a batch in the kiln is **one row,
not ten**: the shared firing event carries `firingRunId` and speaks for the whole
series. A split member is not listed separately while its series is in the run —
it absorbs the shared event through the merge, so two rows would be the same
fact twice. The section header shows the physical count (`_runRowQty`), which is
the series' `count` for a series row and the member's `qty` for a member.

Attaching, detaching and deleting a run all treat a series exactly as they treat a
piece, including handing the method/temperature back to the event on detach. After
any of these, members are recomputed, since their stage is derived through the
merge but stored on the record.

**Yield** (`_seriesYield`) is derived from outcomes, not a separate field: alive is
whatever has not reached a terminal state. It returns `null` until something has
actually finished, because a batch still in progress has no yield to claim. When
the series itself carries a terminal state, the undifferentiated remainder counts
as finished that way.

### Reverse links (audit, v1.22.0)

- **Run → pieces / series:** attach picker, both in one list. Attaching only links
  *existing* records; a run cannot create a new piece.
- **Run → tests:** its own picker (`openRunTestAttach`), unchanged.
- **Test → pieces:** `t.pieces` is read but **nothing in the app ever wrote it**, so
  the piece's "Свързани тестове" section was permanently empty. It now derives the
  link from the shared recipe — the same relation the test screen already showed
  from its side — while still honouring `t.pieces` if an old record carries it.

### What moves the stage

The stage is derived by `recomputePieceStage()` from the events that move it —
the latest by date wins. Not every event type moves it:

| Event | Moves the stage? | To |
|---|---|---|
| Stage step | yes | the chosen value |
| Firing — bisque | yes | `bisque` |
| Firing — glaze | yes | `fired` |
| Firing — single-fire | yes | `fired` |
| Firing — alternative | yes | `fired` |
| Firing — untyped | no | (won't guess) |
| Decoration | no | — |
| Progress | no | — |

A firing's type comes from its own `firingPurpose`, or from the linked run's
`purpose` when it points at one. Decoration and progress events happen *within* a
state and carry an "at which stage" context — they do not change it; this is
correct, not a gap.

When a piece is at `fired`, the Add/Edit stage dropdown stays available (unlike
the general lock) specifically so `Готово` can be set by hand. Choosing it there
records a real stage step dated today, which then wins over the firing on the next
recompute — so the manual decision survives.

### Процес — the event timeline

Each piece has `events[]`. Event shape: `{ id, type, date, note, photos[], data{} }`

| Type | Meaning | `data` fields |
|---|---|---|
| `stage` | transition to a new stage | `stageValue` |
| `firing` | a firing | `firingRunId`, `wrapping`, or standalone: `method`, `atmosphere`, `firingPurpose`, `temp`, `duration`, `profileId` |
| `decoration` | decoration applied | `technique`, `materialIds[]`, `appliedAtStage` |
| `progress` | photo/note with no stage change | `atStage` |

**Firing methods (13):** electric, gas, wood, raku, чушкопек, pit, barrel,
saggar, sawdust, soda, salt, обвара, other
**Atmospheres (2):** oxidation, reduction
**Decoration techniques (12):** sgraffito, stamp, terra sigillata, engobe, slip,
oxide wash, underglaze, glaze, burnishing, carving, slip-trailing, other

Decoration and progress events carry an optional "at which stage" field, because
the same technique means different things at different moisture states
(sgraffito at leather-hard vs at bone-dry) — and, as noted above, they do not move
the stage. Stage steps and typed firings do (see "What moves the stage").

Firing events carry `wrapping` (bare / foil / saggar / other). This is per piece,
not per firing: bare and saggared work comes out of the same pit unrecognisably
different. It is a decision rather than an observation, which is why it is a
field and not a note.

`recomputePieceStage()` derives the current stage from the events. Pieces without
events get synthetic ones from their flat fields (`synthesizeLegacyEvents`).

Timeline sorting is reverse-chronological, with a tie-break: same-date events
sort by stage order descending, so a bisque firing appears above a leather-hard
decoration recorded the same day.

### Quick-final

When adding a piece that is already finished, the modal offers a collapsed
section for firing method / atmosphere / purpose and a decoration technique. On
save these become real events, unlinked to any firing run. This supports
retrospective entry — recording a piece whose history was never captured.

### Quick entry (v1.47.0)

„+ Ново изделие“ (catalog, „Моето ателие“, a material or a recipe) opens the piece
modal in a compact mode with two entries: **„Започвам ново“** (name, clay, count,
date, photo) and **„Вече изработено“** (+ the real stage, the stage date and a note,
saved as one dated stage step; „Изпечено“ asks the firing type and is saved as one
firing step without a run). Same record and same save as the full form;
„Подробно въвеждане“ shows every field. Details in the v1.47.0 note above.

### Add-piece modal

Two-tier:

- **Always visible:** photo, name*, clay (+add new), stage, date
- **Collapsed under "Допълнителни детайли":** type, technique, glaze/recipe (+add
  new), bisque temp, glaze temp
- Auto-expands on edit if any secondary field has a value

The stage dropdown is disabled, with an explanatory hint, when the piece has
stage events — see the single-owner rule (§2).

### List

Collapsible filter panel with an active-filter count badge. Filter by stage
chips; sort by name or date. Search across name and type.

---

## 4. Рецепти (Recipes)

Glaze recipes — mixtures that get **applied** to a surface.

### Entity

```
id, name*, photo, temp, cone, glazeType, notes,
recommendedFiringProfileId, fav, ingredients[{matId, pct, add?, srcName?, srcId?}],
lineageId, version, versionNote, source?
```

- `add: true` — an **additive** above the base (Glazy's `Additional`). The Σ shown
  everywhere is the base only; additives are listed apart. Grams of an additive are
  its percent of the dry base, so a 1000 g base with +8 % rutile weighs 1080 g.
- `srcName`, `srcId` — the ingredient's name and id in the source (Glazy), kept when
  it was linked to a material with another name.
- `source` — where an imported recipe came from: `{kind:'glazy', id, url, author,
  authorId, created, modified, type, state, subtype, cone, surface, transparency,
  country, atmospheres[], description, analysis{oxide: %}, importedAt}`. Shown in the
  detail as „Източник“, read-only. The oxide analysis is Glazy's, for reference;
  Глина does not recalculate it.

### Import and export (v1.52.0)

**Import** („Внос“ in the recipes catalog) reads a Glazy YAML file — one or many
recipes — or a file exported from Глина (YAML or JSON). Nothing is written until
„Внеси“ in the preview. Per ingredient:

- an **exact** name (case and bracket-insensitive) or a **remembered** other name
  (`material.aliases`) links by itself;
- related names (e.g. Silica → silica flour or quartz flour; EP Kaolin → kaolin)
  are only **candidates** and wait for a choice; materials that are chemically
  different (a frit for Gerstley Borate, sand for silica, a ready-made glaze) are
  never offered;
- the default for anything unresolved is **name only** (`matId: '__c'`); the other
  choices are any material or **a new Wishlist material** (no stock);
- choosing a material for a non-exact name offers „Запомни“ — the source name is
  added to that material's `aliases`, so the next import links it by itself.

A recipe already imported (same Glazy ID, or the same Глина id for Глина files) is
skipped; if Glazy's `Date Modified` is newer, it can be imported as a **new version**
of that lineage. Nothing existing is overwritten; stock never changes.

**Export** (recipe detail → „Износ“) writes one recipe: **JSON** — the full record
with the photo (`format: 'glina-recipes'`); **YAML** — Glazy's keys at the top level
plus a `Glina` block with the fields Glazy has no place for, no photo. Both import
back without loss of the recipe's fields. The full backup is unchanged.

### Versions

A version is a **separate recipe record with a lineage**, not a nested structure.
Because tests point at `recipeId` and every version has its own id, a test made
against v1 keeps describing v1 permanently. The test model needs no version
awareness at all.

- `lineageId` groups versions; `version` is 1, 2, 3…
- Legacy recipes have neither field and read as `lineage = own id`, `version = 1`.
  The fields are stamped in when a second version is first created.
- The list shows one row per lineage — the latest version, badged `v3`. A
  "Всички версии" filter chip reveals the rest. The recipe detail lists the whole
  lineage with dates, test counts, and version notes, each clickable.

**The guard.** On save, if the composition changed *and* tests point at this
recipe, a confirmation offers to save as a new version instead, so the existing
tests keep describing the mixture they were made with. It fires only when both
conditions hold: editing notes, name, or temperature is unaffected, as is
changing the composition of a recipe with no tests. Ingredient comparison is
order-insensitive and numeric.

A version can also be branched by hand from the recipe detail.

"Дублирай" remains distinct: an independent copy with a new lineage, for starting
from an existing recipe to make a different glaze.

### Other features

- **Batch calculator** — enter a batch size (the dry base) in grams, get each
  ingredient's weight; additives are added on top (base, additives, total).
  Read-only, non-destructive.
- **Stock check (v1.53.0)** — with a batch entered, each ingredient shows how it
  stands against its material's stock (grams): *enough* (and what is left),
  *not enough* (and how much is missing), *amount not entered* (empty stock is not
  zero), *Wishlist — not in the studio*, or *no material*. A summary counts them and,
  only when every ingredient is linked and every amount is known, gives the largest
  dry base the stock allows and which material limits it. The same check is in
  „Приготви“. It only reads: stock changes by editing the material or by saving a
  batch (v1.55.0).
- **Batches (v1.55.0)** — one batch is one real mixing, stored on the recipe as
  `recipe.batches[]` {id, date, base, items[{matId, name, pct, add, plan, g, dev}],
  dry, water, sg, use (dip|brush|spray), extras, notes, left (full|half|low|empty),
  leftG, deducted[{matId, g}]|null, createdAt, updatedAt}. Made from „Приготви“:
  tapping an ingredient's grams takes the really weighed amount (marked when it
  differs from the plan); „Запиши партидата“ opens the batch form. Taking the
  ingredients out of stock is on by default and previewed per material: unknown
  stock or Wishlist is left alone, a shortfall takes what is there; what was taken
  is stored and offered back when the batch is deleted. Editing a batch never
  deducts again. The batch keeps its own composition, so later recipe edits do not
  rewrite it and repeated mixing needs no new version. „Дублирай“, new versions and
  recipe export do not carry batches. The recipe detail lists batches (newest
  first) with a one-tap „left“ switch; the catalog marks recipes with a batch that
  is not used up („в наличност“) and filters by it. Logic: `domain/batch.js`.
- Favourites flag with a favourites-only filter
- Links to a recommended firing profile
- Filter by temperature band; sort by name

---

## 5. Материали (Materials)

Nine tabs.

### Categories

| Value | Label | Icon | Notes |
|---|---|---|---|
| `clays` | Глина | 🏔 | commercial clay bodies |
| `base` | Базова суровина | 🧪 | kaolin, quartz, feldspar, grog… |
| `ox` | Оксид / Оцветител | 🎨 | |
| `glaze` | Готова глазура | ✨ | ready-made |
| `engobe` | Ангоба | 🎭 | |
| `underglaze` | Подглазурна боя | 🖌 | |
| `raw` | Суровина (дива глина) | ⛏ | wild-dug, unprocessed |
| `mass` | Маса | 🧱 | composed clay body |
| — | Wishlist | | a flag, not a category |

### Common entity

```
id, name*, cat, formula, brand, stock, alertAt,
notes, photo, wishlist, cost, costUnit, chem, aliases?
# aliases (v1.52.0) — other names, e.g. ["EP Kaolin"]; edited in the form, used by recipe import
```

- `stock` in grams, with an `alertAt` low-stock threshold and a ⚠️ badge. Stock is
  edited by hand only — nothing in the application changes it.
- `cost` + `costUnit` (g / kg / L / ml / бр / m / other), currency fixed to EUR
- Category-conditional fields: clays get `fireBisqueTemp` / `fireGlazeTemp`;
  glazes get their own block
- Search, filter (low stock, wishlist), sort

### 5.1 Суровина (raw material)

Models wild clay dug from a specific place, which is itself an experiment before
it can become a material.

**Identity** — `raw: { location, coords, date, weight, geonotes }`
Origin, coordinates, extraction date, initial dry weight, and free notes for
geology, legal status, and layer descriptions. Distinct layers from one dig are
recorded as one batch with notes, not as separate records, because they are
processed in parallel.

**Process biography** — `raw.events[]`, a simplified timeline distinct from piece
events; the fields are too specific to share.

| Type | Icon | `data` fields |
|---|---|---|
| Добиване | ⛏ | `weight` |
| Диагностика | 🔬 | `vinegar` (strong/weak/none — carbonate test) |
| Промивка | 💧 | `washNum`, `ratio`, `ppmBefore`, `ppmAfter`, `settleHours`, `waterTemp` |
| Пресяване | 🕸 | `mesh`, `weightBefore`, `weightAfter`, `observations` |
| Отлежаване | ⏳ | `method`, `duration`, `consistency` |

Each event also has date, note, and up to 5 photos. The timeline is reverse-
chronological with a compact per-row summary (e.g. "Промивка #3 · 7000→5020 ppm ·
1:3 · 24ч утаяване").

**A raw material is not selectable** as the clay of a piece or a test. It must
first become a маса (§5.2). The reason: one dug batch can feed several different
bodies, so it cannot simultaneously *be* the plain version and the version with
grog. A button on the raw-material detail opens the маса modal pre-filled at 100%,
making the plain case two clicks.

### 5.2 Маса (clay body)

A маса is a **material that knows what it is made of**. Because it is a material
with a category, it appears in clay pickers automatically; the only accommodation
anywhere is `cat==='clays' || cat==='mass'`.

```
blend: {
  components: [ { ref: 'mat:<id>' | 'rec:<id>', pct }, … ],
  mixDate, readyDate
}
```

- **Components** may be any material — raw, commercial, base, oxide, engobe,
  underglaze, ready glaze, another маса — or a recipe. Grouped by category in the
  picker.
- **Recursion is free.** A component may be another маса, because a маса is a
  material and components are material references. "Take T2 and add 5% oxide"
  needed no new code.
- **Cycle guard.** `_massContains()` walks the blend tree; anything that would
  create a cycle, directly or indirectly, is excluded from the picker, as is the
  маса itself.
- **Percentages are advisory.** The sum is displayed live (✓ at 100, ⚠
  otherwise) but never blocks saving — additions "on top" are real practice.
- **No stock.** A маса has composition and dates, not inventory.
- Component rows in the detail link through to the component's own detail, so a
  body links back to the wild clay's washing history.

### Naming rationale

The module is called **Маса**, not **Смес** ("mixture"), because Рецепти are
already mixtures. The split is clean and professionally accurate:

- **Рецепти** — mixtures you *apply* (glazes)
- **Маси** — mixtures you *form* (bodies)

Oxide-stained clay is a маса. There is no third module and no planned merge.

---

## 6. Тестове (Tests)

A test has a **kind**: `glaze` (the original) or `body`. Legacy tests have no
`kind` field and read as `glaze`.

### Common fields

```
id, kind, date*, temp, hold, firingProfileId, firingRunId,
rat, notes, photos[] (max 5), updatedAt
```

Temperature and hold are required for glaze tests. For body tests both are
optional — a plasticity test is a bent coil, not a fired tile.

### Glaze test

```
recipeId, materialId, clay, glazeLayers, flow, surf, def
```

- **Flow:** low / medium / strong / very strong
- **Surface:** matte / satin / gloss / crystalline / textured / raw-underfired
- **Defects:** none / pinholes / cracks / crawling (peeling) / crawling /
  unsettled quartz / blisters
- **Rating:** 1–5 stars

The recipe is named with its version wherever it appears (§4).

### Body test

```
bodyRef, body: {
  plasticity, plasticityNote,
  shrMarked, shrDry, shrFired,
  poroDry, poroWet,
  color, deformation, sound, limePopping, limeNote,
  longTerm, longTermDate
}
```

| Field | Entry | Derived |
|---|---|---|
| Plasticity | poor / fair / good / excellent + note | — |
| Shrinkage | marked / dry / fired lengths in mm | wet→dry %, dry→fired %, total % |
| Porosity | dry and 24h-soaked weights in g | water absorption % |
| Colour | text | — |
| Deformation | none / slight / moderate / severe | — |
| Sound | ringing (vitrified) / dull (porous) / cracked | — |
| Lime popping | none / slight / severe + note | — |
| Long-term | date + note (scumming, cracks) | — |

Percentages are computed live as the measurements are typed.

**Granularity:** one test record per specimen per condition. A body tested at four
temperatures is four records; plasticity, having no temperature, is its own.

### Filters

Kind (✨ Глазурни / 🧱 На маси, mutually exclusive), defect presence, rating,
temperature.

---

## 7. Изпичания (Firings)

Two tabs: **Изпичания** (runs) and **Профили** (profiles).

### Профил — the programme

A reusable template. It has not happened; it can happen many times.

```
id, name*, type (bisque/glaze/other),
ramps: [ { rate °C/h, to °C, hold min }, … ],
notes, updatedAt
```

The programme is an **arbitrary list of ramp segments** (v1.16.0). Each segment is
a climb rate, a target temperature, and an optional hold at that target. Legacy
profiles carried a fixed `ramp1Rate/ramp1To/ramp2Rate/ramp2To/holdMin` shape;
`_fpRamps()` reads them as a two-segment array on the fly, so old data works
unchanged and is rewritten to the array form on first save.

**Derived values.** `_fpPeak()` is the highest `to` across segments. `_fpDuration()`
computes the total programme time — each segment's climb time (`|to − from| / rate
× 60`, starting from 20 °C ambient) plus its hold — and marks the result
approximate when a segment lacks a rate.

**The curve.** Both the profile modal (live, while editing) and the profile detail
render an SVG of temperature against time, drawn from the segment array, with the
computed total duration beneath it. Only the *profile* is drawn — a firing run
stores just peak and hold, not a per-minute curve, so the run has no curve of its
own.

Referenced from recipes (recommended profile), tests, firing runs, and firing
events.

### Изпичане — the event

A firing that happened: once, on a date, with these pieces in it.

```
id, name, date*, method*, atmosphere, purpose,
firingProfileId,                    ← what was planned
peakTemp, holdMin, cones,           ← what actually happened
fuel, additives[], duration,        ← non-electric only
notes, photos[]
```

The profile records the intent; the run records the outcome.

**Additives** are either a material reference (`mat:<id>`, from stock) or free
text, in one list — the same shape decoration materials use. Copper carbonate
comes from the materials module; banana skins are typed. Fuel and free-text
additives autocomplete from previous runs.

**The run does not store its pieces.** `_runPieces()` scans pieces for firing
events carrying this `firingRunId`, following the derived-not-duplicated rule
(§2). Three consequences fall out of that choice:

- Attaching a piece is one field on an event that already exists, so a
  quick-added piece is adopted rather than copied
- There is no reverse direction to keep in sync, because nothing stores it
- Deleting a run detaches rather than cascades: events keep whatever they hold on
  their own

**Linking.** When a firing event has a `firingRunId`, the event's own method,
atmosphere, temperature, and purpose are deleted, not hidden — the run answers for
them (§2). Timelines read through. Unlinked events, including all legacy ones,
behave exactly as before.

Tests may also carry an optional `firingRunId`.

---

## 8. Библиотека (Library)

A personal knowledge base plus the settings drawer.

**Content.** Articles with `{ id, num, cat, title, sub, content }` where content is
HTML. Ships with built-in reference guides (ceramic technology, clay types, glaze
chemistry, raw materials, firing types, temperature curves, effects,
recipes/testing, ash glazes, Japanese ceramics). User articles can be added,
edited, and deleted. Built-ins are locked (v1.25.0): they are copied to be edited,
and missing ones can be restored.

**Where the built-ins live (v1.30.0).** `seed/guides.json` — about half of what
used to be `index.html`. It is read at boot and cached by the service worker with
the rest of the app, so it works offline. It matters only for a new install (the
library is seeded once, into `atelie_userlib`) and for restoring missing guides. If
the file cannot be read (first open with no network), the library is left
untouched — nothing empty is saved — and the next open seeds it.

**Also housed here:**

- **Backup** — export the whole database as a JSON file (`schemaVersion`, now 6 —
  including firingRuns since v1.17.0 and series since v1.20.0); import to
  restore. Import **replaces**; it does not merge. A guard warns when the imported
  file is older than the latest local change. A staleness reminder (v1.17.0) shows
  in this panel when the last export is over a week old, or 25+ changes have
  accumulated, or the device has no backup yet.
- **Място на устройството** — storage diagnostics in plain language: space used,
  a semantic free-space verdict (plenty / medium / low), a breakdown by data type,
  and cleanup actions for pre-migration snapshots and oversized photos.

---

## 9. Cross-cutting behaviour

**Nested add.** From within a piece or event modal, a new clay / glaze material /
recipe / decoration material can be created without losing work in progress.
Implemented via `_nestedAddCallback` plus an edit-ID save/restore, and a z-index
boost so the nested modal renders above its parent.

**Android PWA photo handling.** Returning from the native file picker can suspend
the PWA and lose the read. Mitigated with a retry-once mechanism, an immediate
`e.target.value=''` to release the Android file lock, and a 50ms deferred
processing step.

**Android back button.** History API integration — back closes a modal or detail
rather than the app.

**Validation.** Name required on most entities; dates and positive numbers
validated with focus-on-error. Toast feedback throughout.

**Backward compatibility.** Every version reads data written by every previous
version. New fields are optional; legacy values are normalised on read.

**Edits merge, never rebuild (v1.29.0).** Every save function builds the record
from its form and then merges it into the stored one with `_mergeEdit`. `_EDIT_OWNS`
lists, per form, the fields that form owns. Owned fields come from the form —
including clearing: an owned field the form does not return is removed, exactly as
before. Every other field of the stored record survives. The same rule applies one
level down (`event.data`, `test.body`, `material.raw`, `material.chem`,
`mass.blend`). A new form field must be added to its owned list, or it cannot be
cleared. This is what lets new fields (kiln positions, piece codes) be added without
every older form erasing them.

**Deploy validation.** `sh tests/check.sh` runs every layer; each exists because
something got through without it:

1. `validate.js` — syntax; every `getElementById` target exists; every called
   function is defined (module exports count); geometry at phone width (44 px
   targets); modules exist, parse, and are in the offline cache.
2. Versions — `APP_VERSION` and `CACHE_NAME` are both ahead of the previous
   release, and the three documents name the current version.
3. Unit — the pure module functions against hand-worked values.
4. Golden — the real app in Chromium (Playwright, real IndexedDB) boots fixed
   archives (representative, legacy shape, fresh install, any private archive in
   `tests/fixtures/private/`, never committed) and everything derived — stages,
   merged timelines, run lists, yields, versions, shrinkage, curves, backup shape,
   the rendered list — must equal the stored snapshot; reopen gives the same;
   export → import round-trips; a missing guides file or module is handled safely.
5. Edits — for 13 kinds of record, an edit saved unchanged changes nothing; an
   unknown field (top-level and nested) survives; a cleared field is removed.
6. Migrate — schema stamp, snapshot, once-only, failure restores, expiry, rollback
   to each release in `tests/previous/` and forward again. Also: every record of a
   private archive survives an unchanged edit.
7. Screens — 25 screens, tabs, details and editors show the same text as the
   previous release.

---


## Drive sync (v1.54.0)

Optional, off by default, per device. The Backup panel shows it only when the
installation has an OAuth client ID (`GDRIVE_CLIENT_ID`).

- **Transport** (`core/gdrive.js`): Google Identity Services token in memory,
  scope `drive.appdata` (the app's hidden folder only). One file
  `glina-state.json` with `appProperties` {savedAt, device, total, appVersion};
  before each upload the current one is copied to `glina-state.prev.json`.
  Resumable upload (archives with photos exceed 5 MB). The Google library is
  loaded on the first Send/Take, never at start — the app stays offline-first.
- **Send** uploads the same payload as the archive (incl. kiln-plan photos).
- **Take** restores through the same path as file import (`_restorePayload`).
- **No merge.** `domain/sync.js` decides what would be lost and the app asks:
  Send — Drive holds a version this device has not taken; far fewer records here.
  Take — unsent changes here (counted per save since the last Send/Take; unknown
  right after turning sync on); far fewer records in Drive; data from a newer app
  version. Take of the same version does nothing. Collapsed data is never sent.
- **State** (localStorage): `atelie_sync` {on, last.remoteSavedAt, lastOp, lastAt,
  remote} and `atelie_sync_changes`. Turning off forgets these; the data on the
  device and in Drive stay.
- A successful Send/Take also resets the backup reminder (the data exists off the
  device).

## 10. Non-goals

Named so they are not mistaken for gaps:

- **No commerce** — no sales, customers, orders, commissions, pricing of finished
  work
- **No scheduling** — no kiln calendar, no reminders, no deadlines
- **No multi-user** — no accounts, sharing, or permissions
- **No automatic cloud sync** — data lives on the device. Optional hand-over
  through the user's own Google Drive (v1.54.0, below); export/import and the
  auto-archive file stay
- **No framework migration** — vanilla JS is a constraint, not an oversight

---

## 11. Known trade-offs

- **Import replaces rather than merges.** Moving work between devices requires
  strict serial discipline: export from A, work on B, import back to A, with no
  edits to A in between. The staleness guard catches the obvious mistake but not
  the subtle one.
- **Photo limits are inconsistent** — 5 for some entities, 1 for others, with no
  principle behind the split.
- **Рецепти and Маси are structurally similar** — both are
  components-with-percentages. Kept separate deliberately; the duplication is
  conscious.

For what is planned, deferred, or rejected, see [`ROADMAP.md`](ROADMAP.md).
