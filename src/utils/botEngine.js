// src/utils/botEngine.js
// Fast in-place Alpha-Beta search with Zobrist hashing & Iterative Deepening.

import { evaluatePosition } from './evaluator.js'
import { WIN_PATTERNS, POSITION_WEIGHTS } from './constants.js'

// ─── Zobrist Hash Initialization ─────────────────────────────────────────────
// Deterministic PRNG (xorshift32) so hashes are consistent across worker & main thread
let seed = 0x1337beef
function rand32() {
  seed ^= seed << 13
  seed ^= seed >>> 17
  seed ^= seed << 5
  return seed >>> 0
}

// zobristCell[boardIndex][cellIndex][playerIdx (0=X, 1=O)]
const zobristCell = Array.from({ length: 9 }, () =>
  Array.from({ length: 9 }, () => [rand32(), rand32()])
)
// zobristActive[0..8 for board, 9 for null (free move)]
const zobristActive = Array.from({ length: 10 }, () => rand32())
const zobristTurn = rand32()

function computeInitialHash(state) {
  let h = state.currentPlayer === 'X' ? zobristTurn : 0
  const activeIdx = state.activeBoard === null ? 9 : state.activeBoard
  h = (h ^ zobristActive[activeIdx]) >>> 0

  for (let bi = 0; bi < 9; bi++) {
    const b = state.boards[bi]
    for (let ci = 0; ci < 9; ci++) {
      if (b[ci] === 'X') h = (h ^ zobristCell[bi][ci][0]) >>> 0
      else if (b[ci] === 'O') h = (h ^ zobristCell[bi][ci][1]) >>> 0
    }
  }
  return h
}

// ─── Fast Board Helpers ──────────────────────────────────────────────────────
function checkWinner(cells) {
  for (let i = 0; i < WIN_PATTERNS.length; i++) {
    const [a, b, c] = WIN_PATTERNS[i]
    const v = cells[a]
    if (v && v !== 'tie' && v === cells[b] && v === cells[c]) return v
  }
  for (let i = 0; i < 9; i++) {
    if (!cells[i]) return ''
  }
  return 'tie'
}

function checkMacroWinner(wonBoards) {
  for (let i = 0; i < WIN_PATTERNS.length; i++) {
    const [a, b, c] = WIN_PATTERNS[i]
    const v = wonBoards[a]
    if ((v === 'X' || v === 'O') && v === wonBoards[b] && v === wonBoards[c]) return v
  }
  for (let i = 0; i < 9; i++) {
    if (!wonBoards[i]) return ''
  }
  return 'tie'
}

// Checks if placing `player` at `ci` completes a 3-in-a-row without cloning the array
function wouldWinBoard(board, ci, player) {
  board[ci] = player
  let wins = false
  for (let i = 0; i < WIN_PATTERNS.length; i++) {
    const [a, b, c] = WIN_PATTERNS[i]
    if (board[a] === player && board[b] === player && board[c] === player) {
      wins = true
      break
    }
  }
  board[ci] = ''
  return wins
}

function hasEmptyCell(board) {
  for (let i = 0; i < 9; i++) {
    if (!board[i]) return true
  }
  return false
}

function getLegalMoves(state) {
  if (state.gameOver) return []
  const { boards, wonBoards, activeBoard } = state
  const moves = []

  if (activeBoard !== null && !wonBoards[activeBoard]) {
    const b = boards[activeBoard]
    for (let ci = 0; ci < 9; ci++) {
      if (!b[ci]) moves.push({ boardIndex: activeBoard, cellIndex: ci })
    }
    return moves
  }

  for (let bi = 0; bi < 9; bi++) {
    if (wonBoards[bi]) continue
    const b = boards[bi]
    for (let ci = 0; ci < 9; ci++) {
      if (!b[ci]) moves.push({ boardIndex: bi, cellIndex: ci })
    }
  }
  return moves
}

// Clone state once at the root of a search so in-place mutation never touches React state
function cloneMutableState(state) {
  return {
    boards: state.boards.map(b => [...b]),
    wonBoards: [...state.wonBoards],
    currentPlayer: state.currentPlayer,
    activeBoard: state.activeBoard,
    gameWinner: state.gameWinner || '',
    gameOver: !!state.gameOver,
    hash: computeInitialHash(state),
  }
}

/**
 * Mutates `state` in place and returns an undo token. Zero array allocations.
 */
function makeMove(state, bi, ci) {
  const player = state.currentPlayer
  const pIdx = player === 'X' ? 0 : 1
  const prevActive = state.activeBoard
  const prevWon = state.wonBoards[bi]
  const prevHash = state.hash

  // 1. Place piece
  state.boards[bi][ci] = player

  // 2. Check local small-board win/tie
  const localResult = checkWinner(state.boards[bi])
  if (localResult) state.wonBoards[bi] = localResult

  // 3. Check macro game result
  let gameOver = false
  let gameWinner = ''
  if (localResult) {
    const macroResult = checkMacroWinner(state.wonBoards)
    if (macroResult) {
      gameOver = true
      gameWinner = macroResult
    }
  }

  // 4. Next active board
  let nextActive = null
  if (!gameOver) {
    if (!state.wonBoards[ci] && hasEmptyCell(state.boards[ci])) {
      nextActive = ci
    }
  }

  // 5. Incremental Zobrist update
  const prevActiveIdx = prevActive === null ? 9 : prevActive
  const nextActiveIdx = nextActive === null ? 9 : nextActive
  state.hash = (
    prevHash ^
    zobristCell[bi][ci][pIdx] ^
    zobristActive[prevActiveIdx] ^
    zobristActive[nextActiveIdx] ^
    zobristTurn
  ) >>> 0

  state.currentPlayer = player === 'X' ? 'O' : 'X'
  state.activeBoard = nextActive
  state.gameOver = gameOver
  state.gameWinner = gameWinner

  return { bi, ci, player, prevActive, prevWon, prevHash }
}

function unmakeMove(state, undo) {
  state.boards[undo.bi][undo.ci] = ''
  state.wonBoards[undo.bi] = undo.prevWon
  state.currentPlayer = undo.player
  state.activeBoard = undo.prevActive
  state.gameOver = false
  state.gameWinner = ''
  state.hash = undo.prevHash
}

// ─── Transposition Table ─────────────────────────────────────────────────────
const EXACT = 0
const LOWERBOUND = 1
const UPPERBOUND = 2
const MAX_TT_SIZE = 200000
const transpositionTable = new Map()

function pruneTTIfNeeded() {
  if (transpositionTable.size > MAX_TT_SIZE) {
    transpositionTable.clear()
  }
}

// ─── Fast Move Ordering (Zero Allocations) ───────────────────────────────────
function scoreMoveHeuristic(state, move, ttBestMove) {
  const { boardIndex: bi, cellIndex: ci } = move
  if (ttBestMove && bi === ttBestMove.boardIndex && ci === ttBestMove.cellIndex) {
    return 10000
  }

  const board = state.boards[bi]
  const player = state.currentPlayer
  const opp = player === 'X' ? 'O' : 'X'
  let score = POSITION_WEIGHTS[ci] * 2 + POSITION_WEIGHTS[bi]

  // Immediate local win or block
  if (wouldWinBoard(board, ci, player)) score += 500
  else if (wouldWinBoard(board, ci, opp)) score += 400

  // Heavy penalty for granting the opponent a free move (activeBoard === null)
  const sendsToResolved =
    state.wonBoards[ci] !== '' || (bi === ci && !hasEmptyCell(board))
  if (sendsToResolved) {
    score -= 350
  }

  return score
}

function orderMoves(state, moves, ttBestMove) {
  const len = moves.length
  if (len <= 1) return moves
  const scored = new Array(len)
  for (let i = 0; i < len; i++) {
    const m = moves[i]
    scored[i] = { m, s: scoreMoveHeuristic(state, m, ttBestMove) }
  }
  scored.sort((a, b) => b.s - a.s)
  for (let i = 0; i < len; i++) {
    moves[i] = scored[i].m
  }
  return moves
}

// ─── Time-Bounded Alpha-Beta Minimax ─────────────────────────────────────────
let searchDeadline = Infinity
let searchAborted = false
let nodeCount = 0

function minimax(state, depth, alpha, beta) {
  if ((++nodeCount & 255) === 0 && performance.now() > searchDeadline) {
    searchAborted = true
    return 0
  }

  const originalAlpha = alpha
  const key = state.hash

  const cached = transpositionTable.get(key)
  if (cached && cached.depth >= depth) {
    if (cached.flag === EXACT) return cached.score
    if (cached.flag === LOWERBOUND) alpha = Math.max(alpha, cached.score)
    else if (cached.flag === UPPERBOUND) beta = Math.min(beta, cached.score)
    if (alpha >= beta) return cached.score
  }

  if (state.gameOver || depth === 0) {
    return evaluatePosition(state, depth)
  }

  const rawMoves = getLegalMoves(state)
  if (!rawMoves.length) return evaluatePosition(state, depth)

  const moves = orderMoves(state, rawMoves, cached?.bestMove ?? null)
  const maximizing = state.currentPlayer === 'X'
  let bestVal = maximizing ? -Infinity : Infinity
  let bestMove = moves[0]

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i]
    const undo = makeMove(state, move.boardIndex, move.cellIndex)
    const val = minimax(state, depth - 1, alpha, beta)
    unmakeMove(state, undo)

    if (searchAborted) return 0

    if (maximizing) {
      if (val > bestVal) {
        bestVal = val
        bestMove = move
      }
      if (bestVal > alpha) alpha = bestVal
    } else {
      if (val < bestVal) {
        bestVal = val
        bestMove = move
      }
      if (bestVal < beta) beta = bestVal
    }
    if (beta <= alpha) break
  }

  const flag =
    bestVal <= originalAlpha ? UPPERBOUND : bestVal >= beta ? LOWERBOUND : EXACT
  transpositionTable.set(key, { depth, score: bestVal, flag, bestMove })

  return bestVal
}

// ─── Public API ──────────────────────────────────────────────────────────────
const DEPTHS = { easy: 1, medium: 4, hard: 8 }

export function getBotMove(gameState, difficulty, botPlayer) {
  const bestMoves = getBestMoves(gameState, difficulty, botPlayer)
  if (!bestMoves.length) return null
  return bestMoves[Math.floor(Math.random() * bestMoves.length)]
}

export function getBestMoves(gameState, difficulty, botPlayer) {
  pruneTTIfNeeded()
  const state = cloneMutableState(gameState)
  const rawMoves = getLegalMoves(state)
  if (!rawMoves.length) return []

  const maxDepth = DEPTHS[difficulty] ?? 1
  const botMaximizes = (botPlayer ?? state.currentPlayer) === 'X'

  searchDeadline = performance.now() + (difficulty === 'hard' ? 600 : 250)
  searchAborted = false
  nodeCount = 0

  let bestMoves = [rawMoves[0]]

  // Iterative deepening reuses TT move ordering from shallower depths
  for (let d = 1; d <= maxDepth; d++) {
    let currentBestScore = botMaximizes ? -Infinity : Infinity
    let currentBestMoves = []
    let alpha = -Infinity
    let beta = Infinity

    const ttEntry = transpositionTable.get(state.hash)
    const ordered = orderMoves(state, [...rawMoves], ttEntry?.bestMove ?? null)

    for (let i = 0; i < ordered.length; i++) {
      const move = ordered[i]
      const undo = makeMove(state, move.boardIndex, move.cellIndex)
      const score =
        d <= 1 || state.gameOver
          ? evaluatePosition(state, d)
          : minimax(state, d - 1, alpha, beta)
      unmakeMove(state, undo)

      if (searchAborted) break

      if (botMaximizes) {
        if (score > currentBestScore) {
          currentBestScore = score
          currentBestMoves = [move]
          // Keep alpha slightly below currentBestScore so tied best moves aren't pruned
          alpha = Math.max(alpha, score - 0.001)
        } else if (Math.abs(score - currentBestScore) < 1e-6) {
          currentBestMoves.push(move)
        }
      } else {
        if (score < currentBestScore) {
          currentBestScore = score
          currentBestMoves = [move]
          beta = Math.min(beta, score + 0.001)
        } else if (Math.abs(score - currentBestScore) < 1e-6) {
          currentBestMoves.push(move)
        }
      }
    }

    if (!searchAborted && currentBestMoves.length > 0) {
      bestMoves = currentBestMoves
      if (Math.abs(currentBestScore) >= 100) break
    } else {
      break
    }
  }

  return bestMoves
}

/**
 * Used by EvalBar / Worker for fast position evaluation.
 * Checks time limit inside minimax every 256 nodes so it never blocks beyond budget.
 */
export function getBestMoveScore(gameState, timeLimitMs = 45, maxDepth = 7) {
  pruneTTIfNeeded()
  const state = cloneMutableState(gameState)
  if (state.gameOver) return evaluatePosition(state, 0)

  searchDeadline = performance.now() + timeLimitMs
  searchAborted = false
  nodeCount = 0

  let bestScore = evaluatePosition(state, 0)

  for (let depth = 1; depth <= maxDepth; depth++) {
    const score = minimax(state, depth, -Infinity, Infinity)
    if (searchAborted) break
    bestScore = score
    if (Math.abs(score) >= 100) break
  }

  return bestScore
}

export function evaluateAllMoves(gameState, difficulty = 'medium', botPlayer) {
  pruneTTIfNeeded()
  const state = cloneMutableState(gameState)
  const moves = getLegalMoves(state)
  if (!moves.length) return []

  const depth = DEPTHS[difficulty] ?? 4
  const player = botPlayer || state.currentPlayer

  searchDeadline = performance.now() + 800
  searchAborted = false
  nodeCount = 0

  const moveEvaluations = []
  for (let i = 0; i < moves.length; i++) {
    const move = moves[i]
    const undo = makeMove(state, move.boardIndex, move.cellIndex)
    const rawScore =
      state.gameOver || depth <= 1
        ? evaluatePosition(state, depth)
        : minimax(state, depth - 1, -Infinity, Infinity)
    unmakeMove(state, undo)

    const score = player === 'X' ? rawScore : -rawScore
    moveEvaluations.push({ move, score, rawScore })
  }

  return moveEvaluations
}

// Add to src/utils/botEngine.js (or replace evaluateAllMoves)
export function evaluateMoveForAnalysis(gameState, playedMove, difficulty = 'medium', timeLimitMs = 35) {
  pruneTTIfNeeded()
  const state = cloneMutableState(gameState)
  const rawMoves = getLegalMoves(state)
  if (!rawMoves.length) return null

  const player = state.currentPlayer
  const maximizing = player === 'X'
  // Cap synchronous main-thread analysis depth to 4 so UI stays < 35ms
  const maxDepth = Math.min(4, DEPTHS[difficulty] ?? 4)

  searchDeadline = performance.now() + timeLimitMs
  searchAborted = false
  nodeCount = 0

  const ttEntry = transpositionTable.get(state.hash)
  const ordered = orderMoves(state, [...rawMoves], ttEntry?.bestMove ?? playedMove)

  // Ensure playedMove is evaluated first or second so we always have its exact score
  const playedIdx = ordered.findIndex(
    m => m.boardIndex === playedMove.boardIndex && m.cellIndex === playedMove.cellIndex
  )
  if (playedIdx > 1) {
    const [pm] = ordered.splice(playedIdx, 1)
    ordered.splice(1, 0, pm)
  }

  let bestMove = ordered[0]
  let bestRawScore = maximizing ? -Infinity : Infinity
  let playedRawScore = null

  // Iterative deepening up to maxDepth within the strict 35ms budget
  for (let d = 1; d <= maxDepth; d++) {
    let alpha = -Infinity
    let beta = Infinity
    let depthBestMove = ordered[0]
    let depthBestRaw = maximizing ? -Infinity : Infinity
    let depthPlayedRaw = null

    for (let i = 0; i < ordered.length; i++) {
      const m = ordered[i]
      const isPlayed =
        m.boardIndex === playedMove.boardIndex && m.cellIndex === playedMove.cellIndex

      const undo = makeMove(state, m.boardIndex, m.cellIndex)
      // Use full window for the first move and the played move; use current alpha/beta for the rest!
      const rawScore =
        state.gameOver || d <= 1
          ? evaluatePosition(state, d)
          : isPlayed
            ? minimax(state, d - 1, -Infinity, Infinity)
            : minimax(state, d - 1, alpha, beta)
      unmakeMove(state, undo)

      if (searchAborted) break

      if (isPlayed) {
        depthPlayedRaw = rawScore
      }

      if (maximizing) {
        if (rawScore > depthBestRaw) {
          depthBestRaw = rawScore
          depthBestMove = m
        }
        // Tighten alpha so weaker alternative moves prune fast
        if (depthBestRaw > alpha) alpha = depthBestRaw - 0.5
      } else {
        if (rawScore < depthBestRaw) {
          depthBestRaw = rawScore
          depthBestMove = m
        }
        if (depthBestRaw < beta) beta = depthBestRaw + 0.5
      }
    }

    if (!searchAborted && depthPlayedRaw !== null) {
      bestMove = depthBestMove
      bestRawScore = depthBestRaw
      playedRawScore = depthPlayedRaw
      if (Math.abs(bestRawScore) >= 100) break
    } else {
      break
    }
  }

  if (playedRawScore === null) return null

  const sign = maximizing ? 1 : -1
  return {
    bestMove,
    bestScore: bestRawScore * sign,
    bestRawScore,
    playedScore: playedRawScore * sign,
    playedRawScore,
  }
}