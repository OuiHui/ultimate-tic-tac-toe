// src/components/EvalBar.jsx
import React, { useMemo } from 'react'
import { normalizeScore } from '../utils/evaluator.js'

/**
 * Vertical evaluation gauge.
 *
 * @param {{ score: number, depth?: number, playerColor: 'X'|'O' }} props
 *   score: <= -100 (O forced win) … 0 (equal) … >= +100 (X forced win)
 */
function EvalBar({ score = 0, depth, playerColor }) {
  const safeScore = Number.isFinite(score) ? score : 0

  const xPct = useMemo(() => {
    const norm = normalizeScore(safeScore) * 100
    if (safeScore >= 100) return 100
    if (safeScore <= -100) return 0
    return Math.max(2, Math.min(98, norm))
  }, [safeScore])

  const scoreLabel = useMemo(() => {
    if (safeScore >= 100) return 'WIN'
    if (safeScore <= -100) return 'WIN'

    const abs = Math.abs(safeScore)
    if (abs < 0.3) return '0.0'

    const sign = safeScore > 0 ? '+' : '-'
    const formatted = abs < 10 ? abs.toFixed(1) : Math.round(abs).toString()
    return `${sign}${formatted}`
  }, [safeScore])

  const scoreTone = useMemo(() => {
    if (Math.abs(safeScore) < 0.3) return 'is-even'
    return safeScore > 0 ? 'is-x' : 'is-o'
  }, [safeScore])

  const humanIsX = playerColor === 'X'

  return (
    <div
      className="eval-bar-wrapper"
      aria-label={`Evaluation: ${scoreLabel}${depth ? ` (depth ${depth})` : ''}`}
      title={depth ? `Engine depth: ${depth}` : 'Position evaluation'}
    >
      <div className="eval-bar-cap">
        <span className="eval-bar-player-label eval-bar-x-label">X</span>
        {humanIsX && <span className="eval-bar-you-tag">you</span>}
      </div>

      <div className="eval-bar">
        <div
          className="eval-bar-x-fill"
          style={{ height: `${xPct.toFixed(1)}%` }}
        />
        <div className="eval-bar-o-fill" />
        <span className="eval-tick t25" aria-hidden="true" />
        <span className="eval-tick t50" aria-hidden="true" />
        <span className="eval-tick t75" aria-hidden="true" />
        <div
          className="eval-bar-divider"
          style={{ top: `${xPct.toFixed(1)}%` }}
        />
      </div>

      <div className="eval-bar-cap">
        <span className={`eval-bar-score ${scoreTone}`}>
          {scoreLabel}
        </span>
        {!humanIsX && <span className="eval-bar-you-tag">you</span>}
        <span className="eval-bar-player-label eval-bar-o-label">O</span>
      </div>
    </div>
  )
}

export default React.memo(EvalBar)
