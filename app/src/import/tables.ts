// Readers for legacy optical-constant tables. Each file is a whitespace-separated ASCII table with
// the photon energy (eV) in the first column; lines starting with "#" are comments. The legacy
// program looked them up by material name plus extension (MaterialConstants.cpp).

export const tableKinds = {
  db: { columns: ['delta', 'beta'], description: 'optical constants' },
  m: { columns: ['deltaMag', 'betaMag'], description: 'magnetic optical constants' },
  e: {
    // complex dielectric tensor, row-major: xx, xy, xz, yx, yy, yz, zx, zy, zz (re, im each)
    columns: ['xx', 'xy', 'xz', 'yx', 'yy', 'yz', 'zx', 'zy', 'zz'].flatMap((c) => [`${c}_re`, `${c}_im`]),
    description: 'dielectric tensor',
  },
  f: {
    columns: ['xx', 'xy', 'xz', 'yx', 'yy', 'yz', 'zx', 'zy', 'zz'].flatMap((c) => [`${c}_re`, `${c}_im`]),
    description: 'element scattering tensor',
  },
  ff: { columns: ['f1', 'f2'], description: 'atomic form factors' },
  ffm: { columns: ['f1Mag', 'f2Mag'], description: 'magnetic form factors' },
} as const

export type TableKind = keyof typeof tableKinds

export interface OpticalTable {
  name: string // material or element name (file name without extension)
  kind: TableKind
  energy: number[] // ascending
  columns: number[][] // columns[c][i] belongs to energy[i]
  warnings: string[]
  duplicateOrder?: '2.6' | 'unknown'
}

export function tableKindFromFileName(fileName: string): TableKind | undefined {
  const extension = fileName.split('.').pop()?.toLowerCase()
  return extension && extension in tableKinds ? (extension as TableKind) : undefined
}

// The two sides of an absorption edge can have the same energy. Their order
// determines interpolation on both sides. Match CTable's middle-pivot order
// on the original rows, including unsorted input. Ordinary tables need only
// the built-in sort. A range whose pivot is already its maximum takes two
// swaps, avoiding a quadratic scan when a file repeats the same energy.
function orderRows(rows: number[][]) {
  const sorted = rows.slice().sort((a, b) => a[0] - b[0])
  if (!sorted.some((row, i) => i > 0 && row[0] === sorted[i - 1][0])) return { ordered: sorted, duplicates: false }
  const swap = (i: number, j: number) => {
    const row = rows[i]
    rows[i] = rows[j]
    rows[j] = row
  }
  const ranges = [[0, rows.length - 1]]
  while (ranges.length) {
    const [first, last] = ranges.pop()!
    swap(first, Math.floor((first + last) / 2))
    const energy = rows[first][0]
    let split = last
    if (energy !== sorted[last][0]) {
      let next = first + 1
      while (next <= split) {
        if (rows[next][0] <= energy) next++
        else if (rows[split][0] > energy) split--
        else swap(next++, split--)
      }
    }
    swap(first, split)
    if (split - first > 1) ranges.push([first, split - 1])
    if (last - split > 1) ranges.push([split + 1, last])
  }
  return { ordered: rows, duplicates: true }
}

export function parseOpticalTable(content: string, fileName: string): OpticalTable {
  const kind = tableKindFromFileName(fileName)
  if (!kind) throw new Error(`"${fileName}" is not an optical-constant table (.db, .m, .e, .F, .ff, .ffm).`)
  const width = tableKinds[kind].columns.length
  const warnings: string[] = []
  const rows: number[][] = []

  content.split('\n').forEach((rawLine, index) => {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('#')) return
    const values = line.split(/\s+/).map(Number)
    if (values.length < width + 1 || values.slice(0, width + 1).some((v) => !Number.isFinite(v))) {
      warnings.push(`Line ${index + 1}: expected ${width + 1} numbers, skipped.`)
      return
    }
    if (values.length > width + 1) warnings.push(`Line ${index + 1}: extra columns ignored.`)
    rows.push(values.slice(0, width + 1))
  })
  const { ordered, duplicates } = orderRows(rows)

  return {
    name: fileName.replace(/\.[^.]+$/, '').split(/[\\/]/).pop() ?? fileName,
    kind,
    energy: ordered.map((r) => r[0]),
    columns: Array.from({ length: width }, (_, c) => ordered.map((r) => r[c + 1])),
    ...(duplicates ? { duplicateOrder: '2.6' as const } : {}),
    warnings,
  }
}

export function requireTableOrder(table: OpticalTable): void {
  if (table.duplicateOrder === 'unknown') {
    throw new Error('Re-import ' + table.name + '.' + table.kind + ' from the original file to recover its duplicate energy order.')
  }
}

// Linear interpolation of all columns at the given energy; values are held constant outside
// the table range. Returns undefined for an empty table.
export function interpolateTable(table: OpticalTable, energy: number): number[] | undefined {
  requireTableOrder(table)
  const e = table.energy
  if (e.length === 0) return undefined
  if (energy <= e[0]) return table.columns.map((c) => c[0])
  if (energy >= e[e.length - 1]) return table.columns.map((c) => c[e.length - 1])
  let lo = 0
  let hi = e.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (e[mid] <= energy) lo = mid
    else hi = mid
  }
  const t = e[hi] === e[lo] ? 0 : (energy - e[lo]) / (e[hi] - e[lo])
  return table.columns.map((c) => c[lo] + t * (c[hi] - c[lo]))
}
