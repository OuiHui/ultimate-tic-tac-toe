// src/components/EvalBar.jsx
import React, { useMemo } from 'react'
import { normalizeScore } from '../utils/evaluator.js'

/**
 * Vertical chess-style evaluation bar.
 *
 * @param {{ score: number, depth?: number, playerColor: 'X'|'O' }} props
 *   score: <= -100 (O forced win) … 0 (equal) … >= +100 (X forced win)
 */
function EvalBar({ score = 0, depth, playerColor }) {
  const safeScore = Number.isFinite(score) ? score : 0

  // Use the sigmoid normalizer from evaluator.js so early/midgame advantages
  // scale smoothly, while +/-100 snaps cleanly to 100% / 0%.
  const xPct = useMemo(() => {
    const norm = normalizeScore(safeScore) * 100
    // Keep at least a 2% sliver visible unless it's a forced win/loss
    if (safeScore >= 100) return 100
    if (safeScore <= -100) return 0
    return Math.max(2, Math.min(98, norm))
  }, [safeScore])

  const scoreLabel = useMemo(() => {
    // Forced win / terminal win detection (evaluatePosition returns ±(100 + remainingDepth))
    if (safeScore >= 100) return 'WIN'
    if (safeScore <= -100) return 'WIN'

    const abs = Math.abs(safeScore)
    if (abs < 0.3) return '0.0'

    const sign = safeScore > 0 ? '+' : '-'
    // Show 1 decimal place for close positions (< 10), whole numbers for large leads
    const formatted = abs < 10 ? abs.toFixed(1) : Math.round(abs).toString()
    return `${sign}${formatted}`
  }, [safeScore])

  const scoreColor = useMemo(() => {
    if (Math.abs(safeScore) < 0.3) return 'rgba(255, 255, 255, 0.85)'
    return safeScore > 0 ? '#ff3250' : '#00c8ff'
  }, [safeScore])

  const humanIsX = playerColor === 'X'

  return (
    <div
      className="eval-bar-wrapper"
      aria-label={`Evaluation: ${scoreLabel}${depth ? ` (depth ${depth})` : ''}`}
      title={depth ? `Engine depth: ${depth}` : undefined}
    >
      <div className="eval-bar-top-label">
        <span className="eval-bar-player-label eval-bar-x-label">X</span>
        {humanIsX && <span className="eval-bar-you-tag">you</span>}
      </div>

      <div className="eval-bar">
        <div
          className="eval-bar-x-fill"
          style={{ height: `${xPct.toFixed(1)}%` }}
        />
        <div
          className="eval-bar-divider"
          style={{ top: `${xPct.toFixed(1)}%` }}
        />
        <div className="eval-bar-o-fill" />
      </div>

      <div className="eval-bar-bottom-label">
        <span className="eval-bar-score" style={{ color: scoreColor }}>
          {scoreLabel}
        </span>
        {!humanIsX && <span className="eval-bar-you-tag">you</span>}
        <span className="eval-bar-player-label eval-bar-o-label">O</span>
      </div>
    </div>
  )
}

export default React.memo(EvalBar)