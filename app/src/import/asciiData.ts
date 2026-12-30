// Import of measured data from ASCII column files (legacy "Import Datasets", LoadASCIIForm) and
// ASCII exports (legacy "Save diagram data", "Export Table as ASCII").

import type { Dataset, Polarization, Project } from '../model/project'
import { qzFromAngle } from '../model/units'

export type Separator = 'whitespace' | 'tab' | 'comma' | 'semicolon'

export interface AsciiOptions {
  startLine: number // 1-based first line to read (legacy "start reading at line")
  separator: Separator
  decimalComma: boolean // numbers written as 1,5 instead of 1.5
}

// Meaning of a column; the legacy list plus theta, which is converted to qz.
export type ColumnRole = 'ignore' | 'qz' | 'theta' | 'reflectivity' | 'reflectivityPlus' | 'reflectivityMinus' | 'asymmetry' | 'energy' | 'electronYield'

export const columnRoleLabels: Record<ColumnRole, string> = {
  ignore: 'dummy',
  qz: 'Qz (1/Å)',
  theta: 'theta (°)',
  reflectivity: 'R0',
  reflectivityPlus: 'R+',
  reflectivityMinus: 'R−',
  asymmetry: 'Asym',
  energy: 'energy (eV)',
  electronYield: 'TEY',
}

export interface AsciiTable {
  rows: (number | null)[][]
  lineNumbers: number[]
  columnCount: number
  skippedLines: number[] // 1-based line numbers that were not numeric data
}

const splitters: Record<Separator, RegExp> = {
  whitespace: /\s+/,
  tab: /\t/,
  comma: /,/,
  semicolon: /;/,
}

export function parseAsciiTable(text: string, options: AsciiOptions): AsciiTable {
  const rows: AsciiTable['rows'] = []
  const lineNumbers: number[] = []
  let columnCount = 0
  const skippedLines: number[] = []
  text.split('\n').forEach((rawLine, index) => {
    const lineNumber = index + 1
    if (lineNumber < options.startLine) return
    const trimmed = rawLine.trim()
    if (trimmed === '' || trimmed.startsWith('#')) return
    // Explicit separators preserve empty cells, including leading/trailing tabs.
    const line = options.separator === 'whitespace' ? trimmed : rawLine
    const values = line.split(splitters[options.separator]).map(raw => {
      const cell = raw.trim()
      return cell === '' ? null : Number(options.decimalComma ? cell.replace(',', '.') : cell)
    })
    if (values.every(v => v === null) || values.some(v => v !== null && !Number.isFinite(v))) {
      skippedLines.push(lineNumber)
      return
    }
    rows.push(values)
    lineNumbers.push(lineNumber)
    columnCount = Math.max(columnCount, values.length)
  })
  return { rows, lineNumbers, columnCount, skippedLines }
}

// Guesses roles for a fresh file: first column qz, second R0, the rest ignored.
export function defaultColumnRoles(columnCount: number): ColumnRole[] {
  return Array.from({ length: columnCount }, (_, i) => (i === 0 ? 'qz' : i === 1 ? 'reflectivity' : 'ignore'))
}

export interface DatasetMetadata {
  title: string
  sourceFile: string
  energy: number
  polarization: Polarization
  angularResolution?: number
  intensityScale?: number
  intensityOffset?: number
}

export function buildDataset(table: AsciiTable, roles: ColumnRole[], meta: DatasetMetadata): Dataset {
  const column = (role: ColumnRole) => {
    const index = roles.indexOf(role)
    return index < 0 ? undefined : table.rows.map((row, i) => {
      const value = row[index]
      if (value == null || !Number.isFinite(value)) {
        throw new Error(`Line ${table.lineNumbers[i]}, column ${index + 1} is missing a value for ${columnRoleLabels[role]}.`)
      }
      return value
    })
  }
  // LoadASCIIForm collapses an effectively constant energy column. Its presence
  // otherwise selects the energy-scan objective in GetFitType.
  const energies = column('energy')
  const constant = energies?.length && energies.every(value => Math.abs(value - energies[0]) <= .001)
  const energy = constant ? energies[0] : meta.energy
  const scanEnergies = constant ? undefined : energies
  const qz = column('qz') ?? column('theta')?.map((theta, i) => {
    const rowEnergy = scanEnergies?.[i] ?? energy
    if (!(rowEnergy > 0)) throw new Error(`Line ${table.lineNumbers[i]} needs a positive energy to convert theta to Qz.`)
    return qzFromAngle(theta, rowEnergy)
  })
  if (!qz) throw new Error('Choose a column for Qz or theta.')
  if (qz.some((v) => !Number.isFinite(v))) throw new Error('Some rows have no value in the Qz/theta column.')

  const columns: Dataset['columns'] = { qz }
  if (scanEnergies) columns.energy = scanEnergies
  for (const role of ['reflectivity', 'reflectivityPlus', 'reflectivityMinus', 'asymmetry', 'electronYield'] as const) {
    const values = column(role)
    if (values) columns[role] = values
  }
  return {
    title: meta.title,
    comment: '',
    sourceFile: meta.sourceFile,
    energy,
    energyShift: 0,
    angularResolution: meta.angularResolution ?? 0,
    intensityScale: meta.intensityScale ?? 1,
    intensityOffset: meta.intensityOffset ?? 0,
    qzShift: 0,
    errorWeight: 1,
    polarization: structuredClone(meta.polarization),
    active: true,
    columns,
  }
}

// --- exports --------------------------------------------------------------------------------

export interface ExportSeries {
  label: string
  x: number[]
  y: number[]
}

// Writes each curve as its own block "x<TAB>y" with a header, readable by plotting programs.
export function seriesToText(xLabel: string, series: ExportSeries[]): string {
  return series
    .map((s) => [`# ${s.label}`, `# ${xLabel}\t${s.label}`, ...s.x.map((x, i) => `${x}\t${s.y[i]}`)].join('\n'))
    .join('\n\n')
    .concat('\n')
}

// All curves of a plot (simulation on a shared x grid, measurements with their own x) as series.
export function diagramSeries(
  simulated: { x: number[]; series: { label: string; y: number[] }[] },
  measured: { label: string; curve: { x: number[]; y: number[] } }[],
): ExportSeries[] {
  return [
    ...simulated.series.map((s) => ({ label: s.label, x: simulated.x, y: s.y })),
    ...measured.map((m) => ({ label: m.label, x: m.curve.x, y: m.curve.y })),
  ]
}

export function layerTableToText(project: Project): string {
  if (project.sample.mode === 'element') {
    // Unit1.cpp exports all profiles and their original indices, ambient first.
    const blocks = project.sample.elementProfiles.map(element => [
      '# element\tf1\tf2\tf1m\tf2m',
      [element.element, element.f1, element.f2, element.f1Mag, element.f2Mag].join('\t'),
      '# No\td/A\tdensity\tsigma/A',
      ...element.slabs.map((slab, index) => [index, slab.thickness, slab.density, slab.roughness].join('\t')).reverse(),
    ].join('\n'))
    return blocks.length ? blocks.join('\n\n') + '\n' : '# No element profiles\n'
  }
  const header = ['layer', 'thickness/A', 'db', 'material', 'density', 'delta', 'beta', 'sigma/A', 'deltam', 'betam', 'mag_gamma', 'mag_phi']
  const layers = project.sample.layers
  const rows = layers
    .map((l, i) => [
      i === 0 ? 'bulk' : i === layers.length - 1 ? 'air' : String(i),
      l.thickness,
      l.opticalTable || '-',
      l.material || '-',
      l.density,
      l.delta,
      l.beta,
      l.roughness,
      l.deltaMag,
      l.betaMag,
      l.magnetization.gamma,
      l.magnetization.phi,
    ])
    .reverse()
  return [`# ${header.join('\t')}`, ...rows.map((r) => r.join('\t'))].join('\n') + '\n'
}

// Legacy chart clipboard layout: one x/y pair per curve, side by side. Blank cells
// preserve unequal curve lengths without inventing measurements or indexing past the end.
export function diagramClipboardText(series: ExportSeries[]): string {
  const populated = series.filter(s => s.x.length > 0)
  const rows = Math.max(0, ...populated.map(s => s.x.length))
  return Array.from({ length: rows }, (_, index) => populated.flatMap(s =>
    index < s.x.length ? [String(s.x[index]), String(s.y[index])] : ['', ''],
  ).join('\t')).join('\r\n') + (rows ? '\r\n' : '')
}
