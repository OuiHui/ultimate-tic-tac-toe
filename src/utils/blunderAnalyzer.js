// src/utils/blunderAnalyzer.js
// Blunder Analyzer for Ultimate Tic Tac Toe
import { evaluatePosition, normalizeScore } from './evaluator.js'
import { evaluateMoveForAnalysis, evaluateAllMoves } from './botEngine.js'

/**
 * Returns evaluation score from the given player's perspective.
 */
function getPlayerScore(gameState, player) {
  const evalX = evaluatePosition(gameState)
  return player === 'X' ? evalX : -evalX
}

/**
 * Converts a player-relative score into Win Probability in [0, 100].
 */
function toWinProbability(playerScore) {
  return normalizeScore(playerScore) * 100
}

/**
 * Fast synchronous analysis of a played move (< 35ms budget).
 * Compares played move against engine recommended move using both raw score
 * and Sigmoid Win-Probability delta (prevents false blunders in already-won states).
 *
 * @param {Object} prevState - Game state before move was made
 * @param {Object} move - { boardIndex, cellIndex } played
 * @param {Object} nextState - Game state after move was made
 * @param {string} difficulty - 'easy' | 'medium' | 'hard'
 * @returns {Object} Analysis result containing classification, evalDelta, and bestMove
 */
export function analyzeMove(prevState, move, nextState, difficulty = 'medium') {
  const player = prevState.currentPlayer

  // Fast targeted analysis using pruned root search (falls back to evaluateAllMoves if needed)
  const fastResult = evaluateMoveForAnalysis
    ? evaluateMoveForAnalysis(prevState, move, difficulty, 35)
    : null

  let bestMove = move
  let bestScore = 0
  let playedScore = 0
  let rawScoreAfter = 0

  if (fastResult) {
    bestMove = fastResult.bestMove
    bestScore = fastResult.bestScore
    playedScore = fastResult.playedScore
    rawScoreAfter = fastResult.playedRawScore
  } else {
    const moveEvals = evaluateAllMoves(prevState, difficulty, player)
    if (!moveEvals || moveEvals.length === 0) {
      const scoreAfter = getPlayerScore(nextState, player)
      const fallbackRaw = evaluatePosition(nextState)
      return {
        classification: 'BEST',
        evalDelta: 0,
        scoreAfter: Math.round(scoreAfter),
        rawScoreAfter: Math.round(fallbackRaw),
        bestMove: move,
        isBlunder: false,
      }
    }

    moveEvals.sort((a, b) => b.score - a.score)
    bestMove = moveEvals[0].move
    bestScore = moveEvals[0].score

    const playedEvalObj = moveEvals.find(
      item =>
        item.move.boardIndex === move.boardIndex &&
        item.move.cellIndex === move.cellIndex
    )
    playedScore = playedEvalObj ? playedEvalObj.score : getPlayerScore(nextState, player)
    rawScoreAfter = playedEvalObj
      ? playedEvalObj.rawScore
      : player === 'X'
        ? playedScore
        : -playedScore
  }

  const isSameMove =
    bestMove.boardIndex === move.boardIndex && bestMove.cellIndex === move.cellIndex

  const evalDelta = Math.max(0, Math.round(bestScore - playedScore))

  // Win probability loss in percentage points (0 to 100%)
  const bestWinProb = toWinProbability(bestScore)
  const playedWinProb = toWinProbability(playedScore)
  const winProbLoss = Math.max(0, bestWinProb - playedWinProb)

  // Detect missed forced win or stepping into a forced loss
  const missedForcedWin = bestScore >= 100 && playedScore < 100
  const allowedForcedLoss = bestScore > -100 && playedScore <= -100

  let classification = 'GOOD'
  let isBlunder = false

  if (isSameMove || (evalDelta <= 1 && !missedForcedWin && !allowedForcedLoss)) {
    classification = 'BEST'
  } else if (
    missedForcedWin ||
    allowedForcedLoss ||
    winProbLoss >= 18 ||
    (evalDelta >= 26 && bestWinProb > 25 && playedWinProb < 80)
  ) {
    classification = 'BLUNDER'
    isBlunder = true
  } else if (winProbLoss >= 9 || evalDelta >= 12) {
    classification = 'MISTAKE'
  } else if (winProbLoss >= 4 || evalDelta >= 5) {
    classification = 'INACCURACY'
  } else {
    classification = 'GOOD'
  }

  return {
    classification,
    evalDelta,
    scoreAfter: Math.round(playedScore),
    rawScoreAfter: Math.round(rawScoreAfter),
    bestMove,
    isBlunder,
  }
}