// What each fit-parameter target refers to, how it is labelled, and how its value is read from
// and written to the project (legacy CStateHandler::ImplementFitVariable / TransferToFitVariables).

import { assertValidProject, type FitParameter, type FitTargetKind, type Project } from './project'

export type TargetIndexKind = 'layer' | 'profileFunction' | 'elementSlab' | 'element' | 'scriptParameter' | 'none'

interface TargetInfo {
  label: string
  index: TargetIndexKind
}

export const fitTargetInfo: Record<FitTargetKind, TargetInfo> = {
  thickness: { label: 'thickness', index: 'layer' },
  delta: { label: 'δ', index: 'layer' },
  beta: { label: 'β', index: 'layer' },
  roughness: { label: 'σ', index: 'layer' },
  deltaMag: { label: 'δm', index: 'layer' },
  betaMag: { label: 'βm', index: 'layer' },
  angularResolution: { label: 'angular resolution', index: 'none' },
  intensityScale: { label: 'intensity scale', index: 'none' },
  qzShift: { label: 'qz shift', index: 'none' },
  profileDeltaAmplitude: { label: 'profile δ amplitude', index: 'profileFunction' },
  profileBetaAmplitude: { label: 'profile β amplitude', index: 'profileFunction' },
  profileWidth: { label: 'profile width', index: 'profileFunction' },
  profileCenter: { label: 'profile center', index: 'profileFunction' },
  scriptParameter: { label: 'script parameter', index: 'scriptParameter' },
  elementDensity: { label: 'element density', index: 'elementSlab' },
  elementThickness: { label: 'element thickness', index: 'elementSlab' },
  elementRoughness: { label: 'element σ', index: 'elementSlab' },
  betaKramersKronig: { label: 'β (Kramers-Kronig)', index: 'layer' },
  deltaKramersKronig: { label: 'δ (Kramers-Kronig)', index: 'layer' },
  elementF1: { label: 'element f1', index: 'element' },
  elementF2: { label: 'element f2', index: 'element' },
  elementF1Mag: { label: 'element f1m', index: 'element' },
  elementF2Mag: { label: 'element f2m', index: 'element' },
  electronEscapeDepth: { label: 'electron escape depth', index: 'layer' },
  electronGain: { label: 'electron gain', index: 'layer' },
  energyShift: { label: 'energy shift', index: 'none' },
  magnetizationGamma: { label: 'magnetization γ', index: 'layer' },
  magnetizationPhi: { label: 'magnetization φ', index: 'layer' },
}

export function layerName(project: Project, index: number): string {
  if (index === 0) return 'bulk'
  if (index === project.sample.layers.length - 1) return 'air'
  return `layer ${index}`
}

export function fitParameterName(project: Project, p: FitParameter): string {
  const info = fitTargetInfo[p.target]
  const element = p.elementIndex !== null ? project.sample.elementProfiles[p.elementIndex]?.element ?? `element ${p.elementIndex}` : ''
  switch (info.index) {
    case 'layer':
      return `${info.label} (${p.index === null ? '?' : layerName(project, p.index)})`
    case 'profileFunction':
      return `${info.label} (M${(p.index ?? 0) + 1})`
    case 'scriptParameter':
      return `script parameter ${p.index ?? '?'}`
    case 'elementSlab':
      return `${info.label} (${element}, slab ${p.index ?? '?'})`
    case 'element':
      return `${info.label} (${element})`
    case 'none':
      return info.label
  }
}

const layerField = {
  thickness: 'thickness',
  delta: 'delta',
  beta: 'beta',
  roughness: 'roughness',
  deltaMag: 'deltaMag',
  betaMag: 'betaMag',
  electronEscapeDepth: 'electronEscapeDepth',
} as const

export type FitTarget = Pick<FitParameter, 'target' | 'index' | 'elementIndex'>

// Returns a reference (getter/setter pair) to the project value a parameter fits, or undefined
// if the target does not exist in this project or has no stored value (Kramers-Kronig, gain).
function locate(project: Project, p: FitTarget): { get: () => number; set: (v: number) => void } | undefined {
  const i = p.index ?? -1
  const dataset = project.activeDatasetIndex === null ? undefined : project.datasets[project.activeDatasetIndex]
  const target = p.target
  if (target in layerField) {
    const layer = project.sample.layers[i]
    const field = layerField[target as keyof typeof layerField]
    return layer && { get: () => layer[field], set: (v) => void (layer[field] = v) }
  }
  switch (target) {
    case 'angularResolution':
      return { get: () => project.experiment.resolution.angularFwhm, set: (v) => void (project.experiment.resolution.angularFwhm = v) }
    case 'intensityScale':
      return dataset && { get: () => dataset.intensityScale, set: (v) => void (dataset.intensityScale = v) }
    case 'qzShift':
      return dataset && { get: () => dataset.qzShift, set: (v) => void (dataset.qzShift = v) }
    case 'energyShift':
      return dataset && { get: () => dataset.energyShift, set: (v) => void (dataset.energyShift = v) }
    case 'magnetizationGamma':
    case 'magnetizationPhi': {
      // Legacy MAGGAMMA/MAGPHI use additional_id to select a compound layer.
      const layer = project.sample.layers[i]
      const field = target === 'magnetizationGamma' ? 'gamma' : 'phi'
      return layer && { get: () => layer.magnetization[field], set: (v) => void (layer.magnetization[field] = v) }
    }
    case 'scriptParameter':
      return i >= 0 && i < project.scripts.parameters.length
        ? { get: () => project.scripts.parameters[i], set: (v) => void (project.scripts.parameters[i] = v) }
        : undefined
  }
  const fn = project.sample.depthProfileFunctions[i]
  if (fn) {
    if (target === 'profileDeltaAmplitude') return { get: () => fn.deltaAmplitude, set: (v) => void (fn.deltaAmplitude = v) }
    if (target === 'profileBetaAmplitude') return { get: () => fn.betaAmplitude, set: (v) => void (fn.betaAmplitude = v) }
    if (target === 'profileWidth') return { get: () => fn.width, set: (v) => void (fn.width = v) }
    if (target === 'profileCenter') return { get: () => fn.center, set: (v) => void (fn.center = v) }
  }
  const element = p.elementIndex === null ? undefined : project.sample.elementProfiles[p.elementIndex]
  if (element) {
    if (target === 'elementF1') return { get: () => element.f1, set: (v) => void (element.f1 = v) }
    if (target === 'elementF2') return { get: () => element.f2, set: (v) => void (element.f2 = v) }
    if (target === 'elementF1Mag') return { get: () => element.f1Mag, set: (v) => void (element.f1Mag = v) }
    if (target === 'elementF2Mag') return { get: () => element.f2Mag, set: (v) => void (element.f2Mag = v) }
    const slab = element.slabs[i]
    if (slab) {
      if (target === 'elementDensity') return { get: () => slab.density, set: (v) => void (slab.density = v) }
      if (target === 'elementThickness') return { get: () => slab.thickness, set: (v) => void (slab.thickness = v) }
      if (target === 'elementRoughness') return { get: () => slab.roughness, set: (v) => void (slab.roughness = v) }
    }
  }
  return undefined
}

export function readFitTarget(project: Project, p: FitTarget): number | undefined {
  return locate(project, p)?.get()
}

// Writes the value into the project (mutates; pass a copy). Returns false if the target is missing.
export function writeFitTarget(project: Project, p: FitParameter, value: number): boolean {
  const ref = locate(project, p)
  ref?.set(value)
  return ref !== undefined
}

// Unit1.cpp AddFitVariable. These are suggestions for new rows only. Preserve
// imported and edited limits, including fixed variables, verbatim.
function initialLimits(target: FitTargetKind, value: number): [number, number] {
  switch (target) {
    case 'thickness': case 'elementThickness': case 'profileCenter': return [0, 10000]
    case 'roughness': case 'elementRoughness': return [0, 20]
    case 'delta': return [-.1, .1]
    case 'angularResolution': case 'beta': return [0, .1]
    case 'intensityScale': return [.1 * value, 10 * value]
    case 'qzShift': return [-1, 1]
    case 'energyShift': return [-1000, 1000]
    case 'elementDensity': return [0, 1]
    case 'elementF1': case 'elementF1Mag': case 'elementF2Mag': return [-10000, 10000]
    case 'elementF2': return [0, 10000]
    case 'profileWidth': return [0, 10 * value]
    case 'profileDeltaAmplitude': case 'profileBetaAmplitude':
    case 'deltaMag': case 'betaMag': return [-10 * value, 10 * value]
    case 'scriptParameter': return [0, 2]
    case 'magnetizationGamma': return [-180, 180]
    case 'magnetizationPhi': return [0, 180]
    case 'electronEscapeDepth': case 'electronGain': return [0, 5 * value]
    case 'betaKramersKronig': case 'deltaKramersKronig': return [-1, 1]
  }
}

export function createFitParameter(project: Project, target: FitTargetKind, index: number | null, elementIndex: number | null): FitParameter {
  const draft: FitParameter = { target, index, elementIndex, value: 0, step: 0, lowerBound: 0, upperBound: 0 }
  const value = readFitTarget(project, draft) ?? (target === 'intensityScale' ? 1 : 0)
  const [a, b] = initialLimits(target, value)
  const delta = target === 'magnetizationGamma' || target === 'magnetizationPhi' ? 1 : .05 * value
  // A signed magnetic coefficient can reverse the two suggested endpoints.
  return { ...draft, value, step: delta > 0 ? delta : 1e-7,
    lowerBound: Math.max(-Number.MAX_VALUE, Math.min(a, b)), upperBound: Math.min(Number.MAX_VALUE, Math.max(a, b)) }
}

// Copy of the project that writes can be applied to: everything is copied except the measured
// data columns, which fit parameters never change.
export function copyFitProject(project: Project): Project {
  return { ...structuredClone({ ...project, datasets: [] }), datasets: project.datasets.map((d) => ({ ...d })) }
}

const sameTarget = (a: FitParameter, b: FitParameter) => a.target === b.target && a.index === b.index && a.elementIndex === b.elementIndex

// Applies fitted values to the project: the fitted quantities and the start values of the
// matching fit parameters. Parameters are matched by target, so edits made elsewhere in the
// project (also during a running fit) are kept.
export function applyFitValues(project: Project, parameters: FitParameter[], values: number[]): Project {
  const result = copyFitProject(project)
  parameters.forEach((parameter, i) => {
    writeFitTarget(result, parameter, values[i])
    const entry = result.fit.parameters.find((p) => sameTarget(p, parameter))
    if (entry) entry.value = values[i]
  })
  return result
}

// ImplementFitVariable writes resolution and scale to every included dataset.
// Shifts use the current dataset only, even when it is excluded from fitting.
export function implementFitVariable(project: Project, parameter: FitParameter, value: number): boolean {
  const field = parameter.target
  if (field === 'angularResolution' || field === 'intensityScale') {
    if (field === 'angularResolution') project.experiment.resolution.angularFwhm = value
    for (const dataset of project.datasets) if (dataset.active) dataset[field] = value
    return true
  }
  return writeFitTarget(project, parameter, value)
}

// Legacy "Transfer all initial values to layer table".
export function transferStartValuesToProject(project: Project): Project {
  const result = copyFitProject(project)
  for (const parameter of result.fit.parameters) implementFitVariable(result, parameter, parameter.value)
  assertValidProject(result)
  return result
}

// Legacy "Transfer all initial values from layer table".
export function transferProjectValuesToStart(project: Project): Project {
  const result = copyFitProject(project)
  for (const parameter of result.fit.parameters) {
    const value = readFitTarget(result, parameter)
    if (value !== undefined) parameter.value = value
  }
  return result
}

// Choices for the index of a new fit parameter (layer, profile function, slab, script parameter).
export function targetIndexOptions(project: Project, target: FitTargetKind, elementIndex: number): { value: number; label: string }[] {
  switch (fitTargetInfo[target].index) {
    case 'layer':
      return project.sample.layers.map((_, i) => ({ value: i, label: layerName(project, i) })).reverse()
    case 'profileFunction':
      return project.sample.depthProfileFunctions.map((_, i) => ({ value: i, label: `M${i + 1}` }))
    case 'scriptParameter':
      return project.scripts.parameters.map((_, i) => ({ value: i, label: `par[${i}]` }))
    case 'elementSlab':
      return (project.sample.elementProfiles[elementIndex]?.slabs ?? []).map((_, i) => ({ value: i, label: `slab ${i}` }))
    default:
      return []
  }
}

// Structural stack edits preserve the identity of surviving fit targets. A null
// result means the target was deleted; parameters in other stacks stay untouched.
export function remapStackFitTargets(
  parameters: FitParameter[],
  kind: 'layer' | 'elementSlab',
  mapIndex: (index: number) => number | null,
  elementIndex?: number,
): FitParameter[] {
  return parameters.flatMap(parameter => {
    if (fitTargetInfo[parameter.target].index !== kind || parameter.index === null ||
        (kind === 'elementSlab' && parameter.elementIndex !== elementIndex)) return [parameter]
    const index = mapIndex(parameter.index)
    return index === null ? [] : [{ ...parameter, index }]
  })
}
