import { Check, Coffee, GraduationCap, GripVertical, Lock, Plus, Utensils } from 'lucide-react'
import { clock, span } from '../lib/time'
import type { Block } from '../lib/types'
import { CATEGORIES } from './ui'

type Row = { type: 'fixed'; block: Block } | { type: 'gap'; start: number; end: number; blocks: Block[] }

/** Consecutive flexible blocks belong to the same gap. */
function toRows(blocks: Block[]): Row[] {
  const rows: Row[] = []
  for (const block of blocks) {
    const flexible = block.kind === 'task' || block.kind === 'break' || block.kind === 'free'
    const last = rows[rows.length - 1]
    if (!flexible) rows.push({ type: 'fixed', block })
    else if (last?.type === 'gap' && last.end === block.start) {
      last.blocks.push(block)
      last.end = block.end
    } else rows.push({ type: 'gap', start: block.start, end: block.end, blocks: [block] })
  }
  return rows
}

function icon(block: Block) {
  if (block.kind === 'class') return GraduationCap
  if (block.kind === 'meal') return Utensils
  if (block.kind === 'busy') return Lock
  if (block.kind === 'done') return Check
  return block.category ? CATEGORIES[block.category].icon : Coffee
}

const kindLabel = (block: Block) =>
  block.kind === 'class'
    ? 'Class'
    : block.kind === 'meal'
      ? 'Meal'
      : block.kind === 'busy'
        ? 'Blocked'
        : block.kind === 'done'
          ? 'Done'
          : CATEGORIES[block.category!].label

export function Timeline({
  blocks,
  nowMinute,
  onSelect,
  onMove,
}: {
  blocks: Block[]
  nowMinute?: number
  onSelect: (block: Block) => void
  /** Starts moving a planned session; `from` is set when a drag begins. */
  onMove: (block: Block, from?: { x: number; y: number }) => void
}) {
  const isNow = (start: number, end: number) => nowMinute !== undefined && nowMinute >= start && nowMinute < end
  const isPast = (end: number) => nowMinute !== undefined && end <= nowMinute

  function card(block: Block) {
    const Icon = icon(block)
    const length = block.end - block.start
    const missed = block.kind === 'task' && isPast(block.end)
    return (
      <button
        type="button"
        className={`card card-${block.kind} ${block.category ? `cat-${block.category}` : ''} ${isPast(block.end) ? 'is-past' : ''} ${isNow(block.start, block.end) ? 'is-now' : ''}`}
        style={{ minHeight: Math.min(132, Math.max(60, length * 0.9)) }}
        onClick={() => onSelect(block)}
      >
        <span className="card-icon">
          <Icon size={18} aria-hidden="true" />
        </span>
        <span className="card-text">
          <span className="card-title">{block.title}</span>
          <span className="card-meta">
            {kindLabel(block)}, {span(length)}
            {block.detail ? `, ${block.detail}` : ''}
            {block.pinned ? ', pinned' : ''}
          </span>
        </span>
        {isNow(block.start, block.end) && <span className="stamp">now</span>}
        {missed && <span className="stamp stamp-missed">missed</span>}
      </button>
    )
  }

  return (
    <ol className="timeline">
      {toRows(blocks).map((row) => {
        if (row.type === 'fixed') {
          return (
            <li key={row.block.id} className="row">
              <time className="row-time">{clock(row.block.start)}</time>
              {card(row.block)}
            </li>
          )
        }
        const filled = row.blocks.filter((b) => b.kind === 'task').reduce((s, b) => s + b.end - b.start, 0)
        return (
          <li key={`g-${row.start}`} className="row">
            <time className="row-time">{clock(row.start)}</time>
            <div className={`gap ${isPast(row.end) ? 'is-past' : ''}`}>
              <p className="gap-head">
                <span>{span(row.end - row.start)} gap</span>
                <span>{filled ? `${span(filled)} planned` : 'yours to spend'}</span>
              </p>
              {row.blocks.map((block) => {
                if (block.kind === 'task') {
                  return (
                    <div key={block.id} className="movable">
                      {card(block)}
                      <button
                        type="button"
                        className="grip"
                        aria-label={`Move ${block.title}`}
                        title="Drag to another gap"
                        onPointerDown={(e) => e.button === 0 && onMove(block, { x: e.clientX, y: e.clientY })}
                        // A keyboard press has no pointer events and a detail of 0.
                        onClick={(e) => e.detail === 0 && onMove(block)}
                      >
                        <GripVertical size={20} aria-hidden="true" />
                      </button>
                    </div>
                  )
                }
                if (block.kind === 'break') {
                  return (
                    <p key={block.id} className="breather">
                      <Coffee size={14} aria-hidden="true" /> {span(block.end - block.start)} {block.title.toLowerCase()}
                    </p>
                  )
                }
                return (
                  <button key={block.id} type="button" className="open-slot" onClick={() => onSelect(block)}>
                    <Plus size={16} aria-hidden="true" />
                    Free from {clock(block.start)} to {clock(block.end)}
                  </button>
                )
              })}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** The whole day as one proportional strip. */
export function DayRibbon({ blocks, from, to, nowMinute }: { blocks: Block[]; from: number; to: number; nowMinute?: number }) {
  const total = Math.max(1, to - from)
  const pct = (m: number) => `${(Math.min(total, Math.max(0, m - from)) / total) * 100}%`
  return (
    <div className="ribbon" aria-hidden="true">
      <div className="ribbon-track">
        {blocks
          .filter((b) => b.kind !== 'free' && b.kind !== 'break')
          .map((b) => (
            <span
              key={b.id}
              className={`seg seg-${b.kind} ${b.category ? `cat-${b.category}` : ''}`}
              style={{ left: pct(b.start), width: `calc(${pct(b.end)} - ${pct(b.start)})` }}
            />
          ))}
        {nowMinute !== undefined && nowMinute >= from && nowMinute <= to && <span className="ribbon-now" style={{ left: pct(nowMinute) }} />}
      </div>
      <div className="ribbon-scale">
        <span>{clock(from)}</span>
        <span>{clock(to)}</span>
      </div>
    </div>
  )
}
