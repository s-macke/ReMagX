import { z } from 'zod'
import { tableKinds, type OpticalTable } from '../import/tables'

const opticalTableSchema = z.object({
  name: z.string(),
  kind: z.enum(['db', 'm', 'e', 'f', 'ff', 'ffm']),
  energy: z.array(z.number().finite()),
  columns: z.array(z.array(z.number().finite())),
  warnings: z.array(z.string()),
  duplicateOrder: z.enum(['2.6', 'unknown']).optional(),
}).refine(table => table.columns.length === tableKinds[table.kind].columns.length &&
  table.columns.every(column => column.length === table.energy.length) &&
  table.energy.every((energy, index) => index === 0 || energy >= table.energy[index - 1]),
{ message: 'Invalid table dimensions or energy order.' })

export function readStoredOpticalTable(value: unknown): OpticalTable | null {
  const result = z.object({ version: z.literal(1), table: opticalTableSchema }).safeParse(value)
  if (!result.success) return null
  const { table } = result.data
  // Old records contain only sorted rows. The original order needed to
  // resolve ties is lost, so keep the table and require a fresh import only
  // if the tied rows differ. Never apply the permutation twice.
  if (!table.duplicateOrder && table.energy.some((energy, i) => i > 0 && energy === table.energy[i - 1] &&
    table.columns.some(values => values[i] !== values[i - 1]))) table.duplicateOrder = 'unknown'
  return table
}

export const opticalTableKey = (table: Pick<OpticalTable, 'name' | 'kind'>): string => JSON.stringify([table.name, table.kind])

// New imports win by material name and table kind; other kinds/materials are retained.
export function mergeOpticalTables(stored: OpticalTable[], imported: OpticalTable[]): OpticalTable[] {
  const tables = new Map(stored.map(table => [opticalTableKey(table), table]))
  for (const table of imported) tables.set(opticalTableKey(table), table)
  return [...tables.values()]
}
