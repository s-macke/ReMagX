import { assertSupportedFitTargets } from './fitCapabilities'
import { copyLayerDepths, rebuildLayerDepths } from './layerDepths'
import type { FitProgress, FitResult, FitDatasetUpdate, FitDatasetPreview } from '../compute/ComputeService'
import type { OpticalTable } from '../import/tables'
import type { Project } from './project'
import { applyRealFitParameters } from './realFitParameters'
import { prepareRealFitSimplex } from './realFitSimplex'
import { evaluateProjectDatasetError, type FitErrorCalculator } from './projectDatasetError'
import type { RealCalculationEngine, RealBeforeCalculation, ScriptSessionLifetime } from './realCalculation'
import { refreshPartialCompoundOptics, type SerialOpticalState } from './refreshOpticalConstants'
import { refreshElementOptics } from './refreshElementOptics'
import { addFitRegularization } from './fitRegularization'
import { HC_EV_ANGSTROM } from './units'
import { trackFitScriptChanges } from './fitScriptChanges'

export interface SimplexProgress {
  parameters: Float64Array
  value: number
  iterations: number
  evaluations: number
}
export type RealMinimizer = (request: {
  simplex: number[][]
  annealing?: { temperature: number; temperatureStep: number; seed: number }
  objective: (coordinates: Float64Array) => number
  onReference?: (event: { parameters: Float64Array; phase: 'selected' | 'completed'; iterations: number; evaluations: number }) => void
  shouldStop: () => boolean
  onProgress: (progress: SimplexProgress) => void
}) => {
  termination: 'converged' | 'evaluation-limit' | 'iteration-limit' | 'stopped'
  parameters: Float64Array | null
  value: number | null
  iterations: number
  evaluations: number
}

export class FitStoppedBeforeEvaluation extends Error {}

type Optimization = ReturnType<RealMinimizer>
export type InteractiveMinimizer = (request: Parameters<RealMinimizer>[0]) => Promise<Optimization>
type FitEngine = RealCalculationEngine & { fitError: FitErrorCalculator }
type FitCallbacks = [onProgress: (progress: FitProgress) => void, shouldStop?: () => boolean,
  beforeCalculation?: RealBeforeCalculation, initialOpticalState?: SerialOpticalState, annealingSeed?: number]

// Worker-only orchestration; numerical calculation and optimization are injected.
// The fit state advances after each evaluation just as CMultiFit::Error does.
export function runRealFit(project: Project, tables: OpticalTable[], engine: FitEngine,
  minimize: RealMinimizer, ...callbacks: FitCallbacks): FitResult
export function runRealFit(project: Project, tables: OpticalTable[], engine: FitEngine,
  minimize: RealMinimizer | InteractiveMinimizer, ...callbacks: FitCallbacks): FitResult | Promise<FitResult>
export function runRealFit(project: Project, tables: OpticalTable[],
  engine: FitEngine, minimize: RealMinimizer | InteractiveMinimizer,
  onProgress: (progress: FitProgress) => void, shouldStop = () => false, beforeCalculation?: RealBeforeCalculation, initialOpticalState?: SerialOpticalState, annealingSeed?: number): FitResult | Promise<FitResult> {
  assertSupportedFitTargets(project)
  // CMultiFit passes state.evo.random to the optimizer constructor for every fit.
  // Preserve the Windows unsigned-32-bit seed conversion for saved integer values;
  // explicit reference overrides must already be uint32 values.
  const savedSeed = project.fit.evolution.randomSeed
  const seed = annealingSeed ?? (Number.isSafeInteger(savedSeed) ? savedSeed >>> 0 : NaN)
  const annealing = project.fit.algorithm === 'simplex-annealing'
    ? { ...project.fit.annealing, seed } : undefined
  if (annealing && (!Number.isFinite(annealing.temperature) || annealing.temperature < 0 ||
      !Number.isFinite(annealing.temperatureStep) || !Number.isInteger(annealing.seed) ||
      annealing.seed < 0 || annealing.seed > 0xffffffff)) {
    throw new Error('Annealing needs a nonnegative finite temperature, a finite temperature step and a uint32 seed.')
  }
  if (!Number.isFinite(project.fit.occamQ)) throw new Error('Invalid fit regularization weight.')
  // Original Simplex2 retains constructor activevars, including unclipped saved
  // values. Ordinary Simplex selects a reference before each iteration.
  let regularizationReference = project.fit.parameters.map(parameter => parameter.value)
  if (!project.fit.parameters.length) throw new Error('Select at least one fit parameter.')
  if (!project.datasets.some(dataset => dataset.active)) throw new Error('Select at least one dataset for fitting.')
  const prepared = prepareRealFitSimplex(project.fit.parameters)
  let current = project
  let opticalState: SerialOpticalState = { ...(initialOpticalState ?? { layers: project.sample.layers,
    dielectricTensors: project.sample.layers.map(() => null), cursors: new Map() }),
    layerDepths: copyLayerDepths(project, initialOpticalState?.layerDepths) }
  const script = project.scripts.enabled && project.scripts.beforeCalculation.trim() && beforeCalculation
    ? trackFitScriptChanges(beforeCalculation) : undefined
  const runHook = (renew: number, nestedSession: ScriptSessionLifetime = 'existing') => {
    if (!script) return
    const result = script.hook(current, opticalState, renew, nestedSession)
    current = result.project
    opticalState = result.opticalState
  }
  const touched = new Map<number, Set<keyof FitDatasetUpdate['values']>>()
  const best: { result: FitResult | null; preview?: FitDatasetPreview } = { result: null }
  const evaluate = (values: number[], referenceRefresh = false): number => {
    const candidate = applyRealFitParameters(current, values)
    // The legacy reference re-evaluation aliases activevars: VerifyVars clips
    // the reference itself before Error computes Q. Trial clipping does not.
    if (referenceRefresh) regularizationReference = candidate.values.slice()
    for (const parameter of current.fit.parameters) {
      const field = parameter.target
      if (field !== 'angularResolution' && field !== 'intensityScale' && field !== 'qzShift' && field !== 'energyShift') continue
      current.datasets.forEach((dataset, index) => {
        const applies = field === 'qzShift' || field === 'energyShift' ? index === current.activeDatasetIndex : dataset.active
        if (applies) {
          const fields = touched.get(index) ?? new Set<keyof FitDatasetUpdate['values']>()
          fields.add(field); touched.set(index, fields)
        }
      })
    }
    current = candidate.project
    // ImplementFitVariable calls dtoz before Filldb and every candidate hook.
    opticalState = { ...opticalState, layerDepths: rebuildLayerDepths(current, opticalState.layerDepths?.[0]) }
    if (current.calculation.automaticOpticalConstants) {
      // CMultiFit refreshes once in the current context before the dataset loop.
      // Filldb's false range return is ignored here; partial updates survive.
      const cursors = new Map(opticalState?.cursors)
      const energy = HC_EV_ANGSTROM / (HC_EV_ANGSTROM / current.experiment.energy)
      if (current.sample.mode === 'element') {
        const refreshed = refreshElementOptics(current, tables, energy, engine.lookup, request => {
          if (!engine.scatteringTensor) throw new Error('Native element scattering tensors are unavailable.')
          return engine.scatteringTensor(request)
        }, cursors, opticalState.scatteringTensors)
        opticalState = { ...opticalState, scatteringTensors: refreshed.scatteringTensors, cursors }
        current = { ...current, sample: { ...current.sample, elementProfiles: refreshed.elementProfiles } }
      } else {
        const refreshed = refreshPartialCompoundOptics(current, tables,
          energy, engine.lookup, cursors, opticalState?.dielectricTensors)
        opticalState = { layerDepths: opticalState.layerDepths?.slice(), scatteringTensors: opticalState?.scatteringTensors, layers: refreshed.layers, dielectricTensors: refreshed.dielectricTensors,
          dielectricState: refreshed.updated.map((updated, index) => updated ? null : opticalState?.dielectricState?.[index] ?? null), cursors }
        current = { ...current, sample: { ...current.sample, layers: refreshed.layers } }
      }
    }
    runHook(1) // CMultiFit::Error explicitly renews before every objective.
    let preview: FitDatasetPreview | undefined
    const evaluated = evaluateProjectDatasetError(current, tables, engine, opticalState, (index, scan, beams, curve, measurement) => {
      if (index === project.activeDatasetIndex) {
        preview = { datasetIndex: index, scan, beams, measurement, qz: curve.qz, ...(curve.energy ? { energy: curve.energy } : {}),
          reflectivityPlus: curve.reflectivityPlus, reflectivityMinus: curve.reflectivityMinus, asymmetry: curve.asymmetry }
      }
    }, script?.hook)
    current = evaluated.project
    opticalState = evaluated.opticalState ?? opticalState
    const error = addFitRegularization(evaluated.error, project.fit.occamQ, regularizationReference, candidate.values)
    if (!referenceRefresh && (!best.result || error < best.result.chi2)) {
      // Retain the actual evaluated state. Replaying values against a later state
      // can change coordinate-shift targets or optical constants.
      best.preview = preview
      const datasetUpdates: FitDatasetUpdate[] = Array.from(touched, ([index, fields]) => ({ index,
        values: Object.fromEntries(Array.from(fields, field => [field, current.datasets[index][field]])) }))
      best.result = { ...(project.fit.occamQ !== 0 ? { regularizationReference: regularizationReference.slice() } : {}),
        ...(script ? { scriptChanges: script.snapshot() } : {}),
        datasetUpdates, project: current, values: candidate.values.slice(), chi2: error, iterations: 0, stopped: false }
    }
    return error
  }
  const objective = (coordinates: Float64Array) => evaluate(prepared.decode(coordinates))
  const onReference = (event: { parameters: Float64Array; phase: 'selected' | 'completed' }) => {
    if (event.phase === 'selected') regularizationReference = prepared.decode(event.parameters)
    else if (!shouldStop()) evaluate(regularizationReference, true)
  }
  if (shouldStop()) throw new FitStoppedBeforeEvaluation('Stopped before evaluating a fit candidate.')
  runHook(0, 'temporary') // The CMultiFit constructor compiles and executes the script once.
  if (!prepared.simplex.length) {
    objective(new Float64Array())
    const result = best.result!
    onProgress({ iteration: 0, chi2: result.chi2, values: result.values.slice(),
      ...(best.preview ? { datasetPreview: structuredClone(best.preview) } : {}) })
    return result
  }
  const result = minimize({ simplex: prepared.simplex, objective, shouldStop, ...(annealing ? { annealing } : {}),
    ...(project.fit.occamQ !== 0 && !annealing ? { onReference } : {}),
    onProgress: progress => {
      if (best.result) onProgress({ iteration: progress.iterations, chi2: best.result.chi2, values: best.result.values.slice(),
        ...(best.preview ? { datasetPreview: structuredClone(best.preview) } : {}) })
    } })
  const finish = (outcome: Optimization): FitResult => {
    if (!best.result && outcome.termination === 'stopped') throw new FitStoppedBeforeEvaluation('Stopped before evaluating a fit candidate.')
    if (!best.result || outcome.value !== best.result.chi2 || !Number.isSafeInteger(outcome.iterations) || outcome.iterations < 0) {
      throw new Error('The real optimizer returned an inconsistent fit result.')
    }
    return { ...best.result, iterations: outcome.iterations, stopped: outcome.termination === 'stopped' }
  }
  return result instanceof Promise ? result.then(finish) : finish(result)
}
