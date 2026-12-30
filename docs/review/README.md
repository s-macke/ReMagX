# ReMagX review plan

Use the [functional checklist](functional.md) to follow a scientist's work from
input to result. Use the [technical checklist](technical.md) to inspect the code,
data and tests behind it. The table pairs each workflow with the engineering
checks most likely to explain a failure. Review a shared component once and link
that evidence from the workflows that use it.

The map describes revision `4e54fc2`. All review boxes start open.
The [project checklist](../../AGENTS.md#checklist) tracks completed work and
open acceptance items A1–A5. The [specification](../brainstorm/2026-10-15-remagx-web-app-refactoring/spec.md#acceptance-criteria)
defines AC-1 through AC-15. The [decision journal](../brainstorm/2026-10-15-remagx-web-app-refactoring/decisions.md)
settles scope and approved differences from the original application.

The [original comparison follow-up](original-comparison.md) maps the 20
findings on `8dd5982` and the six on `10c507d` to regression checks.
It also covers upgrade and recovery steps for older files, scripted fits,
theta scans, optical tables and terminal inputs.

## Review by workflow

| Functional part | Technical parts to inspect | Main acceptance links |
|---|---|---|
| [W01 Project import](functional.md#w01-project-import) | [T01 Model][t01] · [T02 Readers][t02] · [T14 Tests][t14] | AC-3, AC-4, AC-7b, A5 |
| [W02 Save and recovery](functional.md#w02-save-and-recovery) | [T03 State and storage][t03] · [T17 Privacy][t17] | AC-14, AC-15, A5 |
| [W03 Workspace and editing](functional.md#w03-workspace-and-editing) | [T03 State][t03] · [T04 UI][t04] · [T14 Inventory][t14] | AC-11, AC-12, A5 |
| [W04 Measured datasets](functional.md#w04-measured-datasets) | [T02 Readers][t02] · [T09 Coordinates][t09] · [T11 Objective][t11] | A2, A3, A5 |
| [W05 Compound layers](functional.md#w05-compound-layers) | [T01 Model][t01] · [T08 Stack preparation][t08] | A2, A5 |
| [W06 Elements and slabs](functional.md#w06-elements-and-slabs) | [T07 Optics][t07] · [T08 Stack preparation][t08] | A2, A5 |
| [W07 Optical tables](functional.md#w07-optical-tables) | [T02 Readers][t02] · [T03 Storage][t03] · [T07 Optics][t07] | A2, A5 |
| [W08 Segmentation and magnetism](functional.md#w08-segmentation-and-magnetism) | [T08 Stack preparation][t08] · [T10 Precision][t10] | AC-5, A2 |
| [W09 Experiments and scans](functional.md#w09-experiments-and-scans) | [T09 Scans][t09] · [T10 Solvers][t10] · [T15 References][t15] | AC-2, AC-5, A2 |
| [W10 Profiles and spectra](functional.md#w10-profiles-and-spectra) | [T07 Optics][t07] · [T08 Stack preparation][t08] · [T15 References][t15] | AC-5, A2 |
| [W11 Plots and exports](functional.md#w11-plots-and-exports) | [T04 Rendering][t04] · [T09 Coordinates][t09] | A5 |
| [W12 Area and line fitting](functional.md#w12-area-and-line-fitting) | [T04 Rendering][t04] · [T05 Workers][t05] · [T11 Optimizers][t11] | A5 |
| [W13 Summary](functional.md#w13-summary) | [T04 Rendering][t04] · [T05 Workers][t05] · [T11 Objective][t11] | A5 |
| [W14 Lua scripts](functional.md#w14-lua-scripts) | [T06 Lua][t06] · [T17 Isolation][t17] | AC-7, AC-7a, AC-8, A2, A5 |
| [W15 Fit setup](functional.md#w15-fit-setup) | [T01 Model][t01] · [T11 Objective][t11] | AC-9, A3 |
| [W16 Fit execution](functional.md#w16-fit-execution) | [T03 State][t03] · [T05 Workers][t05] · [T11 Optimizers][t11] · [T15 References][t15] | AC-9, AC-10, A3, A5 |
| [W17 Errors and cancellation](functional.md#w17-errors-and-cancellation) | [T05 Workers][t05] · [T12 WASM][t12] · [T16 Delivery][t16] | AC-8, AC-10, AC-13, A5 |
| [W18 Native terminal](functional.md#w18-native-terminal) | [T06 Lua][t06] · [T13 Native integration][t13] · [T16 Delivery][t16] | A2, A3, A5 |

## Review by code area

| Where to start | Technical parts |
|---|---|
| [Model](../../app/src/model/), [import](../../app/src/import/) and [schema](../../engine/schema/) | [T01 Project model and boundaries][t01] · [T02 Readers and serialization][t02] |
| [State](../../app/src/state/) and [UI](../../app/src/ui/) | [T03 State, history and storage][t03] · [T04 React and chart lifecycle][t04] |
| [Compute](../../app/src/compute/) and [Lua](../../app/src/compute/lua/) | [T05 Compute service and workers][t05] · [T06 Lua bindings and sessions][t06] |
| [Calculation model](../../app/src/model/realCalculation.ts) and [C++ core](../../engine/src/) | [T07 Optical data and tensors][t07] · [T08 Stack preparation][t08] · [T09 Scans and resolution][t09] · [T10 Solvers and precision][t10] · [T11 Objectives and optimizers][t11] |
| [Headers](../../engine/include/remagx/), [adapters](../../engine/wasm/) and [terminal](../../engine/src/terminal.cpp) | [T12 WASM and C interface][t12] · [T13 Native integration][t13] |
| [App tests](../../app/test/), [Chromium tests](../../app/e2e/), [engine tests](../../engine/tests/) and [tools](../../tools/) | [T14 Tests and legacy inventory][t14] · [T15 Original references and acceptance][t15] |
| [CI](../../.github/workflows/), [Docker](../../docker/) and [distributed dependencies](../../engine/third_party/) | [T16 Build and delivery][t16] · [T17 Privacy, licences and provenance][t17] |

## Suggested order

1. **Protect existing work.** Start with W01–W04. Import [Tutorial 2](../../app/test/fixtures/Tut2.all),
   edit a value, save as JSON, reopen and undo a new edit. Repeat with a delayed
   save or autosave read. Compare the actual saved data as well as the screen.
2. **Trace one result.** Follow W05–W11 from stored layers and optical data to
   an exported curve. Change one input at a time. Use W12–W13 to check which
   data the analysis tools consume and whether they leave the project intact.
3. **Exercise long-running work.** Use W14–W18 to follow a scripted fit, a
   cancellation, a failed request and a successful retry. Compare the matching
   native command where one exists. Review the shared code linked above as you go.
4. **Check the evidence and delivery.** Review [T14 tests][t14], [T15 references][t15],
   [T16 packaging][t16] and [T17 privacy and licences][t17] across the repository.
   These cover AC-1, AC-6, AC-12, AC-13 and the A1/A4 reference work in addition
   to the workflow rows. Reserve broad numerical comparisons and review of
   user-selected examples for the remaining acceptance gaps (D-40).

## Recording a result

Use one row per check in the review notes. This example shows how to identify
the action and expected outcome before running a case.

| Part and check | Revision, build and input ID | Action or command | Expected and observed | Outcome and evidence |
|---|---|---|---|---|
| W02 delayed Save | Record commit, Chromium build and fixture ID | Edit thickness from 41 to 123 while saving 41 | File contains 41, editor shows 123 as unsaved. Record actual values. | Unverified until the saved file and editor are checked |

Tick a box only for a documented pass in the recorded scope. Link the evidence
and note whether it was reused or collected during review. Leave findings,
missing references and interrupted checks open. For a finding, record the
impact, smallest reproduction, relevant file and line, and a proposed regression
check. Track a confirmed unresolved gap once in [AGENTS.md](../../AGENTS.md#checklist).
Keep private inputs, paths, scripts and raw results local. Use anonymous IDs in
public notes.

Start with the [existing workflow evidence](../analysis/workflow-acceptance-evidence-2026-10-25.md),
[production routes](../analysis/production-capability-audit-2026-10-25.md) and
[five-workflow review and subsequent fix](../analysis/workflow-review-2026-10-31.md).
Test links in each part are starting points. Check what each assertion proves.
Reuse results when the relevant inputs are unchanged. Follow the
[testing rules](../../AGENTS.md#testing-scope-and-repetition) for targeted reruns
and run expensive checks sequentially. A code trace, an injected failure, a real
worker run and an original-program comparison support different claims.

[t01]: technical.md#t01-project-model-and-boundaries
[t02]: technical.md#t02-input-readers-and-serialization
[t03]: technical.md#t03-state-history-and-storage
[t04]: technical.md#t04-react-and-chart-lifecycle
[t05]: technical.md#t05-compute-service-and-workers
[t06]: technical.md#t06-lua-bindings-and-sessions
[t07]: technical.md#t07-optical-data-and-tensors
[t08]: technical.md#t08-stack-preparation
[t09]: technical.md#t09-scan-preparation-and-resolution
[t10]: technical.md#t10-solvers-and-precision
[t11]: technical.md#t11-objectives-and-optimizers
[t12]: technical.md#t12-wasm-and-c-interface
[t13]: technical.md#t13-native-integration
[t14]: technical.md#t14-tests-and-legacy-inventory
[t15]: technical.md#t15-original-references-and-acceptance
[t16]: technical.md#t16-build-and-delivery
[t17]: technical.md#t17-privacy-licences-and-provenance
