import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useAppServices } from '../../app/useAppServices.ts'
import { formatDateHe } from '../../domain/blockedDates.ts'
import type { Idea } from '../../domain/ideas.ts'
import { ideaAddedInput } from '../../domain/activity.ts'
import { monthsBeforeLabel, TASK_STATUSES, taskDueDate, type Task, type TaskStatusId } from '../../domain/tasks.ts'
import { UrgentBadge } from './UrgentMark.tsx'
import { compressCanvas, compressImageFile } from '../../ui/compressImage.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { messageFrom } from '../../ui/messageFrom.ts'
import { useAction } from '../../ui/useAction.ts'

/** A built-in task opened as a board of ideas: sketches, photos and texts anyone in the wedding can add. */
export function IdeasBoard({ task, weddingDate, onBack, onEdit, onStatus }: {
  task: Task
  weddingDate: string
  onBack: () => void
  onEdit: () => void
  onStatus: (status: TaskStatusId) => void
}) {
  const app = useAppServices()
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [image, setImage] = useState('')
  const [sketching, setSketching] = useState(false)
  const [viewing, setViewing] = useState<Idea | null>(null)
  const { busy, error, setError, run } = useAction()
  const topic = task.builtIn || 'save-the-date'

  useEffect(() => app.ideas.subscribe(
    (next) => {
      setIdeas(next.filter((idea) => idea.topic === topic).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
      setLoadError(null)
    },
    (failure) => setLoadError(messageFrom(failure)),
  ), [app.ideas, topic])

  const due = taskDueDate(task.monthsBefore, weddingDate)

  async function add() {
    const ok = await run(async () => {
      await app.ideas.create({ topic, text, image }, { email: app.user?.email ?? '', name: app.user?.displayName ?? '' })
      app.activity.append(ideaAddedInput(task, text || (image ? 'תמונה' : '')))
    })
    if (ok) {
      setText('')
      setImage('')
    }
  }

  return (
    <div className="ideas-board">
      <button type="button" className="btn btn-ghost btn-small sim-back" onClick={onBack}>→ כל המשימות</button>
      <header className="page-header">
        <div>
          <h1>{task.title}{task.urgent && <> <UrgentBadge /></>}</h1>
          <p>
            {task.monthsBefore !== null ? monthsBeforeLabel(task.monthsBefore) : 'בלי תאריך יעד'}
            {due ? ` · עד ${formatDateHe(due)}` : ''}
            {task.assignee ? ` · אחראי: ${task.assignee}` : ''}
          </p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onEdit}>עריכת המשימה</button>
      </header>
      <div className="segment" role="radiogroup" aria-label="סטטוס">
        {TASK_STATUSES.map((item) => (
          <button key={item.id} type="button" role="radio" aria-checked={task.status === item.id} className={task.status === item.id ? 'segment-on' : undefined} onClick={() => onStatus(item.id)}>
            {item.label}
          </button>
        ))}
      </div>

      <section className="panel idea-composer" aria-label="רעיון חדש">
        <h2>רעיון חדש</h2>
        <textarea value={text} rows={3} maxLength={2000} placeholder="למשל: צילום שלנו בשדה עם התאריך כתוב בכתב יד" onChange={(event) => setText(event.target.value)} />
        {image && (
          <div className="idea-preview">
            <img src={image} alt="התמונה שתצורף לרעיון" />
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setImage('')}>הסרת התמונה</button>
          </div>
        )}
        <div className="idea-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setSketching(true)}>✏️ סקיצה</button>
          <label className="btn btn-ghost idea-upload">
            🖼️ תמונה
            <input
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (!file) return
                void compressImageFile(file).then(setImage).catch(() => setError('לא הצלחנו לקרוא את התמונה.'))
              }}
            />
          </label>
          <button type="button" className="btn btn-primary" disabled={busy || (!text.trim() && !image)} onClick={() => void add()}>
            {busy ? 'שומר…' : 'הוספת רעיון'}
          </button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>

      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {ideas === null ? (
        <p className="hint">טוען רעיונות…</p>
      ) : ideas.length === 0 ? (
        <div className="empty">
          <h2>עדיין אין רעיונות</h2>
          <p>כתבו רעיון, צלמו השראה או ציירו סקיצה.</p>
        </div>
      ) : (
        <ul className="idea-grid">
          {ideas.map((idea) => (
            <li key={idea.id} className="idea-card">
              {idea.image && (
                <button type="button" className="idea-image" onClick={() => setViewing(idea)} aria-label="הגדלת התמונה">
                  <img src={idea.image} alt="" />
                </button>
              )}
              {idea.text && <p className="idea-text">{idea.text}</p>}
              <div className="idea-foot">
                <span>{idea.addedByName} · {new Date(idea.createdAt).toLocaleDateString('he-IL')}</span>
                <button type="button" className="text-button" onClick={() => void run(() => app.ideas.remove(idea.id))}>מחיקה</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={sketching} title="סקיצה" onClose={() => setSketching(false)}>
        {sketching && (
          <SketchPad
            onCancel={() => setSketching(false)}
            onDone={(data) => {
              setImage(data)
              setSketching(false)
            }}
          />
        )}
      </Dialog>
      <Dialog open={viewing !== null} title="רעיון" onClose={() => setViewing(null)}>
        {viewing && (
          <div className="stack-form">
            <img className="idea-full" src={viewing.image} alt="" />
            {viewing.text && <p className="idea-text">{viewing.text}</p>}
          </div>
        )}
      </Dialog>
    </div>
  )
}

const COLORS = ['#1f2a24', '#3e6b54', '#c2577a', '#b08968', '#2f6db5']

/** A small drawing surface: draw with a finger or a mouse, pick a color, clear, and keep it as an image. */
function SketchPad({ onCancel, onDone }: { onCancel: () => void; onDone: (data: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [color, setColor] = useState<string>(COLORS[0])
  const [drawn, setDrawn] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => clear(), [])

  function clear() {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, element.width, element.height)
    setDrawn(false)
  }

  function point(event: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) / rect.width) * event.currentTarget.width,
      y: ((event.clientY - rect.top) / rect.height) * event.currentTarget.height,
    }
  }

  function draw(event: ReactPointerEvent<HTMLCanvasElement>) {
    const context = canvas.current?.getContext('2d')
    if (!context || !last.current) return
    const next = point(event)
    context.strokeStyle = color
    context.lineWidth = 5
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.beginPath()
    context.moveTo(last.current.x, last.current.y)
    context.lineTo(next.x, next.y)
    context.stroke()
    last.current = next
    setDrawn(true)
  }

  return (
    <div className="stack-form sketch-pad">
      <canvas
        ref={canvas}
        width={720}
        height={540}
        className="sketch-canvas"
        aria-label="משטח ציור"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          last.current = point(event)
          draw(event)
        }}
        onPointerMove={draw}
        onPointerUp={() => { last.current = null }}
        onPointerCancel={() => { last.current = null }}
      />
      <div className="sketch-tools">
        <div className="sketch-colors" role="radiogroup" aria-label="צבע">
          {COLORS.map((item) => (
            <button key={item} type="button" role="radio" aria-checked={color === item} aria-label={`צבע ${item}`} className={color === item ? 'is-on' : undefined} style={{ background: item }} onClick={() => setColor(item)} />
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-small" onClick={clear}>ניקוי</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn btn-primary" disabled={!drawn} onClick={() => {
          if (!canvas.current) return
          try {
            onDone(compressCanvas(canvas.current))
          } catch {
            setError('הסקיצה גדולה מדי. נסו לנקות ולצייר שוב.')
          }
        }}>
          שימוש בסקיצה
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>ביטול</button>
      </div>
    </div>
  )
}
