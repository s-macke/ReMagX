import { describe, expect, it } from 'vitest'
import { createDefaultProject } from './defaults'
import { datasetMetadata, deleteDataset, measuredSeries, moveDataset, selectDataset } from './datasets'
import type { Dataset, Project } from './project'

function withDatasets(titles: string[], active: number | null): Project {
  const project = createDefaultProject()
  project.datasets = titles.map(
    (title): Dataset => ({
      title,
      comment: '',
      sourceFile: '',
      energy: 700,
      energyShift: 0,
      angularResolution: 0,
      intensityScale: 1,
      intensityOffset: 0,
      qzShift: 0,
      errorWeight: 1,
      polarization: project.experiment.polarization,
      active: true,
      columns: { qz: [0.1] },
    }),
  )
  project.activeDatasetIndex = active
  return project
}

describe('dataset list operations', () => {
  it('moves a dataset and keeps the active one selected', () => {
    const moved = moveDataset(withDatasets(['a', 'b', 'c'], 0), 0, 1)
    expect(moved.datasets.map((d) => d.title)).toEqual(['b', 'a', 'c'])
    expect(moved.activeDatasetIndex).toBe(1)
  })

  it('ignores moves past the ends', () => {
    const project = withDatasets(['a', 'b'], 0)
    expect(moveDataset(project, 0, -1)).toBe(project)
  })

  it('deletes datasets and adjusts the active index', () => {
    expect(deleteDataset(withDatasets(['a', 'b', 'c'], 2), 0).activeDatasetIndex).toBe(1)
    expect(deleteDataset(withDatasets(['a', 'b'], 1), 1).activeDatasetIndex).toBe(0)
    expect(deleteDataset(withDatasets(['a'], 0), 0).activeDatasetIndex).toBeNull()
  })
})

describe('measured series', () => {
  it('selects the columns of a display mode and applies scale and shift', () => {
    const project = withDatasets(['scan'], 0)
    project.datasets[0] = {
      ...project.datasets[0],
      intensityScale: 2,
      qzShift: 0.01,
      columns: { qz: [0.1, 0.2], reflectivity: [0.5, 0.25], asymmetry: [0.1, -0.1] },
    }
    expect(measuredSeries(project, 'monochromatic', 'qz')).toEqual([{ label: 'measured R', curve: { x: [0.11, 0.21000000000000002], y: [1, 0.5] } }])
    expect(measuredSeries(project, 'asymmetry', 'qz')[0].curve.y).toEqual([0.1, -0.1])
    expect(measuredSeries(project, 'dichroic', 'qz')).toEqual([])
  })
})

it('describes stored measurement columns and switches the energy editor only for nonempty energy scans', () => {
  const dataset = withDatasets(['scan'], 0).datasets[0]
  expect(datasetMetadata(dataset)).toEqual({ energyScan: false, type: '', points: 1 })
  dataset.columns.energy = []
  expect(datasetMetadata(dataset).energyScan).toBe(false)
  dataset.columns = { qz: [0.1, 0.2], energy: [700, 701], reflectivity: [1, 2], asymmetry: [0, 0], reflectivityPlus: [1, 2], reflectivityMinus: [1, 2], electronYield: [3, 4] }
  expect(datasetMetadata(dataset)).toEqual({ energyScan: true, type: 'energy R0 Asym R+ R− TEY', points: 2 })
})

it('selects incident beams, energy and width without replacing the instrument analyzer or fit flags', () => {
  const project = withDatasets(['A', 'B'], 0)
  project.experiment.polarization.analyzer = 'pi'
  const target = project.datasets[1]
  target.active = false
  target.energy = 920
  target.angularResolution = .003
  target.polarization = { ...structuredClone(target.polarization), analyzer: 'none',
    beam1: { sigma: { re: 0, im: 0 }, pi: { re: 1, im: 0 } } }
  const before = structuredClone(project)
  const next = selectDataset(project, 1)
  expect(next.activeDatasetIndex).toBe(1)
  expect(next.datasets[1].active).toBe(false)
  expect(next.experiment).toMatchObject({ energy: 920, resolution: { angularFwhm: .003 },
    polarization: { ...target.polarization, analyzer: 'pi' } })
  expect(next.experiment.polarization.beam1).not.toBe(target.polarization.beam1)
  expect(project).toEqual(before)
})

it('compares measurements after corrections in acquisition order, then sorts for display', () => {
  const p = withDatasets(['scan'], 0)
  const d = p.datasets[0]
  d.columns = { qz: [.2, .1], reflectivity: [.5, 1], reflectivityPlus: [.5, .4],
    reflectivityMinus: [.3, .1], asymmetry: [.25, .6] }
  const before = structuredClone(d)
  p.calculation.postProcessing.multiplyByQz4 = true
  const corrected = measuredSeries(p, 'monochromatic', 'qz')[0].curve
  expect(corrected.x).toEqual([.1, .2])
  expect(corrected.y[0]).toBeCloseTo(.0001, 15)
  expect(corrected.y[1]).toBeCloseTo(.0008, 15)
  p.calculation.postProcessing.multiplyByQz4 = false
  p.calculation.asymmetryDefinition = 'difference'
  expect(measuredSeries(p, 'asymmetry', 'qz')[0].curve.y).toEqual([.4 - .1, .5 - .3])
  expect(measuredSeries(p, 'monochromatic', 'qz', { qz: [.3], reflectivity: [.75] })[0].curve).toEqual({ x: [.3], y: [.75] })
  expect(d).toEqual(before)
})
