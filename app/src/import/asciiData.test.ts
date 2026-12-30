import { describe, expect, it } from 'vitest'
import { createCircularPolarization, createDefaultProject } from '../model/defaults'
import { buildDataset, layerTableToText, parseAsciiTable, seriesToText } from './asciiData'

const meta = { title: 'scan', sourceFile: 'scan.dat', energy: 900, polarization: createCircularPolarization() }

describe('ASCII data import', () => {
  it('reads whitespace columns from a start line, skipping text lines', () => {
    const table = parseAsciiTable('header line\n0.01 0.9 1\n0.02\t0.8 2\r\nnot data\n', { startLine: 2, separator: 'whitespace', decimalComma: false })
    expect(table.rows).toEqual([
      [0.01, 0.9, 1],
      [0.02, 0.8, 2],
    ])
    expect(table.skippedLines).toEqual([4])
    expect(table.columnCount).toBe(3)
  })

  it('handles semicolons with decimal commas', () => {
    const table = parseAsciiTable('0,01;0,5\n', { startLine: 1, separator: 'semicolon', decimalComma: true })
    expect(table.rows).toEqual([[0.01, 0.5]])
  })

  it('builds a dataset from the chosen column roles', () => {
    const table = parseAsciiTable('900 0.1 0.5\n901 0.1 0.4\n', { startLine: 1, separator: 'whitespace', decimalComma: false })
    const dataset = buildDataset(table, ['energy', 'qz', 'reflectivity'], meta)
    expect(dataset.columns).toEqual({ qz: [0.1, 0.1], energy: [900, 901], reflectivity: [0.5, 0.4] })
    expect(dataset.active).toBe(true)
  })

  it('converts theta in degrees to qz with the dataset energy', () => {
    const table = parseAsciiTable('30 0.5\n', { startLine: 1, separator: 'whitespace', decimalComma: false })
    const dataset = buildDataset(table, ['theta', 'reflectivity'], meta)
    const k0 = (2 * Math.PI) / (12398.326 / 900)
    expect(dataset.columns.qz[0]).toBeCloseTo(2 * k0 * 0.5, 12)
  })

  it('uses the energy of each theta measurement and preserves explicit qz coordinates', () => {
    const table = parseAsciiTable('10 700 .1 .02\n10 900 .2 .03\n30 700 .3 .04\n',
      { startLine: 1, separator: 'whitespace', decimalComma: false })
    const settings = { ...meta, energy: 800 }
    const data = buildDataset(table, ['theta', 'energy', 'reflectivity', 'ignore'], settings)
    expect(data.energy).toBe(800)
    expect(data.columns.energy).toEqual([700, 900, 700])
    expect(data.columns.qz[0]).toBeCloseTo(.12320124103443594, 15)
    expect(data.columns.qz[1]).toBeCloseTo(.15840159561570336, 15)
    expect(data.columns.qz[2]).toBeCloseTo(2 * Math.PI / (12398.326 / 700), 15)
    expect(buildDataset(table, ['theta', 'energy', 'reflectivity', 'qz'], settings).columns.qz).toEqual([.02, .03, .04])
  })

  it('converts a collapsed scan at its first energy and identifies invalid row energies', () => {
    const importAt = (last: number) => buildDataset(parseAsciiTable(`# header\n10 700\n10 ${last}\n`,
      { startLine: 1, separator: 'whitespace', decimalComma: false }), ['theta', 'energy'], meta)
    const constant = importAt(700.0009)
    expect(constant.energy).toBe(700)
    expect(constant.columns.energy).toBeUndefined()
    expect(constant.columns.qz[1]).toBe(constant.columns.qz[0])
    expect(constant.columns.qz[0]).toBeCloseTo(.12320124103443594, 15)
    expect(importAt(700.0011).columns.qz[1]).toBeGreaterThan(constant.columns.qz[0])
    for (const energy of [0, -1]) expect(() => importAt(energy)).toThrow(/Line 3.*positive energy/)
  })

  it('requires a qz or theta column', () => {
    const table = parseAsciiTable('1 2\n', { startLine: 1, separator: 'whitespace', decimalComma: false })
    expect(() => buildDataset(table, ['reflectivity', 'ignore'], meta)).toThrow(/Qz or theta/)
  })
})

describe('ASCII export', () => {
  it('writes curve blocks with headers', () => {
    expect(seriesToText('qz', [{ label: 'R', x: [0.1, 0.2], y: [1, 0.5] }])).toBe('# R\n# qz\tR\n0.1\t1\n0.2\t0.5\n')
  })

  it('writes the layer table top-down like the UI', () => {
    const lines = layerTableToText(createDefaultProject()).trim().split('\n')
    expect(lines).toHaveLength(15)
    expect(lines[1].startsWith('air\t0\tvacuum')).toBe(true)
    expect(lines.at(-1)?.startsWith('bulk')).toBe(true)
  })
})

it('exports every element with scalar factors and slabs ambient first, never the dormant compound stack', () => {
  const p = createDefaultProject()
  p.sample.mode = 'element'
  p.sample.elementProfiles = ['Ni', 'Fe'].map(element => ({
    element, f1: 10, f2: 2, f1Mag: -.005, f2Mag: 1e-14,
    slabs: [{ thickness: 0, density: .03, roughness: 1 }, { thickness: 17, density: .04, roughness: .5 }],
  }))
  const output = layerTableToText(p)
  for (const element of ['Ni', 'Fe']) {
    expect(output).toContain(element + '\t10\t2\t-0.005\t1e-14\n# No\td/A\tdensity\tsigma/A\n1\t17\t0.04\t0.5\n0\t0\t0.03\t1')
  }
  expect(output).not.toContain('Cu')
  expect(p.sample.elementProfiles[0].slabs[0].thickness).toBe(0)
  p.sample.elementProfiles = []
  expect(layerTableToText(p)).toBe('# No element profiles\n')
})

describe('measurement integrity', () => {
  it('preserves empty fields and reports exact source lines including comments and headers', () => {
    const table = parseAsciiTable('header\n# comment\n0.1;1;0.8\n0.15;;0.7\n0.2;0.5;0.4',
      { startLine: 2, separator: 'semicolon', decimalComma: false })
    expect(table.rows[1]).toEqual([.15, null, .7])
    expect(() => buildDataset(table, ['qz', 'reflectivityPlus', 'reflectivityMinus'], meta)).toThrow(/Line 4, column 2.*R\+/)
    expect(buildDataset(table, ['qz', 'ignore', 'reflectivityMinus'], meta).columns.reflectivityMinus).toEqual([.8, .7, .4])
    for (const [separator, text] of [['tab', '\t.9\n.2\t.8'], ['comma', '.1,\n.2,.8'], ['whitespace', '.1\n.2 .8']] as const) {
      const bad = parseAsciiTable(text, { startLine: 1, separator, decimalComma: false })
      expect(() => buildDataset(bad, ['qz', 'reflectivity'], meta)).toThrow(/Line 1, column/)
    }
  })

  it('uses the first energy within 0.001 eV and inherits the experimental resolution and measurement scaling', () => {
    const settings = { ...meta, angularResolution: .003, intensityScale: 3, intensityOffset: .001 }
    const input = (last: number) => buildDataset(parseAsciiTable('0.1 1 800\n0.2 0.2 ' + last,
      { startLine: 1, separator: 'whitespace', decimalComma: false }), ['qz', 'reflectivity', 'energy'], settings)
    const constant = input(800.0009)
    expect(constant).toMatchObject({ energy: 800, angularResolution: .003, intensityScale: 3, intensityOffset: .001 })
    expect(constant.columns.energy).toBeUndefined()
    expect(input(800.0011).columns.energy).toEqual([800, 800.0011])
  })

  it('previews 150,000 rows without using one function argument per row', () => {
    const table = parseAsciiTable('.01 .002\n'.repeat(150000), { startLine: 1, separator: 'whitespace', decimalComma: false })
    expect(table.rows).toHaveLength(150000)
    expect(table.columnCount).toBe(2)
  })
})
