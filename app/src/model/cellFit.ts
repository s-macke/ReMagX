import { createFitParameter, fitTargetInfo, readFitTarget, type FitTarget } from './fitTargets'
import type { FitParameter, Project } from './project'

export type CellFitTarget = FitTarget
const matches = (parameter: CellFitTarget, cell: CellFitTarget) => parameter.target === cell.target &&
  (fitTargetInfo[cell.target].index === 'none' || (parameter.index === cell.index && parameter.elementIndex === cell.elementIndex))

export function cellIsFitted(project: Project, cell: CellFitTarget): boolean {
  return project.fit.parameters.some(parameter => matches(parameter, cell))
}

const additional = [
  ['angularResolution', 'fitAngularResolution'],
  ['intensityScale', 'fitIntensityScale'],
  ['qzShift', 'fitQzShift'],
  ['energyShift', 'fitEnergyShift'],
] as const

// Older JSON can have flags without corresponding optimizer rows. Explain
// those without changing the saved objective or inventing new bounds on load.
export function unlistedFitTargets(project: Project): string[] {
  const { fit } = project
  return additional.filter(([target, flag]) => fit[flag] && !fit.parameters.some(p => p.target === target))
    .map(([target]) => fitTargetInfo[target].label)
}

// The list drives the optimizer. Keep the corresponding legacy checkbox flag in
// sync on edits, while respecting other imported rows and their exact bounds.
function withRows(project: Project, parameters: FitParameter[], target: FitParameter['target']): Project {
  const fit = { ...project.fit, parameters }
  const flag = additional.find(([kind]) => kind === target)?.[1]
  if (flag) fit[flag] = parameters.some(row => row.target === target)
  return { ...project, fit }
}

export function addFitParameter(project: Project, cell: CellFitTarget): Project {
  if (cellIsFitted(project, cell)) return project
  const parameter = createFitParameter(project, cell.target, cell.index, cell.elementIndex)
  return withRows(project, [...project.fit.parameters, parameter], cell.target)
}

export function removeFitParameter(project: Project, index: number): Project {
  const parameter = project.fit.parameters[index]
  return parameter ? withRows(project, project.fit.parameters.filter((_, i) => i !== index), parameter.target) : project
}

// Turning a cell off removes all matching entries, including imported duplicates.
export function toggleCellFit(project: Project, cell: CellFitTarget): Project {
  if (cellIsFitted(project, cell)) return withRows(project, project.fit.parameters.filter(row => !matches(row, cell)), cell.target)
  if (fitTargetInfo[cell.target].index !== 'none' && readFitTarget(project, cell) === undefined) return project
  return addFitParameter(project, cell)
}
