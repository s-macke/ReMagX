import type { SummaryDataset } from './summary'
import type { OpticalTable } from '../import/tables'
import type { SerialOpticalState } from './refreshOpticalConstants'
import { prepareProjectOptics, refreshStrictProjectOptics } from './projectOptics'
import type { Dataset, Project } from './project'
import { prepareFitDataset, type FitErrorMode } from './fitDataset'
import { calculateRealCurve, type RealCalculationEngine, type RealCurve, type RealBeforeCalculation } from './realCalculation'

export interface FitErrorRequest {
  mode: FitErrorMode
  qz: number[]
  energy?: number[]
  measured: number[]
  calculated: number[]
  measuredSecond?: number[]
  calculatedSecond?: number[]
  qzMin: number
  qzMax: number
  energyMin: number
  energyMax: number
}
export type FitErrorCalculator = (request: FitErrorRequest) => { error: number; accepted: number }

// Unit1.cpp Button22Click: serial weighted dataset means, not the optimizer's Q penalty.
// Zero-weight active datasets are still evaluated, as in legacy; inactive ones are untouched.
export function calculateProjectDatasetError(project: Project, tables: OpticalTable[],
  engine: RealCalculationEngine & { fitError: FitErrorCalculator }): number {
  const prepared = prepareStandaloneDatasetError(project, tables, engine)
  return evaluateProjectDatasetError(prepared.project, tables, engine, prepared.opticalState).error
}

// Button22Click performs GetState, then conditional SetOCStrict at the GUI
// energy. Individual dataset calculations still use partial refresh.
export function prepareStandaloneDatasetError(project: Project, tables: OpticalTable[], engine: RealCalculationEngine) {
  const prepared = prepareProjectOptics(project, tables, engine)
  return project.calculation.automaticOpticalConstants
    ? refreshStrictProjectOptics(prepared, tables, engine) : prepared
}

type DatasetObserver = (index: number, scan: 'qz' | 'energy', beams: 'monochromatic' | 'dichroic',
  curve: RealCurve, measurement: Dataset['columns']) => void

// Return the serial state as well as the objective for the optimizer's next candidate.
export function evaluateProjectDatasetError(project: Project, tables: OpticalTable[],
  engine: RealCalculationEngine & { fitError: FitErrorCalculator }, previous?: SerialOpticalState,
  observe?: DatasetObserver, beforeCalculation?: RealBeforeCalculation) {
  const evaluation = datasetErrorSteps(project, engine.fitError, previous, observe)
  let step = evaluation.next()
  while (!step.done) {
    const { prepared, opticalState } = step.value
    step = evaluation.next(calculateRealCurve(prepared.project, tables, engine, prepared.scan, prepared.beams, opticalState, beforeCalculation, 'existing'))
  }
  return step.value
}

// Standalone scripting constructs a fresh asynchronous Lua session per dataset.
// Both runners share exactly the same serial state and objective accumulation.
export async function evaluateProjectDatasetErrorAsync(project: Project,
  fitError: FitErrorCalculator,
  calculate: (prepared: ReturnType<typeof prepareFitDataset>, previous?: SerialOpticalState) => Promise<RealCurve>,
  previous?: SerialOpticalState, summary?: SummaryDataset[]) {
  const evaluation = datasetErrorSteps(project, fitError, previous, undefined, summary)
  let step = evaluation.next()
  while (!step.done) step = evaluation.next(await calculate(step.value.prepared, step.value.opticalState))
  return step.value
}

function* datasetErrorSteps(project: Project, fitError: FitErrorCalculator, previous?: SerialOpticalState,
  observe?: DatasetObserver, summary?: SummaryDataset[]): Generator<
    { prepared: ReturnType<typeof prepareFitDataset>; opticalState?: SerialOpticalState },
    { error: number; project: Project; opticalState?: SerialOpticalState }, RealCurve> {
  let current = project
  let opticalState = previous
  let total = 0
  for (let index = 0; index < project.datasets.length; index++) {
    if (!summary && !project.datasets[index].active) continue
    if (summary && project.datasets[index].columns.electronYield?.length) throw new Error(`Dataset ${index + 1}: TEY is deferred and cannot be displayed in Summary.`)
    let prepared: ReturnType<typeof prepareFitDataset>
    try { prepared = prepareFitDataset(current, index) }
    catch (error) { throw new Error(`Dataset ${index + 1}: ${error instanceof Error ? error.message : String(error)}`) }
    const curve = yield { prepared, opticalState }
    opticalState = curve.opticalState
    const calculatedProject = curve.scriptedProject ?? prepared.project
    current = { ...calculatedProject, sample: { ...calculatedProject.sample, layers: opticalState.layers },
      experiment: { ...calculatedProject.experiment, energy: curve.finalEnergy } }
    const columns = prepared.measurement
    const asymmetry = prepared.errorMode === 2 || prepared.errorMode === 6
    const dichroic = prepared.errorMode === 3 || prepared.errorMode === 7
    const measured = asymmetry ? columns.asymmetry! : dichroic ? columns.reflectivityPlus! : columns.reflectivity!
    const calculated = asymmetry ? curve.asymmetry : curve.reflectivityPlus
    if (curve.qz.length !== columns.qz.length || curve.qz.some((value, point) => value !== columns.qz[point])) {
      throw new Error('Fit calculation and measurement coordinates differ.')
    }
    if (prepared.scan === 'energy' && (!curve.energy ||
        curve.energy.length !== columns.energy!.length || curve.energy.some((value, point) => value !== columns.energy![point]))) {
      throw new Error('Fit calculation and measurement energies differ.')
    }
    const result = fitError({ mode: prepared.errorMode, qz: columns.qz, energy: columns.energy,
      measured, calculated, ...(dichroic ? { measuredSecond: columns.reflectivityMinus!, calculatedSecond: curve.reflectivityMinus } : {}),
      ...project.fit.window })
    if (!Number.isFinite(result.error) || !Number.isSafeInteger(result.accepted) || result.accepted < 0 || result.accepted > columns.qz.length) {
      throw new Error('The real engine returned an invalid dataset error.')
    }
    total += prepared.weight * result.error
    if (!Number.isFinite(total)) throw new Error('Weighted dataset error exceeds the supported numerical range.')
    summary?.push({ datasetIndex: index, title: project.datasets[index].title || `Dataset ${index + 1}`,
      scan: prepared.scan, mode: asymmetry ? 'asymmetry' : dichroic ? 'dichroic' : 'monochromatic',
      weightedError: prepared.weight * result.error, measurement: structuredClone(columns),
      calculated: { qz: [...curve.qz], ...(curve.energy ? { energy: [...curve.energy] } : {}),
        ...(asymmetry ? { asymmetry: [...curve.asymmetry] } : dichroic
          ? { reflectivityPlus: [...curve.reflectivityPlus], reflectivityMinus: [...curve.reflectivityMinus] }
          : { reflectivity: [...curve.reflectivityPlus] }) } })
    observe?.(index, prepared.scan, prepared.beams, curve, columns)
  }
  return { error: total, project: current, opticalState }
}
