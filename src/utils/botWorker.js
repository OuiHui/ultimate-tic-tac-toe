// src/utils/botWorker.js
// Web Worker: runs iterative-deepening alpha-beta off the main thread
// Supports instant cancellation when a new move arrives.

import { WIN_PATTERNS, POSITION_WEIGHTS } from './constants.js'
import { evaluatePosition } from './evaluator.js'

// ─── Zobrist Hashing ─────────────────────────────────────────────────────────
let seed = 0x1337beef
function rand32() {
  seed ^= seed << 13
  seed ^= seed >>> 17
  seed ^= seed << 5
  return seed >>> 0
}

const zobristCell = Array.from({ length: 9 }, () =>
  Array.from({ length: 9 }, () => [rand32(), rand32()])
)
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

// ─── Fast In-Place Board Operations ──────────────────────────────────────────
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

function makeMove(state, bi, ci) {
  const player = state.currentPlayer
  const pIdx = player === 'X' ? 0 : 1
  const prevActive = state.activeBoard
  const prevWon = state.wonBoards[bi]
  const prevHash = state.hash

  state.boards[bi][ci] = player

  const localResult = checkWinner(state.boards[bi])
  if (localResult) state.wonBoards[bi] = localResult

  let gameOver = false
  let gameWinner = ''
  if (localResult) {
    const macroResult = checkMacroWinner(state.wonBoards)
    if (macroResult) {
      gameOver = true
      gameWinner = macroResult
    }
  }

  let nextActive = null
  if (!gameOver) {
    if (!state.wonBoards[ci] && hasEmptyCell(state.boards[ci])) {
      nextActive = ci
    }
  }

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

// ─── Transposition Table & Move Ordering ─────────────────────────────────────
const EXACT = 0
const LOWERBOUND = 1
const UPPERBOUND = 2
const MAX_TT_SIZE = 250000
const transpositionTable = new Map()

function scoreMoveHeuristic(state, move, ttBestMove) {
  const { boardIndex: bi, cellIndex: ci } = move
  if (ttBestMove && bi === ttBestMove.boardIndex && ci === ttBestMove.cellIndex) {
    return 10000
  }

  const board = state.boards[bi]
  const player = state.currentPlayer
  const opp = player === 'X' ? 'O' : 'X'
  let score = POSITION_WEIGHTS[ci] * 2 + POSITION_WEIGHTS[bi]

  if (wouldWinBoard(board, ci, player)) score += 500
  else if (wouldWinBoard(board, ci, opp)) score += 400

  const sendsToResolved =
    state.wonBoards[ci] !== '' || (bi === ci && !hasEmptyCell(board))
  if (sendsToResolved) score -= 350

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

// ─── Search Engine with Deadline & Cancellation ──────────────────────────────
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

// ─── Bot Move & Hint Search ──────────────────────────────────────────────────
const DEPTHS = { easy: 1, medium: 4, hard: 8 }

function getBestMoves(gameState, difficulty, botPlayer) {
  if (transpositionTable.size > MAX_TT_SIZE) transpositionTable.clear()

  const state = cloneMutableState(gameState)
  const rawMoves = getLegalMoves(state)
  if (!rawMoves.length) return []

  const maxDepth = DEPTHS[difficulty] ?? 1
  const botMaximizes = (botPlayer ?? state.currentPlayer) === 'X'

  searchDeadline = performance.now() + (difficulty === 'hard' ? 700 : 250)
  searchAborted = false
  nodeCount = 0

  let bestMoves = [rawMoves[0]]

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

function getBotMove(gameState, difficulty, botPlayer) {
  const bestMoves = getBestMoves(gameState, difficulty, botPlayer)
  if (!bestMoves.length) return null
  return bestMoves[Math.floor(Math.random() * bestMoves.length)]
}

// ─── Non-Blocking Streaming Evaluation (Interruptible Between Depths) ────────
const MIN_DISPLAY_DEPTH = 2
const MAX_EVAL_DEPTH = 12
const EVAL_TIME_LIMIT_MS = 2500

let currentEvalJobId = 0

function startStreamingEval(gameState) {
  // Increment job ID so any in-flight setTimeout depth step immediately stops
  const jobId = ++currentEvalJobId

  if (transpositionTable.size > MAX_TT_SIZE) {
    transpositionTable.clear()
  }

  const state = cloneMutableState(gameState)

  // Immediate return for terminal states (fixes the bug where depth 1 broke before MIN_DISPLAY_DEPTH)
  if (state.gameOver) {
    const terminalScore = evaluatePosition(state, 0)
    self.postMessage({ type: 'EVAL_UPDATE', score: terminalScore, depth: 0 })
    return
  }

  const startTime = performance.now()
  let lastPostTime = 0
  let prevDepthScore = evaluatePosition(state, 0)

  function stepDepth(depth) {
    // Abort if a newer message arrived in the worker
    if (jobId !== currentEvalJobId) return

    const now = performance.now()
    const elapsed = now - startTime
    if (depth > MAX_EVAL_DEPTH || elapsed >= EVAL_TIME_LIMIT_MS) return

    // Give each depth a slice of the remaining budget so a single deep ply never hangs the worker
    searchDeadline = startTime + EVAL_TIME_LIMIT_MS
    searchAborted = false
    nodeCount = 0

    const rawScore = minimax(state, depth, -Infinity, Infinity)
    if (searchAborted || jobId !== currentEvalJobId) return

    const afterTime = performance.now()
    const isTerminal = Math.abs(rawScore) >= 100

    // Dampen odd/even horizon oscillation for non-terminal scores by blending consecutive plies
    const stabilizedScore =
      isTerminal || depth <= 2
        ? rawScore
        : rawScore * 0.7 + prevDepthScore * 0.3
    prevDepthScore = rawScore

    const isLastDepth =
      depth === MAX_EVAL_DEPTH || afterTime - startTime >= EVAL_TIME_LIMIT_MS

    if (
      depth >= MIN_DISPLAY_DEPTH ||
      isTerminal ||
      isLastDepth
    ) {
      if (afterTime - lastPostTime >= 80 || isTerminal || isLastDepth || depth === MIN_DISPLAY_DEPTH) {
        lastPostTime = afterTime
        self.postMessage({
          type: 'EVAL_UPDATE',
          score: stabilizedScore,
          depth,
        })
      }
    }

    if (!isTerminal && depth < MAX_EVAL_DEPTH) {
      // Yield to the worker event loop so new messages (BOT_MOVE / new EVALUATE) can interrupt immediately
      setTimeout(() => stepDepth(depth + 1), 0)
    }
  }

  stepDepth(1)
}

// ─── Worker Message Handler ──────────────────────────────────────────────────
self.onmessage = (e) => {
  const { type, gameState, difficulty, botPlayer } = e.data

  // Cancel any ongoing background evaluation immediately when a new command arrives
  currentEvalJobId++

  if (type === 'HINT') {
    const moves = getBestMoves(gameState, difficulty, botPlayer)
    self.postMessage({ type, moves })
  } else if (type === 'EVALUATE') {
    startStreamingEval(gameState)
  } else {
    const move = getBotMove(gameState, difficulty, botPlayer)
    self.postMessage({ type, move })
  }
}