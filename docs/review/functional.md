# Functional review checklist

[Review map and evidence format](README.md) · [Technical checklist](technical.md)

Follow each workflow through the visible result and the saved project. Use
[public fixtures](../../app/test/fixtures) for reproducible cases and keep real
measurements private. For a state-changing action, compare the affected values
before, after and after Undo. For a rejected or cancelled action, check what the
user can do next. Record the input, outcome and scope before ticking a box.

## W01 Project import

[Open and examples](../../app/src/state/useProjectFileCommands.ts) ·
[Legacy reader tests](../../app/src/import/allFile.test.ts) ·
[Browser file tests](../../app/e2e/persistence.spec.ts)

- [ ] Open a bundled tutorial and its `.all` file separately. Compare the layers, datasets, embedded scripts and fit settings. Both should offer a JSON destination and leave the original untouched.
- [ ] Import variants with unknown keys, precision 0, 2 or 3 and Levenberg-Marquardt or Evolution settings. Check the report for the affected keys, double override and Simplex fallback. Compare results bit for bit with the matching precision 1 input (AC-3).
- [ ] Open JSON with active legacy Fourier settings. Confirm the warning, explicit rejection of the old operation and undoable removal. Check legacy `.all` reporting separately (D-44).
- [ ] Cancel Open, then try malformed JSON and an unsupported project version. Verify that the current project, history and next Save destination survive.

## W02 Save and recovery

[Browser file actions](../../app/src/ui/fileActions.ts) ·
[Delayed writes](../../app/e2e/saveSession.spec.ts) ·
[Delayed startup reads](../../app/e2e/autosaveRecovery.spec.ts)

- [ ] Exercise Save and Save As with Chromium file handles, then upload and download with the picker APIs disabled. Reopen the written JSON and compare full-precision values, measurements, scripts and fit targets.
- [ ] Delay a save. Edit, start a new project or open another file before it completes. Check the written snapshot, unsaved marker and destination of the next save in each case.
- [ ] Reload after autosave. Repeat with a delayed startup read while editing, undoing an edit, opening a file or choosing New. The newer work must survive this read and the following reload.
- [ ] Cancel or deny a write. Verify that existing files are safe, unsaved edits remain recoverable and a subsequent Save As succeeds.

## W03 Workspace and editing

[Workspace](../../app/src/App.tsx) · [Section definitions](../../app/src/ui/SidePanel.tsx) ·
[Slider tests](../../app/e2e/valueSlider.spec.ts) · [Mode changes](../../app/e2e/modeSelection.spec.ts)

- [ ] Navigate the menus, toolbar and Experiment, Sample and Fit tabs. Check section visibility in Element Mode and annealing, then reload to verify expansion preferences.
- [ ] Edit numbers by keyboard and slider. Check invalid input, Escape, full stored precision, live repaint and one Undo for a complete drag. Redo should restore the committed value.
- [ ] Switch between stacks of different lengths and an empty element stack. Check selection, Add Layer, Undo and Redo without changing the inactive representation.
- [ ] Use keyboard shortcuts inside and outside text editors. Check dialog focus and dismissal, legibility at smaller window sizes and whether disabled or deferred commands explain their limits.

## W04 Measured datasets

[ASCII dialog](../../app/src/ui/AsciiImportDialog.tsx) ·
[Reader tests](../../app/src/import/asciiData.test.ts) · [Dataset tests](../../app/e2e/datasets.spec.ts)

- [ ] Import headers, comments, decimal commas and different separators. Compare the preview and stored rows with the file. Inspect skipped lines, missing cells and any values filled in automatically.
- [ ] Map qz or θ, energy, R, R+/R− and asymmetry columns. Check the angle conversion at a known energy and verify point counts, ordering, units and labels.
- [ ] Give two datasets distinct shifts, polarization, resolution, scale, offset and weight. Change the selected dataset and fit inclusion independently. Confirm the correct measured curve and unchanged raw samples after save and reload.
- [ ] Reorder datasets, delete one and undo. Verify selection, overlays and fit inclusion, including the last-dataset case.

## W05 Compound layers

[Layer table](../../app/src/ui/LayerTable.tsx) ·
[Material Settings](../../app/e2e/materialSettings.spec.ts) ·
[Boundary cells](../../app/e2e/boundaryCells.spec.ts) · [Repetition tests](../../app/src/model/compoundLayers.test.ts)

- [ ] Add and remove an interior layer. Check substrate and ambient positions, unavailable thickness and roughness cells, and whether fit targets and profile bindings follow the intended physical layers.
- [ ] Edit chemical formula and mass density in Material Settings (g/cm³). Check γ as azimuth and φ as polar angle. Compare OK, Cancel, Escape and Undo, including associated Fit flags.
- [ ] Compare an explicitly repeated stack with a nested multilayer sequence. Check expansion order and outer media. Try invalid indices and parentheses, correct them and calculate again.

## W06 Elements and slabs

[Material conversion](../../app/src/model/materialElements.ts) ·
[Conversion tests](../../app/e2e/materialElements.spec.ts) · [Slab tests](../../app/src/model/elementLayers.test.ts)

- [ ] Convert a repeated compound stack with known formulas and densities. Check generated element order, slab thickness, roughness and molar densities (mol/cm³). Inspect warnings for empty or unsupported formulas.
- [ ] Compare preview, Cancel, **Replace element data** and Undo. Only the intended element data and affected fit references should be replaced. Check that the stored compound stack survives.
- [ ] Change the selected element, edit its slabs and scattering factors, then switch back. Verify isolation of values and Fit flags, including unavailable outer cells in both editors.

## W07 Optical tables

[Table reader](../../app/src/import/tables.ts) · [Library tests](../../app/e2e/materialLibrary.spec.ts) ·
[Database updates](../../app/e2e/databaseValues.spec.ts)

- [ ] Load compound `.db`, `.m`, `.e` and element `.ff`, `.ffm`, `.F` tables. Check case, names, companion lookup, replacement and the selected element's complete tensor (D-45).
- [ ] Compare manual values, automatic calculation and an explicit database update at two energies. Verify which scalars and tensors are temporary, which persist and which Undo restores.
- [ ] Try missing and out-of-range data with Chantler enabled and disabled. Check that the report identifies the affected material and distinguishes fallback, retained values and errors.
- [ ] Reload, replace and clear the library. Reopen the same JSON with an empty library. Distinguish project values from browser-local tables and check recovery when storage is unavailable.

## W08 Segmentation and magnetism

[Sample controls](../../app/src/ui/sections/SampleSections.tsx) ·
[Layer conversion](../../app/src/model/layerConversion.ts) ·
[Segmentation tests](../../app/e2e/segmentation.spec.ts) · [Binding tests](../../app/e2e/profileBinding.spec.ts)

- [ ] Compare Nevot–Croce with adaptive segmentation. Change step limits, tolerance and overlap model. Check the illustrated slices and confirm which sampling controls remain active in Element Mode.
- [ ] Edit Gaussian and spline profiles in additive and multiplicative modes. Check knots, layer bindings, earlier-profile coupling metadata, and the result of disabling a profile with “none” across repetitions.
- [ ] Preview **To layer list** from each mode. Compare the generated rows with the applied stack, replacement notes, remapped boundary targets and cleared interior bindings. Check retained repetition settings on the next calculation.
- [ ] Cancel or invalidate a preview and try a single-row result (D-47). No replacement should occur. Undo a valid multi-row conversion and compare both stored stacks and references.

## W09 Experiments and scans

[Experiment controls](../../app/src/ui/sections/ExperimentSections.tsx) ·
[Preferences](../../app/src/ui/PreferencesDialog.tsx) · [Real service checks](../../app/scripts/test-real-service.mjs)

- [ ] Switch energy and wavelength input. Check equivalent settings using `hc = 12398.326 eV·Å`. Compare generated and measured qz grids, then energy scans at fixed qz and fixed angle. Inspect first point, last point and count.
- [ ] Exercise Parratt, full Matrix (Visnovsky) and Zak with compound and element samples. Record solver, sample mode and scan for each result so missing combinations are visible.
- [ ] Give the two incident beams distinct polarizations, toggle the analyzer and compare Monochromatic, Dichroic and Asymmetry. Check R+ and R− ordering, difference and normalized difference at known points.
- [ ] Vary angular and energy broadening independently, including zero width and fast versus exact settings. Inspect averaging, qz⁴ and polarization corrections individually before combining them.

## W10 Profiles and spectra

[View dispatch](../../app/src/compute/calculateView.ts) ·
[Density](../../app/e2e/densityProfiles.spec.ts) · [Spectrum](../../app/e2e/layerSpectrum.spec.ts) ·
[Tensors](../../app/e2e/tensorViews.spec.ts)

- [ ] Compare optical and magnetic depth profiles with the stack used for the scan. Verify substrate origin, depth direction, units, slice boundaries and element densities. The legacy layers command covers profiles only (D-26).
- [ ] Select layers and elements with visibly different data. Check optical and magnetic spectra and scattering factors against the selected table's energy samples. Vary compound row count while keeping the selected element slab fixed (D-59).
- [ ] Compare diagonal, upper and lower tensor components in the preview, plot and export. Verify that changing views leaves the project and Undo history intact and missing data clears obsolete results.

## W11 Plots and exports

[Plot controls](../../app/src/ui/PlotPanel.tsx) · [Redraw and Hold](../../app/e2e/plotRefresh.spec.ts) ·
[Angle axis](../../app/e2e/angleAxis.spec.ts) · [Export tests](../../app/e2e/plotExport.spec.ts)

- [ ] Zoom by drag and wheel, reset with Scale and change plot properties. Verify linear and log axes, nonpositive samples, qz/θ conversion and the independent energy axis.
- [ ] Hold the measured and simulated series, then change thickness and point count under manual zoom. Compare the updated plot with a fresh plot at the same limits. Verify the held values, labels and beam order. Clear should remove the snapshot and preserve zoom.
- [ ] Compare diagram files, clipboard columns and images with the displayed series. Inspect unequal grids, held curves, axes, units and precision. Check the separate layer-table ASCII export and recovery from denied clipboard access.

## W12 Area and line fitting

[Selection rules](../../app/src/model/plotArea.ts) · [Line shape](../../app/src/model/lorentzianStep.ts) ·
[Area tests](../../app/e2e/plotArea.spec.ts) · [Fit tests](../../app/e2e/lineFit.spec.ts)

- [ ] Select in both directions on linear and log axes. Verify inclusive bounds on the second plotted series. Held curves and overlays must not substitute for missing input. The project fit window stays unchanged.
- [ ] Fit a known Lorentzian+Step peak. Recompute the overlay and unweighted squared error from the six exported parameters. Check that the curve, expression and reported score describe the same evaluated result.
- [ ] Try an empty interval, a selection with only one distinct x value and a negative background. Stop a running fit or change the selection or source. Check the message, absence of stale overlays, unchanged history and successful retry.

## W13 Summary

[Summary dialog](../../app/src/ui/SummaryDialog.tsx) · [Chart rendering](../../app/src/ui/SummaryChart.tsx) ·
[Summary tests](../../app/e2e/summary.spec.ts)

- [ ] Open Summary with mixed qz and energy datasets, including one excluded from fitting. Reconcile every measured and calculated chart, paired beam, asymmetry and weighted error with its dataset.
- [ ] Change layout, chart size and axis scaling. Verify that Update retains the opening snapshot, reopening recalculates it and data and PNG exports include charts below the visible area.
- [ ] Check the explicit TEY error, Stop and close during calculation. Reopen with valid data and confirm the main calculation, project and Undo history remain usable.

## W14 Lua scripts

[Script Window](../../app/src/ui/ScriptWindow.tsx) · [Menu tests](../../app/e2e/scriptMenus.spec.ts) ·
[Generated code tests](../../app/test/scriptSnippetsLua.test.ts) · [API audit](../analysis/lua-api-audit-2026-10-25.md)

- [ ] Execute Default and BeforeCalculation manually from the menu and editor. Check the selected program, single execution, output, committed edits and Undo.
- [ ] Generate optical and magnetic ratio snippets with tiny coefficients. Check full precision after Lua parses them. Separately run the layer-coupling generator and check which rows change. Save and reopen the project.
- [ ] Compare enabled and disabled hooks on a scan and a multi-dataset fit. Distinguish temporary calculation changes from an explicit manual script edit.
- [ ] Trigger compile and runtime errors on known lines. Try a deferred API and the excluded `CalculateReflectivity` and `GetError`. Check names, lines and messages, unchanged input and a successful subsequent execution.

## W15 Fit setup

[Fit sections](../../app/src/ui/sections/FitSections.tsx) · [Cell targets](../../app/e2e/cellFit.spec.ts) ·
[Profile targets](../../app/e2e/profileFit.spec.ts) · [Dataset error tests](../../app/src/model/projectDatasetError.test.ts)

- [ ] Add targets from table cells and the parameter list. Include a layer angle, slab, magnetic profile and script parameter. Transfer values both ways and check target identity after insertion, deletion and Undo.
- [ ] Try fixed, reversed and narrow bounds, missing targets and an empty active dataset list. Check which values are accepted, which are clipped and which prevent a fit. Deferred TEY and Kramers-Kronig targets must produce named errors.
- [ ] Evaluate χ² on a small mixed project. Reconcile linear and log errors, inclusive fit windows, dataset weights and active flags. Compare the standalone statistic with the optimizer's separate Q contribution.

## W16 Fit execution

[Fit runner](../../app/src/state/useFitRunner.ts) · [Result merge tests](../../app/src/model/mergeFitResult.test.ts) ·
[Session tests](../../app/src/state/fitSession.test.ts) · [Timing tests](../../app/e2e/responsiveness.spec.ts)

- [ ] Start Simplex and Simplex with annealing on saved inputs. Compare progress, preview, fitted parameters and final χ² with the evaluated candidate. Record the seed and termination reason where available.
- [ ] Observe at least two iteration advances. Verify that a tab switch takes less than 200 ms and Stop settles within 1 s (AC-10). Check that bound editors lock while fitting and unlock afterward.
- [ ] Compare normal completion, cooperative Stop with a best result and forced termination without one. Check which fitted fields and dataset updates are applied, whether unrelated edits survive and what Undo restores.
- [ ] Change the project structure or open another file during a fit. Old progress and results must not affect the new session. Retry successfully. Record fit quality separately under [T15](technical.md#t15-original-references-and-acceptance).

## W17 Errors and cancellation

[Error mapping](../../app/src/model/calculationErrors.ts) ·
[Error dialogs](../../app/e2e/calculationErrors.spec.ts) · [Engine loading](../../app/e2e/realEngine.spec.ts)

- [ ] Exercise the six legacy error families (`RX_QZ`, `RX_DB`, `RX_CSCRIPT`, `RX_ESCRIPT`, `RX_ML`, `RX_UNKNOWN`). Check the summary, full detail, actionable guidance and dismissal. Label injected errors separately from actual failing inputs.
- [ ] Block the WASM asset, then restore it and reload. Check the visible failure, absence of simulated fallback data and recovery using the real engine.
- [ ] Stop a busy or blocked calculation, script, preview and database update. Verify timely cancellation, unchanged project and history, no stale messages or curves, and a working next request.
- [ ] Select an unsupported algorithm or import a deferred setting. Verify the visible explanation and preservation of the saved choice. Check that no other solver runs in its place.

## W18 Native terminal

[Command guide](../../engine/NATIVE_TERMINAL.md) · [Entry point](../../engine/src/terminal.cpp) ·
[Terminal comparisons](../../app/scripts/test-native-terminal.mjs) · [Conversion tests](../../engine/tests/test_terminal_conversion.py)

- [ ] Check `-v`, help, bad arguments and exit codes. Run `-refl` and `-dicrefl` on equivalent `.all` and JSON projects. Inspect qz, R or R+/R− columns, precision and ordering. Account for the terminal's own generated qz grid.
- [ ] Run `-fit` on qz, energy and mixed datasets. Reopen stdout as a project and inspect stderr for the score, evaluation count and termination details. Check Ctrl+C before and after a best candidate exists.
- [ ] Use disposable copies for `-convert` with and without a magnetic companion. Inspect the resulting `.e` tensor and verify the source files remain unchanged (D-42).
- [ ] Compare builds with and without optional Lua on scripted inputs. Try missing tables and malformed data. Require clear diagnostics, no partial scientific rows on failed calculations and intact input files.

[Back to the review map](README.md) · [Technical checklist](technical.md)
