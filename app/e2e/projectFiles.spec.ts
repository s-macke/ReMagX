import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { createDefaultProject } from '../src/model/defaults'

declare global {
  interface Window {
    writes: { started: number; closed: number[]; release?: () => void }
  }
}

async function editThickness(page: Page, value: string) {
  const cell = page.getByRole('textbox', { name: 'thickness of layer 1', exact: true })
  await cell.fill(value)
  await cell.press('Enter')
}

async function saveAs(page: Page) {
  await page.getByRole('button', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /Save As/ }).click()
}

async function savedThickness(page: Page) {
  return page.evaluate(async () => {
    const file = await (await navigator.storage.getDirectory()).getFileHandle('work.json')
    return JSON.parse(await (await file.getFile()).text()).sample.layers[1].thickness
  })
}

for (const anotherHandle of [false, true]) {
  test(`overlapping Save and ${anotherHandle ? 'Save As to the same entry' : 'Save'} close streams in request order`, async ({ page }) => {
    await page.goto('/')
    await page.evaluate(async () => {
      const dir = await navigator.storage.getDirectory()
      const handles = await Promise.all([0, 1].map(() => dir.getFileHandle('work.json', { create: true })))
      const writes: Window['writes'] = window.writes = { started: 0, closed: [] as number[] }
      for (const handle of handles) {
        const create = handle.createWritable.bind(handle)
        handle.createWritable = async () => {
          const index = ++writes.started
          const stream = await create()
          const close = stream.close.bind(stream)
          stream.close = async () => {
            if (index === 2) await new Promise<void>(resolve => { writes.release = resolve })
            await close()
            writes.closed.push(index)
          }
          return stream
        }
      }
      window.showSaveFilePicker = async () => handles.shift()!
    })
    const save = page.getByRole('button', { name: 'Save (Ctrl+S)' })
    const label = page.locator('.menu-bar__file')
    await save.click()
    await expect(label).toHaveText('work.json')
    await editThickness(page, '20')
    await save.click()
    await page.waitForFunction(() => window.writes.release !== undefined)
    await editThickness(page, '30')
    if (anotherHandle) await saveAs(page)
    else await save.click()
    await expect(label).toHaveText('work.json • unsaved')
    expect(await page.evaluate(() => window.writes.started)).toBe(2)
    await page.evaluate(() => window.writes.release!())
    await expect.poll(() => page.evaluate(() => window.writes.closed)).toEqual([1, 2, 3])
    await expect(label).toHaveText('work.json')
    expect(await savedThickness(page)).toBe(30)
  })
}

test('invalid Open, a non-JSON destination and write failure all preserve the active file and allow retry', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async project => {
    const dir = await navigator.storage.getDirectory()
    const original = await dir.getFileHandle('work.json', { create: true })
    const legacy = await dir.getFileHandle('source.ALL', { create: true })
    const write = async (file: FileSystemFileHandle, content: string) => {
      const stream = await file.createWritable()
      await stream.write(content)
      await stream.close()
    }
    await write(original, JSON.stringify(project))
    await write(legacy, 'energy = 700\n')
    const empty = await dir.getFileHandle('empty.all', { create: true })
    const create = original.createWritable.bind(original)
    let fail = true
    original.createWritable = async () => {
      const stream = await create()
      if (fail) {
        fail = false
        stream.write = async () => { throw new DOMException('Write interrupted', 'AbortError') }
      }
      return stream
    }
    let first = true
    window.showOpenFilePicker = async () => {
      const file = first ? original : empty
      first = false
      return [file]
    }
    window.showSaveFilePicker = async () => legacy
  }, createDefaultProject())
  const open = page.getByRole('button', { name: 'Open… (Ctrl+O)' })
  const save = page.getByRole('button', { name: 'Save (Ctrl+S)' })
  const label = page.locator('.menu-bar__file')
  await open.click()
  await expect(label).toHaveText('work.json')
  await editThickness(page, '24')
  await open.click()
  await expect(page.getByRole('dialog', { name: 'Could not open the file' })).toContainText('no usable ReMagX settings')
  await page.keyboard.press('Escape')
  await saveAs(page)
  const error = page.getByRole('dialog', { name: 'Could not save the file' })
  await expect(error).toContainText('Choose a .json filename')
  await page.keyboard.press('Escape')
  await expect(label).toHaveText('work.json • unsaved')
  await save.click()
  await expect(error).toContainText('Write interrupted')
  await page.keyboard.press('Escape')
  await expect(label).toHaveText('work.json • unsaved')
  expect(await savedThickness(page)).toBe(10)
  await save.click()
  await expect(label).toHaveText('work.json')
  expect(await savedThickness(page)).toBe(24)
  expect(await page.evaluate(async () => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('source.ALL')
    return (await handle.getFile()).text()
  })).toBe('energy = 700\n')
})
