import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useAppServices } from '../../app/useAppServices.ts'
import { formatDateHe } from '../../domain/blockedDates.ts'
import { assignedRole, isCoupleOrOwner, roleLabel, WEDDING_ROLES } from '../../domain/roles.ts'

interface TaskMember {
  email: string
  label: string
}
import {
  applyVisibleOrder,
  compareTasks,
  isUnsavedBuiltIn,
  orderForNewTask,
  taskOrderAt,
  withBuiltInTasks,
  monthsBeforeLabel,
  normalizeTask,
  TASK_STATUSES,
  taskDueDate,
  taskStatusLabel,
  type Task,
  type TaskDraft,
  type TaskStatusId,
} from '../../domain/tasks.ts'
import { chosenWeddingDate, type Venue } from '../../domain/venues.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { Fab } from '../../ui/Fab.tsx'
import { messageFrom } from '../../ui/messageFrom.ts'
import { OverflowMenu } from '../../ui/OverflowMenu.tsx'
import { useAction } from '../../ui/useAction.ts'
import { IdeasBoard } from './IdeasBoard.tsx'
import { UrgentBadge, UrgentIcon } from './UrgentMark.tsx'
import { useTaskDrag } from './useTaskDrag.ts'

type Filter = TaskStatusId | 'all'

export function TasksPage() {
  const app = useAppServices()
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [venues, setVenues] = useState<Venue[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Task | null>(null)
  const [picking, setPicking] = useState<string | null>(null)
  const [openBuiltIn, setOpenBuiltIn] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  const [pendingOrder, setPendingOrder] = useState<ReadonlyMap<string, number> | null>(null)
  const tasksRef = useRef<Task[] | null>(null)
  const pendingRef = useRef<ReadonlyMap<string, number> | null>(null)

  useEffect(() => app.tasks.subscribe(
    (next) => {
      tasksRef.current = next
      setTasks(next)
      setLoadError(null)
      if (pendingRef.current && pendingOrderSettled(next, pendingRef.current)) {
        pendingRef.current = null
        setPendingOrder(null)
      }
    },
    (failure) => setLoadError(messageFrom(failure)),
  ), [app.tasks])
  useEffect(() => app.venues.subscribe(setVenues), [app.venues])

  const weddingDate = chosenWeddingDate(venues) || app.weddingDate
  const today = new Date().toISOString().slice(0, 10)
  const ranked = useMemo(() => withPendingOrder(tasks ?? [], pendingOrder), [tasks, pendingOrder])
  const visible = useMemo(
    () => ranked.filter((task) => filter === 'all' || task.status === filter),
    [ranked, filter],
  )
  // Members besides the couple, who only see the updates of tasks they are on.
  const members = useMemo<TaskMember[]>(() => {
    const wedding = app.wedding
    if (!wedding) return []
    return [...new Set(wedding.memberEmails.map((email) => email.trim().toLowerCase()))]
      .filter((email) => !isCoupleOrOwner(wedding, email))
      .map((email) => {
        const role = assignedRole(wedding, email)
        return { email, label: role ? `${roleLabel(role)} · ${email.split('@')[0]}` : email }
      })
  }, [app.wedding])
  const count = (status: Filter) => withBuiltInTasks(tasks ?? []).filter((task) => status === 'all' || task.status === status).length
  const assignees = useMemo(() => {
    const names = new Set<string>(WEDDING_ROLES.map((role) => role.label))
    for (const email of app.wedding?.memberEmails ?? []) names.add(email)
    for (const task of tasks ?? []) if (task.assignee) names.add(task.assignee)
    return [...names]
  }, [app.wedding, tasks])

  /** A built-in task shown before anyone saved it is created on its first change. */
  function persist(task: Task, draft: TaskDraft) {
    return isUnsavedBuiltIn(task) ? app.tasks.create({ ...draft, builtIn: task.builtIn }, app.user?.email ?? '') : app.tasks.update(task.id, { ...draft, builtIn: task.builtIn })
  }

  async function changeStatus(task: Task, status: TaskStatusId) {
    setPicking(null)
    if (busy || status === task.status) return
    await run(() => persist(task, { ...task, status }))
  }

  async function save(draft: TaskDraft) {
    const ok = await run(async () => {
      if (editing && editing !== 'new') await persist(editing, draft)
      else {
        const order = orderForNewTask(withPendingOrder(tasksRef.current ?? [], pendingRef.current))
        await app.tasks.create({ ...draft, order }, app.user?.email ?? '')
      }
    })
    if (ok) setEditing(null)
  }

  async function commitOrder(nextVisible: readonly Task[]) {
    const all = withPendingOrder(tasksRef.current ?? [], pendingRef.current)
    const merged = applyVisibleOrder(all, nextVisible)
    if (merged.every((task, index) => task.id === all[index]?.id)) return
    const ranks = new Map(merged.map((task, index) => [task.id, taskOrderAt(index)]))
    pendingRef.current = ranks
    setPendingOrder(ranks)
    const ok = await run(() => app.tasks.saveOrder(merged, app.user?.email ?? ''))
    if (!ok) {
      pendingRef.current = null
      setPendingOrder(null)
    }
  }

  const drag = useTaskDrag(visible, (next) => { void commitOrder(next) }, !busy && editing === null && deleting === null)

  const builtInTask = openBuiltIn ? ranked.find((task) => task.builtIn === openBuiltIn) : undefined
  if (builtInTask) {
    return (
      <section className="page">
        <IdeasBoard
          task={builtInTask}
          weddingDate={weddingDate}
          onBack={() => setOpenBuiltIn(null)}
          onEdit={() => setEditing(builtInTask)}
          onStatus={(status) => void changeStatus(builtInTask, status)}
        />
        <Dialog open={editing !== null} title="עריכת משימה" onClose={() => setEditing(null)}>
          {editing && editing !== 'new' && (
            <TaskForm key={editing.id} task={editing} weddingDate={weddingDate} assignees={assignees} members={members} busy={busy} error={error} onCancel={() => setEditing(null)} onSubmit={save} />
          )}
        </Dialog>
      </section>
    )
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>משימות</h1>
          <p>{weddingDate ? `מה צריך לעשות עד החתונה, ${formatDateHe(weddingDate)}.` : 'מה צריך לעשות עד החתונה. כשתבחרו אולם והצעה, יופיעו גם תאריכי יעד.'}</p>
        </div>
      </header>
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {error && !editing && <p className="form-error" role="alert">{error}</p>}

      <div className="chip-row" role="tablist" aria-label="סינון לפי סטטוס">
        <button type="button" className={filter === 'all' ? 'chip chip-on' : 'chip'} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>הכל<span>{count('all')}</span></button>
        {TASK_STATUSES.map((status) => (
          <button key={status.id} type="button" className={filter === status.id ? 'chip chip-on' : 'chip'} aria-pressed={filter === status.id} onClick={() => setFilter(status.id)}>
            {status.label}<span>{count(status.id)}</span>
          </button>
        ))}
      </div>
      {visible.length > 1 && <p className="hint task-order-hint">גררו את הידית כדי לסדר לפי חשיבות. למעלה — חשוב יותר.</p>}

      {tasks === null ? (
        <p className="hint">טוען משימות…</p>
      ) : visible.length === 0 ? (
        <div className="empty">
          <h2>{tasks.length === 0 ? 'עדיין אין משימות' : 'אין משימות בסטטוס הזה'}</h2>
          {tasks.length === 0 && <p>הוסיפו משימה, למשל לבחור דיג׳יי חודש לפני החתונה.</p>}
        </div>
      ) : (
        <ul className={drag.sorting ? 'task-list is-sorting' : 'task-list'} ref={drag.attachList}>
          {drag.shown.map((task) => {
            const due = taskDueDate(task.monthsBefore, weddingDate)
            const late = due !== '' && due < today && task.status !== 'done'
            const handle = drag.bindHandle(task.id)
            return (
              <li key={task.id} data-task-id={task.id} className={`task-card task-${task.status}${drag.activeId === task.id ? ' is-dragging' : ''}`} style={drag.itemStyle(task.id)}>
                <button
                  type="button"
                  className="task-handle"
                  aria-label={`גרירה לשינוי חשיבות: ${task.title}`}
                  aria-grabbed={drag.activeId === task.id}
                  {...handle}
                  onPointerDown={(event) => {
                    setPicking(null)
                    handle.onPointerDown(event)
                  }}
                >
                  <DragGrip />
                </button>
                <button type="button" className="task-open" onClick={() => (task.builtIn ? setOpenBuiltIn(task.builtIn) : setEditing(task))}>
                  <strong>
                    {task.urgent && <UrgentBadge />}
                    <span className="task-title">{task.title}</span>
                    {task.builtIn && <span className="mini-chip task-builtin">רעיונות</span>}
                  </strong>
                  {task.description && <span className="task-description">{task.description}</span>}
                  <span className="task-meta">
                    {task.monthsBefore !== null && (
                      <span className={late ? 'task-late' : undefined}>
                        {monthsBeforeLabel(task.monthsBefore)}{due ? ` · עד ${formatDateHe(due)}` : ''}{late ? ' · באיחור' : ''}
                      </span>
                    )}
                    {task.assignee && <span className="mini-chip">{task.assignee}</span>}
                    {task.people.length > 0 && <span className="mini-chip" title={task.people.join(', ')}>👥 {task.people.length}</span>}
                  </span>
                </button>
                <div className="status-wrap">
                  <button type="button" className={`status-chip task-status-${task.status}`} aria-expanded={picking === task.id} onClick={() => setPicking((current) => (current === task.id ? null : task.id))}>
                    {task.status === 'done' ? '✓ ' : ''}{taskStatusLabel(task.status)}
                  </button>
                  {picking === task.id && (
                    <div className="status-picker" role="listbox">
                      {TASK_STATUSES.map((item) => (
                        <button key={item.id} type="button" role="option" aria-selected={item.id === task.status} onClick={() => void changeStatus(task, item.id)}>
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <OverflowMenu label={`פעולות עבור ${task.title}`}>
                  <button type="button" role="menuitem" onClick={() => setEditing(task)}>עריכה</button>
                  {!task.builtIn && <button type="button" role="menuitem" className="menu-danger" onClick={() => setDeleting(task)}>מחיקה</button>}
                </OverflowMenu>
              </li>
            )
          })}
        </ul>
      )}

      <Fab label="הוספת משימה" onClick={() => setEditing('new')} />

      <Dialog open={editing !== null} title={editing && editing !== 'new' ? 'עריכת משימה' : 'משימה חדשה'} onClose={() => setEditing(null)}>
        {editing && (
          <TaskForm
            key={editing === 'new' ? 'new' : editing.id}
            task={editing === 'new' ? null : editing}
            weddingDate={weddingDate}
            assignees={assignees}
            members={members}
            busy={busy}
            error={error}
            onCancel={() => setEditing(null)}
            onSubmit={save}
          />
        )}
      </Dialog>

      <Dialog open={deleting !== null} title="מחיקת משימה" onClose={() => setDeleting(null)}>
        {deleting && (
          <div className="stack-form">
            <p>למחוק את המשימה "{deleting.title}"?</p>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)}>ביטול</button>
              <button type="button" className="btn btn-danger" onClick={() => { void run(() => app.tasks.remove(deleting.id)); setDeleting(null) }}>מחיקה</button>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  )
}

function TaskForm({ task, weddingDate, assignees, members, busy, error, onCancel, onSubmit }: {
  task: Task | null
  weddingDate: string
  assignees: readonly string[]
  members: readonly TaskMember[]
  busy: boolean
  error: string | null
  onCancel: () => void
  onSubmit: (draft: TaskDraft) => Promise<void>
}) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [status, setStatus] = useState<TaskStatusId>(task?.status ?? 'todo')
  const [assignee, setAssignee] = useState(task?.assignee ?? '')
  const [months, setMonths] = useState(task?.monthsBefore != null ? String(task.monthsBefore) : '')
  const [people, setPeople] = useState<string[]>(task?.people ?? [])
  const [urgent, setUrgent] = useState(task?.urgent ?? false)
  const [formError, setFormError] = useState<string | null>(null)
  const monthsBefore = months.trim() === '' ? null : Number(months)
  const due = monthsBefore !== null && Number.isInteger(monthsBefore) ? taskDueDate(monthsBefore, weddingDate) : ''

  async function submit(event: FormEvent) {
    event.preventDefault()
    try {
      setFormError(null)
      await onSubmit(normalizeTask({ title, description, notes, status, assignee, monthsBefore, people, builtIn: task?.builtIn ?? '', order: task?.order ?? null, urgent }))
    } catch (failure) {
      setFormError(messageFrom(failure))
    }
  }

  return (
    <form className="stack-form" onSubmit={(event) => void submit(event)}>
      <label className="field">
        <span>כותרת</span>
        <input value={title} maxLength={160} placeholder="למשל לבחור דיג׳יי" disabled={!!task?.builtIn} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label className="field">
        <span>הסבר</span>
        <textarea value={description} rows={3} onChange={(event) => setDescription(event.target.value)} />
      </label>
      <label className="field">
        <span>אחראי</span>
        <input value={assignee} maxLength={120} list="task-assignees" placeholder="למשל כלה, אמא של החתן" onChange={(event) => setAssignee(event.target.value)} />
        <datalist id="task-assignees">
          {assignees.map((name) => <option key={name} value={name} />)}
        </datalist>
      </label>
      {members.length > 0 && (
        <div className="field">
          <span>אנשים במשימה</span>
          <div className="chip-row task-people" role="group" aria-label="אנשים במשימה">
            {members.map((member) => {
              const on = people.includes(member.email)
              return (
                <button key={member.email} type="button" className={on ? 'chip chip-on' : 'chip'} aria-pressed={on}
                  onClick={() => setPeople((current) => (on ? current.filter((email) => email !== member.email) : [...current, member.email]))}>
                  {member.label}
                </button>
              )
            })}
          </div>
          <span className="hint">הם יראו את העדכונים של המשימה הזו בעמוד הבית שלהם. החתן והכלה רואים הכל.</span>
        </div>
      )}
      <label className="field">
        <span>תאריך יעד: כמה חודשים לפני החתונה</span>
        <input value={months} type="number" inputMode="numeric" min={0} max={36} placeholder="למשל 1" onChange={(event) => setMonths(event.target.value)} />
      </label>
      {monthsBefore !== null && Number.isInteger(monthsBefore) && monthsBefore >= 0 && (
        <p className="hint">{monthsBeforeLabel(monthsBefore)}{due ? `, עד ${formatDateHe(due)}` : ', התאריך יחושב כשיהיה תאריך חתונה'}</p>
      )}
      <div className="field">
        <span>סטטוס</span>
        <div className="segment" role="radiogroup" aria-label="סטטוס">
          {TASK_STATUSES.map((item) => (
            <button key={item.id} type="button" role="radio" aria-checked={status === item.id} className={status === item.id ? 'segment-on' : undefined} onClick={() => setStatus(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>דחיפות</span>
        <div>
          <button type="button" className={urgent ? 'chip chip-on chip-urgent' : 'chip'} aria-pressed={urgent} onClick={() => setUrgent((value) => !value)}>
            <UrgentIcon />
            דחוף
          </button>
        </div>
        <span className="hint">משימה דחופה מסומנת ברשימה כדי שתראו אותה מיד.</span>
      </div>
      <label className="field">
        <span>הערות</span>
        <textarea value={notes} rows={3} onChange={(event) => setNotes(event.target.value)} />
      </label>
      {(formError || error) && <p className="form-error" role="alert">{formError || error}</p>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>ביטול</button>
      </div>
    </form>
  )
}

function pendingOrderSettled(tasks: readonly Task[], pending: ReadonlyMap<string, number>): boolean {
  return [...pending].every(([id, order]) => {
    if (id.startsWith('builtin-')) {
      const builtIn = id.slice('builtin-'.length)
      return tasks.some((task) => task.builtIn === builtIn && task.order === order)
    }
    return tasks.some((task) => task.id === id && task.order === order)
  })
}

function withPendingOrder(stored: readonly Task[], pending: ReadonlyMap<string, number> | null): Task[] {
  return withBuiltInTasks(stored).map((task) => {
    const order = pending?.get(task.id)
    return order === undefined ? task : { ...task, order }
  }).sort(compareTasks)
}

function DragGrip() {
  return (
    <svg className="task-grip" width="18" height="22" viewBox="0 0 18 22" aria-hidden="true" focusable="false">
      <circle cx="5" cy="4" r="1.6" />
      <circle cx="13" cy="4" r="1.6" />
      <circle cx="5" cy="11" r="1.6" />
      <circle cx="13" cy="11" r="1.6" />
      <circle cx="5" cy="18" r="1.6" />
      <circle cx="13" cy="18" r="1.6" />
    </svg>
  )
}

