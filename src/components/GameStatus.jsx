import { formatMoveNotation } from '../utils/notationUtils'
import { IconLast } from './Icons'

function GameStatus({
  gameState,
  myPlayer,
  gameMode,
  playerColor,
  viewingIndex = null,
  moveHistory = [],
  onReturnToLive,
  isBotThinking = false,
}) {
  if (!gameState) {
    return (
      <div className="game-status">
        <div className="status-main">Loading...</div>
      </div>
    )
  }

  const isBrowsingHistory = viewingIndex !== null && viewingIndex < moveHistory.length
  const selectedMove = isBrowsingHistory ? moveHistory[viewingIndex] : null

  const currentPlayer = gameState.currentPlayer || 'X'
  const isGameOver = Boolean(gameState.gameOver)
  const winner = gameState.gameWinner || ''

  const statusTone = isBrowsingHistory
    ? 'is-history'
    : isGameOver
      ? winner === 'tie'
        ? 'is-tie'
        : `is-${winner.toLowerCase()}-win`
      : `is-${currentPlayer.toLowerCase()}`

  const getPrimaryLabel = () => {
    if (isBrowsingHistory) {
      return `Move #${viewingIndex + 1} / ${moveHistory.length}`
    }

    if (isGameOver) {
      if (winner === 'tie') return 'Game Drawn'
      if (gameMode === 'bot') return winner === playerColor ? 'You Win' : 'AI Wins'
      if (gameMode === 'online' && myPlayer && myPlayer !== 'spectator') {
        return winner === myPlayer ? 'You Win' : 'Opponent Wins'
      }
      return `Player ${winner || 'X'} Wins`
    }

    if (isBotThinking) {
      return 'AI Thinking'
    }

    if (gameMode === 'online') {
      if (myPlayer === 'spectator') return `Player ${currentPlayer}'s Turn`
      if (myPlayer) return currentPlayer === myPlayer ? 'Your Turn' : "Opponent's Turn"
      return `Player ${currentPlayer}'s Turn`
    }

    if (gameMode === 'bot') {
      return currentPlayer === playerColor ? 'Your Turn' : "AI's Turn"
    }

    return `Player ${currentPlayer}'s Turn`
  }

  const getInstructionText = () => {
    if (isBrowsingHistory && selectedMove) {
      const notation = formatMoveNotation(selectedMove.boardIndex, selectedMove.cellIndex, 'full')
      return `${selectedMove.player} played ${notation}`
    }

    if (isGameOver) {
      return winner === 'tie'
        ? 'No three-in-a-row claimed'
        : 'Three macro grids aligned'
    }

    return gameState.activeBoard === null
      ? 'Play any open board'
      : `Play in board ${gameState.activeBoard + 1}`
  }

  return (
    <div className={`game-status ${statusTone}`}>
      <span className="status-indicator-bar" aria-hidden="true" />
      <div className="status-text-block">
        <div className="status-top-row">
          <span className="status-main">{getPrimaryLabel()}</span>
          {!isBrowsingHistory && !isGameOver && isBotThinking && (
            <span className="thinking-dots" aria-hidden="true">
              <span /><span /><span />
            </span>
          )}
          {!isBrowsingHistory && !isGameOver && !isBotThinking && (
            <span className={`status-mark-pill is-${currentPlayer.toLowerCase()}`}>
              {currentPlayer}
            </span>
          )}
        </div>
        <div className="game-instruction">{getInstructionText()}</div>
      </div>

      {isBrowsingHistory && onReturnToLive && (
        <button
          type="button"
          className="return-live-btn"
          onClick={onReturnToLive}
          title="Return to live game"
        >
          <span>Live</span>
          <IconLast size={12} />
        </button>
      )}
    </div>
  )
}

export default GameStatus
