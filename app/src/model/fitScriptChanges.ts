import type { RealBeforeCalculation } from './realCalculation'
import type { DepthProfileFunction, ElementProfile, Layer, Project } from './project'

const layerFields = ['material', 'opticalTable', 'density', 'thickness', 'roughness', 'delta', 'beta', 'deltaMag', 'betaMag'] as const
const angles = ['gamma', 'phi'] as const
const profileFields = ['deltaAmplitude', 'betaAmplitude', 'width', 'center'] as const
const factors = ['f1', 'f2', 'f1Mag', 'f2Mag'] as const
const slabFields = ['thickness', 'roughness', 'density'] as const

// Only persisted fields writable by BeforeCalculation. Per-dataset energy,
// optical refreshes outside the hook and temporary tensors are not fit edits.
type Rows<T> = Record<number, Partial<T>>
export interface FitScriptChanges {
  layers: Rows<Pick<Layer, typeof layerFields[number]>>
  magnetization: Rows<Layer['magnetization']>
  profiles: Rows<Pick<DepthProfileFunction, typeof profileFields[number]>>
  factors: Rows<Pick<ElementProfile, typeof factors[number]>>
  slabs: Record<number, Rows<ElementProfile['slabs'][number]>>
  parameters: Record<number, number>
}

function capture<T, K extends keyof T>(before: T, after: T, fields: readonly K[], rows: Rows<Pick<T, K>>, index: number) {
  for (const field of fields) if (!Object.is(before[field], after[field])) {
    const row: Partial<Pick<T, K>> = rows[index] ??= {}
    row[field] = after[field]
  }
}

// CMultiFit::Error runs the hook explicitly to prepare the output film. State
// carries between candidates, so retain values even when a later hook leaves
// them unchanged. Snapshot the changes with each new best objective.
function captureFitScriptChanges(changes: FitScriptChanges, before: Project, after: Project) {
  const sample = after.sample
  before.sample.layers.forEach((layer, index) => {
    capture(layer, sample.layers[index], layerFields, changes.layers, index)
    capture(layer.magnetization, sample.layers[index].magnetization, angles, changes.magnetization, index)
  })
  before.sample.depthProfileFunctions.forEach((profile, index) => {
    capture(profile, sample.depthProfileFunctions[index], profileFields, changes.profiles, index)
  })
  before.sample.elementProfiles.forEach((element, index) => {
    const next = sample.elementProfiles[index]
    capture(element, next, factors, changes.factors, index)
    const slabs = changes.slabs[index] ??= {}
    element.slabs.forEach((slab, i) => capture(slab, next.slabs[i], slabFields, slabs, i))
  })
  before.scripts.parameters.forEach((value, index) => {
    if (!Object.is(value, after.scripts.parameters[index])) changes.parameters[index] = after.scripts.parameters[index]
  })
}

// Observe just the hook boundary so a table lookup between two calls cannot
// silently become a stored edit. Fits use the persistent session throughout.
export function trackFitScriptChanges(beforeCalculation: RealBeforeCalculation) {
  const changes: FitScriptChanges = { layers: {}, magnetization: {}, profiles: {}, factors: {}, slabs: {}, parameters: {} }
  const hook: RealBeforeCalculation = (project, ...args) => {
    const result = beforeCalculation(project, ...args)
    captureFitScriptChanges(changes, project, result.project)
    return result
  }
  return { hook, snapshot: () => structuredClone(changes) }
}

function mergeRows<T, K extends keyof T>(changes: Rows<Pick<T, K>>, fields: readonly K[], source: T[], output: T[]) {
  for (const key of Object.keys(changes).map(Number)) {
    for (const field of fields) {
      const value = changes[key][field]
      if (value !== undefined && Object.is(source[key][field], output[key][field])) output[key][field] = value
    }
  }
}

// Apply only to an owned copy, retaining values edited since the fit began.
export function mergeFitScriptChanges(changes: FitScriptChanges, source: Project, output: Project) {
  const before = source.sample, after = output.sample
  mergeRows(changes.layers, layerFields, before.layers, after.layers)
  mergeRows(changes.magnetization, angles, before.layers.map(row => row.magnetization), after.layers.map(row => row.magnetization))
  mergeRows(changes.profiles, profileFields, before.depthProfileFunctions, after.depthProfileFunctions)
  mergeRows(changes.factors, factors, before.elementProfiles, after.elementProfiles)
  for (const key of Object.keys(changes.slabs).map(Number)) {
    mergeRows(changes.slabs[key], slabFields, before.elementProfiles[key].slabs, after.elementProfiles[key].slabs)
  }
  for (const index of Object.keys(changes.parameters).map(Number)) {
    if (Object.is(source.scripts.parameters[index], output.scripts.parameters[index])) {
      output.scripts.parameters[index] = changes.parameters[index]
    }
  }
}
