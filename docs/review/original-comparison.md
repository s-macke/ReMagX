# Original comparison follow-up

The 30 December 2026 review of `8dd5982` found 18 defects and two terminal compatibility
differences. The [second review](#follow-up-on-10c507d) found six more defects.
Both tables keep the original finding numbers and describe the corrected behavior.
See the [functional](functional.md) and [technical](technical.md) checklists for
broader coverage.

## What to check when upgrading

- If the material library flags an older optical table with conflicting values
  at the same energy, re-import that table from its source file. Older caches
  lack the input row order. The app preserves the entry and blocks ambiguous
  lookups until replacement. Identical duplicates can be reused.
- In older JSON, a saved Additional Fit Parameters flag may have no optimizer
  row. The UI identifies it. Check the corresponding box to include that
  variable and inspect the new bounds before fitting.
- For automatic terminal scans, supply the primary tables in the working
  directory. Check the process exit status before consuming stdout. See the
  [terminal guide](../../engine/NATIVE_TERMINAL.md) for table and grid rules.

## Regression checks

| ID | Input or action | Verified outcome | Evidence |
|---|---|---|---|
| 01 | Fit a scripted offset of −0.5 Å | JSON and autosave contain the evaluated 9.5 Å film and the fit retains the raw offset. Reload reproduces χ² = 0. | [Persistence][files] |
| 02 | Fit matching data with a π analyzer | Summary, χ² and a fixed fit give zero. The same data without the analyzer give a nonzero error. | [Browser][web], [native objective][curves] |
| 03 | Calculate A, open failing B, then retry | Pending, stopped and failed calculations cannot export A as B. A valid reload restores export. | [Browser][web] |
| 04 | Select a different measurement | Energy, incident beams and angular width follow the selection. The analyzer stays with the instrument. | [Browser][web], [datasets][data] |
| 05 | Leave one beam field empty | The import reports the missing value by line and column. The other beam stays in its own column. | [ASCII][ascii] |
| 06 | Import a constant energy alongside qz | A column within 0.001 eV of its first entry becomes a single energy. The measurement stays a qz scan. | [Browser][web], [ASCII][ascii] |
| 07 | Import a table with a duplicate edge | The original and both parsers agree on 3,779 generated row orders. At 750 eV and qz 0.1 Å⁻¹, the 770 eV edge example gives R = 0.21083984432598377. | [Web tables][tables], [native tables][native-tables], [browser][web] |
| 08 | Run manual Fe Matrix with scalar factors only | Missing scattering tensors are constructed. At qz 0.20 Å⁻¹ both commands give R = 0.00039451511644084065. Explicit manual JSON tensors survive. | [Terminal][terminal] |
| 09 | Multiply by qz⁴ and export the diagram | Measured and calculated data use the same processing as the plotted comparison. | [Browser][web] |
| 10 | Start at zero resolution or fit a scale of two | The suggested resolution interval starts at zero. An initial scale of one offers 0.1 to 10 and the fit reaches two. | [Browser][web], [targets][targets] |
| 11 | Toggle all four additional variables | The optimizer list and checkboxes agree. Duplicate rows are prevented and edited limits are retained. | [Cell fit][cells] |
| 12 | Use keyboard Save or Open during a numeric edit | Valid edits commit before file commands. Escape discards the draft and Open starts cleanly. | [Persistence][files] |
| 13 | Double the energy in a Lua hook under pure π incidence | At qz 0.55 Å⁻¹ the browser and both native commands match the original corrected R = 0.00077890719632954996. | [Browser][web], [scripted terminal][scripts] |
| 14 | Export the element table | The file contains the active element factors and slabs in ambient-first order. | [ASCII][ascii] |
| 15 | Transfer fit scale and resolution to a mix of included and excluded datasets | Only included datasets receive those values. An invalid physical transfer leaves the project unchanged. | [Targets][targets] |
| 16 | Stop a 6,000-point fit after progress | Saved parameters reproduce the displayed χ² after reload. Forced termination of a blocked fit preserves the inputs and clears the provisional score. | [Browser][web], [blocked worker][stop] |
| 17 | Preview a 150,000-row ASCII scan | The preview opens without exhausting the call stack. | [Browser][web] |
| 18 | Edit resolution settings | Fixed sample counts and fast energy convolution are read-only. Both widths and fast angular convolution remain editable. | [Browser][web] |
| 19 | Generate four points from 0.16 to 0.20 Å⁻¹ | Both commands sample 0.17, 0.18, 0.19 and 0.20, as in the working 2.6.1 server. | [Terminal][terminal] |
| 20 | Remove a required primary .ff or .db | Both automatic commands exit 1 with empty stdout when no usable primary or approved fallback exists. | [Terminal][terminal] |

A failed fit also exposed an unnecessary second execution of the unchanged
scan's Lua hook. The [full UI check][ui] verifies that one failed request
produces one transcript without starting a second scan.

## Follow-up on `10c507d`

The file tests use isolated Chromium storage and substitute picker return
values. This lets the tests delay writes and select an existing legacy file
without touching user files.

| ID | Input or action | Verified outcome | Evidence |
|---|---|---|---|
| 21 | Save 20 Å, delay close, edit to 30 Å and save again | Both Save and Save As to the same entry finish in order. The file contains 30 Å and a failed stream permits retry. | [File writes][writes] |
| 22 | Open an empty file or JSON with an `.all` suffix | Open fails before replacing the document. The edit, Undo/Redo, current file handle and recovery copy survive. | [Recovery][recovery], [file writes][writes], [legacy input][legacy] |
| 23 | Map `par[0]` to thickness only when `renewocs == 1` | Input −0.5 produces 9.5 Å. χ² is zero immediately and after autosave recovery and JSON reload. Stop retains the best hook values and unrelated edits. | [Persistence][files], [Lua][lua-fit], [merge][merge] |
| 24 | Import 10° at 700 and 900 eV with an 800 eV setting | qz is 0.12320124103443594 and 0.15840159561570336 Å⁻¹. The worker objective matches explicit qz. | [ASCII][ascii], [browser][web] |
| 25 | Return an existing `.ALL` file from Save As | The app refuses the name before creating a stream. The original bytes and previous save handle stay intact. | [File writes][writes] |
| 26 | Edit a layer after χ² or while evaluation is pending | The previous result and message clear. Late callbacks cannot restore the old score. A concurrent edit during optimization still allows the fit to complete. | [Fit session][session], [browser][web] |

### Recovering earlier work

- Re-import scans loaded from theta with varying energies. Saved JSON stores
  the converted qz values and lacks the original theta column.
- If a fitted layer lost its scripted thickness, rerun the fit from the
  original inputs and verify χ² after reload.
- If Save As put JSON in an `.all` file, open a copy with the `.json` extension.
  Restoring overwritten legacy data or earlier edits requires a backup.

For 23, a fixed evaluation of the original 2.6 objective gave zero for
the guarded script and for a fixed 9.5 Å layer. A 0 Å layer reproduced
the previous nonzero error. For 24, the original ASCII form accepts qz.
The web theta conversion was checked against the fixed-angle scan
expression and the unchanged original wavevector function on 5,417 inputs.

## Verification scope

The first review covers changes through `d1ba1f4`. Checks used Node 22.23.4, Emscripten 6.0.12
and the Lua-enabled Release terminal. That static app passed 591 unit
tests, lint, build and all 89 Playwright cases on Chromium 156.0.8078.4.
The six optional reference and WASM tests and the strict import of all 99
private projects passed separately. All 33 native tests passed. The two
terminal comparisons covered 307 standard cases, 54 scripted cases, and
explicit failure paths. See the [project log](../../AGENTS.md#original-comparison-fixes--2026-12-30)
and [decision journal](../brainstorm/2026-10-15-remagx-web-app-refactoring/decisions.md)
for results by change.

For original comparisons we used the unchanged 2.6 routines, the working
2.6.1 terminal and source traces. The Windows GUI was not run. Three
maintained Simplex cases met D-28 with their saved seeds and the original
lookup samples. These checks leave A1–A5 open, including other optimizer
cases, production lookup acceptance, the measured qz shift discrepancy
and user-selected examples. No numerical tolerances changed.

All six reproductions passed on the production build at `21e8bce`.
Other passing checks included 601 enabled app tests, lint, build,
targeted Chromium tests and the [worker][worker] and [UI][ui] checks.
All 99 private projects opened under the stricter import check. The
[original loader comparison][loader] matched the tested fields and 178,236
tensor components across those projects and six synthetic cases. The
[follow-up log](../../AGENTS.md#follow-up-review-fixes--2026-12-30)
records the checks for each change. OS picker dialogs, simultaneous
edits in different tabs and full original GUI parity remain unverified.

[files]: ../../app/e2e/persistence.spec.ts
[web]: ../../app/e2e/measurementParity.spec.ts
[curves]: ../../app/scripts/test-native-fit-curves.mjs
[data]: ../../app/src/model/datasets.test.ts
[ascii]: ../../app/src/import/asciiData.test.ts
[tables]: ../../app/src/import/tables.test.ts
[native-tables]: ../../engine/tests/test_optical_tables.cpp
[terminal]: ../../app/scripts/test-native-terminal.mjs
[targets]: ../../app/src/model/fitTargets.test.ts
[cells]: ../../app/src/model/cellFit.test.ts
[scripts]: ../../app/scripts/test-native-scripted-qz.mjs
[stop]: ../../app/e2e/responsiveness.spec.ts
[ui]: ../../app/scripts/test-real-ui.mjs
[writes]: ../../app/e2e/projectFiles.spec.ts
[recovery]: ../../app/e2e/autosaveRecovery.spec.ts
[legacy]: ../../app/src/import/allFile.test.ts
[lua-fit]: ../../app/test/luaFit.test.ts
[merge]: ../../app/src/model/mergeFitResult.test.ts
[session]: ../../app/src/state/fitSession.test.ts
[worker]: ../../app/scripts/test-real-service.mjs
[loader]: ../../app/test/stateLoaderLegacy.test.ts
