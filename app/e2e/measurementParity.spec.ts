import { readFile } from 'node:fs/promises'
import { test, expect, loadEnergyTables } from './fixtures'
import { createDefaultProject } from '../src/model/defaults'
import type { Dataset, Project } from '../src/model/project'
import type { Page } from '@playwright/test'

function measuredProject() {
  const p = createDefaultProject()
  p.experiment.qzScan.useDatasetPoints = true
  const dataset: Dataset = { title: 'reference', comment: '', sourceFile: '', energy: p.experiment.energy,
    angularResolution: 0, energyShift: 0, qzShift: 0, intensityScale: 1, intensityOffset: 0,
    active: true, errorWeight: 1, polarization: structuredClone(p.experiment.polarization),
    columns: { qz: [.03, .04, .05], reflectivity: [.543124376092184, .34573421543483734, .2004696767262611] } }
  p.datasets = [dataset]
  p.activeDatasetIndex = 0
  return p
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showOpenFilePicker', { value: undefined })
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined })
  })
  await page.goto('/')
})

async function open(page: Page, project: Project, name: string) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open… (Ctrl+O)' }).click()
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  await expect(page.locator('.menu-bar__file')).toHaveText(name)
}

async function diagram(page: Page) {
  await page.getByRole('button', { name: 'File', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Save diagram data' }).click()
  const text = await readFile(await (await download).path(), 'utf8')
  return text.trim().split('\n\n').map(section => section.split('\n').filter(line => !line.startsWith('#')).map(row => row.split('\t').map(Number)))
}

test('a failed calculation cannot export another project’s curve, and a valid reload recovers', async ({ page }) => {
  const project = measuredProject()
  await open(page, project, 'a.json')
  await expect(page.getByRole('button', { name: 'Hold', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Hold', exact: true }).click()
  project.scripts.beforeCalculation = 'error("bad input")'
  project.datasets[0].columns.qz = [.08, .09, .1]
  await open(page, project, 'b.json')
  await expect(page.getByRole('button', { name: 'Error details' })).toBeVisible()
  await expect(page.locator('.plot-panel canvas')).toHaveCount(0)
  await page.getByRole('button', { name: 'File', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: 'Save diagram data' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.locator('.plot-panel__export summary').click()
  await expect(page.getByRole('button', { name: 'Copy data to clipboard' })).toBeDisabled()
  project.scripts.beforeCalculation = ''
  await open(page, project, 'recovered.json')
  expect((await diagram(page)).map(series => series.map(row => row[0]))).toEqual([[.08, .09, .1], [.08, .09, .1]])
  await expect(page.getByRole('button', { name: 'Clear', exact: true })).toBeDisabled()
})

test('editing a layer clears the previous χ² and permits re-evaluation on the new project', async ({ page }) => {
  await open(page, measuredProject(), 'exact.json')
  await page.getByRole('tab', { name: 'Fit', exact: true }).click()
  await page.getByRole('button', { name: 'Start / Stop' }).click()
  const panel = page.locator('#section-fit-start-stop')
  const evaluate = panel.getByRole('button', { name: 'χ²', exact: true })
  const score = panel.locator('.fit-status dd').last()
  await evaluate.click()
  await expect(panel).toContainText('χ² of the current parameters')
  await expect(score).toHaveText('0')
  const thickness = page.getByRole('textbox', { name: 'thickness of layer 1', exact: true })
  await thickness.fill('20')
  await thickness.press('Enter')
  await expect(score).toHaveText('–')
  await expect(panel).not.toContainText('χ² of the current parameters')
  await evaluate.click()
  await expect(panel).toContainText('χ² of the current parameters')
  expect(Number(await score.textContent())).toBeCloseTo(4.272932067425979e-9, 15)
  await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click()
  await expect(thickness).toHaveValue('10')
  await expect(score).toHaveText('–')
  await expect(panel).not.toContainText('χ² of the current parameters')
  await evaluate.click()
  await expect(score).toHaveText('0')
})

test('the π analyzer gives zero error for matching original data in Summary, χ² and a fixed fit', async ({ page }) => {
  const p = measuredProject()
  p.experiment.polarization.analyzer = 'pi'
  const d = p.datasets[0]
  d.polarization.beam1 = { sigma: { re: .707107, im: 0 }, pi: { re: 0, im: .707107 } }
  d.polarization.beam2 = { sigma: { re: .707107, im: 0 }, pi: { re: 0, im: -.707107 } }
  p.experiment.polarization = { ...d.polarization, analyzer: 'pi' }
  d.columns = { qz: [.275, .55], reflectivity: [.0016605920844116927, 1.473068195201321e-11] }
  p.fit.parameters = [{ target: 'thickness', index: 1, elementIndex: null, lowerBound: 10, upperBound: 10, value: 10, step: 0 }]
  await open(page, p, 'analyzer.json')
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('menuitem', { name: 'Summary' }).click()
  const summary = page.getByRole('dialog', { name: 'Summary' })
  await summary.getByLabel('Show Error', { exact: true }).check()
  await expect(summary.locator('.summary-error')).toContainText(/0$/)
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Fit', exact: true }).click()
  await page.getByRole('button', { name: 'Start / Stop' }).click()
  for (const [command, message] of [['χ²', 'χ² of the current'], ['Start', 'Finished after']]) {
    await page.getByRole('button', { name: command, exact: true }).click()
    await expect(page.locator('#section-fit-start-stop')).toContainText(message)
    await expect(page.locator('.fit-status dd').last()).toHaveText('0')
  }
})

test('a BeforeCalculation energy change affects the solver and leaves the π correction at the incoming energy', async ({ page }) => {
  const p = createDefaultProject()
  p.experiment.polarization.beam1 = { sigma: { re: 0, im: 0 }, pi: { re: 1, im: 0 } }
  p.experiment.qzScan = { ...p.experiment.qzScan, qzMin: 0, qzMax: .55, points: 2 }
  p.scripts.beforeCalculation = 'energy = energy * 2'
  await open(page, p, 'script.json')
  expect((await diagram(page))[0][1][1]).toBeCloseTo(4.873605309266975e-7, 15)
  p.calculation.postProcessing.divideByCos2ThetaSquared = true
  await open(page, p, 'pi.json')
  expect((await diagram(page))[0][1][1]).toBeCloseTo(7.7890719632955e-4, 15)
})

test('a fresh optical edge recovers the original reflectivity and replaces an ambiguous cached table', async ({ page }) => {
  const library = page.getByRole('button', { name: 'Optical Constants Database' })
  await library.click()
  await expect(page.locator('.material-library-status')).toHaveText('Material library saved in this browser.')
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('remagx-materials', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('tables', 'readwrite')
      transaction.objectStore('tables').put({ version: 1, table: { name: 'Co', kind: 'db', warnings: [],
        energy: [700, 770, 770, 800], columns: [[.001, .002, .01, .02], [.0001, .0001, .0001, .0001]] } }, '["Co","db"]')
      transaction.oncomplete = () => { database.close(); resolve() }
      transaction.onabort = () => { database.close(); reject(transaction.error) }
    }
  }))
  await page.reload()
  if (await library.getAttribute('aria-expanded') !== 'true') await library.click()
  await expect(page.getByRole('alert')).toContainText('Re-import Co.db')
  const p = createDefaultProject()
  p.experiment.energy = 750
  // Incident amplitude literals from the public default.all reference.
  p.experiment.polarization.beam1 = { sigma: { re: .707107, im: 0 }, pi: { re: 0, im: .707107 } }
  p.experiment.polarization.beam2 = { sigma: { re: .707107, im: 0 }, pi: { re: 0, im: -.707107 } }
  p.experiment.qzScan = { ...p.experiment.qzScan, qzMin: 0, qzMax: .2, points: 4 }
  p.calculation.automaticOpticalConstants = true
  await open(page, p, 'edge.json')
  await expect(page.getByRole('button', { name: 'Error details' })).toBeVisible()
  const input = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Load tables…' }).click()
  const data = [
    ['Co.db', '700 .001 .0001\n770 .002 .0001\n770 .01 .0001\n800 .02 .0001'],
    ['Cu.db', '700 .00165 .00029911\n810 .00165 .00029911'],
    ['vacuum.db', '700 0 0\n810 0 0'],
  ]
  await (await input).setFiles(data.map(([name, text]) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })))
  await expect(page.getByRole('alert')).toHaveCount(0)
  const [curve] = await diagram(page)
  expect(curve[1][1]).toBeCloseTo(.21083984432598377, 13)
  expect(curve[3][1]).toBeCloseTo(.0017485198453273043, 14)
  await expect(page.locator('.material-library-status')).toHaveText('Material library saved in this browser.')
  await page.reload()
  await open(page, p, 'edge-reload.json')
  expect((await diagram(page))[0]).toEqual(curve)
})

test('qz⁴ affects both exported series and selecting a dataset loads its experiment', async ({ page }) => {
  const p = measuredProject()
  p.calculation.postProcessing.multiplyByQz4 = true
  p.datasets.push({ ...p.datasets[0], title: 'Target', energy: 920, angularResolution: .003,
    polarization: { ...p.datasets[0].polarization, beam1: { sigma: { re: 0, im: 0 }, pi: { re: 1, im: 0 } } },
    columns: { qz: [.03, .04, .05], reflectivity: [.6581712866018656, .5288093404671507, .3683415956723124] } })
  await open(page, p, 'measurement.json')
  const [first, measured] = await diagram(page)
  expect(first).toEqual(measured)
  expect(first[0][1]).toBeCloseTo(4.39930744634669e-7, 15)
  await page.getByRole('tab', { name: 'Sample' }).click()
  await page.getByRole('button', { name: /^Dataset \(/ }).click()
  await page.getByRole('radio', { name: /Target/ }).check()
  const [second, target] = await diagram(page)
  expect(second).toEqual(target)
  expect(second).not.toEqual(first)
  await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click()
  expect(await diagram(page)).toEqual([first, measured])
})

test('ASCII preview handles a large scan, identifies missing beam values and routes constant energy as qz', async ({ page }) => {
  const p = measuredProject()
  p.datasets = []
  p.activeDatasetIndex = null
  p.experiment.qzScan.useDatasetPoints = false
  p.experiment.resolution.angularFwhm = .003
  await open(page, p, 'empty.json')
  const dialog = page.getByRole('dialog', { name: /ASCII File Properties/ })
  const choose = async (data: string) => {
    await page.getByRole('button', { name: 'File', exact: true }).click()
    const input = page.waitForEvent('filechooser')
    await page.getByRole('menuitem', { name: /Import Datasets/ }).click()
    await (await input).setFiles({ name: 'scan.dat', mimeType: 'text/plain', buffer: Buffer.from(data) })
    await expect(dialog).toBeVisible()
  }
  await choose('0.01 0.1\n'.repeat(150000))
  await expect(dialog).toContainText('150000 data rows')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await choose('0.1;1;0.8\n0.15;;0.7\n0.2;0.5;0.4\n')
  await dialog.locator('select').first().selectOption('semicolon')
  await dialog.getByLabel('meaning of column 2').selectOption('reflectivityPlus')
  await dialog.getByLabel('meaning of column 3').selectOption('reflectivityMinus')
  await dialog.getByRole('button', { name: 'Ok' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Line 2, column 2')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await choose('0.1 1 800\n0.15 0.6 800\n0.2 0.5 800\n0.3 0.2 800\n')
  await dialog.getByLabel('meaning of column 3').selectOption('energy')
  await dialog.getByRole('button', { name: 'Ok' }).click()
  await page.getByRole('tab', { name: 'Fit', exact: true }).click()
  await page.getByRole('button', { name: 'Start / Stop' }).click()
  await page.getByRole('button', { name: 'χ²', exact: true }).click()
  await expect(page.locator('#section-fit-start-stop')).toContainText('χ² of the current')
  expect(Number(await page.locator('.fit-status dd').last().textContent())).toBeCloseTo(6.4667245187107554, 12)
})

test('ASCII theta scans save per-row qz and reproduce the explicit-coordinate energy objective', async ({ page }) => {
  const project = createDefaultProject()
  project.experiment.energy = 800
  await open(page, project, 'angles.json')
  await loadEnergyTables(page)
  await page.getByRole('button', { name: 'File', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: /Import Datasets/ }).click()
  await (await chooser).setFiles({ name: 'theta.dat', mimeType: 'text/plain', buffer: Buffer.from('10 700 .1\n10 900 .2\n') })
  const dialog = page.getByRole('dialog', { name: /ASCII File Properties/ })
  await dialog.getByLabel('meaning of column 1').selectOption('theta')
  await dialog.getByLabel('meaning of column 2').selectOption('energy')
  await dialog.getByLabel('meaning of column 3').selectOption('reflectivity')
  await dialog.getByRole('button', { name: 'Ok' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save (Ctrl+S)' }).click()
  const saved: Project = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  const columns = saved.datasets[0].columns
  expect(columns.energy).toEqual([700, 900])
  const original = [.12320124103443594, .15840159561570336]
  original.forEach((value, i) => expect(columns.qz[i]).toBeCloseTo(value, 15))

  const evaluate = async () => {
    await page.getByRole('tab', { name: 'Fit', exact: true }).click()
    const section = page.getByRole('button', { name: 'Start / Stop' })
    if (await section.getAttribute('aria-expanded') !== 'true') await section.click()
    await page.getByRole('button', { name: 'χ²', exact: true }).click()
    await expect(page.locator('#section-fit-start-stop')).toContainText('χ² of the current')
    return Number(await page.locator('.fit-status dd').last().textContent())
  }
  const fromTheta = await evaluate()
  expect(fromTheta).toBeGreaterThan(0)
  columns.qz = original
  await open(page, saved, 'explicit.json')
  expect(await evaluate()).toBeCloseTo(fromTheta, 12)
})

test('adding resolution at zero and checking intensity scaling create correctly bounded real fit variables', async ({ page }) => {
  const project = measuredProject()
  await open(page, project, 'exact.json')
  await page.getByRole('tab', { name: 'Fit', exact: true }).click()
  await page.getByRole('button', { name: 'Additional Fit Parameters' }).click()
  await page.getByRole('button', { name: /^Parameters \(/ }).click()
  const table = page.locator('#section-fit-parameters')
  const additional = page.locator('#section-fit-additional')
  const quantity = table.locator('select').first()
  const add = table.getByRole('button', { name: 'Add', exact: true })
  await quantity.selectOption('angularResolution')
  await add.click()
  await expect(add).toBeDisabled()
  await expect(additional.getByLabel('angular resolution')).toBeChecked()
  await expect(table.getByLabel('lower bound')).toHaveValue('0')
  await expect(table.getByLabel('upper bound')).toHaveValue('0.1')
  await page.getByRole('button', { name: 'Start / Stop' }).click()
  const run = async () => {
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.locator('#section-fit-start-stop')).toContainText('Finished after')
    return Number(await page.locator('.fit-status dd').last().textContent())
  }
  expect(await run()).toBe(0)
  project.datasets[0].columns.reflectivity = project.datasets[0].columns.reflectivity!.map(r => r / 2)
  await open(page, project, 'half.json')
  for (const box of await additional.getByRole('checkbox').all()) await box.check()
  await expect(table.locator('tbody tr')).toHaveCount(4)
  await table.getByRole('button', { name: /remove angular resolution/ }).click()
  await expect(additional.getByLabel('angular resolution')).not.toBeChecked()
  await additional.getByLabel('qz measurement shift').uncheck()
  await additional.getByLabel('energy measurement shift').uncheck()
  await quantity.selectOption('intensityScale')
  await expect(add).toBeDisabled()
  await expect(table.getByLabel('lower bound')).toHaveValue('0.1')
  await expect(table.getByLabel('upper bound')).toHaveValue('10')
  expect(await run()).toBeLessThan(1e-25)
  expect(Number(await table.getByLabel('start value').inputValue())).toBeCloseTo(2, 12)
})

test('Stop saves the best evaluated real fit and χ² is reproducible with those values', async ({ page }) => {
  const project = createDefaultProject()
  project.experiment.qzScan = { ...project.experiment.qzScan, qzMin: .02, qzMax: .4, points: 6000 }
  const layer = project.sample.layers[1]
  layer.thickness = 12
  await open(page, project, 'truth.json')
  const [curve] = await diagram(page)
  expect(curve).toHaveLength(6000)
  const measurement = measuredProject().datasets[0]
  measurement.columns = { qz: curve.map(row => row[0]), reflectivity: curve.map(row => row[1]) }
  project.datasets = [measurement]
  project.activeDatasetIndex = 0
  layer.thickness = 10
  const common = { index: 1, elementIndex: null }
  project.fit.parameters = [
    { ...common, target: 'thickness', value: 10, step: 1, lowerBound: 6, upperBound: 20 },
    { ...common, target: 'roughness', value: 5, step: 1, lowerBound: 0, upperBound: 12 },
    { ...common, target: 'delta', value: layer.delta, step: .0001, lowerBound: -.01, upperBound: .01 },
  ]
  await open(page, project, 'slow.json')
  await page.getByRole('tab', { name: 'Fit', exact: true }).click()
  await page.getByRole('button', { name: 'Start / Stop' }).click()
  const panel = page.locator('#section-fit-start-stop')
  const score = () => panel.locator('.fit-status dd').last().textContent()
  const evaluate = async () => {
    await panel.getByRole('button', { name: 'χ²', exact: true }).click()
    await expect(panel).toContainText('χ² of the current')
    return Number(await score())
  }
  const initial = await evaluate()
  await panel.getByRole('button', { name: 'Start', exact: true }).click()
  await page.waitForFunction(() => Number(document.querySelector('.fit-status dd')?.textContent) >= 3)
  await panel.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(panel).toContainText('Stopped after')
  const best = Number(await score())
  expect(best).toBeLessThan(initial)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save (Ctrl+S)' }).click()
  const saved: Project = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  const fitted = saved.sample.layers[1]
  const values = saved.fit.parameters.map(row => row.value)
  expect(values).not.toEqual(project.fit.parameters.map(row => row.value))
  expect(values).toEqual([fitted.thickness, fitted.roughness, fitted.delta])
  await open(page, saved, 'stopped.json')
  expect(await evaluate()).toBe(best)
})

test('the original fixed resolution settings are read-only and the two widths and angular fast mode remain editable', async ({ page }) => {
  await page.getByRole('tab', { name: 'Experiment', exact: true }).click()
  await page.getByRole('button', { name: 'Resolution', exact: true }).click()
  const section = page.locator('#section-resolution')
  for (const name of ['Angular resolution', 'Energy resolution']) {
    const group = section.getByRole('group', { name, exact: true })
    await expect(group.getByLabel('number of points')).toBeDisabled()
    await expect(group.getByRole('textbox', { name: 'FWHM of Gaussian' })).toBeEditable()
    const fast = group.getByLabel('fast convolution')
    if (name === 'Angular resolution') await expect(fast).toBeEnabled()
    else await expect(fast).toBeDisabled()
  }
})
