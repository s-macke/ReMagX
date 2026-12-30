// Measured data as compared with the simulation. Like the legacy program (CDataSet::Adapt), the
// dataset's corrections are applied to the measurement: qz + qzShift, energy + energyShift and
// intensity (R + offset) * scale.

import type { Dataset, Project } from './project'
import { postprocessDatasetColumns } from './datasetPostprocessing'

export interface MeasuredCurve {
  x: number[]
  y: number[]
}

export type MeasuredQuantity = 'reflectivity' | 'reflectivityPlus' | 'reflectivityMinus' | 'asymmetry'

export function activeDataset(project: Project): Dataset | undefined {
  const index = project.activeDatasetIndex
  return index === null ? undefined : project.datasets[index]
}

// 2.6 stores the analyzer on the instrument, separate from the two incident
// beams copied by Button20Click and CalcErrorOfDataset.
export function datasetExperiment(project: Project, dataset: Dataset): Project['experiment'] {
  const { experiment } = project
  return {
    ...experiment, energy: dataset.energy,
    resolution: { ...experiment.resolution, angularFwhm: dataset.angularResolution },
    polarization: { ...dataset.polarization, analyzer: experiment.polarization.analyzer },
  }
}

export function selectDataset(project: Project, index: number): Project {
  const dataset = project.datasets[index]
  if (!dataset) return project
  const experiment = datasetExperiment(project, dataset)
  // Legacy energy scans may have no usable scalar. The editable experiment
  // still requires positive energy, independent of the per-point energies.
  if (experiment.energy <= 0) experiment.energy = project.experiment.energy
  return { ...project, activeDatasetIndex: index, experiment: structuredClone(experiment) }
}

// CDataSet::Adapt then PostModifications. Process in acquisition order before
// sorting for display. The fit, Summary and plot must compare the same values.
export function prepareMeasurement(local: Project, dataset: Dataset): Dataset['columns'] {
  const source = dataset.columns
  const columns: Dataset['columns'] = { ...source,
    qz: source.qz.map(value => Math.abs(dataset.qzShift) > 1e-10 ? value + dataset.qzShift : value),
    energy: source.energy?.map(value => Math.abs(dataset.energyShift) > 1e-10 ? value + dataset.energyShift : value) }
  for (const name of ['reflectivity', 'reflectivityPlus', 'reflectivityMinus', 'electronYield'] as const) {
    if (source[name]) columns[name] = source[name].map(value => (value + dataset.intensityOffset) * dataset.intensityScale)
  }
  return postprocessDatasetColumns(local, columns)
}

export function adaptedMeasurement(
  dataset: Dataset,
  quantity: MeasuredQuantity,
  axis: 'qz' | 'energy',
): MeasuredCurve | undefined {
  const values = dataset.columns[quantity]
  const xs = axis === 'qz' ? dataset.columns.qz : dataset.columns.energy
  if (!values || !xs) return undefined
  const shift = axis === 'qz' ? dataset.qzShift : dataset.energyShift
  const isIntensity = quantity !== 'asymmetry'
  const points = xs
    .map((x, i) => ({
      x: x + shift,
      y: isIntensity ? (values[i] + dataset.intensityOffset) * dataset.intensityScale : values[i],
    }))
    .sort((a, b) => a.x - b.x)
  return { x: points.map((p) => p.x), y: points.map((p) => p.y) }
}

// Moves a dataset by `offset` positions (±1), keeping the active dataset selected.
export function moveDataset(project: Project, index: number, offset: number): Project {
  const target = index + offset
  if (target < 0 || target >= project.datasets.length) return project
  const datasets = [...project.datasets]
  ;[datasets[index], datasets[target]] = [datasets[target], datasets[index]]
  const active = project.activeDatasetIndex
  const activeDatasetIndex = active === index ? target : active === target ? index : active
  return { ...project, datasets, activeDatasetIndex }
}

export function deleteDataset(project: Project, index: number): Project {
  const datasets = project.datasets.filter((_, i) => i !== index)
  const active = project.activeDatasetIndex
  let activeDatasetIndex: number | null = active
  if (active === index) activeDatasetIndex = datasets.length > 0 ? Math.min(index, datasets.length - 1) : null
  else if (active !== null && active > index) activeDatasetIndex = active - 1
  const updated = { ...project, datasets, activeDatasetIndex }
  return active === index && activeDatasetIndex !== null ? selectDataset(updated, activeDatasetIndex) : updated
}

export function updateDataset(project: Project, index: number, patch: Partial<Dataset>): Project {
  return { ...project, datasets: project.datasets.map((d, i) => (i === index ? { ...d, ...patch } : d)) }
}

// Which measured columns belong to a display mode of the Mode panel.
export function measuredQuantities(mode: 'monochromatic' | 'dichroic' | 'asymmetry'): MeasuredQuantity[] {
  if (mode === 'asymmetry') return ['asymmetry']
  if (mode === 'dichroic') return ['reflectivityPlus', 'reflectivityMinus']
  return ['reflectivity']
}

const quantityLabels: Record<MeasuredQuantity, string> = {
  reflectivity: 'measured R',
  reflectivityPlus: 'measured R+',
  reflectivityMinus: 'measured R−',
  asymmetry: 'measured asymmetry',
}

// The active dataset's curves for a mode and axis, with the dataset corrections applied.
export function measuredSeries(project: Project, mode: 'monochromatic' | 'dichroic' | 'asymmetry', axis: 'qz' | 'energy',
  preview?: Dataset['columns']): { label: string; curve: MeasuredCurve }[] {
  const dataset = activeDataset(project)
  if (!dataset) return []
  const columns = preview ?? prepareMeasurement({ ...project, experiment: datasetExperiment(project, dataset) }, dataset)
  const xs = columns[axis]
  if (!xs?.length) return []
  const order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b])
  return measuredQuantities(mode).flatMap((quantity) => {
    const values = columns[quantity]
    return values?.length ? [{ label: quantityLabels[quantity], curve: {
      x: order.map(i => xs[i]), y: order.map(i => values[i]),
    } }] : []
  })
}

// Legacy DataListClick metadata: energy is present only for energy scans; Type reflects
// the stored measured columns, independent of the currently displayed plot mode.
export function datasetMetadata(dataset: Dataset): { energyScan: boolean; type: string; points: number } {
  const columns = dataset.columns
  const energyScan = (columns.energy?.length ?? 0) > 0
  const types = [
    energyScan ? 'energy' : '',
    columns.reflectivity?.length ? 'R0' : '',
    columns.asymmetry?.length ? 'Asym' : '',
    columns.reflectivityPlus?.length ? 'R+' : '',
    columns.reflectivityMinus?.length ? 'R−' : '',
    columns.electronYield?.length ? 'TEY' : '',
  ].filter(Boolean)
  return { energyScan, type: types.join(' '), points: columns.qz.length }
}
