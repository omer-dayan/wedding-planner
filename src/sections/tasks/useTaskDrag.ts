import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { moveTask, type Task } from '../../domain/tasks.ts'

const START_THRESHOLD = 8

type Measure = { id: string; top: number; height: number }

type Drag = {
  pointerId: number
  id: string
  startY: number
  lastY: number
  moved: boolean
  from: number
  to: number
  order: Task[]
  rows: Measure[]
  scrollTop: number
  scroller: HTMLElement | null
}

/**
 * Reorders a vertical list from a drag handle.
 * The handle uses touch-action: none, so the gesture does not take over page scrolling.
 * Cards stay in place until the finger is released; transforms show where the task will land.
 */
export function useTaskDrag(items: readonly Task[], onCommit: (next: Task[]) => void, enabled: boolean) {
  const listRef = useRef<HTMLUListElement>(null)
  const attachList = useCallback((node: HTMLUListElement | null) => {
    listRef.current = node
  }, [])
  const drag = useRef<Drag | null>(null)
  const raf = useRef(0)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [shifts, setShifts] = useState<ReadonlyMap<string, number>>(new Map())

  useEffect(() => () => {
    cancelAnimationFrame(raf.current)
    drag.current = null
    document.body.classList.remove('is-task-dragging')
    document.body.classList.remove('is-task-dropping')
  }, [])

  function publish(state: Drag) {
    const next = new Map<string, number>()
    const height = state.rows[state.from]?.height ?? 0
    const delta = (state.scroller?.scrollTop ?? state.scrollTop) - state.scrollTop
    next.set(state.id, state.lastY - state.startY + delta)
    if (state.to > state.from) {
      for (let index = state.from + 1; index <= state.to; index += 1) {
        const id = state.rows[index]?.id
        if (id) next.set(id, -height)
      }
    } else if (state.to < state.from) {
      for (let index = state.to; index < state.from; index += 1) {
        const id = state.rows[index]?.id
        if (id) next.set(id, height)
      }
    }
    setShifts(next)
  }

  function retarget(state: Drag) {
    const delta = (state.scroller?.scrollTop ?? state.scrollTop) - state.scrollTop
    let to = state.rows.length - 1
    for (let index = 0; index < state.rows.length; index += 1) {
      const row = state.rows[index]
      const mid = row.top + row.height / 2 - delta
      if (state.lastY < mid) {
        to = index
        break
      }
    }
    state.to = to
  }

  function scrollTick() {
    const state = drag.current
    if (!state?.moved) return
    const scroller = state.scroller
    if (scroller) {
      const box = scroller.getBoundingClientRect()
      const edge = 72
      const y = state.lastY
      let speed = 0
      if (y < box.top + edge) speed = -Math.max(4, Math.ceil((edge - (y - box.top)) / 3))
      else if (y > box.bottom - edge) speed = Math.max(4, Math.ceil((edge - (box.bottom - y)) / 3))
      if (speed !== 0) scroller.scrollTop += speed
    }
    retarget(state)
    publish(state)
    raf.current = requestAnimationFrame(scrollTick)
  }

  function finish(event: { pointerId: number }) {
    const state = drag.current
    if (!state || event.pointerId !== state.pointerId) return
    drag.current = null
    cancelAnimationFrame(raf.current)
    document.body.classList.remove('is-task-dragging')
    document.body.classList.add('is-task-dropping')
    setActiveId(null)
    setShifts(new Map())
    requestAnimationFrame(() => {
      requestAnimationFrame(() => document.body.classList.remove('is-task-dropping'))
    })
    if (!state.moved || state.to === state.from) return
    const over = state.order[state.to]
    if (!over || over.id === state.id) return
    onCommit(moveTask(state.order, state.id, over.id))
  }

  function track(state: Drag) {
    const move = (event: PointerEvent) => {
      if (event.pointerId !== state.pointerId || drag.current !== state) return
      state.lastY = event.clientY
      if (!state.moved) {
        if (Math.abs(event.clientY - state.startY) < START_THRESHOLD) return
        state.moved = true
        setActiveId(state.id)
        document.body.classList.add('is-task-dragging')
        cancelAnimationFrame(raf.current)
        raf.current = requestAnimationFrame(scrollTick)
      }
      retarget(state)
      publish(state)
    }
    const end = (event: PointerEvent) => {
      if (event.pointerId !== state.pointerId) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      finish(event)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  function bindHandle(id: string) {
    return {
      onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
        if (!enabled || event.button !== 0) return
        const list = listRef.current
        if (!list) return
        const rows = [...list.querySelectorAll<HTMLElement>('[data-task-id]')].map((row) => {
          const rect = row.getBoundingClientRect()
          return { id: row.dataset.taskId ?? '', top: rect.top, height: rect.height }
        })
        const from = rows.findIndex((row) => row.id === id)
        if (from < 0) return
        const scroller = list.closest('.content')
        event.currentTarget.setPointerCapture(event.pointerId)
        const state: Drag = {
          pointerId: event.pointerId,
          id,
          startY: event.clientY,
          lastY: event.clientY,
          moved: false,
          from,
          to: from,
          order: items.slice(),
          rows,
          scrollTop: scroller instanceof HTMLElement ? scroller.scrollTop : 0,
          scroller: scroller instanceof HTMLElement ? scroller : null,
        }
        drag.current = state
        track(state)
      },
      onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
        if (!enabled) return
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        const list = items
        const index = list.findIndex((task) => task.id === id)
        const target = event.key === 'ArrowUp' ? index - 1 : index + 1
        if (index < 0 || target < 0 || target >= list.length) return
        onCommit(moveTask(list, id, list[target].id))
      },
      onContextMenu: (event: { preventDefault(): void }) => event.preventDefault(),
    }
  }

  function itemStyle(id: string): CSSProperties | undefined {
    if (!shifts.has(id)) return undefined
    const translate = shifts.get(id) ?? 0
    return { transform: `translateY(${translate}px)` }
  }

  return {
    attachList,
    shown: items,
    activeId,
    sorting: activeId !== null,
    bindHandle,
    itemStyle,
  }
}
