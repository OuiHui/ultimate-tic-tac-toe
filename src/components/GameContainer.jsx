import { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react'
import SuperBoard from './SuperBoard'
import GameStatus from './GameStatus'
import Timer from './Timer'
import EvalBar from './EvalBar'
import MoveHistory from './MoveHistory'
import {
  BrandMark,
  IconArrowLeft,
  IconCopy,
  IconCheck,
  IconAlert,
  IconLightbulb,
  IconUndo,
  IconReset,
  NoGoIcon,
  XMark,
  OMark,
} from './Icons'
const RulesLazy = lazy(() => import('./Rules'))
import { useSupabase } from '../contexts/SupabaseContext'
import { useSuperTicTacToe } from '../hooks/useSuperTicTacToe'
import { useBot } from '../hooks/useBot'
import { evaluatePosition } from '../utils/evaluator'

function GameContainer({ gameMode, gameCode, onBackToMenu, botDifficulty, playerColor, playerXTime, playerOTime }) {
  // ── 1. Custom Context & Game Hooks ─────────────────────────────────────────
  const {
    supabase,
    joinRoom,
    makeMove: makeMoveSupabase,
    subscribeToGame,
    unsubscribeFromGame,
    notifyPlayerLeft,
    notifyPlayerRejoined,
    getPlayerId,
  } = useSupabase()

  const [opponentDisconnected, setOpponentDisconnected] = useState(false)
  const isGamePaused = gameMode === 'online' && opponentDisconnected

  const {
    gameState,
    displayedState,
    moveHistory,
    viewingIndex,
    makeMove,
    resetGame,
    undoMove,
    canUndo,
    setGameState,
    syncRemoteState,
    stepTo,
    stepForward,
    stepBackward,
    stepToStart,
    stepToLive,
    branchFrom,
  } = useSuperTicTacToe(gameMode !== 'online', playerXTime, playerOTime, playerColor, isGamePaused)

  const botPlayer = playerColor === 'X' ? 'O' : 'X'

  const { isThinking, cancelThink } = useBot(
    gameState,
    gameMode,
    botDifficulty,
    botPlayer,
    makeMove,
  )

  // ── 2. Local State Hooks ───────────────────────────────────────────────────
  const [myPlayer, setMyPlayer] = useState(null)
  const [roomInfo, setRoomInfo] = useState(null)
  const [copied, setCopied] = useState(false)
  const [supabaseChannel, setSupabaseChannel] = useState(null)
  const [hintMode, setHintMode] = useState(() => localStorage.getItem('ttt-hint-mode') === 'true')
  const [hintMoves, setHintMoves] = useState([])
  const [isHinting, setIsHinting] = useState(false)
  const [evalScore, setEvalScore] = useState(0)
  const [markedCells, setMarkedCells] = useState({})
  const [gameOverDismissed, setGameOverDismissed] = useState(false)

  // ── 3. Refs ────────────────────────────────────────────────────────────────
  const evalWorkerRef = useRef(null)

  useEffect(() => {
    if (!gameState.gameOver) {
      setGameOverDismissed(false)
    }
  }, [gameState.gameOver])

  // Copy code handler
  const handleCopyCode = useCallback(() => {
    if (!gameCode) return
    const textToCopy = gameCode
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(textToCopy)
        .then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        })
        .catch(() => fallbackCopy(textToCopy))
    } else {
      fallbackCopy(textToCopy)
    }
  }, [gameCode])

  const fallbackCopy = (text) => {
    const textArea = document.createElement('textarea')
    textArea.value = text
    document.body.appendChild(textArea)
    textArea.select()
    try {
      document.execCommand('copy')
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Fallback copy failed', err)
    }
    document.body.removeChild(textArea)
  }

  // ── 4. Callbacks ───────────────────────────────────────────────────────────
  const handleCellContextMenu = useCallback((boardIndex, cellIndex) => {
    const key = `${boardIndex}-${cellIndex}`
    const activeColor = gameMode === 'online'
      ? (myPlayer === 'O' ? 'O' : 'X')
      : (gameMode === 'bot' ? playerColor : gameState.currentPlayer)

    setMarkedCells(prev => {
      const next = { ...prev }
      if (next[key]) {
        delete next[key]
      } else {
        next[key] = activeColor
      }
      return next
    })
  }, [gameMode, myPlayer, playerColor, gameState.currentPlayer])

  const handleClearMarks = useCallback(() => {
    setMarkedCells({})
  }, [])

  const handleMove = useCallback(async (boardIndex, cellIndex) => {
    if (isGamePaused) return
    if (gameMode === 'online') {
      if (viewingIndex !== null) return
      if (gameState.gameOver || myPlayer !== gameState.currentPlayer) return
      if (gameState.wonBoards[boardIndex] || gameState.boards[boardIndex][cellIndex]) return
      if (gameState.activeBoard !== null && gameState.activeBoard !== boardIndex) return
      const result = makeMove(boardIndex, cellIndex)
      if (result && result.newState) {
        try {
          await makeMoveSupabase(supabase, gameCode, result.newState, myPlayer, result.moveHistory)
        } catch (err) {
          console.error('Error syncing move:', err)
        }
      }
    } else {
      makeMove(boardIndex, cellIndex)
    }
    setHintMoves([])
  }, [gameMode, gameState, myPlayer, makeMove, supabase, gameCode, makeMoveSupabase, viewingIndex, isGamePaused])

  const handleReset = useCallback(async () => {
    cancelThink()
    setHintMoves([])
    setMarkedCells({})
    setGameOverDismissed(false)
    const newState = resetGame()
    if (gameMode === 'online') {
      try {
        await makeMoveSupabase(supabase, gameCode, { ...newState, moveHistory: [] }, myPlayer, [])
      } catch (err) {
        console.error('Error resetting game:', err)
      }
    }
  }, [cancelThink, gameMode, supabase, gameCode, resetGame, makeMoveSupabase, myPlayer])

  const handleBackToMenu = useCallback(() => {
    cancelThink()
    if (gameMode === 'online' && gameCode && myPlayer) {
      notifyPlayerLeft(supabase, gameCode, myPlayer)
    }
    if (supabaseChannel) unsubscribeFromGame(supabaseChannel)
    onBackToMenu()
  }, [cancelThink, gameMode, gameCode, myPlayer, supabase, supabaseChannel, unsubscribeFromGame, onBackToMenu])

  const handleUndo = useCallback(() => {
    cancelThink()
    setHintMoves([])
    undoMove(2)
  }, [cancelThink, undoMove])

  // ── 5. Effects ─────────────────────────────────────────────────────────────
  useEffect(() => {
    localStorage.setItem('ttt-hint-mode', hintMode)
  }, [hintMode])

  useEffect(() => {
    if (gameMode !== 'online' || !gameCode || !myPlayer) return
    const handleBeforeUnload = () => {
      notifyPlayerLeft(supabase, gameCode, myPlayer)
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [gameMode, gameCode, myPlayer, supabase])

  const getInitialEvalScore = useCallback((state, vIndex, history) => {
    if (!state) return 0
    if (state.gameOver) {
      if (state.gameWinner === 'X') return 100
      if (state.gameWinner === 'O') return -100
      return 0
    }
    const idx = (vIndex !== null && vIndex < history.length)
      ? vIndex
      : (history.length > 0 ? history.length - 1 : null)

    if (idx !== null && history[idx] && history[idx].analysis) {
      const { analysis, player } = history[idx]
      if (typeof analysis.rawScoreAfter === 'number') {
        return analysis.rawScoreAfter
      }
      if (typeof analysis.scoreAfter === 'number') {
        return player === 'O' ? -analysis.scoreAfter : analysis.scoreAfter
      }
    }
    return evaluatePosition(state)
  }, [])

  useEffect(() => {
    const initialScore = getInitialEvalScore(displayedState, viewingIndex, moveHistory)
    setEvalScore(initialScore)

    if (displayedState.gameOver) return

    const snapshot = { ...displayedState }
    let active = true
    let worker = null

    try {
      worker = new Worker(
        new URL('../utils/botWorker.js', import.meta.url),
        { type: 'module' }
      )
      const handler = (e) => {
        if (e.data.type === 'EVAL_UPDATE' && active) {
          const newScore = e.data.score ?? 0
          setEvalScore(prev => (prev !== newScore ? newScore : prev))
        }
      }
      worker.addEventListener('message', handler)
      worker.postMessage({ type: 'EVALUATE', gameState: snapshot })
    } catch (_) {
      import('../utils/botEngine.js').then(({ getBestMoveScore }) => {
        if (active) {
          const score = getBestMoveScore(snapshot)
          setEvalScore(prev => (prev !== score ? score : prev))
        }
      })
    }

    return () => {
      active = false
      if (worker) {
        worker.terminate()
      }
    }
  }, [displayedState, viewingIndex, moveHistory, getInitialEvalScore])

  useEffect(() => {
    if (gameMode === 'online' && gameCode) {
      setupMultiplayer()
    }
    return () => {
      if (supabaseChannel) unsubscribeFromGame(supabaseChannel)
    }
  }, [gameMode, supabase, gameCode])

  const setupMultiplayer = async () => {
    const rawStoredName = (localStorage.getItem('displayName') || '').trim()
    const myId = getPlayerId()

    try {
      const room = await joinRoom(supabase, gameCode)
      setRoomInfo(room)
      const storedRole = sessionStorage.getItem('super-ttt-player-' + gameCode)
      let assignedPlayer = storedRole
      let updateData = {}

      if (!assignedPlayer) {
        if (room.player_x_id === myId) {
          assignedPlayer = 'X'
        } else if (room.player_o_id === myId) {
          assignedPlayer = 'O'
        } else if (!room.player_x && !room.player_x_id) {
          assignedPlayer = 'X'
          const nameToSet = rawStoredName || 'Player X'
          updateData = { player_x: nameToSet, player_x_id: myId }
        } else if (!room.player_o && !room.player_o_id) {
          assignedPlayer = 'O'
          const nameToSet = rawStoredName || 'Player O'
          updateData = { player_o: nameToSet, player_o_id: myId }
        } else {
          assignedPlayer = 'spectator'
        }
      }

      setMyPlayer(assignedPlayer)
      sessionStorage.setItem('super-ttt-player-' + gameCode, assignedPlayer)

      if (assignedPlayer === 'X' || assignedPlayer === 'O') {
        notifyPlayerRejoined(supabase, gameCode, assignedPlayer)
      }

      if (Object.keys(updateData).length > 0) {
        const updatedRoom = { ...room, ...updateData }
        setRoomInfo(updatedRoom)
        try {
          localStorage.setItem(`ttt-room-${gameCode}`, JSON.stringify(updatedRoom))
          const bc = new BroadcastChannel(`ttt-game-${gameCode}`)
          bc.postMessage({ type: 'ROOM_UPDATE', room: updatedRoom })
          bc.close()
        } catch (_) {}

        if (supabase) {
          try {
            await supabase.from('games').update(updateData).eq('code', gameCode)
          } catch (_) {}
        }
      }

      if (room.state) {
        syncRemoteState(room.state, room.state.moveHistory)
      }

      const subscription = subscribeToGame(supabase, gameCode, (updated) => {
        if (updated) {
          if (updated.type === 'PLAYER_LEFT') {
            if (updated.player && updated.player !== assignedPlayer && updated.player !== 'spectator') {
              setOpponentDisconnected(true)
            }
            return
          }
          if (updated.type === 'PLAYER_REJOINED') {
            if (updated.player && updated.player !== assignedPlayer && updated.player !== 'spectator') {
              setOpponentDisconnected(false)
            }
            return
          }
          if (updated.state) {
            syncRemoteState(updated.state, updated.state.moveHistory)
          }
          if (updated.room) {
            setRoomInfo(prev => ({ ...prev, ...updated.room }))
          } else if (updated.code) {
            setRoomInfo(prev => ({ ...prev, ...updated }))
          }
        }
      })
      setSupabaseChannel(subscription)
    } catch (err) {
      console.error('Error setting up multiplayer:', err)
    }
  }

  useEffect(() => {
    if (!hintMode) {
      setHintMoves([])
      return
    }
    if (gameMode !== 'bot') return
    if (displayedState.gameOver) {
      setHintMoves([])
      return
    }
    if (displayedState.currentPlayer !== playerColor) {
      setHintMoves([])
      return
    }
    if (isThinking) return

    setIsHinting(true)
    const snapshot = { ...displayedState }

    let worker = null
    try {
      worker = new Worker(new URL('../utils/botWorker.js', import.meta.url), { type: 'module' })
      worker.onmessage = (e) => {
        if (e.data.type === 'HINT') {
          setHintMoves(e.data.moves ?? [])
          setIsHinting(false)
          worker.terminate()
        }
      }
      worker.postMessage({
        type: 'HINT',
        gameState: snapshot,
        difficulty: 'hard',
        botPlayer: playerColor,
      })
    } catch (_) {
      import('../utils/botEngine.js').then(({ getBestMoves }) => {
        const moves = getBestMoves(snapshot, 'hard', playerColor)
        setHintMoves(moves ?? [])
        setIsHinting(false)
      })
    }

    return () => {
      if (worker) worker.terminate()
    }
  }, [hintMode, gameMode, displayedState, playerColor, isThinking])

  // ── Highlights for selected historical move ──────────────────────────────
  const selectedHistoryEntry = viewingIndex !== null && viewingIndex < moveHistory.length
    ? moveHistory[viewingIndex]
    : null

  const playedMove = selectedHistoryEntry
    ? { boardIndex: selectedHistoryEntry.boardIndex, cellIndex: selectedHistoryEntry.cellIndex }
    : null

  const recommendedMove = selectedHistoryEntry?.analysis?.isBlunder || selectedHistoryEntry?.analysis?.classification === 'MISTAKE'
    ? selectedHistoryEntry.analysis.bestMove
    : null

  // ── Derived display values ────────────────────────────────────────────────
  const winnerClass =
    displayedState.gameOver && displayedState.gameWinner !== 'tie'
      ? `${displayedState.gameWinner.toLowerCase()}-winner`
      : displayedState.gameOver && displayedState.gameWinner === 'tie'
        ? 'tie-winner'
        : `${displayedState.currentPlayer.toLowerCase()}-turn`

  const titleGlowClass =
    displayedState.gameOver && displayedState.gameWinner !== 'tie'
      ? `${displayedState.gameWinner.toLowerCase()}-glow`
      : displayedState.gameOver && displayedState.gameWinner === 'tie'
        ? ''
        : `${displayedState.currentPlayer.toLowerCase()}-glow`

  const isMyTurn =
    gameMode === 'local' ||
    (gameMode === 'bot' && !isThinking && gameState.currentPlayer === playerColor) ||
    (gameMode === 'online' && myPlayer === gameState.currentPlayer)

  const isOpponentConnected = roomInfo && (
    myPlayer === 'X'
      ? Boolean(roomInfo.player_o || roomInfo.player_o_id)
      : Boolean(roomInfo.player_x || roomInfo.player_x_id)
  )

  const modeBadgeLabel =
    gameMode === 'bot'
      ? `AI · ${botDifficulty}`
      : gameMode === 'online'
        ? 'Online'
        : 'Local'

  const showUndo = gameMode === 'bot' && canUndo() && !isThinking
  const markCount = Object.keys(markedCells).length

  const winnerHeading = displayedState.gameWinner === 'tie'
    ? 'Draw'
    : gameMode === 'bot'
      ? displayedState.gameWinner === playerColor
        ? 'You Win'
        : 'AI Wins'
      : gameMode === 'online' && myPlayer && myPlayer !== 'spectator'
        ? displayedState.gameWinner === myPlayer
          ? 'You Win'
          : 'Opponent Wins'
        : `Player ${displayedState.gameWinner} Wins`

  return (
    <div className={`game-screen-wrapper ${winnerClass}`}>
      <div className="game-stage">
        {/* Top Utility Header */}
        <header className={`game-topbar ${titleGlowClass}`}>
          <button
            type="button"
            className="topbar-nav-btn"
            onClick={handleBackToMenu}
            title="Back to Menu"
          >
            <IconArrowLeft size={15} />
            <span>Menu</span>
          </button>

          <div className="topbar-brand">
            <BrandMark className="topbar-mark" />
            <div className="topbar-title-group">
              <h1 className="game-title">Ultimate Tic Tac Toe</h1>
              <span className="topbar-mode-tag">{modeBadgeLabel}</span>
            </div>
          </div>

          <button
            type="button"
            className="topbar-nav-btn topbar-reset-btn"
            onClick={handleReset}
            title="Start New Game"
          >
            <IconReset size={14} />
            <span>New</span>
          </button>
        </header>

        {/* Online Room Telemetry Strip */}
        {gameMode === 'online' && gameCode && (
          <div className="online-room-banner">
            <div className="room-code-section">
              <span className="room-code-label">Room</span>
              <span className="room-code-value">{gameCode}</span>
              <button
                type="button"
                className={`copy-code-btn ${copied ? 'copied' : ''}`}
                onClick={handleCopyCode}
                title="Copy room code to clipboard"
              >
                {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="room-status-section">
              <span className={`status-dot ${opponentDisconnected ? 'left' : (isOpponentConnected ? 'connected' : 'waiting')}`} />
              <span className="status-text">
                {opponentDisconnected
                  ? `Opponent (${myPlayer === 'X' ? 'O' : 'X'}) disconnected`
                  : isOpponentConnected
                    ? `${roomInfo?.player_x || 'Player X'} (X) vs ${roomInfo?.player_o || 'Player O'} (O)`
                    : `Waiting for opponent`
                }
              </span>
            </div>
          </div>
        )}

        {gameMode === 'online' && opponentDisconnected && !displayedState.gameOver && (
          <div className="opponent-left-banner">
            <IconAlert size={15} />
            <span>Opponent disconnected midgame — paused until they rejoin.</span>
          </div>
        )}

        {/* Unified HUD Row: Status + Optional Timers */}
        <div className="game-hud">
          <GameStatus
            gameState={displayedState}
            myPlayer={gameMode === 'online' ? myPlayer : null}
            gameMode={gameMode}
            playerColor={playerColor}
            viewingIndex={viewingIndex}
            moveHistory={moveHistory}
            onReturnToLive={stepToLive}
            isBotThinking={gameMode === 'bot' && isThinking}
          />
          <Timer
            playerXTime={displayedState.playerXTime}
            playerOTime={displayedState.playerOTime}
            currentPlayer={displayedState.currentPlayer}
            gameState={displayedState}
          />
        </div>

        {/* Playfield: Eval Gauge + 9-Board Grid */}
        <div className="board-area">
          <EvalBar
            score={evalScore}
            playerColor={gameMode === 'online' ? (myPlayer === 'O' ? 'O' : 'X') : (gameMode === 'bot' ? playerColor : 'X')}
          />
          <SuperBoard
            boards={displayedState.boards}
            wonBoards={displayedState.wonBoards}
            activeBoard={displayedState.activeBoard}
            gameOver={displayedState.gameOver}
            gameWinner={displayedState.gameWinner}
            currentPlayer={displayedState.currentPlayer}
            onCellClick={handleMove}
            onCellContextMenu={handleCellContextMenu}
            isMyTurn={isMyTurn}
            hintMoves={hintMoves}
            playedMove={playedMove}
            recommendedMove={recommendedMove}
            markedCells={markedCells}
          />
        </div>

        {/* Compact Action Toolbar */}
        <div className="action-buttons">
          {gameMode === 'bot' && !gameState.gameOver && (
            <label className={`hint-mode-container ${hintMode ? 'is-active' : ''}`}>
              <input
                type="checkbox"
                className="sr-only-input"
                checked={hintMode}
                onChange={(e) => setHintMode(e.target.checked)}
              />
              <IconLightbulb size={14} />
              <span className="hint-mode-label">Hints</span>
              <span className="switch-track" aria-hidden="true">
                <span className="switch-thumb" />
              </span>
            </label>
          )}

          {markCount > 0 && (
            <button
              type="button"
              className="button button-subtle"
              onClick={handleClearMarks}
              title="Clear all right-click marked squares"
            >
              <NoGoIcon size={14} />
              <span>Clear Marks ({markCount})</span>
            </button>
          )}

          {showUndo && (
            <button
              type="button"
              className="button button-undo"
              onClick={handleUndo}
              title="Undo last turn"
            >
              <IconUndo size={14} />
              <span>Undo</span>
            </button>
          )}

          <button type="button" className="button" onClick={handleReset}>
            <IconReset size={14} />
            <span>New Game</span>
          </button>

          {displayedState.gameOver && gameOverDismissed && (
            <button
              type="button"
              className="button button-result-reopen"
              onClick={() => setGameOverDismissed(false)}
            >
              <span>Result</span>
            </button>
          )}
        </div>

        <Suspense fallback={null}>
          <RulesLazy gameState={displayedState} />
        </Suspense>
      </div>

      {/* Move History Companion Rail */}
      <MoveHistory
        moveHistory={moveHistory}
        viewingIndex={viewingIndex}
        gameState={displayedState}
        gameMode={gameMode}
        onStepTo={stepTo}
        onStepForward={stepForward}
        onStepBackward={stepBackward}
        onStepToStart={stepToStart}
        onStepToLive={stepToLive}
        onBranchFrom={branchFrom}
      />

      {/* Dismissible Game Over Overlay */}
      {displayedState.gameOver && !gameOverDismissed && (
        <div
          className="game-over-backdrop"
          onClick={() => setGameOverDismissed(true)}
          role="dialog"
          aria-modal="true"
          aria-label={winnerHeading}
        >
          <div
            className={`game-over-card ${displayedState.gameWinner.toLowerCase()}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="game-over-emblem">
              {displayedState.gameWinner === 'X' && <XMark strokeWidth={3.4} />}
              {displayedState.gameWinner === 'O' && <OMark strokeWidth={3.4} />}
              {displayedState.gameWinner === 'tie' && <span className="tie-glyph">=</span>}
            </div>
            <div className="game-over-kicker">Match Complete</div>
            <h2 className="game-over-heading">{winnerHeading}</h2>
            <div className="game-over-actions">
              <button type="button" className="go-btn go-btn-primary" onClick={handleReset}>
                Play Again
              </button>
              <button
                type="button"
                className="go-btn go-btn-secondary"
                onClick={() => setGameOverDismissed(true)}
              >
                Inspect Board
              </button>
              <button type="button" className="go-btn go-btn-ghost" onClick={handleBackToMenu}>
                Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default GameContainer
