import { expect, it } from 'vitest'
import { createDefaultProject } from './defaults'
import { addFitParameter, cellIsFitted, removeFitParameter, toggleCellFit, unlistedFitTargets } from './cellFit'

it('toggles one target without mutating the project or unrelated parameters', () => {
  const project = createDefaultProject()
  const cell = { target: 'thickness', index: 1, elementIndex: null } as const
  const fitted = toggleCellFit(project, cell)
  expect(cellIsFitted(fitted, cell)).toBe(true)
  expect(project.fit.parameters).toHaveLength(0)
  expect(fitted.fit.parameters[0].value).toBe(project.sample.layers[1].thickness)
  const other = { ...cell, index: 2 }
  const both = toggleCellFit(fitted, other)
  const removed = toggleCellFit(both, cell)
  expect(removed.fit.parameters).toEqual([both.fit.parameters[1]])
  expect(removed.sample).toBe(project.sample)
  expect(toggleCellFit(project, { ...cell, index: 999 })).toBe(project)
})

it('keeps parameters for different elements separate and removes duplicate target entries', () => {
  const project = createDefaultProject()
  const cell = { target: 'elementDensity', index: 1, elementIndex: 0 } as const
  const parameter = { ...cell, value: 1, step: 0.05, lowerBound: 0, upperBound: 2 }
  project.fit.parameters = [parameter, { ...parameter }, { ...parameter, elementIndex: 1 }]
  const result = toggleCellFit(project, cell)
  expect(result.fit.parameters).toEqual([{ ...parameter, elementIndex: 1 }])
})

it.each([
  ['angularResolution', 'fitAngularResolution', 0, 0, .1],
  ['intensityScale', 'fitIntensityScale', 1, .1, 10],
  ['qzShift', 'fitQzShift', 0, -1, 1],
  ['energyShift', 'fitEnergyShift', 0, -1000, 1000],
] as const)('uses the %s optimizer row as the checkbox state and preserves edited limits', (target, flag, value, lowerBound, upperBound) => {
  const project = createDefaultProject()
  const cell = { target, index: null, elementIndex: null }
  project.fit[flag] = true // An older JSON save may have only the UI flag.
  expect(unlistedFitTargets(project)).toHaveLength(1)
  expect(cellIsFitted(project, cell)).toBe(false)
  const fitted = toggleCellFit(project, cell)
  expect(unlistedFitTargets(fitted)).toEqual([])
  expect(fitted.fit.parameters).toMatchObject([{ ...cell, value, lowerBound, upperBound, step: value ? .05 : 1e-7 }])
  fitted.fit.parameters[0].upperBound = .07
  expect(addFitParameter(fitted, cell)).toBe(fitted)
  expect(fitted.fit.parameters[0].upperBound).toBe(.07)
  expect(removeFitParameter(fitted, 0).fit[flag]).toBe(false)
  const unchecked = toggleCellFit(fitted, cell)
  expect(unchecked.fit[flag]).toBe(false)
  expect(unchecked.fit.parameters).toHaveLength(0)
  expect(addFitParameter(unchecked, cell).fit[flag]).toBe(true)
})
