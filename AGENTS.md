# AGENTS.md: ReMagX web rewrite

Guide for anyone (human or AI agent) working on this repository: the rules, how to work, and a
checklist of what is done and what is still open. Keep the checklist current: tick items in
the same commit that completes them.

## What this is

A browser-local rewrite of **ReMagX** (resonant magnetic X-ray reflectivity: simulate and fit
thin-film multilayers). The legacy program is a Windows C++/Borland application (ReMagX 2.6,
local copy in `old/`, not in git). The new app is a static website: React + TypeScript UI,
numerics in WebAssembly compiled from the ported legacy C++ core; final acceptance remains open.

- Live site: https://s-macke.github.io/ReMagX/ (deployed from `main` on every push)
- Original project: https://remagx.org/
- Production build: **real WASM engine** (D-39 supersedes D-33's mock deployment). Pages publishes only after all CI gates pass. The production worker and static build use the real core; full-engine acceptance remains open. Unsupported operations never fall back to the mock. Production segmentation, element calculations and profiles use the D-41 full-double standard error-function lookup.

## Source of truth

Read these before deciding anything non-trivial. On ambiguity, the decision journal wins.

- `docs/brainstorm/2026-10-15-remagx-web-app-refactoring/spec.md`: design, acceptance criteria (AC-n), boundaries
- `docs/brainstorm/2026-10-15-remagx-web-app-refactoring/decisions.md`: facts (F-n), decisions (D-n), open questions (Q-n)
- `docs/analysis/legacy-reMagX3-analysis.md`: analysis of the legacy code

AGENTS.md holds only the rules and the checklist; the reasons and details are in the journal.
New decisions are appended to `decisions.md` (never rewrite history: mark entries `REFUTED` or
`superseded-by D-m`). If a new decision changes a rule or a checklist item here, update this
file in the same commit.

## Rules

### Always
- Keep original legacy sources unchanged; place build adapters and generated artifacts outside the source tree.
- Use **double precision** for all numerics; no float, long double or arbitrary precision (F-3). Do not emulate legacy float rounding; production error-function generation uses a full-double standard function (D-41).
- Use **descriptive English names** in new code. Never carry over legacy or IDE-generated
  identifiers (`Button1Click`, `TFrame4`, `Edit17`, `Schicht`, `RechenHilfe`, …). Legacy names
  appear only in import mappings, traceability comments and the user-visible Lua script API (D-34, D-22).
- Keep **domain logic in `app/src/model/`** (pure functions, unit tested). React components only
  display state and dispatch actions.
- Follow the **legacy UI concepts and terms** (window layout, tab and section names, menus) in a
  modern layout (D-16, D-18).
- Keep the legacy **hc = 12398.326 eV·Å** for energy↔wavelength conversion (F-34).
- Run all calculations through **`ComputeService`** and the compute worker; the UI never calls
  physics code directly (D-12, D-39).
- The native file format is the **versioned JSON project**; legacy `.all` files are import-only
  and never written (D-8). Projects saved with Levenberg-Marquardt or Evolution import as Simplex
  with a note in the import report (D-27).
- Work **step by step**: one coherent change per commit, all checks green, push to `main`
  (which deploys the site). Update this checklist with the change.
- Before committing, require passing `npm test`, `npm run lint` and `npm run build` in `app/` (the build includes the type check). Reuse passing results for unchanged relevant inputs; do not rerun merely to commit.
- Choose additional checks according to the testing rules below. When `.all` import logic changes, also run the corpus test (see Commands).

### Ask first
- Before adding features outside the agreed scope (spec "Out of Scope", D-25).
- Before loosening a golden-test tolerance or adding an exception (D-29).
- Before deviating from legacy physics, even where legacy looks wrong (D-29).
- Before changing user-visible Lua script globals or their meaning (D-29).

### Never
- Commit **Numerical Recipes** code or code translated from it (licence; optimizers are
  rewritten from the published algorithms, D-32).
- Add dependencies whose licence is **incompatible with GPL-3.0** (D-31).
- Commit the **private test corpus** or other research data (D-20), or the legacy `old/` tree (D-30).
- Tune or test the **mock engine** against legacy numerics; it is a plausible stand-in only (F-35).
  Legacy-exact results are required only of the real WASM engine (AC-5, D-23).
- Silently drop data when importing legacy files; everything unhandled goes into the import report.
- Make Docker mandatory: it is only an optional reproducible build; the product is a static site (D-19).

## Testing: scope and repetition

- During development, run the tests affected by the change. Do not run the complete
  suite after every edit or experiment.
- Run broad original-reference/corpus comparisons when numerical algorithms or data
  preparation change, or when a specific unresolved failure requires them. A UI,
  documentation or unrelated infrastructure change does not by itself justify them.
- For UI/worker changes, select relevant Chromium integration tests. Use the complete
  browser suite when shared behavior or release validation warrants it.
- Reuse completed checks while their relevant source, inputs, build artifacts and
  configuration remain unchanged. Repeat or broaden checks only after a relevant
  change, a failure, or a concrete unresolved concern; state the reason.
- Run expensive builds, browser suites and private-corpus comparisons sequentially
  to avoid resource contention and misleading timeouts. Poll an existing live run;
  do not start a duplicate because it is slow or temporarily silent.
- For documentation-only edits, inspect the diff and run `git diff --check`; do not
  launch numerical or browser comparisons. The pre-commit baseline above still applies.
- Keep D-23/D-28 tolerances and acceptance requirements unchanged. Targeted checks
  establish only their tested scope; unavailable references and incomplete runs
  remain explicitly unverified. Report checks actually performed and material gaps.

## Commands

```sh
cd app
npm ci                    # install; build the WASM core first (see README)
npm run dev               # dev server
npm test                  # unit tests (vitest)
npx tsc -b                # type check only (also part of the build)
npm run lint              # oxlint
npm run build             # static site in app/dist
node scripts/export-project-schema.mjs --check # native schema matches web model/defaults
npx playwright install --with-deps --only-shell chromium  # browser-test setup
npm run test:e2e           # Chromium headless against app/dist (build first)
CORPUS_DIR=/path/to/corpus npm run test:corpus   # strict private corpus gate; never skips
```

The **test corpus** is the set of legacy projects in `old/reMagX3` (mainly `examples/`, plus
`Tutorial/` and `bin/`): private, git-ignored, copied along with the folder. Use
`CORPUS_DIR=../old/reMagX3`; all 99 files must import. Further legacy files from the user go
there or into another private folder (D-20); never into git. `test:corpus` fails for an unset,
missing or empty corpus and rejects symbolic links. Test titles use stable numeric IDs; parser
diagnostics and private paths are withheld. The ordinary public `npm test` run skips the corpus
only when `CORPUS_DIR` is entirely unset. An explicitly empty value fails.

Inventory commands (from the repository root; Python 3.10+, no Wine or dependencies):

```sh
tools/inventory/check                            # committed inventory, also checked in CI
tools/inventory/check --legacy-root old/reMagX3    # additionally verify local source freshness
python3 -m unittest discover -s tools/inventory -p 'test_*.py'
python3 tools/inventory/inventory.py report
```

See `tools/inventory/README.md` for regeneration and classification rules. The inventory
contains only GUI metadata; the legacy tree and research data remain private.

## Working with the user

- Work in small steps and get the user's OK before starting the next step; report what was done,
  what was verified and what was not.
- Put decision questions to the user in plain language with the options and their consequences,
  and your recommendation. When asking through a dialog, put the content the user must judge
  into the options themselves (or a file whose path is named): text written just before the
  dialog is hidden by it.
- Before building a legacy feature, look up how the legacy program actually does it
  (`old/reMagX3/client/*.dfm`, `Unit1.cpp`, `shared/`) instead of guessing from screenshots.

## Environment and handoff

- **Legacy sources** are in `old/reMagX3` (629 MB, git-ignored, never committed; D-30). A plain
  `git clone` does not contain them: copy the folder along (e.g. rsync the whole project).
  Important parts: `client/` (Borland GUI: `Unit1.cpp`, `*.dfm`), `guidll/` (more forms),
  `shared/` (numerical core), `examples/` and `Tutorial/` (legacy projects), `bin/` and the
  release zips (Windows binaries).
- **Legacy program under Wine** (reference output, AC-6): copy `old/reMagX3/bin/ReMagX_Terminal.exe`
  with `ReMagX.dll` and the DLLs from `old/reMagX3/bin/` and `old/reMagX3/remagx-terminal/` into an
  empty folder together with a project and its `.db`/`.m` files, then run
  `WINEDEBUG=-all wine ReMagX_Terminal.exe -refl default.all`. It prints `qz R` lines with only
  7 significant digits and is version 2.3.1 (F-12).
- **Browser checks** of the built app: `tools/browser-check/` (headless Chrome via DevTools).
- **Pushing** to `origin` (git@github.com:s-macke/ReMagX.git) needs SSH access to the repository;
  every push to `main` deploys the site.
- Node 22+ is needed for the app and the browser-check scripts.

## Code map (`app/src`)

| Path | Contents |
|---|---|
| `model/` | Project schema (`project.ts`, zod), defaults, layer/slab/dataset editing, fit targets, presets, units, script snippets |
| `import/` | Legacy `.all` importer with report, optical-constant tables, ASCII data import/export |
| `compute/` | `ComputeService`, production real-WASM worker and Lua integration; mock retained for development/tests |
| `state/` | App state reducer with undo history, contexts, hooks (`useCalculation`, `useFitRunner`, `usePersistence`, `useEditProject`), IndexedDB autosave and material library |
| `ui/` | Components: menu bar, toolbar, layer table, plot (uPlot), mode panel, side panel with sections, dialogs, script window |
| `../test/` | Legacy fixtures (`default.all`, Tutorials) and the corpus test |

## Checklist

Current working list, structurally reconciled 2026-10-24. This section is the source
of truth for remaining work; the [historical checklist and migration map](docs/analysis/checklist-history-2026-10-24.md)
retain all previous records and detailed evidence. Do not treat historical "remains
open" wording as extra tasks. The [decision journal](docs/brainstorm/2026-10-15-remagx-web-app-refactoring/decisions.md)
wins on scope; the [spec](docs/brainstorm/2026-10-15-remagx-web-app-refactoring/spec.md)
retains the acceptance criteria. The external D-33 plan was unavailable at its
recorded path and its Steps 0–8 have not been verified.

### Meaning of completion

- **Implemented:** the stated workflow exists and has targeted functional evidence.
  This does not establish complete original-project or numerical acceptance.
- **Implementation complete:** all I-items are resolved and each applicable S-item has an
  explicit decision plus its required implementation, or an approved exclusion
  with clear handling. Newly discovered concrete gaps get their own task here;
  do not reopen vague "complete the engine" umbrella tasks.
- **Accepted:** the relevant A-items have recorded results and the user has reviewed
  representative real examples. Unavailable references remain unverified. Final
  manual review does not silently waive AC-4/5/6/9 or replace their tolerances.

Per D-40, finish usable workflows first, then conduct final numerical/corpus and
optimizer-quality review. D-23 remains 1e-10 relative + 1e-15 absolute; D-28 retains
its fit-quality criterion. D-40's provisional log10-reflectivity/asymmetry review
criteria, low/zero-reflectivity treatment and example selection must be confirmed
at final review; 1e-8 is not an agreed cutoff. D-41 requires full double precision
without deliberate rounding. Checklist totals are not progress percentages.

### Implemented workflows — final acceptance tracked separately

| Area | Implemented scope | Remaining home |
|---|---|---|
| Production compute | Real WASM through ComputeService/worker, no mock fallback; double-only lookup (D-39/D-41) | I4, A2, A5 |
| Simulation | Parratt, Matrix/Visnovsky and Zak; compound/element qz and energy paths; beams, analyzer, asymmetry, angular/energy resolution | A2 |
| Layers and profiles | Adaptive segmentation, multi-row layer conversion with preview/application/undo, element density, optical/magnetic profiles and spectra | S1–S3, A2 |
| Optical tables | Imported scalars/tensors, Chantler fallback, approved 277-row Uranium data; complete .F assignment to the selected element (D-37/38/45) | I4, A2 |
| Fitting | Clean Simplex/annealing, bounds, Q regularization, weighted datasets and scripted qz/energy/mixed fits | I4, A3 |
| Lua | Worker execution, persistent hooks, output/line errors, project APIs and cancellation; CalculateReflectivity/GetError explicitly excluded (D-43/D-49) | I2, I3, A5 |
| UI and files | Legacy project import, JSON save/load, autosave, editing/undo, plots, all-dataset Summary, fit controls and error/recovery dialogs | A5 |
| Native tools | Unchanged original 2.6 reference build; separate public full-double terminal: .all/JSON, -refl, -dicrefl, -fit, -convert, -v; clean optimizers and installation/licence packaging | I1, I3, A1, A4, A5 |
| Regression infrastructure | Public native/WASM and Chromium checks, source inventory and double-precision gates; private comparison tools available locally | S8, A1–A5 |

These are bounded functional statements backed by the historical evidence, not
claims that every imported project works. No implementation is newly claimed by
this documentation change. Maps/-map remain later scope; Fourier is excluded by
D-44 and has been removed (I1).

### Concrete implementation work

Work in this order unless a user decision changes the priority. For every change,
use the targeted checks and reuse rules above; no new broad numerical sweep is
required merely to close a documentation or UI task.

- [x] **I1 — Remove Fourier (D-44).** Remove controls and web/native calculation/fit
  execution paths. Keep old JSON/.all projects readable and explicitly report
  active old Fourier settings; do not silently change their meaning. Update affected
  inventory/tests/docs. Done when no product workflow invokes Fourier and old-file
  handling is verified. Kernel/history cleanup is part of this same task.
  Completed 2026-10-25: controls, transform/rendering paths, native/WASM kernel and
  export removed. Legacy JSON keeps its compatibility field and active settings
  reject explicitly; the UI offers undoable removal. Existing .all import/report
  handling is unchanged. Focused Chromium load/remove/undo/save passes, as do 534
  app tests, lint/build, 371 native/WASM terminal comparisons and precision/inventory
  checks. Historical original-only diagnostics remain separate from the product.
- [x] **I2 — Preserve double coefficients in generated Lua (D-41).** Remove the two
  `toFixed(10)` serializations of beta/delta and betam/deltam in scriptSnippets.ts.
  Done when generated executable numbers round-trip the computed double, including
  small ratios, with a focused regression check; do not round stored numerics.
  Completed 2026-10-25: shortest round-tripping coefficient literals replace fixed
  decimals; -0 uses a floating Lua literal. Seven focused generator/actual-Lua
  checks pass, including tiny/subnormal/large values, signed zero, unchanged layer
  selection and caller state. App regression baseline, lint and build pass.
- [x] **I3 — Agreed Lua API audit and resulting gaps (D-22/D-43/D-49/D-50).**
  The [API audit](docs/analysis/lua-api-audit-2026-10-25.md) accounts for all 15
  original function registrations, 39 initialized arrays, 18 element methods and
  five hook globals. GetError is explicitly excluded and reports a named source-line
  error in web/native bindings; ordinary chi-squared and fitting remain available.
  Array indices, sizes and type IDs now use original nearest-integer/ties-to-even
  conversion, including numeric strings. Nonfinite values, signed-32-bit overflow
  and invalid accesses fail explicitly. Element/slab truncation and stored double
  values remain unchanged. Focused negative/tie/boundary/value-preservation tests,
  native/Wasmoon parity and actual Chromium checks pass. Full original-script and
  standard-library acceptance remains A1/A2/A5; CalculateReflectivity stays excluded.
- [x] **I4 — Resolve unspecified capability gaps.** Replace the old claims of
  "remaining core extraction", "unsupported table kinds" and "remaining fit
  parameters" with a source/inventory-to-production-route audit. Include magnetic
  profile application, accepted optical formats, fit targets/regularization and
  native CLI routing. Done when each in-scope route has an implementation reference
  and targeted evidence, or a named concrete follow-up here. An inventory label
  alone is not runtime evidence. Existing S/A records must not be duplicated.
  Completed 2026-10-25: [production capability audit](docs/analysis/production-capability-audit-2026-10-25.md)
  maps all six original table formats, all 28 fit-target IDs, magnetic-profile
  composition, worker dispatch and native command paths to implementation/evidence.
  The concrete new gap is I5; existing I3/S/A obligations remain separate.
- [x] **I5 — Reject deferred fit targets before evaluation (D-25).** Web worker,
  standalone preparation and optimizer entry, plus native CLI and fit-objective
  construction, reject betaKramersKronig/deltaKramersKronig and
  electronEscapeDepth/electronGain with named deferred-feature guidance before
  optical/script preparation or objective evaluation. Imported target metadata
  remains unchanged; no TEY or Kramers-Kronig physics was added.
  Completed 2026-10-25: focused worker/model checks cover both optimizers, unchanged
  projects and supported-fit recovery. The native CLI gate covers eight named early
  rejections and two supported fits with unchanged input files; it runs in Pages CI.
  App tests, lint/build, native compilation and the precision gate pass. No broad
  private-corpus or numerical-accuracy sweep was repeated.


### Decisions and dependent work

No option below is approved by reorganizing this list. Once decided, implement and
verify that decision before checking the item, or record the approved exclusion
and its user-visible handling. Preserve the original source tree throughout.

- [x] **S1 — Spline first usable knot (D-46).** Native/WASM return the stored
  ordinate at the second stored knot instead of the original undefined read. Focused
  endpoint/neighbor and additive/multiplicative checks pass, as do defined original
  profile comparisons and the public native/WASM gate. CI exposed two stale
  integration assertions expecting endpoint rejection; these now verify success.
  The 373-case native/WASM terminal gate and actual Chromium Lua-worker composition
  pass locally, retaining numerical-error recovery. Pages run 40180491022 for
  07fb44d subsequently passed the complete build/test job, including Chromium
  integration, and deployed successfully. Broader accuracy remains A2.
- [x] **S2 — Single-row layer conversion (D-47).** Explicitly excluded for now.
  Existing application guard reports the unsupported one-layer result and preserves
  the project, with a regression covering unchanged element-mode data. No padding or
  homogeneous-medium solver semantics are introduced. Multi-row conversion remains supported.
- [x] **S3 — Magnetic-profile none binding (D-51).** None now uses the stored
  compound row count, before repetition/subdivision, in web/native preparation.
  Unknown active bindings reject even when equal to the generated slice count;
  zero-amplitude skips and other valid reverse density mappings remain unchanged.
  Saved values and original sources are not rewritten. Model and actual-WASM
  checks cover disabled none with/without repetition, both combination modes,
  unknown bindings and unchanged inputs. Native terminal comparisons additionally
  require no-profile/none-profile equivalence and explicit failure with no partial
  output for unknown bindings. See the [binding trace](docs/analysis/magnetic-binding-audit-2026-10-25.md).
  Broader magnetic-profile/original-project acceptance remains A2.
- [x] **S4 — Plot area and Lorentzian+Step fit (D-54/D-55/D-56).** Select/Clear
  Area marks an ordered x interval on linear/log axes without changing project fit
  windows. Fit Lorentzian+Step uses the original second-series source, inclusive
  samples, six-parameter shape, supported seeds/bounds and unweighted residuals
  through a dedicated real ComputeService/WASM optimizer request. The plotted
  overlay, error and parameter/expression export share one best evaluated result.
  Empty/degenerate/nonfinite selections, negative legacy background bounds and
  undefined numerical evaluations fail explicitly. Stop, source/selection changes
  and unmount discard pending work; project parameters/undo remain unchanged.
  Focused model/service and actual-WASM Chromium checks cover synthetic recovery,
  result/export agreement, invalid-input recovery, cancellation and stale results.
  The unused 1/2/4-chart container is explicitly excluded. See the
  [source/evidence review](docs/analysis/plot-area-audit-2026-10-25.md).
  Final real-example review remains A5; no original optimizer trajectory claim.
- [x] **S5 — Summary overview (D-52).** Tools → Summary now calculates a
  read-only snapshot of all datasets, including inactive fit datasets, through a
  dedicated real ComputeService worker. It shows measured/calculated qz/energy
  reflectivity, asymmetry and paired beams with optional weighted dataset errors.
  Chart sizing, layout-only Update, x scaling by scan type, qz y scaling, full
  precision data and all-chart PNG clipboard exports are implemented. Stop/close
  cancel the independent request; project/undo state is preserved. Unsupported TEY
  is explicitly reported. The extra const-qz-from-energy interpolation command is
  excluded for now. Focused model/service and actual-WASM Chromium checks cover
  mixed/inactive datasets, exports, layout, errors and blocked-worker Stop/recovery.
  See the [Summary source/evidence review](docs/analysis/summary-window-audit-2026-10-25.md).
  Final user-example acceptance remains A5.
- [x] **S6 — Hidden experimental controls excluded (D-57).** The user explicitly
  excluded all eight reviewed controls H1–H8 and the two associated H1/H6 event
  assignments. This includes active harmonic admixture, the hard-coded GIF
  experiment and fringe-spacing analysis; exclusion is not a no-op claim.
  Normal segmentation/profiles, energy/resolution, exports, per-layer/profile
  fitting and tensor preparation/display remain supported. All ten inventory IDs
  are classified as dropped with the [item-by-item decision record](docs/analysis/hidden-controls-audit-2026-10-25.md).
  No product code or original sources changed; final acceptance remains A1–A5.
- [x] **S7 — Obsolete layer-table coupl. column excluded (D-53).** The user
  requested removal; no new column or coupling field is added. The Script Window
  points to its existing layer-coupling generator and BeforeCalculation hook.
  Original 2.6 has no saved key for this column, so a filled column cannot be
  identified on import; unknown fields retain the normal import report. Magnetic
  profile bindings and coupling metadata are unaffected. See the
  [source trace](docs/analysis/layer-coupling-column-audit-2026-10-25.md).
- [x] **S8 — Private-corpus CI deferred (D-48).** User chose local private checks
  for now; private CI infrastructure/integration is later scope. Public CI continues.
  AC-4 import and numerical/fit acceptance remain required with local private evidence;
  private data must never enter public repository, logs or artifacts.

### Final acceptance — after functional work (D-40)

Retain existing passing evidence. Run or repeat comparisons only for changed inputs
or remaining acceptance gaps. Record the exact source/artifact/input provenance,
coverage, failures and unavailable references. A missing reference is not a pass.

- [ ] **A1 — Reference preparation.** Complete private native-2.6 simulation outputs
  and original-optimizer fit references, with source/input provenance and unresolved
  missing-table/script/timeout cases explicitly listed (D-5/D-20/D-32). The reference
  binary already builds; do not rebuild its functionality as another task. Existing
  fit candidates include nine Simplex and one annealing result, not proof of convergence.
- [ ] **A2 — Simulation and derived-view acceptance.** Review user-selected real
  examples and complete the AC-5 native/WASM comparison coverage at D-23. Include all
  three solvers, compound/element qz/energy, both beams/analyzer/asymmetry definitions,
  fast/exact angular and energy convolution, combined roughness/segmentation,
  multi-row conversion, spectra, optical/magnetic and density profiles, and global
  additive/multiplicative magnetic profiles. Review the production D-41 full-double
  lookup, D-45 tensor correction, D-46 spline endpoint and D-51 none binding explicitly; comparisons using injected original
  lookup samples do not prove their acceptance. Done with a coverage/results record
  and user review; any unverified requirement or necessary exception stays open.
  Portability follow-up 2026-10-25: the CI Zak asymmetry failure was reproduced
  exactly by enabling the pinned library's explicit FMA branch. The build shim now
  selects its scalar branch on both platforms; the complete public native/WASM
  comparison passes even when the compiler advertises FMA. D-23 is unchanged.
  Pages run 40177396886 for 6304a58 subsequently passed all native/WASM, worker,
  responsiveness and Chromium UI gates and deployed successfully.
- [ ] **A3 — Fit acceptance.** Complete original-project and original-annealing review,
  including broader parameter combinations/Q. AC-9/D-28 still require at least three
  corpus projects with the same project/seed and final chi-squared(new) <=
  chi-squared(original) * (1 + 1e-6). The maintained three-project Simplex gate already
  passes; the separate weak adaptive-fit case, slow case and annealing coverage
  remain unresolved. Do not silently change optimizer policy or treat identical
  objective values as fit-quality acceptance. Kramers-Kronig remains deferred.
  Script-hook copying optimization (2026-10-25): a successful internal hook transfers
  its isolated project to the caller and revokes workspace access until refresh,
  avoiding the second full copy. Ordinary snapshots remain independent copies.
  Focused ownership/error/refresh checks, 543 app tests, native/Wasmoon parity and
  actual Chromium Lua-worker checks pass. The same bounded 30-second slow-case
  probe reaches iteration 63 rather than 32; the 25-second snapshots contain 6,963
  rather than 4,396 reflectivity calls. These instrumented observations do not
  establish final fit quality, convergence or a general speedup. The maintained
  three-project gate (IDs 4/5/14, distinct inputs and saved seeds) also passes after
  this change at unchanged D-28, using its established 300-second observation
  limit and explicit original lookup. Remaining cases/production lookup/user review
  keep A3 open.
- [ ] **A4 — Original rebuild versus Wine.** Resolve the native 2.6 versus Wine
  2.3.1 discrepancies, including fast resolution and the larger unexplained cases;
  retain the strict raw qz/R criterion of 1e-6
  (AC-6). Done with the maintained crosscheck report for computable cases and explicit
  unavailable cases; a version-specific exception requires approval, not normalization.
  Retained-output review reproduces all 90 computable records: 89 R mismatches
  (including two qz mismatches), one match and nine unavailable cases. Only 30
  failing pairs have maximum relative R error <= 2e-6; the small public-fixture
  resolution difference does not explain all failures. The two qz failures match
  one additional saved dataset shift across all 1,316 points, consistent with the
  known 2.6 terminal double shift; raw Wine failures and their R differences remain
  unwaived. See SIMULATION_REFERENCE.md.
- [ ] **A5 — Final workflow/CLI acceptance.** The [coverage record](docs/analysis/workflow-acceptance-evidence-2026-10-25.md)
  maps existing passing automated evidence and its limits; user-example review
  and scope-dependent checks remain open. Review agreed Lua programs, UI/worker
  errors (RX_QZ/DB/CSCRIPT/ESCRIPT/ML/UNKNOWN), cancellation/recovery and data/undo
  preservation, project/table import and save/reload, and native .all/JSON commands
  -refl/-dicrefl/-fit/-convert/-v with optional Lua. Include standard Chromium file
  upload/download fallback, responsive fitting/Stop and static local execution
  (AC-1/3/4/7/7a/7b/8/10–15). Reuse existing checks; add only missing coverage.
  Delivery follow-up: the D-19 Compose entry point now exports the checked static
  site to app/dist, including the AC-1 engine.wasm alias. The optional container
  workflow checks this command and byte equality with the normal WASM asset.
  Run 40178826026 for 0246045 passed the pinned build, artifact checks and actual
  Compose invocation on its Docker-capable runner; AC-1 delivery evidence is
  established. This does not close the other A5 workflow/user-review obligations.
  Done when the coverage record links passing evidence and user examples, with
  exclusions and unresolved limitations stated. This is acceptance of implemented
  workflows, not another generic implementation task.

### Maintenance increments

- [x] **Plot component refactoring (2026-10-27).** Extracted uPlot lifecycle,
  series preparation, listeners, zoom/selection drawing and property snapshots
  into `ui/usePlotChart.ts`; axis-label/color formatting lives in
  `ui/plotAppearance.ts`. `PlotPanel` retains controls, dialogs and exports.
  View changes reset selection before rendering. All 557 app tests, lint/build
  and seven focused Chromium plot/line-fit checks pass. Numerical code and
  tolerances are unchanged; A1–A5 remain open for later review.

- [x] **Project file command refactoring (2026-10-27).** Extracted New/Open/Save/
  Save As/example loading and their error state into `state/useProjectFileCommands.ts`.
  Browser I/O stays in `ui/fileActions.ts`; menus, shortcuts and dialogs remain in
  `App.tsx`. All 557 app tests, lint/build and seven Chromium persistence checks
  pass, including cancellation and preserving earlier files after New/example
  handle resets. Import parsing and numerical behavior are unchanged; A1–A5 remain open.

- [x] **Calculation responsibility separation (2026-10-27).** Shared worker
  ownership/disposal now lives in `compute/sharedComputeService.ts`, and view
  dispatch/result mapping in `compute/calculateView.ts`. `useCalculation` keeps
  React state, debouncing and stale-request tracking. All consumers use the same
  shared service; Summary/line-fit workers remain independent. All 557 app tests,
  lint/build, inventory and 14 targeted Chromium lifecycle/script/WASM checks pass.
  Numerical behavior and acceptance A1–A5 are unchanged.

- [x] **Summary responsibility separation (2026-10-27).** Extracted chart rendering
  into `ui/SummaryChart.tsx`, snapshot/worker lifecycle into
  `state/useSummaryCalculation.ts`, and full-grid image encoding into
  `ui/summaryImage.ts`. The dialog retains layout controls, messages and clipboard
  actions. All 557 app tests, lint/build, inventory and both Summary Chromium
  checks pass, including exports and Stop/reopen recovery. A1–A5 remain open.

- [x] **Live plot repaint fix (2026-10-31).** Slider-driven calculation updates
  now explicitly repaint after `setData(..., false)` while retaining axis ranges.
  The regression reproduces an unchanged canvas before the fix and verifies a
  changed thickness curve plus retained x/y ranges afterward. All 557 app tests,
  lint/build, inventory and nine targeted slider/zoom/line-fit Chromium checks pass.
  Physics and A1–A5 acceptance are unchanged.

- [x] **Compound density placement (D-58, 2026-10-31).** Removed the extra
  compound-table density column. Mass density remains editable in Material Settings;
  element slab density remains in the table. Stored values and physics are unchanged.
  All 557 app tests, lint/build, inventory and seven Material Settings/slider Chromium
  checks pass, including density persistence and the graph repaint regression.

### Review follow-ups — 2026-10-31

Three independent reviews compared current UI, interactions and calculation flow
with active original 2.6 sources, honoring accepted exclusions. These are concrete
follow-ups, not completed fixes or reopened numerical acceptance umbrellas.

- [x] **R1 — Refresh plot indices when the x grid changes.** The current
  `setData(data, false)` / `redraw(false)` sequence retains cached visible indices.
  An isolated Chromium/uPlot probe reproduced 20→200 points retaining indices
  3…16 instead of 39…160 at x=0.2…0.8. Correct grid updates while retaining x/y
  ranges. Completed: 20→200→30 point plots match freshly constructed canvases
  at retained x/y ranges; existing slider repaint/export checks also pass.
- [x] **R2 — Bind save completion to the written project/session.** Async save
  currently marks the current project saved, even if edits or a project switch
  occurred while writing. Capture the written snapshot and handle/session;
  preserve newer unsaved edits and prevent stale completion changing a new project.
  Completed: six controlled delayed Save/Save As cases verify edits, New and Open;
  written snapshots, unsaved state and subsequent save destinations remain correct.
  Existing seven persistence checks pass as well.
- [x] **R3 — Preserve all held series and current zoom.** Hold captures only the
  first simulated series, whereas the original copies active graph slots with
  their legends. Hold/Clear also rebuild the chart without retaining current
  manual zoom (source-traced). Preserve plotted companion/measurement series in
  Hold and exports, and retain x/y ranges. Verify paired beams and zoom through
  Hold/edit/Clear. Review original clearing of active slots separately before
  changing that additional behavior. Completed: held snapshots retain all plotted
  simulation/measurement/line-fit series and labels, and paired-beam clipboard
  checks preserve both old beams through edits. Hold/Clear retain manual x/y zoom.
  Current active curves remain visible, preserving the established web workflow.
- [x] **R4 — Align boundary-cell availability across tables.** Main compound and
  element tables allow ambient roughness edits where the original displays `--`.
  The secondary element editor also permits outer-medium thickness edits blocked
  by the main table. Apply consistent unavailable-cell rules without rewriting
  stored/imported values. Completed: unavailable cells display `--` in both
  editors, with compound/element browser export checks proving imported values
  remain unchanged. Existing fit metadata and legacy fit semantics are untouched.
- [x] **R5 — Correct angle descriptions and stale capability notes.** The table
  reverses gamma/phi descriptions: gamma is azimuth, phi polar. Correct text only,
  not stored values or tensor equations. Remove stale notes claiming automatic
  optical refresh and production element lookup remain unimplemented. Completed:
  tooltips corrected and stale notes removed; nine boundary/Material Settings/slider
  Chromium checks, 557 app tests, lint/build and inventory pass.
- [x] **R6 — Selected slab supplies element optical-spectrum density (D-59).**
  User explicitly approved retaining the selected logical slab, independently of
  stored compound-layer count. The original `Unit1.cpp:912–923` mixes these counts
  and can select the wrong density or an invalid index. Existing web behavior is
  retained and documented. Nine focused spectrum tests pass, including five
  compound counts (2/3/5/7/8), three selected slabs with distinguishable densities,
  two energies and unchanged source projects at D-23 tolerances. Lint passes;
  unchanged production build and broader test evidence are reused. A2 still covers
  broader numerical acceptance.

- [x] **R7 — Lock bound editors while fitting (2026-10-31).** User approved
  disabling lower/upper bound inputs during a running fit. The worker continues
  using its original snapshot; editors unlock when running status clears. A focused
  Chromium check verifies all bound inputs disabled during a blocked fit, preserved
  values and successful editing after Stop, plus worker recovery. All 562 app tests,
  lint/build and diff checks pass. No numerical or original-source changes.

- [x] **R8 — Remove extra compound material column (D-60).** Chemical formula
  remains editable in Material Settings; stored material values are unchanged.
  The Chromium check now asserts all eight default compound headers against the
  original and verifies material edits, Cancel and Undo through the dialog. Both
  Material Settings browser checks, 562 app tests, lint/build and diff checks pass.

- [x] **R9 — Normalize selection across sample modes and clarify sampling help.**
  Mode changes, including Undo/Redo, clamp the selected row to the active stack
  while preserving both stored representations. Empty element stacks are handled.
  Element help identifies minimum thickness/tolerance as always active for sampling.
  Three reducer cases and both Chromium switch directions verify selection,
  immediate Add Layer, stored-stack preservation and mode-specific help. All 565
  app tests, lint/build and diff checks pass; numerical paths are unchanged.

- [x] **R10 — Prevent late autosave recovery overwriting current work.**
  Recovery now checks startup project/file-session/history/save identity in the
  reducer before applying saved data. Newer edits, including edits undone later,
  and file actions are preserved. Reactive recovery readiness enables autosaving
  the current project when restoration is skipped or no record exists. Four
  delayed Chromium cases cover edit/Open/New/empty storage and subsequent reload;
  seven existing persistence checks, 566 app tests, lint/build and diff checks pass.
  See the [five-workflow review](docs/analysis/workflow-review-2026-10-31.md).

### Review preparation

- [x] **Repository review plan (2026-12-29).** The [review map](docs/review/README.md)
  links 18 functional workflows to 17 technical areas, with source and test
  references and a checklist for each part. This records preparation only.
  The review checks and final acceptance A1–A5 remain open.

### Original comparison fixes — 2026-12-30

Numbers refer to the 20 review findings on `8dd5982`. These targeted checks
leave A1–A5 open.

- [x] **01, 12, 15 — Preserve valid project snapshots.**
  Keep physical fit results separate from scripted inputs. Transfer resolution
  and intensity to included datasets. Reject invalid transfers, fit outputs
  and writes. Keyboard Open/Save commits valid edits and Escape discards them.
  569 unit tests, lint, build and 15 Chromium persistence/session tests pass.

- [x] **02–06, 09, 14, 17 — Keep datasets and exports consistent.**
  Dataset selection loads its incident beams, energy and angular resolution.
  The instrument retains its analyzer. Measurement correction is shared by
  fit and plot. Failed or pending calculations cannot export an older result.
  ASCII input preserves column positions and constant-energy qz scans, even
  with large previews. Element exports contain the active profiles. 576 app
  tests, lint/build, 18 Chromium checks, inventory, 33 native tests and the
  native dataset and fit-curve comparisons pass.

- [x] **10, 11, 18 — Restore working fit and resolution controls.**
  New optimizer rows use target-specific limits. Additional Fit Parameters
  and the parameter list stay synchronized. Saved flags without rows are
  explained. Disabled legacy resolution settings retain their stored values.
  581 app tests, lint/build, inventory and six Chromium checks pass.

- [x] **13 — Use the incoming energy for π correction.**
  A qz solver sees the BeforeCalculation energy change while the π correction
  keeps the incoming measurement metadata. Serial state retains the solver
  energy. 582 app tests, lint/build and the real Chromium regression pass.

- [x] **07 — Match the original ordering of duplicate optical energies.**
  Preserve both sides of each duplicate edge in the 2.6 order on web and
  native import. Retain ambiguous older cache entries and require re-import
  before lookup. Both parsers matched CTable on 3,779 generated sets. 590 app
  tests, lint/build, four Chromium checks and all 33 native tests pass.

- [x] **16 — Keep stopped fit scores and parameters together.**
  Interactive Simplex and annealing yield between WASM steps and keep the
  best evaluated project on Stop. A blocked worker still leaves inputs
  unchanged and clears progress χ². On a 6,000-point fit, the saved values
  reproduced the stopped χ² after reload. 591 app tests, lint/build, 15
  Chromium checks, full worker comparisons, all 33 native tests and native
  versus WASM checks pass. Three maintained original Simplex comparisons
  pass at D-28 with the original lookup and saved seeds.

- [x] **08, 19, 20 — Match working terminal scan preparation.**
  Build missing manual element tensors from scalar factors. Use the 2.6.1
  generated qz grid and require automatic primary tables at nominal energy.
  Both commands matched all 48 checked intensities and rejected four
  missing-table cases against the originals. 33 native tests, 307 WASM
  comparisons, 82 primary-table failure checks and 54 scripted comparisons
  pass. Native fit and Lua checks, lint, schema and inventory also pass.
  The unchanged web app reuses its 591-test run and production build.

- [x] **13 — Apply the same pre-hook π correction in the native terminal.**
  Both qz commands now snapshot the experiment energy and beams before
  the script runs and respect adapted per-point energy columns. The scripted
  case matched both original reference values. All 33 native tests, 54
  scripted and 307 terminal comparisons, 82 table rejections, lint and
  inventory pass. Web tests and production build inputs are unchanged.

- [x] **03, 16 — Resume unchanged scans without repeating a failed fit’s Lua output.**
  A fit preview temporarily hides the current scan. On an unsuccessful
  fit with unchanged inputs, restore the settled result or error without
  calling the hook again. Edits and explicit recalculation still refresh
  the scan. All 591 app tests, lint/build, the real UI check and all 89
  Chromium tests pass on the final app with the pinned browser.

- [x] **Original comparison record.**
  The [20 finding checks](docs/review/original-comparison.md) list the
  verified behavior, upgrade notes and limits of this review. All 20 IDs,
  18 evidence links and the diff were checked. Application, native and
  browser results are reused from the unchanged inputs above.

### Follow-up review fixes — 2026-12-30

- [x] **21, 22, 25 — Protect project files and recovery.**
  Save and Save As close writes in order and require a JSON destination.
  Opening empty or unrecognized legacy data leaves the file, edits, Undo
  and autosave intact. All 99 private projects passed the stricter Open
  check. All 978 public import comparisons, 23 Chromium checks, 592 app
  tests, lint, build and the schema check pass.

- [x] **24 — Convert imported theta with each row's energy.**
  ASCII imports and fixed-angle energy scans share the same conversion.
  Explicit qz values and the original constant-column rule are preserved.
  All 5,417 coordinates matched the original geometry at D-23. The two
  ASCII Chromium checks, 594 app tests, lint and build pass.

- [x] **26 — Keep χ² tied to the evaluated project.**
  Edits clear old scores and messages and invalidate pending evaluations.
  Fits can continue during ordinary edits. The debug log keeps the
  optimizer score and the panel requests re-evaluation after a concurrent
  edit. All 598 app tests, lint/build, three Chromium tests and a delayed
  real-worker reply check pass.

- [x] **23 — Save the film produced by fitted Lua parameters.**
  Keep the winning script's changes to stored sample fields and script
  parameters, including after Stop. Concurrent edits to those derived
  fields survive. The guarded offset gives 9.5 Å and χ² = 0 immediately,
  after autosave recovery and after JSON reload. All 601 app tests,
  lint/build, three focused Chromium checks and the Chromium worker
  comparisons pass.

- [x] **Follow-up comparison record.**
  The [review notes](docs/review/original-comparison.md) cover findings
  21–26 and recovery for older files. All six reproductions passed on the
  local production build. Original loader fields and 178,236 tensor
  components matched across 99 private and six synthetic projects. All
  26 IDs, 21 evidence files, inline links and the diff were checked.

### Updating this list

Tick the concrete item in the commit that completes it and append evidence to the
journal. When a decision reveals implementation work, keep it with the S-item or
create a specific linked I-item; never recreate overlapping engine umbrellas.
Update inventory classifications when scope or implementation changes. Preserve
historical evidence in the linked archive/journal; new progress belongs here and
in the journal, not appended to the frozen archive.
