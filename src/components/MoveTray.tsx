import { useEffect, useRef, useState } from 'react'
import { moveBlock, moveTargets } from '../lib/moves'
import { clock, relativeDay, span } from '../lib/time'
import type { Block } from '../lib/types'
import { useStore } from '../store'

export interface Moving {
  block: Block
  date: string
  /** Where a drag began. Absent when opened by tap or keyboard. */
  from?: { x: number; y: number }
}

const startUnder = (x: number, y: number) => {
  const value = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-start]')?.dataset.start
  return value === undefined ? null : Number(value)
}

/**
 * The gaps a session can move to, docked at the bottom so every one is within
 * reach: drag the session onto a time, or tap a time.
 */
export function MoveTray({ moving, onClose }: { moving: Moving; onClose: () => void }) {
  const { data, plan, now, update } = useStore()
  const { block, date, from } = moving
  const day = plan.days[date] ?? []
  const targets = moveTargets(data, day, block, date, now)
  const length = block.end - block.start
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const panel = useRef<HTMLElement>(null)

  const move = (start: number) => {
    update((d) => moveBlock(d, day, block, date, start), `${block.title} moved to ${clock(start)}`)
    onClose()
  }
  // The listeners below outlive renders, so they call through a ref.
  const latest = useRef({ move, onClose })
  latest.current = { move, onClose }

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && latest.current.onClose()
    window.addEventListener('keydown', key)
    // Without a drag, start on the first time, or on Cancel when there is none.
    if (!from) (panel.current?.querySelector<HTMLElement>('[data-start]') ?? panel.current?.querySelector('button'))?.focus()
    return () => window.removeEventListener('keydown', key)
  }, [from])

  useEffect(() => {
    if (!from) return
    let dragged = false
    const track = (e: PointerEvent) => {
      dragged ||= Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8
      if (!dragged) return
      setGhost({ x: e.clientX, y: e.clientY })
      setOver(startUnder(e.clientX, e.clientY))
    }
    const stop = () => {
      window.removeEventListener('pointermove', track)
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', stop)
      setGhost(null)
      setOver(null)
    }
    // Releasing without a drag leaves the tray open for tapping.
    const drop = (e: PointerEvent) => {
      const start = dragged ? startUnder(e.clientX, e.clientY) : null
      stop()
      if (start !== null) latest.current.move(start)
    }
    window.addEventListener('pointermove', track)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', stop)
    return stop
  }, [from])

  return (
    <>
      <section className="tray" ref={panel} aria-label={`Move ${block.title}`}>
        <header className="tray-head">
          <div>
            <h2>Move {block.title}</h2>
            <p>
              {span(length)}, now at {clock(block.start)} {relativeDay(date, now.date)}. Drag onto a time, or tap one.
            </p>
          </div>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Cancel
          </button>
        </header>
        {targets.length ? (
          <ul className="tray-gaps">
            {targets.map((t) => (
              <li key={t.from}>
                <span className="tray-gap">
                  Gap {clock(t.from)}–{clock(t.to)}
                </span>
                <span className="tray-times">
                  {t.starts.map((s) => (
                    <button key={s} type="button" data-start={s} className={over === s ? 'is-over' : ''} onClick={() => move(s)} aria-label={`Move to ${clock(s)}`}>
                      {clock(s)}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">No other gap on this day can hold {span(length)}. Free up some time, or shorten the task.</p>
        )}
      </section>
      {ghost && (
        <div className={`ghost cat-${block.category}`} style={{ left: ghost.x, top: ghost.y }} aria-hidden="true">
          {block.title}
          {over !== null && <span>{clock(over)}</span>}
        </div>
      )}
    </>
  )
}
