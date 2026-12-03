import { BookOpen, Dumbbell, Hammer, NotebookPen, Sun, X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { DAY_NAMES, DAY_SHORT, clock } from '../lib/time'
import type { Category } from '../lib/types'

export const CATEGORIES: Record<Category, { label: string; icon: typeof Sun }> = {
  assignment: { label: 'Assignment', icon: NotebookPen },
  study: { label: 'Study', icon: BookOpen },
  project: { label: 'Project', icon: Hammer },
  gym: { label: 'Gym', icon: Dumbbell },
  personal: { label: 'Personal', icon: Sun },
}

/** Bottom sheet on phones, centred card on wide screens. Native dialog gives focus trapping and Esc. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()

  useEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement as HTMLElement | null
    if (!dialog.open) dialog.showModal()
    return () => {
      dialog.close()
      opener?.focus()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          <h2 id={heading}>{title}</h2>
          <button type="button" className="round" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

/** Scalloped stamp, used for the date and for counts. */
export function Burst({ tone, children }: { tone: 'pink' | 'butter' | 'sage' | 'lavender'; children: ReactNode }) {
  const points = Array.from({ length: 20 }, (_, i) => {
    const r = i % 2 ? 43 : 50
    const a = (i / 20) * Math.PI * 2
    return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`
  }).join(' ')
  return (
    <span className={`burst burst-${tone}`}>
      <svg viewBox="-3 -3 106 106" aria-hidden="true">
        <polygon points={points} strokeLinejoin="round" />
      </svg>
      <span className="burst-label">{children}</span>
    </span>
  )
}

/** Hand-drawn sprig used as the app's recurring doodle. */
export function Sprig({ className = '' }: { className?: string }) {
  return (
    <svg className={`sprig ${className}`} viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <path d="M14 108C36 82 55 62 104 16" stroke="var(--charcoal)" strokeWidth="1.6" strokeLinecap="round" />
      {[
        'M38 84C18 80 14 64 16 54c16 2 26 14 22 30Z',
        'M45 76c20 4 34-4 40-14-16-8-32-4-40 14Z',
        'M64 55C48 46 47 30 51 20c14 6 20 20 13 35Z',
        'M74 45c18 4 30-4 35-13-15-7-29-3-35 13Z',
      ].map((d) => (
        <path key={d} d={d} fill="var(--sage)" stroke="var(--charcoal)" strokeWidth="1.4" strokeLinejoin="round" />
      ))}
      {[
        [100, 18, 9],
        [88, 11, 6],
        [28, 98, 8],
      ].map(([x, y, r]) => (
        <circle key={x} cx={x} cy={y} r={r} fill="var(--pink)" stroke="var(--charcoal)" strokeWidth="1.4" />
      ))}
    </svg>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Sprig />
      <h3>{title}</h3>
      {children}
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}

const TIMES = Array.from({ length: 288 }, (_, i) => i * 5)

export function TimeField({
  label,
  value,
  onChange,
  after,
  hint,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  /** Offer the 24 hours following this time, running into the next day. */
  after?: number
  hint?: string
}) {
  const offered = after === undefined ? TIMES : TIMES.slice(1).map((t) => after + t)
  // Keep odd values such as 23:59 selectable.
  const times = offered.includes(value) ? offered : [...offered, value].sort((a, b) => a - b)
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>
          {times.map((t) => (
            <option key={t} value={t}>
              {clock(t)}
              {after !== undefined && t >= 1440 ? ' (next day)' : ''}
            </option>
          ))}
        </select>
      )}
    </Field>
  )
}

export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="chips">
        {options.map((o) => (
          <button type="button" key={o.value} className="chip" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export function WeekdayPicker({ label, value, onChange }: { label: string; value: number[]; onChange: (v: number[]) => void }) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="chips">
        {DAY_SHORT.map((day, i) => (
          <button
            type="button"
            key={day}
            className="chip"
            aria-pressed={value.includes(i)}
            aria-label={DAY_NAMES[i]}
            onClick={() => onChange(value.includes(i) ? value.filter((d) => d !== i) : [...value, i].sort())}
          >
            {day}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
