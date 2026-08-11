import { formatMoveNotation } from '../utils/notationUtils'

function GameStatus({ gameState, myPlayer, gameMode, playerColor, viewingIndex = null, moveHistory = [], onReturnToLive }) {
  if (!gameState) {
    return (
      <div className="game-status">
        <div className="current-player">
          <span className="current-player-label">Loading...</span>
        </div>
      </div>
    )
  }

  const isBrowsingHistory = viewingIndex !== null && viewingIndex < moveHistory.length
  const selectedMove = isBrowsingHistory ? moveHistory[viewingIndex] : null

  const currentPlayer = gameState.currentPlayer || 'X'
  const isGameOver = Boolean(gameState.gameOver)
  const winner = gameState.gameWinner || ''

  const getPlayerStatusClass = () => {
    if (isBrowsingHistory) {
      return 'current-player history-mode'
    }
    if (isGameOver) {
      if (winner === 'tie') {
        return 'current-player winner tie-winner'
      }
      return `current-player winner ${(winner || 'X').toLowerCase()}-winner`
    }
    return `current-player ${currentPlayer.toLowerCase()}-player`
  }

  const getPlayerDisplayText = () => {
    if (isBrowsingHistory) {
      return `Viewing Move #${viewingIndex + 1} of ${moveHistory.length}`
    }

    if (isGameOver) {
      if (winner === 'tie') {
        return 'Game Tied!'
      }
      if (gameMode === 'bot') {
        return winner === playerColor ? 'You Win!' : 'AI Wins!'
      }
      if (gameMode === 'online' && myPlayer && myPlayer !== 'spectator') {
        return winner === myPlayer ? 'You Win!' : 'Opponent Wins!'
      }
      return `Player ${winner || 'X'} Wins!`
    }

    if (gameMode === 'online') {
      if (myPlayer === 'spectator') {
        return `Current Turn: Player ${currentPlayer}`
      }
      if (myPlayer) {
        return currentPlayer === myPlayer ? 'Your Turn' : "Opponent's Turn"
      }
      return `Current Turn: Player ${currentPlayer}`
    }

    if (gameMode === 'bot') {
      return currentPlayer === playerColor ? 'Your Turn' : "AI's Turn"
    }

    return `Current Turn: Player ${currentPlayer}`
  }

  const showSymbol = !isBrowsingHistory && !isGameOver && gameMode === 'local'

  const getInstructionText = () => {
    if (isBrowsingHistory && selectedMove) {
      const notation = formatMoveNotation(selectedMove.boardIndex, selectedMove.cellIndex, 'full')
      return `Move #${selectedMove.moveNumber}: Player ${selectedMove.player} played ${notation}`
    }

    if (isGameOver) {
      return winner === 'tie'
        ? 'Neither player could achieve victory!'
        : 'Congratulations! Victory achieved!'
    }

    return gameState.activeBoard === null
      ? 'Play anywhere'
      : `Target grid ${gameState.activeBoard + 1}`
  }

  return (
    <div className="game-status">
      <div className={getPlayerStatusClass()}>
        <div className="status-flex-container">
          <span className="current-player-label">{getPlayerDisplayText()}</span>
          {showSymbol && (
            <span 
              className={`player-symbol ${currentPlayer.toLowerCase()}`}
              style={{ 
                color: currentPlayer === 'X' ? '#ff3250' : '#00c8ff',
                marginLeft: '8px',
                fontWeight: 'bold'
              }}
            >
              {currentPlayer}
            </span>
          )}
          {isBrowsingHistory && onReturnToLive && (
            <button className="return-live-btn" onClick={onReturnToLive} title="Return to live game">
              Return to Live ⏭
            </button>
          )}
        </div>
      </div>
      
      <div className={`game-instruction ${
        isBrowsingHistory
          ? 'history-theme'
          : isGameOver 
            ? winner === 'tie' ? '' : `${(winner || 'X').toLowerCase()}-theme`
            : `${currentPlayer.toLowerCase()}-theme`
      }`}>
        {getInstructionText()}
      </div>
    </div>
  )
}

export default GameStatus
