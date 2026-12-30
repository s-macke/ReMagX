// Recalculates the current view with debounce and stale-result protection.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ComputeCancelled } from '../compute/ComputeService'
import { computeService } from '../compute/sharedComputeService'
import { calculateView, type CalculationRequest } from '../compute/calculateView'
import type { Project } from '../model/project'
import type { CalculatedCurve } from '../model/plotCoordinates'

export interface CalculationState {
  curve: CalculatedCurve | null
  error: string | null
  busy: boolean
  stopped: boolean
}

const DEBOUNCE_MS = 120

export function useCalculation(project: Project, request: CalculationRequest, paused = false, live = false, onScriptMessages?: (lines: string[]) => void) {
  const { scanKind, displayMode, plotView, illustrateSegmentation, layerIndex, elementIndex, tables } = request
  const requestId = useRef(0)
  const lastCalculation = useRef(-Infinity)
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [revision, setRevision] = useState(0)
  // Invalidate immediately on render, including the debounce interval. During
  // slider edits only, keep painting the previous coherent frame until replaced.
  const view = useMemo(() => ({ scanKind, displayMode, plotView, illustrateSegmentation, layerIndex, elementIndex, tables }),
    [scanKind, displayMode, plotView, illustrateSegmentation, layerIndex, elementIndex, tables])
  // Temporarily showing a worker fit preview does not change the calculation.
  // On failure restore the previous result or error without rerunning its Lua.
  const input = useMemo(() => ({ project, view, revision }), [project, view, revision])
  const [state, setState] = useState<CalculationState & { input: typeof input }>({ input, curve: null, error: null, busy: true, stopped: false })
  const settled = state.input === input && !state.busy
  const recalculate = useCallback(() => setRevision((value) => value + 1), [])
  const stop = useCallback(() => {
    if (debounceTimer.current !== null) clearTimeout(debounceTimer.current)
    debounceTimer.current = null
    ++requestId.current
    computeService().stop()
    setState({ input, curve: null, busy: false, error: null, stopped: true })
  }, [input])

  useEffect(() => {
    const id = ++requestId.current
    if (paused || settled) return
    let active = true
    const timer = setTimeout(() => {
      debounceTimer.current = null
      lastCalculation.current = performance.now()
      let streamed = false
      const receiveMessages = (lines: string[]) => {
        if (active && id === requestId.current && lines.length) {
          streamed = true
          onScriptMessages?.(lines)
        }
      }
      calculateView(computeService(), input.project, input.view, receiveMessages)
        .then(({ scriptMessages, ...curve }) => {
          if (active && id === requestId.current) {
            setState({ input, curve, error: null, busy: false, stopped: false })
            if (!streamed && scriptMessages?.length) onScriptMessages?.(scriptMessages)
          }
        })
        .catch((error: Error) => {
          if (active && id === requestId.current) setState({ input, curve: null, error: error instanceof ComputeCancelled ? null : error.message, busy: false, stopped: error instanceof ComputeCancelled })
        })
    }, live ? Math.max(0, DEBOUNCE_MS - (performance.now() - lastCalculation.current)) : DEBOUNCE_MS)
    debounceTimer.current = timer
    return () => {
      clearTimeout(timer)
      debounceTimer.current = null
      active = false
    }
  }, [input, live, onScriptMessages, paused, settled])

  const current = !paused && state.input === input
  const keepFrame = !paused && live && state.input.view === view
  return {
    curve: current || keepFrame ? state.curve : null,
    project: current || keepFrame ? state.input.project : project,
    busy: !paused && (!current || state.busy),
    stopped: paused || (current && state.stopped),
    error: current ? state.error : null,
    stop, recalculate,
  }
}
