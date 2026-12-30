# Technical review checklist

[Review map and evidence format](README.md) · [Functional checklist](functional.md)

For each part, trace a working case and a boundary or failure case through the
linked code. Identify who owns the input, where it is validated, where it changes
and which test would detect a regression. The links point to starting files.
Follow their callers and consumers when checking a result.

## T01 Project model and boundaries

[Project schema](../../app/src/model/project.ts) · [Defaults](../../app/src/model/defaults.ts) ·
[Schema export](../../app/scripts/export-project-schema.mjs) · [Native project checks](../../app/scripts/test-native-project.mjs)

- [ ] Trace a field from the versioned Zod schema and defaults through an edit, worker request, JSON save and native reload. Check optional and nullable values, units, array lengths and references to other rows.
- [ ] Compare the generated [native schema and import defaults](../../engine/schema/) with the web definitions. Check that invalid edits leave the source intact and distinguish valid documents from supported calculations.
- [ ] Inspect changes to shared domain rules for duplicated logic in components, hooks and adapters. Look for pure, tested TypeScript model functions, explicit C++ interfaces and descriptive names outside compatibility mappings.

## T02 Input readers and serialization

[Web readers](../../app/src/import/) · [Native assignments](../../engine/src/legacy_assignments.cpp) ·
[Native import](../../engine/src/legacy_import.cpp) · [Import comparisons](../../app/scripts/test-native-import.mjs)

- [ ] Compare web and native handling of legacy versions, LF/CRLF, invalid bytes, repeated keys, embedded datasets and scripts. Reconcile ignored-key counts, source lines, overrides and fallback messages with the input.
- [ ] Check JSON round trips for small and adjacent doubles, unknown metadata and invalid shapes. Inspect treatment of duplicate keys, overflow, excessive nesting and truncation in each reader. Document any different guarantees.
- [ ] Trace ASCII column positions and optical table lengths through malformed, ragged, empty and large files. Check whether skipped rows, missing measurements or substitutions can be mistaken for real data.
- [ ] Inspect failure paths for partial application and stale file handles. Confirm `.all` is read-only and Save cannot overwrite the imported legacy file.

## T03 State, history and storage

[Reducer](../../app/src/state/appState.ts) · [Persistence](../../app/src/state/usePersistence.ts) ·
[Material store](../../app/src/state/materialLibraryStorage.ts) · [Recovery tests](../../app/src/state/autosaveRecovery.test.ts)

- [ ] Trace a single edit, coalesced slider drag, Undo, Redo and new edit. Inspect immutable snapshots, invalidated redo state, unsaved identity and selection after structural changes.
- [ ] Follow late Open, Save As, autosave, script, database and fit completions. Identify which project, file session, history or fit generation each can update. Include an edit followed by Undo and an out-of-order completion.
- [ ] Check IndexedDB transaction completion, aborts, quota failures, unreadable records and empty startup. Distinguish best-effort autosave from explicit saves. Verify subsequent edits still persist after a skipped restore.
- [ ] Inspect table upserts, explicit clear and browser preferences separately from project history. Check retained memory and large copies when editing a project with many measurements.

## T04 React and chart lifecycle

[Workspace](../../app/src/App.tsx) · [Plot hook](../../app/src/ui/usePlotChart.ts) ·
[Summary chart](../../app/src/ui/SummaryChart.tsx) · [Chart regression tests](../../app/e2e/plotRefresh.spec.ts)

- [ ] Check effect dependencies, stale closures and cleanup for dialogs, keyboard handlers, observers, timers, editor instances and uPlot. Open, close, resize and switch views repeatedly and look for duplicate work.
- [ ] Trace redraws after a y-only edit, a different x grid and a view change. Check cached point indices, independent axis ranges, log gaps, held snapshots and line-fit invalidation against a fresh render.
- [ ] Compare rendered series with exported data, clipboard images and Summary canvases. Inspect ordering, unequal lengths, precision, scale, asynchronous errors and temporary URL cleanup.
- [ ] Inspect labels, keyboard reachability, focus after dismissal, status announcements and disabled controls. Check scrolling and clipping at narrow widths with long values and errors.

## T05 Compute service and workers

[Protocol](../../app/src/compute/protocol.ts) · [Client](../../app/src/compute/WorkerComputeService.ts) ·
[Handler](../../app/src/compute/realEngine.ts) · [Runtime](../../app/src/compute/realWorkerRuntime.ts) ·
[Cancellation tests](../../app/test/workerCancellation.test.ts)

- [ ] Match each [ComputeService](../../app/src/compute/ComputeService.ts) operation to a request, handler and typed result. Trace the production entry to real WASM. Check that unsupported requests and failed asset loads cannot reach mock physics.
- [ ] Follow request IDs, progress, script output, final replies and errors through replacement, malformed messages and disposal. Every pending promise should settle once. Ignore callbacks from superseded workers.
- [ ] Inspect debounce and stale-result guards during rapid edits. Verify shared worker ownership for workspace actions and independent workers for Summary and line fitting. Stopping one should affect only the intended work.
- [ ] Check cooperative Stop, forced termination, timer cleanup and worker recreation under load. Measure message copying, UI response and cancellation separately from solver runtime against AC-10.

## T06 Lua bindings and sessions

[Worker bridge](../../app/src/compute/lua/) · [Array workspace](../../app/src/model/scriptArrays.ts) ·
[Native Lua](../../engine/src/project_lua.cpp) · [Parity checks](../../app/scripts/test-native-lua.mjs) ·
[API audit](../analysis/lua-api-audit-2026-10-25.md)

- [ ] Compare registrations, zero-based indices, aliases, element methods, solution columns and globals with the agreed API. Check ties-to-even array arguments versus truncating element and slab indices, numeric strings, bounds and finite doubles (D-50).
- [ ] Trace optical refresh, hook execution and readback for manual execution, standalone scans and fit evaluations. Check how globals, aliases and table cursors persist or reset across points, datasets, projects and failures.
- [ ] Inspect copied versus transferred snapshots. Failed compilation, execution or readback must discard partial changes. Confirm released workspaces cannot be reused until refreshed and failed sessions close.
- [ ] Compare native and Wasmoon diagnostics, source lines and excluded API behavior. Check generated coefficients through the actual Lua parser. Record any standard-library differences on agreed scripts.

## T07 Optical data and tensors

[Optical preparation](../../app/src/model/projectOptics.ts) ·
[Element refresh](../../app/src/model/refreshElementOptics.ts) · [Lookup kernel](../../engine/src/table_lookup.cpp) ·
[Tensor comparisons](../../app/scripts/test-native-element-tensors.mjs)

- [ ] Trace primary and companion lookup for all six table kinds. Check matching, interpolation at endpoints and duplicate energies, missing tables and out-of-range queries under strict and partial refresh.
- [ ] Compare stored, computed and file-backed dielectric and scattering tensors. Trace all nine complex components, anisotropy flags, magnetic versus tetragonal contributions and `.F` ownership before and after a script.
- [ ] Verify when a prepared table and its lookup cursor can be reused. Try descending queries, replacement under the same name and a second independent request. Inspect fallback to Chantler and the 277 stored Uranium rows (D-37/D-38).
- [ ] Check that spectra and tensor previews read the intended layer, element or logical slab. Compare cases with different compound and element counts and inspect input immutability (D-45/D-59).

## T08 Stack preparation

[Compound slicing](../../app/src/model/segmentedCompoundStack.ts) · [Element sampling](../../app/src/model/sampledElementLayers.ts) ·
[Native segmentation](../../engine/src/project_segmentation.cpp) · [Native elements](../../engine/src/project_elements.cpp) ·
[Binding trace](../analysis/magnetic-binding-audit-2026-10-25.md)

- [ ] Track stored, expanded and sliced indices separately. Check repetition limits, nested groups, boundary rows, layer depths and tensor alignment in both implementations. Compare conversion output with the same prepared stack.
- [ ] Inspect adaptive step selection, local and global overlap, minimum and maximum thickness and tolerance. Check finite advancement, size limits and explicit failure before partial output. Use the production double error-function lookup (D-41).
- [ ] Trace element mass-to-molar-density conversion, sampling margins, reduction and final sample. Compare density, optical values and tensor rows at the same depths on both sides of each interface.
- [ ] Check midpoint weighting, reversed bindings, zero amplitudes and additive or multiplicative composition. Test the first usable spline knot and its neighbors. “None” uses the stored row count. Unknown active bindings must fail even when equal to the slice count (D-46/D-51).

## T09 Scan preparation and resolution

[Calculation flow](../../app/src/model/realCalculation.ts) ·
[Energy coordinates](../../app/src/model/energyScanCoordinates.ts) ·
[Postprocessing](../../app/src/model/datasetPostprocessing.ts) · [Native calculation](../../engine/src/project_calculation.cpp)

- [ ] Compare generated qz grids before comparing intensities. Check that the [web grid](../../app/src/model/parrattRequest.ts) and [terminal grid](../../engine/NATIVE_TERMINAL.md) both start one step above qzMin and include qzMax, as in the 2.6.1 server. Trace measured duplicates and shift thresholds separately for each path.
- [ ] Check qz/angle and energy/wavelength conversions, fixed qz versus fixed angle, optical table range intersection and repeated addition at the final energy step.
- [ ] Follow refresh, hook execution, stack packing and beam setup for each energy sample. Inspect which optical state carries forward and which state each new request recreates.
- [ ] Compare fast and exact angular and energy convolution, including zero width, endpoints and qz scans with energy broadening. Check kernel normalization and treatment of samples outside the available range.
- [ ] Trace dataset offset and scale, qz⁴, polarization correction, both asymmetry definitions and moving averages in order. Check zero denominators and edge windows against the original. Verify alignment of measured and simulated columns.

## T10 Solvers and precision

[Parratt](../../engine/src/parratt.cpp) · [Visnovsky](../../engine/src/visnovsky.cpp) ·
[Zak](../../engine/src/zak.cpp) · [Precision check](../../engine/tests/check_precision.py) ·
[Native and WASM comparison](../../engine/tests/test_parratt.py)

- [ ] Compare packed layer order, roughness, polarization, analyzer, tensor conventions and output column order for each solver. Check simple interfaces and magnetic multilayers, including both beams.
- [ ] Inspect complex branch choices, nearly degenerate modes, zero contrast, grazing incidence and the high-qz boundary. Check explicit numerical failures and finite results before publication.
- [ ] Trace double precision through inputs, intermediate arrays, math libraries and outputs. Inspect `hc`, the standard error-function grid and interpolation, compiler contraction options and pinned scalar math paths across native and WASM.
- [ ] Separate an adapter discrepancy from a kernel discrepancy by comparing identical prepared inputs, then whole projects. Preserve raw per-point differences for [T15](#t15-original-references-and-acceptance).

## T11 Objectives and optimizers

[Web fit](../../app/src/model/realFit.ts) · [Dataset error](../../engine/src/fit_error.cpp) ·
[Native fit](../../engine/src/project_fit.cpp) · [Optimizer](../../engine/src/optim/nelder_mead.cpp) ·
[Capability tests](../../app/scripts/test-native-fit-capabilities.mjs)

- [ ] Reconcile the 28 target IDs with the [route audit](../analysis/production-capability-audit-2026-10-25.md). Check ordering, clipping, fixed dimensions and current versus fit-enabled dataset updates. The four deferred targets must fail before optical or script preparation.
- [ ] Check all eight dataset error modes against hand-computed small cases. Inspect accepted-row counts, positivity rules, qz and applicable energy windows, paired residuals, empty windows, zero weights and inactive datasets.
- [ ] Trace Q accumulation and its reference vector for ordinary Simplex and annealing. Compare initial scaling, bound handling, saved seed, temperature schedule, evaluation limits and stop conditions across web and native paths.
- [ ] Match progress, best score, candidate, dataset preview and applied updates to actual evaluations. Check the separate unweighted six-parameter line objective. Keep fit quality and identical evaluation results distinct.

## T12 WASM and C interface

[C declarations](../../engine/include/remagx/core.h) · [Exports](../../engine/src/wasm_exports.cpp) ·
[JavaScript adapters](../../engine/wasm/) · [Allocation tests](../../engine/tests/allocation_error_checks.mjs)

- [ ] Match exported symbols, argument order, scalar widths, buffer strides and return codes from the C headers through CMake and the JavaScript adapters. Check solver, segmentation, table and optimizer calls.
- [ ] Inspect length and byte-count validation before allocation, null buffers, partial allocation failures and memory growth. Confirm fresh heap views after growth and independent result arrays after reuse.
- [ ] Follow native handles, prepared samplers, callback registrations and temporary buffers through success, exceptions and cancellation. Check that the first error survives cleanup and the next calculation still works.

## T13 Native integration

[CLI dispatch](../../engine/src/terminal.cpp) · [Native documents](../../engine/NATIVE_PROJECT.md) ·
[Fit runner](../../engine/src/project_fit_runner.cpp) · [Conversion](../../engine/src/terminal_conversion.cpp) ·
[Installation tests](../../engine/tests/test_terminal_install.py)

- [ ] Follow both project formats through validation, table discovery, optional Lua and command dispatch. Match each supported route to its web equivalent where one exists. Separate terminal-specific grids from GUI grids and dataset fits.
- [ ] Inspect locale-independent double output, exit statuses, stderr diagnostics and handling of SIGINT. Verify no partial curves on failure and that a stopped fit publishes only an evaluated candidate.
- [ ] Trace `-convert` through companion loading, tensor construction, temporary output and replacement. Check error cleanup and existing-file behavior. Compare against D-42's corrected tensor construction.
- [ ] Check the installed executable, shared library lookup, optional Lua dependency and notices after relocating the Linux installation. Record platform limits and any dependency on private sources or browser assets.

## T14 Tests and legacy inventory

[UI inventory](../../tools/inventory/README.md) · [Chromium fixtures](../../app/e2e/fixtures.ts) ·
[Worker checks](../../app/scripts/test-real-service.mjs) · [Corpus harness](../../app/test/corpusSupport.ts)

- [ ] Check that the inventory classifies every entry as ported, dropped with a reason or deferred (AC-12). Trace representative entries from active original forms and handlers to the implemented route and runtime assertion. Reconcile exclusions with the journal.
- [ ] For each workflow, identify the closest model, native, WASM and Chromium evidence. Inspect fixture independence, meaningful assertions and negative cases. Distinguish mocks, injected protocol responses and the built production worker.
- [ ] Check which tests actually ran, skipped or timed out. Inspect diagnostic result fields and mismatch counts even when a command exits successfully. Verify the test would detect a wrong value, wrong series or stale project.
- [ ] Check that the public test run can omit an unset corpus and the strict local run rejects missing, empty or symlinked inputs. Account for all 99 baseline imports and any later additions under AC-4. Keep public CI independent of private data (D-48).

## T15 Original references and acceptance

[Original reference record](../../tools/golden/legacy/SIMULATION_REFERENCE.md) ·
[Rebuild tooling](../../tools/rebuild/README.md) · [Fit comparisons](../../app/scripts/test-fit-references.mjs) ·
[Wine crosscheck](../../tools/golden/crosscheck) · [Open items](../../AGENTS.md#final-acceptance--after-functional-work-d-40)

- [ ] **A1** Record source and binary versions, hashes, compiler settings, project and companion identities, script settings, seeds and observation limits. Separate the private original 2.6 rebuild and original optimizer from the public native port and WASM build. List missing inputs and incomplete outputs.
- [ ] **A2 / AC-5** Compare native and production WASM separately with the original on the same inputs. Check counts, coordinates and every output column point by point using `abs(new − ref) ≤ 1e-10 × abs(ref) + 1e-15` (D-23). Record the first mismatch, maxima and uncovered combinations from W05–W10 and W14.
- [ ] **A2 corrections** Identify production D-41 lookup runs separately from runs with injected original samples. Review the selected-element tensor, spline endpoint, disabled binding and selected-slab corrections (D-45, D-46, D-51, D-59) on representative inputs.
- [ ] **A3 / AC-9** Check at least three distinct corpus projects with matched seeds and `final χ²(new) ≤ final χ²(original) × (1 + 1e-6)` (D-28). Separate existing Simplex evidence from the weak adaptive case, slow case, annealing, broader Q coverage and production lookup. A timeout cannot establish convergence.
- [ ] **A4 / AC-6** Compare the original 2.6 rebuild with Wine 2.3.1 using ordered raw qz and R pairs at `1e-6` relative, with no absolute allowance. Preserve the recorded discrepancies, including shift and fast-resolution cases. Distinguish unavailable cases from failures. Do not normalize or interpolate away a mismatch.
- [ ] **A5** Reconcile the [workflow evidence](../analysis/workflow-acceptance-evidence-2026-10-25.md) with the actual scripts, files, browser interactions and CLI cases reviewed with the user. Record outstanding examples and limitations, including any desktop picker interactions covered only by test doubles.

Confirm the representative examples, D-40's provisional comparison criteria and
treatment of low or zero reflectivity with the user at final review. Ask before
changing any tolerance, making an exception, departing from legacy physics or
changing Lua globals or their meaning (D-29).

## T16 Build and delivery

[CMake](../../engine/CMakeLists.txt) · [WASM assets](../../app/wasmAssets.ts) ·
[Pages workflow](../../.github/workflows/pages.yml) · [Container workflow](../../.github/workflows/container.yml) ·
[Docker guide](../../docker/README.md)

- [ ] Compare the documented clean-checkout build with CI. Check Node and lockfile use, the Emscripten pin, generated schema dependencies, native Lua options and build order. Missing production engine assets must stop packaging.
- [ ] Trace content versions and relative paths for the worker, loader, binary, adapters and Lua runtime under a static subpath. Check the built app with off-origin requests blocked, including worker fetches (AC-13).
- [ ] Inspect optional Compose output for a nonempty index and byte equality of `app/dist/engine.wasm` with the packaged core (AC-1). Check that the normal local build still works independently of Docker.
- [ ] Follow a revision from checkout through tests, artifact upload and deployment. Verify that only a successful build can publish its own static output and that the recorded CI run corresponds to the revision under review.

## T17 Privacy, licences and provenance

[Corpus policy](../../AGENTS.md#commands) · [Docker context](../../.dockerignore) ·
[Data tooling](../../tools/data/) · [Third-party notices](../../engine/third_party/) · [Licence](../../LICENSE)

- [ ] Inspect tracked fixtures, build contexts, logs and published artifacts for private projects, measurements, scripts, paths or binaries. Verify anonymous corpus diagnostics, unchanged original sources and separation of local reference output (D-20/D-30).
- [ ] Trace what project scripts can access in Wasmoon and optional native Lua, including standard libraries. Check how file contents and diagnostics reach the UI, storage and exports. Verify that error details render as text and record the actual isolation limits.
- [ ] Check the provenance of both optimizers and their test inputs. Keep Numerical Recipes implementations and translations outside the public tree. Verify dependency licences and distributed notices against the GPL-3.0 project rules (D-31/D-32).
- [ ] Trace bundled Chantler data to its source manifest, attribution and recorded redistribution decision. Check that web and native builds use the same approved rows and the exporter guards the Uranium endpoint.

[Back to the review map](README.md) · [Functional checklist](functional.md)
