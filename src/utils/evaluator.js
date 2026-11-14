// src/utils/evaluator.js
// Position evaluator for Ultimate Tic Tac Toe
// Returns score from X's perspective: >= +100 = X wins, <= -100 = O wins.

import { WIN_PATTERNS, POSITION_WEIGHTS } from './constants.js'

/**
 * Score one 3x3 small board for 'X' (positive) vs 'O' (negative).
 * Includes fork bonuses (two simultaneous 2-in-a-row threats).
 */
export function scoreSmallBoard(cells) {
  let score = 0
  let xThreats = 0
  let oThreats = 0

  for (let i = 0; i < WIN_PATTERNS.length; i++) {
    const [a, b, c] = WIN_PATTERNS[i]
    const ca = cells[a], cb = cells[b], cc = cells[c]

    const xCount = (ca === 'X') + (cb === 'X') + (cc === 'X')
    const oCount = (ca === 'O') + (cb === 'O') + (cc === 'O')

    if (oCount === 0) {
      if (xCount === 2) {
        score += 10
        xThreats++
      } else if (xCount === 1) {
        score += 2
      }
    } else if (xCount === 0) {
      if (oCount === 2) {
        score -= 10
        oThreats++
      } else if (oCount === 1) {
        score -= 2
      }
    }
  }

  // Fork bonus: having 2+ unblocked 2-in-a-rows nearly guarantees taking the board
  if (xThreats >= 2) score += 12
  if (oThreats >= 2) score -= 12

  return score
}

/**
 * Evaluate the full game state from X's perspective.
 * Clamped to (-99, +99) for non-terminal states; terminal states return ±(100 + depth) or 0.
 */
export function evaluatePosition(gameState, depth = 0) {
  const { boards, wonBoards, gameOver, gameWinner, currentPlayer, activeBoard } = gameState

  if (gameOver) {
    if (gameWinner === 'X') return 100 + depth
    if (gameWinner === 'O') return -100 - depth
    return 0
  }

  let score = 0

  // Precompute local scores for each of the 9 small boards in [-1, 1] range
  // +1 = won by X, -1 = won by O, 0 = tied, (-0.85..+0.85) = live board advantage
  const localControl = new Float64Array(9)

  for (let i = 0; i < 9; i++) {
    const w = wonBoards[i]
    const wt = POSITION_WEIGHTS[i]

    if (w === 'X') {
      localControl[i] = 1
      score += 12 * wt
    } else if (w === 'O') {
      localControl[i] = -1
      score -= 12 * wt
    } else if (w === 'tie') {
      localControl[i] = 0
    } else {
      const rawLocal = scoreSmallBoard(boards[i])
      // Cell positional control inside live board
      let cellPos = 0
      const b = boards[i]
      for (let j = 0; j < 9; j++) {
        if (b[j] === 'X') cellPos += POSITION_WEIGHTS[j]
        else if (b[j] === 'O') cellPos -= POSITION_WEIGHTS[j]
      }
      const combinedLocal = rawLocal * 0.35 + cellPos * 0.08
      score += combinedLocal * (wt * 0.5)
      localControl[i] = Math.max(-0.85, Math.min(0.85, rawLocal / 35))
    }
  }

  // --- Macro-board pattern synergy (accounts for both won and nearly-won boards) ---
  let xMacroThreats = 0
  let oMacroThreats = 0

  for (let i = 0; i < WIN_PATTERNS.length; i++) {
    const [a, b, c] = WIN_PATTERNS[i]
    const wa = wonBoards[a], wb = wonBoards[b], wc = wonBoards[c]

    // Blocked by tie
    if (wa === 'tie' || wb === 'tie' || wc === 'tie') continue

    const xWon = (wa === 'X') + (wb === 'X') + (wc === 'X')
    const oWon = (wa === 'O') + (wb === 'O') + (wc === 'O')

    // Pure X macro line potential (O hasn't won any board in this line)
    if (oWon === 0) {
      const lineStrength = localControl[a] + localControl[b] + localControl[c]
      if (xWon === 2) {
        score += 28 + localControl[a] * 8 + localControl[b] * 8 + localControl[c] * 8
        xMacroThreats++
      } else if (xWon === 1) {
        score += 8 + lineStrength * 4
      } else if (lineStrength > 0) {
        score += lineStrength * 2.5
      }
    }

    // Pure O macro line potential (X hasn't won any board in this line)
    if (xWon === 0) {
      const lineStrength = localControl[a] + localControl[b] + localControl[c]
      if (oWon === 2) {
        score -= 28 - (localControl[a] * 8 + localControl[b] * 8 + localControl[c] * 8)
        oMacroThreats++
      } else if (oWon === 1) {
        score -= 8 - lineStrength * 4
      } else if (lineStrength < 0) {
        score += lineStrength * 2.5
      }
    }
  }

  // Macro fork bonus
  if (xMacroThreats >= 2) score += 25
  if (oMacroThreats >= 2) score -= 25

  // --- Active board & tempo advantage ---
  const turnSign = currentPlayer === 'X' ? 1 : -1

  if (activeBoard === null) {
    // Free move is vastly more dangerous when macro or local threats exist
    score += turnSign * 22
  } else {
    const targetLocal = localControl[activeBoard] * turnSign
    // Being sent to a board where the current player already has threats is a strong tempo boost
    score += turnSign * (POSITION_WEIGHTS[activeBoard] * 1.2 + Math.max(0, targetLocal * 12))
  }

  return Math.max(-99, Math.min(99, score))
}

/**
 * Normalise score to [0, 1] for the UI bar.
 * Uses a sigmoid curve for non-terminal states so the bar stays responsive
 * in the opening and doesn't saturate prematurely in the midgame.
 */
export function normalizeScore(score) {
  if (score >= 100) return 1
  if (score <= -100) return 0
  // Sigmoid scaling: k = 0.035 maps +20 -> ~0.67, +50 -> ~0.85, +90 -> ~0.96
  return 1 / (1 + Math.exp(-0.035 * score))
}