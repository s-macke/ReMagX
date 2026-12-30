// Native dataset curves compared with production web orchestration and actual WASM.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import * as adapter from '../../engine/wasm/parratt.mjs'
import * as segmentation from '../../engine/wasm/segmentation.mjs'
import { calculateFitError } from '../../engine/wasm/fit_error.mjs'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const executable = resolve(process.argv[2] ?? resolve(root, 'build/engine/project_dataset_tests'))
const wasm = resolve(process.argv[3] ?? resolve(root, 'build/wasm'))
const { default: createCore } = await import(pathToFileURL(resolve(wasm, 'remagx-core.mjs')))
const instance = await createCore()
const lookupRun = spawnSync(executable, [], { input: '{"lookup":true}\n', encoding: 'utf8', timeout: 10000 })
assert.equal(lookupRun.status, 0, lookupRun.stderr || String(lookupRun.error))
assert.deepEqual(JSON.parse(lookupRun.stdout), Array.from(adapter.generateErrorFunctionLookup(instance)),
  'Production native/WASM standard erf lookup must use identical double values')
const engine = {
  energyScan: request => adapter.calculateParrattEnergyScan(instance, request),
  zakEnergy: request => adapter.calculateZakEnergyScan(instance, request),
  matrixEnergy: request => adapter.calculateVisnovskyEnergyScan(instance, request),
  elementPreparation: {
    errorSamples: Array.from(adapter.generateErrorFunctionLookup(instance)),
    density: request => adapter.calculateElementDensity(instance, request),
    optics: request => adapter.calculateElementOptics(instance, request),
  },
  calculate: request => adapter.calculateParrattQz(instance, request),
  zakQz: request => adapter.calculateZakQz(instance, request),
  matrixQz: request => adapter.calculateVisnovskyQz(instance, request),
  dielectricTensor: request => adapter.calculateDielectricTensor(instance, request),
  scatteringTensor: request => adapter.calculateScatteringTensor(instance, request),
  lookup: (table, queries, cursor) => adapter.lookupTable(instance, table, queries, cursor),
  segmentation: {
    errorSamples: Array.from(adapter.generateErrorFunctionLookup(instance)),
    sample: request => segmentation.calculateSegmentedOptics(instance, request),
    prepareSampler: request => segmentation.createSegmentedOpticalSampler(instance, request),
    subdivide: request => segmentation.calculateAdaptiveSegments(instance, request),
    density: request => adapter.calculateLayerDensity(instance, request),
    apply: request => adapter.applyMagneticProfiles(instance, request),
  },
}
const server = await createServer({ root: resolve(root, 'app'), configFile: false,
  server: { middlewareMode: true, hmr: false }, appType: 'custom' })
try {
  const { createDefaultProject } = await server.ssrLoadModule('/src/model/defaults.ts')
  const { nativeLegacyImportDefaults } = await server.ssrLoadModule('/src/import/allFile.ts')
  const { prepareFitDataset } = await server.ssrLoadModule('/src/model/fitDataset.ts')
  const { calculateRealCurve } = await server.ssrLoadModule('/src/model/realCalculation.ts')
  const { parseOpticalTable } = await server.ssrLoadModule('/src/import/tables.ts')
  const { storedOpticalState } = await server.ssrLoadModule('/src/model/storedOpticalState.ts')
  const { evaluateProjectDatasetError } = await server.ssrLoadModule('/src/model/projectDatasetError.ts')
  const inputs = [], expected = []
  const base = createDefaultProject()
  base.scripts.enabled = false
  base.calculation.automaticOpticalConstants = false
  base.calculation.roughnessModel = 'nevot-croce'
  base.sample.multilayer.enabled = false
  base.sample.layers[1].deltaMag = 2e-6
  base.sample.layers[1].betaMag = 4e-7
  base.sample.layers[1].magnetization = { gamma: 37, phi: 63 }
  base.experiment.resolution.energyFwhm = 0
  base.calculation.averaging = 0
  base.calculation.postProcessing = { multiplyByQz4: false, divideByCos2ThetaSquared: false, fourierTransform: false }
  const add = (project, tables = [], energyCalculation = false) => {
    const original = structuredClone(project)
    const prepared = prepareFitDataset(project, 0)
    let result
    try {
      const curve = calculateRealCurve(prepared.project, tables.map(table => parseOpticalTable(table.text, `${table.name}.${table.kind}`)), engine, prepared.scan, prepared.beams, undefined, undefined, 'existing')
      const asymmetry = [2,6].includes(prepared.errorMode), paired = [3,7].includes(prepared.errorMode), columns = prepared.measurement
      const error = calculateFitError(instance, { mode: prepared.errorMode, qz: columns.qz, energy: columns.energy,
        measured: asymmetry ? columns.asymmetry : paired ? columns.reflectivityPlus : columns.reflectivity,
        calculated: asymmetry ? curve.asymmetry : curve.reflectivityPlus,
        ...(paired ? { measuredSecond: columns.reflectivityMinus, calculatedSecond: curve.reflectivityMinus } : {}), ...project.fit.window })
      result = { ok: true, qz: curve.qz, plus: curve.reflectivityPlus, minus: curve.reflectivityMinus,
        asymmetry: curve.asymmetry, mean: error.error, weighted: prepared.weight * error.error, accepted: error.accepted, ...(energyCalculation ? { energy: curve.energy } : {}) }
    } catch { result = { ok: false } }
    assert.deepEqual(project, original)
    inputs.push({ project: JSON.stringify(project), index: 0, calculate: true, tables, energyCalculation })
    expected.push(result)
  }
  for (const algorithm of ['parratt','zak','matrix']) for (const mode of ['log','linear','asymmetry','paired']) {
    for (const variant of ['plain','corrections','averaging','broadened','tiny-shift','segmented','exact','complex','broadened-corrections']) {
      const project = structuredClone(base)
      project.calculation.algorithm = algorithm
      project.fit.errorFunction = mode === 'linear' ? 'lin-chi2' : 'log-chi2'
      const columns = { qz: [.03,.08,.06,.06,.12] }
      if (mode === 'asymmetry') columns.asymmetry = [.1,.2,-.1,0,.02]
      else if (mode === 'paired') { columns.reflectivityPlus = [.3,.1,.02,.02,.001]; columns.reflectivityMinus = [.2,.08,.03,.03,.002] }
      else columns.reflectivity = [.3,.1,.02,.02,.001]
      const dataset = { ...nativeLegacyImportDefaults().dataset, columns, active: true, energy: 8000,
        angularResolution: .001, qzShift: .002, intensityScale: 1.2, intensityOffset: .0001, errorWeight: 3 }
      project.datasets = [dataset]
      project.fit.window = { qzMin: 0, qzMax: 1, energyMin: 0, energyMax: 10000 }
      if (variant === 'corrections') {
        project.calculation.postProcessing.multiplyByQz4 = true
        project.calculation.postProcessing.divideByCos2ThetaSquared = true
        dataset.polarization.beam1 = { sigma: { re: 0, im: 0 }, pi: { re: 1, im: 0 } }
        project.calculation.asymmetryDefinition = 'difference'
      }
      if (variant === 'averaging') project.calculation.averaging = 1
      if (variant === 'broadened') { project.experiment.resolution.energyFwhm = 3; project.calculation.averaging = 1 }
      if (variant === 'exact') project.experiment.resolution.fastConvolution = false
      if (variant === 'complex') {
        dataset.polarization.beam1 = { sigma: { re: .6, im: .2 }, pi: { re: -.4, im: .5 } }
        dataset.polarization.beam2 = { sigma: { re: .3, im: -.2 }, pi: { re: .6, im: .1 } }
        project.experiment.polarization.analyzer = 'pi'
        dataset.polarization.analyzer = 'none'
      }
      if (variant === 'broadened-corrections') {
        project.experiment.resolution.energyFwhm = 3
        project.calculation.postProcessing.multiplyByQz4 = true
        project.calculation.postProcessing.divideByCos2ThetaSquared = true
        dataset.polarization.beam1 = { sigma: { re: 0, im: 0 }, pi: { re: 1, im: 0 } }
      }
      if (variant === 'tiny-shift') dataset.qzShift = 1e-10
      if (variant === 'segmented') project.calculation.roughnessModel = 'segmentation'
      add(project)
    }
  }
  // Energy scans refresh each table even with automatic constants disabled.
  for (const algorithm of ['parratt','zak','matrix']) for (const mode of ['log','linear','asymmetry','paired']) {
    for (const variant of ['plain','broadened','corrections','segmented','partial-range','missing','element','element-range']) {
      const project = JSON.parse(inputs[0].project)
      project.calculation.algorithm = algorithm
      project.fit.errorFunction = mode === 'linear' ? 'lin-chi2' : 'log-chi2'
      const dataset = project.datasets[0]
      dataset.qzShift = 1e-10; dataset.energyShift = 3
      dataset.columns = { qz: [.03,.08,.06,.06,.12], energy: [7900,8000,8000,8100,8200] }
      if (mode === 'asymmetry') dataset.columns.asymmetry = [.1,.2,-.1,0,.02]
      else if (mode === 'paired') { dataset.columns.reflectivityPlus = [.3,.1,.02,.02,.001]; dataset.columns.reflectivityMinus = [.2,.08,.03,.03,.002] }
      else dataset.columns.reflectivity = [.3,.1,.02,.02,.001]
      const tables = []
      project.sample.layers.forEach((layer, index) => {
        layer.opticalTable = `public-layer-${index}`
        const factor = index === project.sample.layers.length - 1 ? 0 : index + 1
        tables.push({ name: layer.opticalTable, kind: 'db', text: `${variant === 'partial-range' && index === 0 ? 8000 : 7800} ${factor * 1e-5} ${factor * 1e-7}\n8300 ${factor * 2e-5} ${factor * 2e-7}\n` })
        tables.push({ name: layer.opticalTable, kind: 'm', text: `7800 ${factor * 2e-6} ${factor * 1e-7}\n8300 ${factor * 3e-6} ${factor * 2e-7}\n` })
      })
      if (variant === 'broadened') { project.experiment.resolution.energyFwhm = 80; project.calculation.averaging = 1 }
      if (variant === 'corrections') {
        project.calculation.postProcessing.multiplyByQz4 = true
        project.calculation.postProcessing.divideByCos2ThetaSquared = true
        project.calculation.asymmetryDefinition = 'difference'
        dataset.polarization.beam1 = { sigma: { re: 0, im: 0 }, pi: { re: 1, im: 0 } }
      }
      if (variant === 'segmented') project.calculation.roughnessModel = 'segmentation'
      if (variant === 'missing') tables.shift()
      if (variant.startsWith('element')) {
        project.sample.mode = 'element'
        project.calculation.segmentation.minThickness = .5
        project.calculation.segmentation.tolerance = 1e-9
        project.sample.elementProfiles = [{ element: 'Fe', f1: 25, f2: 2, f1Mag: .4, f2Mag: .1,
          slabs: [{ thickness: 900, density: .08, roughness: 3 }, { thickness: 27, density: .09, roughness: 2 }, { thickness: 800, density: 0, roughness: 7 }] }]
        tables.length = 0
        tables.push({ name: 'Fe', kind: 'ff', text: `${variant === 'element-range' ? 8000 : 7800} 25 2\n8300 26 3\n` },
          { name: 'Fe', kind: 'ffm', text: '7800 .4 .1\n8300 .5 .2\n' })
      }
      add(project, tables, true)
    }
  }
  const unavailable = ['script', 'energy'].map(kind => {
    const project = JSON.parse(inputs[0].project)
    if (kind === 'script') { project.scripts.enabled = true; project.scripts.beforeCalculation = 'print(1)' }
    else project.datasets[0].columns.energy = project.datasets[0].columns.qz.map(() => 8000)
    return { project: JSON.stringify(project), index: 0, calculate: true }
  })
  // Follow unsupported requests with a valid request in the same native process.
  const requests = [...inputs, ...unavailable, inputs[0]]
  const run = spawnSync(executable, [], { input: requests.map(value => JSON.stringify(value)).join('\n') + '\n',
    encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 120000 })
  assert.equal(run.status, 0, run.stderr || String(run.error))
  const actual = run.stdout.trimEnd().split('\n').map(line => JSON.parse(line).calculation)
  assert.equal(actual.length, expected.length + 3)
  assert.deepEqual(actual.slice(expected.length, expected.length + 2), [{ ok: false }, { ok: false }])
  assert.deepEqual(actual.at(-1), actual[0], 'Valid calculation recovers after unsupported requests')
  let successes = 0
  const mismatches = []
  for (let index = 0; index < expected.length; index++) {
    const current = actual[index], reference = expected[index], label = `Fit curve case ${index + 1}`
    assert.equal(current?.ok, reference.ok, label)
    if (!reference.ok) continue
    successes++
    assert.deepEqual(current.qz, reference.qz, `${label} coordinates`)
    if (reference.energy) assert.deepEqual(current.energy, reference.energy, `${label} energies`)
    assert.equal(current.accepted, reference.accepted, `${label} accepted points`)
    for (const key of ['plus','minus','asymmetry','mean','weighted']) {
      const values = Array.isArray(reference[key]) ? reference[key] : [reference[key]]
      const results = Array.isArray(current[key]) ? current[key] : [current[key]]
      assert.equal(results.length, values.length, label)
      values.forEach((value, point) => {
        if (Math.abs(results[point] - value) > 1e-15 + 1e-10 * Math.abs(value))
          mismatches.push(`${label}/${key}/${point}: ${results[point]} vs ${value}`)
      })
    }
  }
  assert.deepEqual(mismatches, [])
  assert.equal(successes, inputs.length, 'All public curve fixtures must calculate successfully')
  const serialInputs = [], serialExpected = []
  for (const algorithm of ['parratt','zak','matrix']) for (const element of [false,true]) {
    for (const automatic of [false,true]) for (const reversed of [false,true]) for (const broadening of [false,true]) {
      const fixture = inputs[108 + (element ? 6 : 0)]
      const project = JSON.parse(fixture.project)
      project.calculation.algorithm = algorithm
      project.calculation.automaticOpticalConstants = automatic
      project.experiment.resolution.energyFwhm = broadening ? 20 : 0
      const energy = structuredClone(project.datasets[0])
      const first = structuredClone(energy); delete first.columns.energy; first.energy = 8000
      const last = structuredClone(first); last.energy = 9000; last.errorWeight = 0
      const inactive = structuredClone(energy); inactive.active = false; inactive.energy = -1; inactive.columns.energy.fill(-1)
      project.datasets = reversed ? [last, energy, inactive, first] : [first, inactive, energy, last]
      const original = structuredClone(project)
      const curves = [], indices = []
      const result = evaluateProjectDatasetError(project,
        fixture.tables.map(table => parseOpticalTable(table.text, `${table.name}.${table.kind}`)),
        { ...engine, fitError: request => calculateFitError(instance, request) }, element ? storedOpticalState(project) : undefined,
        (index, scan, beams, curve) => {
          indices.push(index)
          curves.push({ qz: curve.qz, energy: curve.energy ?? [], plus: curve.reflectivityPlus,
            minus: curve.reflectivityMinus, asymmetry: curve.asymmetry })
        })
      assert.deepEqual(project, original)
      serialExpected.push(JSON.parse(JSON.stringify({ ok: true, error: result.error, project: result.project, indices, curves })))
      serialInputs.push({ project: JSON.stringify(project), tables: fixture.tables, serial: true })
    }
  }
  const inactiveProject = JSON.parse(serialInputs[0].project)
  inactiveProject.datasets.forEach(dataset => { dataset.active = false })
  serialInputs.push({ project: JSON.stringify(inactiveProject), serial: true })
  serialExpected.push({ ok: true, error: 0, project: inactiveProject, indices: [], curves: [] })
  for (const kind of ['script', 'zero-weight-invalid']) {
    const project = JSON.parse(serialInputs[0].project)
    if (kind === 'script') { project.scripts.enabled = true; project.scripts.beforeCalculation = 'print(1)' }
    else { project.datasets[0].errorWeight = 0; project.datasets[0].columns.qz[0] = 1e99 }
    serialInputs.push({ project: JSON.stringify(project), tables: serialInputs[0].tables, serial: true })
    serialExpected.push({ ok: false })
  }
  serialInputs.push(serialInputs[0]); serialExpected.push(serialExpected[0])
  const serialRun = spawnSync(executable, [], { input: serialInputs.map(value => JSON.stringify(value)).join('\n') + '\n',
    encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 120000 })
  assert.equal(serialRun.status, 0, serialRun.stderr || String(serialRun.error))
  const serialActual = serialRun.stdout.trimEnd().split('\n').map(line => JSON.parse(line))
  assert.equal(serialActual.length, serialExpected.length)
  const compareSerial = (actual, expected, path) => {
    if (typeof expected === 'number') {
      assert.equal(typeof actual, 'number', path)
      assert.ok(Math.abs(actual - expected) <= 1e-15 + 1e-10 * Math.abs(expected), `${path}: ${actual} vs ${expected}`)
    } else if (expected && typeof expected === 'object') {
      assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), path)
      for (const key of Object.keys(expected)) compareSerial(actual[key], expected[key], `${path}/${key}`)
    } else assert.equal(actual, expected, path)
  }
  serialActual.forEach((value, index) => compareSerial(value, serialExpected[index], `Serial dataset case ${index + 1}`))
  const { applyRealFitParameters } = await server.ssrLoadModule('/src/model/realFitParameters.ts')
  const { addFitRegularization } = await server.ssrLoadModule('/src/model/fitRegularization.ts')
  const { refreshPartialCompoundOptics } = await server.ssrLoadModule('/src/model/refreshOpticalConstants.ts')
  const { refreshElementOptics } = await server.ssrLoadModule('/src/model/refreshElementOptics.ts')
  const { rebuildLayerDepths } = await server.ssrLoadModule('/src/model/layerDepths.ts')
  const objectiveInputs = [], objectiveExpected = []
  for (const fixture of serialInputs.slice(0,48)) {
    const project = JSON.parse(fixture.project), element = project.sample.mode === 'element'
    project.activeDatasetIndex = 0
    project.fit.occamQ = .03
    const row = (target, value, index, lowerBound, upperBound) => ({ target, value, index, elementIndex: 0, step: 1, lowerBound, upperBound })
    project.fit.parameters = [row(element ? 'elementThickness' : 'thickness', 90, 1, 1, 200),
      row(element ? 'elementF1' : 'delta', element ? 25 : 2e-5, element ? 0 : 1, 0, 100),
      row('qzShift', .002, null, 0, .1), row('intensityScale', 1, null, .1, 10)]
    const opticalValue = element ? 28 : 3e-5
    const reference = project.fit.parameters.map(parameter => parameter.value)
    const candidates = [
      { values: [90,opticalValue,.002,1], reference },
      { values: [100,opticalValue * 1.1,.003,1.1], reference },
      { values: [1000,opticalValue * 1.2,.004,1.2], reference, refresh: true },
      { values: [120,opticalValue,.005,1], reference: [] },
      { values: [], reference },
      { values: [110,opticalValue * 1.3,.006,1.3], reference },
      { values: [110,opticalValue * 1.3,.006,1.3], reference: [105,opticalValue,.005,1] },
    ]
    const tables = fixture.tables.map(table => parseOpticalTable(table.text, `${table.name}.${table.kind}`))
    let current = project
    let state = element ? storedOpticalState(project) : { layers: project.sample.layers,
      dielectricTensors: project.sample.layers.map(() => null), cursors: new Map() }
    const results = []
    for (const step of candidates) {
      try {
        const candidate = applyRealFitParameters(current, step.values)
        let trial = candidate.project
        let nextState = { ...state, cursors: new Map(state.cursors), layerDepths: rebuildLayerDepths(trial, state.layerDepths?.[0]) }
        if (trial.calculation.automaticOpticalConstants) {
          const energy = 12398.326 / (12398.326 / trial.experiment.energy)
          if (element) {
            const refreshed = refreshElementOptics(trial, tables, energy, engine.lookup, engine.scatteringTensor, nextState.cursors, nextState.scatteringTensors)
            trial = { ...trial, sample: { ...trial.sample, elementProfiles: refreshed.elementProfiles } }
            nextState = { ...nextState, scatteringTensors: refreshed.scatteringTensors }
          } else {
            const refreshed = refreshPartialCompoundOptics(trial, tables, energy, engine.lookup, nextState.cursors, nextState.dielectricTensors)
            trial = { ...trial, sample: { ...trial.sample, layers: refreshed.layers } }
            nextState = { ...nextState, layers: refreshed.layers, dielectricTensors: refreshed.dielectricTensors,
              dielectricState: refreshed.updated.map((updated, index) => updated ? null : nextState.dielectricState?.[index] ?? null) }
          }
        }
        const evaluated = evaluateProjectDatasetError(trial, tables,
          { ...engine, fitError: request => calculateFitError(instance, request) }, nextState)
        const actualReference = step.refresh ? candidate.values : step.reference
        const error = addFitRegularization(evaluated.error, project.fit.occamQ, actualReference, candidate.values)
        results.push(JSON.parse(JSON.stringify({ ok: true, project: evaluated.project, values: candidate.values, reference: actualReference, error })))
        current = evaluated.project; state = evaluated.opticalState
      } catch { results.push({ ok: false }) }
    }
    assert.equal(results.filter(result => result.ok).length, 5, 'Candidate fixture must include five successful transitions')
    objectiveInputs.push({ project: JSON.stringify(project), tables: fixture.tables, candidates })
    objectiveExpected.push({ results })
  }
  const objectiveRun = spawnSync(executable, [], { input: objectiveInputs.map(value => JSON.stringify(value)).join('\n') + '\n',
    encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120000 })
  assert.equal(objectiveRun.status, 0, objectiveRun.stderr || String(objectiveRun.error))
  const objectiveActual = objectiveRun.stdout.trimEnd().split('\n').map(line => JSON.parse(line))
  assert.equal(objectiveActual.length, objectiveExpected.length)
  objectiveActual.forEach((value, index) => compareSerial(value, objectiveExpected[index], `Candidate sequence ${index + 1}`))
  console.log(`Native fit objective: ${objectiveInputs.length} seven-candidate sequences passed.`)
  console.log(`Native serial dataset evaluation: ${serialInputs.length} actual-WASM comparisons passed.`)
  console.log(`Native fit curves and errors: ${successes} actual-WASM comparisons passed.`)
} finally { await server.close() }
