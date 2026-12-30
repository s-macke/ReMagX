// Opening and saving project files in the browser.

import { ImportError, importAllFile, type ImportReport } from '../import/allFile'
import { parseOpticalTable, type OpticalTable } from '../import/tables'
import { assertValidProject, validateProject, type Project } from '../model/project'

export interface OpenedProject {
  project: Project
  fileName: string
  report?: ImportReport
}

export async function readProjectFile(file: File): Promise<OpenedProject> {
  const name = file.name
  if (name.toLowerCase().endsWith('.all')) {
    const { project, report } = importAllFile(await file.arrayBuffer(), name, { requireProjectData: true })
    return { project, fileName: name.replace(/\.all$/i, '.json'), report }
  }
  let data: unknown
  try {
    data = JSON.parse(await file.text())
  } catch {
    throw new ImportError(`"${name}" is neither a ReMagX project (.json) nor a legacy state file (.all).`)
  }
  const result = validateProject(data)
  if (!result.ok) throw new ImportError(`"${name}" is not a valid ReMagX project:\n${result.issues.slice(0, 10).join('\n')}`)
  return { project: result.project, fileName: name }
}

function downloadProject(project: Project, fileName: string): void {
  const blob = new Blob([JSON.stringify(project, null, 1)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = jsonFileName(fileName)
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function chooseFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
}

export function chooseFiles(accept: string): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = true
    input.addEventListener('change', () => resolve([...(input.files ?? [])]))
    input.addEventListener('cancel', () => resolve([]))
    input.click()
  })
}

// --- File System Access API (Chromium) with download/upload fallback (spec AC-15) ------------

const PROJECT_TYPES: FilePickerAcceptType[] = [
  { description: 'ReMagX project or legacy state file', accept: { 'application/json': ['.json'], 'text/plain': ['.all'] } },
]
const JSON_TYPES: FilePickerAcceptType[] = [{ description: 'ReMagX project', accept: { 'application/json': ['.json'] } }]
const isJsonFile = (name: string) => name.toLowerCase().endsWith('.json')
const jsonFileName = (name: string) => isJsonFile(name) ? name : `${name}.json`

// The file the current project was opened from or last saved to (JSON only; a legacy .all
// file is never overwritten).
let currentHandle: FileSystemFileHandle | null = null
let fileGeneration = 0
let saveSequence = 0

export function forgetCurrentFile(): void {
  currentHandle = null
  fileGeneration++
  saveSequence++
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'

export async function openProjectInteractive(isCurrent: () => boolean = () => true): Promise<OpenedProject | null> {
  const generation = fileGeneration
  const active = () => isCurrent() && generation === fileGeneration
  if (!window.showOpenFilePicker) {
    const file = await chooseFile('.all,.json')
    if (!file) return null
    const opened = await readProjectFile(file)
    if (!active()) return null
    forgetCurrentFile()
    return opened
  }
  try {
    const [handle] = await window.showOpenFilePicker({ types: PROJECT_TYPES })
    const opened = await readProjectFile(await handle.getFile())
    if (!active()) return null
    forgetCurrentFile()
    currentHandle = isJsonFile(handle.name) ? handle : null
    return opened
  } catch (error) {
    if (isAbort(error)) return null
    throw error
  }
}

// Save As can return another handle to the same entry. Keep the one document's
// writes in order through close(), even across a change of file session.
let pendingWrite = Promise.resolve()

function writeToHandle(handle: FileSystemFileHandle, project: Project): Promise<void> {
  if (!isJsonFile(handle.name)) throw new Error('Choose a .json filename. Legacy .all files are import-only.')
  const write = pendingWrite.then(async () => {
    const writable = await handle.createWritable()
    try {
      await writable.write(JSON.stringify(project, null, 1))
      await writable.close()
    } catch (error) {
      await writable.abort().catch(() => { /* Preserve the original write error. */ })
      throw error
    }
  })
  pendingWrite = write.catch(() => { /* A failed save must not block the next one. */ })
  return write
}

// Saves the project. Returns the file name it was saved under, or null if the user cancelled.
export async function saveProjectToFile(project: Project, fileName: string, saveAs: boolean, isCurrent: () => boolean = () => true): Promise<string | null> {
  assertValidProject(project)
  const generation = fileGeneration, sequence = ++saveSequence
  const active = () => isCurrent() && generation === fileGeneration
  let handle = saveAs ? null : currentHandle
  if (!handle) {
    if (!window.showSaveFilePicker) {
      downloadProject(project, fileName)
      return jsonFileName(fileName)
    }
    try {
      handle = await window.showSaveFilePicker({ types: JSON_TYPES, suggestedName: jsonFileName(fileName), excludeAcceptAllOption: true })
    } catch (error) {
      if (isAbort(error)) return null
      throw error
    }
    if (!active() || sequence !== saveSequence) return null
  }
  await writeToHandle(handle, project)
  // Completed writes are ordered. Retain the last successful snapshot even if
  // the user cancels a subsequent picker or the next write fails.
  if (!active()) return null
  currentHandle = handle
  return handle.name
}

export function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

// Reads optical-constant table files; problems (unknown type, skipped rows) are collected per file.
export async function readOpticalTableFiles(files: File[]): Promise<{ tables: OpticalTable[]; problems: string[] }> {
  const results = await Promise.all(
    files.map(async (file) => {
      try {
        const table = parseOpticalTable(await file.text(), file.name)
        return { table, problems: table.warnings.map((w) => `${file.name}: ${w}`) }
      } catch (e) {
        return { table: null, problems: [(e as Error).message] }
      }
    }),
  )
  return {
    tables: results.flatMap((r) => (r.table ? [r.table] : [])),
    problems: results.flatMap((r) => r.problems),
  }
}
