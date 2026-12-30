// Sections of the Fit tab (legacy FitFrames): FitTypeFrame, FitFrame1, FitRangeLimitFrame,
// FitAlgorithmFrame, FitParametersFrame, FitStartStop.

import { useState } from 'react'
import {
  fitParameterName,
  fitTargetInfo,
  readFitTarget,
  targetIndexOptions,
  transferProjectValuesToStart,
  transferStartValuesToProject,
} from '../../model/fitTargets'
import { fitTargetKinds, type FitTargetKind, type Project } from '../../model/project'
import { useAppState, useDispatch } from '../../state/context'
import { useEditProject } from '../../state/useEditProject'
import { useFitRunner } from '../../state/useFitRunner'
import { addFitParameter, cellIsFitted, removeFitParameter, unlistedFitTargets } from '../../model/cellFit'
import { FitCheckbox } from '../FitCheckbox'
import { ButtonRow, Field, Group, Note, NumberField, RadioGroupField } from '../form'
import { NumberCell } from '../NumberCell'
import { formatNumber } from '../numberFormat'

// The legacy list, including the algorithms that are shown but not available.
type FitAlgorithmChoice = Project['fit']['algorithm'] | 'levenberg-marquardt' | 'evolution'

export function FitAlgorithmSection() {
  const { project } = useAppState()
  const edit = useEditProject()
  return (
    <>
      <RadioGroupField<FitAlgorithmChoice>
        label="Algorithm"
        value={project.fit.algorithm}
        options={[
          { value: 'simplex', label: 'Simplex' },
          { value: 'levenberg-marquardt', label: 'Levenberg & Marquardt', disabled: true, title: 'Not available' },
          { value: 'simplex-annealing', label: 'Simplex with simulated annealing' },
          { value: 'evolution', label: 'Evolution', disabled: true, title: 'Follows in a later release' },
        ]}
        onChange={(choice) => {
          if (choice === 'simplex' || choice === 'simplex-annealing') edit((p) => void (p.fit.algorithm = choice))
        }}
      />
      <RadioGroupField
        label="Error function"
        value={project.fit.errorFunction}
        columns={2}
        options={[
          { value: 'log-chi2', label: 'log χ²' },
          { value: 'lin-chi2', label: 'lin χ²' },
        ]}
        onChange={(errorFunction) => edit((p) => void (p.fit.errorFunction = errorFunction))}
      />
      <NumberField label="Occam's razor parameter Q" value={project.fit.occamQ} onChange={(v) => edit((p) => void (p.fit.occamQ = v))} />
    </>
  )
}

export function AdditionalFitParametersSection() {
  const { project } = useAppState()
  const edit = useEditProject()
  const unlisted = unlistedFitTargets(project)
  return (
    <>
      <FitCheckbox label="angular resolution" target={{ target: 'angularResolution', index: null, elementIndex: null }} />
      <FitCheckbox label="intensity scaling factor" target={{ target: 'intensityScale', index: null, elementIndex: null }} />
      <FitCheckbox label="qz measurement shift" target={{ target: 'qzShift', index: null, elementIndex: null }} />
      <FitCheckbox label="energy measurement shift" target={{ target: 'energyShift', index: null, elementIndex: null }} />
      {unlisted.length > 0 && <Note>The saved selection for {unlisted.join(', ')} has no parameter row. Check the corresponding box to include it in the fit.</Note>}
      <Group title="Script parameter list">
        {project.scripts.parameters.length === 0 ? (
          <Note>No script parameters. Scripts read them as par[0], par[1], …</Note>
        ) : (
          <table className="small-table">
            <tbody>
              {project.scripts.parameters.map((value, i) => (
                <tr key={i}>
                  <th scope="row">par[{i}]</th>
                  <td>
                    <NumberCell sliderTarget={{ kind: 'script', index: i }} label={`script parameter ${i}`} value={value} onCommit={(v) => edit((p) => void (p.scripts.parameters[i] = v))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <ButtonRow>
          <button type="button" onClick={() => edit((p) => void p.scripts.parameters.push(0))}>
            Add script parameter
          </button>
          <button type="button" disabled={project.scripts.parameters.length === 0} onClick={() => edit((p) => void p.scripts.parameters.pop())}>
            Delete script parameter
          </button>
        </ButtonRow>
      </Group>
    </>
  )
}

export function FitWindowSection() {
  const { project } = useAppState()
  const edit = useEditProject()
  const w = project.fit.window
  return (
    <>
      <Group title="qz (1/Å)">
        <NumberField label="from" value={w.qzMin} onChange={(v) => edit((p) => void (p.fit.window.qzMin = v))} />
        <NumberField label="to" value={w.qzMax} onChange={(v) => edit((p) => void (p.fit.window.qzMax = v))} />
      </Group>
      <Group title="energy (eV)">
        <NumberField label="from" value={w.energyMin} onChange={(v) => edit((p) => void (p.fit.window.energyMin = v))} />
        <NumberField label="to" value={w.energyMax} onChange={(v) => edit((p) => void (p.fit.window.energyMax = v))} />
      </Group>
    </>
  )
}

export function FitAlgorithmParametersSection() {
  const { project } = useAppState()
  const edit = useEditProject()
  const annealing = project.fit.annealing
  return (
    <Group title="Simplex with simulated annealing">
      <NumberField label="temperature" value={annealing.temperature} onChange={(v) => edit((p) => void (p.fit.annealing.temperature = v))} />
      <NumberField label="Δ temperature per iteration" value={annealing.temperatureStep} onChange={(v) => edit((p) => void (p.fit.annealing.temperatureStep = v))} />
    </Group>
  )
}

function AddFitParameter() {
  const { project } = useAppState()
  const dispatch = useDispatch()
  const [target, setTarget] = useState<FitTargetKind>('thickness')
  const [index, setIndex] = useState(1)
  const [elementIndex, setElementIndex] = useState(0)
  const kind = fitTargetInfo[target].index
  const options = targetIndexOptions(project, target, elementIndex)
  const usesElement = kind === 'element' || kind === 'elementSlab'
  const selectedIndex = options.some((o) => o.value === index) ? index : options[0]?.value
  const missing = (kind !== 'none' && kind !== 'element' && selectedIndex === undefined) || (usesElement && project.sample.elementProfiles.length === 0)

  const cell = { target, index: selectedIndex ?? null, elementIndex: usesElement ? elementIndex : null }
  const add = () => dispatch({ type: 'updateProject', update: p => addFitParameter(p, cell) })

  return (
    <Group title="Add parameter">
      <Field label="quantity">
        <select className="select" value={target} onChange={(e) => setTarget(e.target.value as FitTargetKind)}>
          {fitTargetKinds.map((t) => (
            <option key={t} value={t}>
              {fitTargetInfo[t].label}
            </option>
          ))}
        </select>
      </Field>
      {usesElement && (
        <Field label="element">
          <select className="select" value={elementIndex} onChange={(e) => setElementIndex(Number(e.target.value))}>
            {project.sample.elementProfiles.map((el, i) => (
              <option key={i} value={i}>
                {el.element || `element ${i}`}
              </option>
            ))}
          </select>
        </Field>
      )}
      {options.length > 0 && (
        <Field label="of">
          <select className="select" value={selectedIndex} onChange={(e) => setIndex(Number(e.target.value))}>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <ButtonRow>
        <button type="button" onClick={add} disabled={missing || cellIsFitted(project, cell)}>
          Add
        </button>
      </ButtonRow>
    </Group>
  )
}

export function FitParametersSection() {
  const { project, fitStatus } = useAppState()
  const [transferError, setTransferError] = useState<string | null>(null)
  const dispatch = useDispatch()
  const edit = useEditProject()
  const parameters = project.fit.parameters
  return (
    <>
      {parameters.length === 0 ? (
        <Note>No fit parameters. Add the quantities to fit below.</Note>
      ) : (
        <table className="small-table fit-table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">value</th>
              <th scope="col">lo. bound</th>
              <th scope="col">up. bound</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {parameters.map((parameter, i) => {
              const current = readFitTarget(project, parameter)
              return (
                <tr key={i}>
                  <th scope="row" title={current === undefined ? 'Target not found in this project' : `current: ${formatNumber(current)}`}>
                    {fitParameterName(project, parameter)}
                  </th>
                  <td>
                    <NumberCell label="start value" value={parameter.value} onCommit={(v) => edit((p) => void (p.fit.parameters[i].value = v))} />
                  </td>
                  <td>
                    <NumberCell label="lower bound" disabled={fitStatus.running} value={parameter.lowerBound} onCommit={(v) => edit((p) => void (p.fit.parameters[i].lowerBound = v))} />
                  </td>
                  <td>
                    <NumberCell label="upper bound" disabled={fitStatus.running} value={parameter.upperBound} onCommit={(v) => edit((p) => void (p.fit.parameters[i].upperBound = v))} />
                  </td>
                  <td>
                    <button type="button" className="icon-button" aria-label={`remove ${fitParameterName(project, parameter)}`} onClick={() => dispatch({ type: 'updateProject', update: p => removeFitParameter(p, i) })}>
                      ×
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {parameters.length > 0 && (
        <ButtonRow>
          <button
            type="button"
            title="Transfer all initial values to the layer table"
            onClick={() => {
              try {
                const updated = transferStartValuesToProject(project)
                dispatch({ type: 'updateProject', update: () => updated })
                setTransferError(null)
              } catch (error) {
                setTransferError(`Values were not transferred. ${error instanceof Error ? error.message : String(error)}`)
              }
            }}
          >
            Values → table
          </button>
          <button
            type="button"
            title="Transfer all values from the layer table"
            onClick={() => dispatch({ type: 'updateProject', update: transferProjectValuesToStart })}
          >
            Table → values
          </button>
        </ButtonRow>
      )}
      {transferError && <p role="alert">{transferError}</p>}
      <AddFitParameter />
    </>
  )
}

export function FitStartStopSection() {
  const { project, fitStatus } = useAppState()
  const { start, stop, evaluate } = useFitRunner()
  const canFit = project.fit.parameters.length > 0 && project.activeDatasetIndex !== null
  return (
    <>
      <ButtonRow>
        <button type="button" className="primary" onClick={start} disabled={fitStatus.running || fitStatus.evaluating || !canFit}>
          Start
        </button>
        <button type="button" onClick={stop} disabled={!fitStatus.running && !fitStatus.evaluating}>
          Stop
        </button>
        <button type="button" onClick={evaluate} disabled={fitStatus.running || fitStatus.evaluating || project.activeDatasetIndex === null} title="χ² of the current parameters">
          χ²
        </button>
      </ButtonRow>
      <dl className="fit-status">
        <dt>iteration</dt>
        <dd>{fitStatus.iteration}</dd>
        <dt>χ²</dt>
        <dd>{fitStatus.chi2 === null ? '–' : formatNumber(fitStatus.chi2)}</dd>
      </dl>
      {fitStatus.message && <Note>{fitStatus.message}</Note>}
      {!canFit && <Note>A fit needs an active dataset (Sample → Dataset) and at least one parameter.</Note>}
    </>
  )
}

// Legacy "Debug Window" (DebugFrame): messages of fits, scripts and χ² evaluations.
export function DebugWindowSection() {
  const { debugLog } = useAppState()
  const dispatch = useDispatch()
  return (
    <>
      <pre className="debug-log" aria-live="polite">
        {debugLog.length ? debugLog.slice(-200).join('\n') : 'No messages yet.'}
      </pre>
      <ButtonRow>
        <button type="button" onClick={() => dispatch({ type: 'clearDebug' })} disabled={debugLog.length === 0}>
          Clear
        </button>
      </ButtonRow>
    </>
  )
}
