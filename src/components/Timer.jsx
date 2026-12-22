import { useSyncExternalStore, useMemo } from 'react'
import { subscribe, getSnapshot, formatTime } from '../stores/timerStore'

function Timer({ currentPlayer, gameState }) {
  const { x, o } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  const clsX = useMemo(() => {
    const low = x > 0 && x <= 10 ? ' is-low' : ''
    if (gameState?.gameOver) return `timer player-x${low}`
    return `timer player-x${currentPlayer === 'X' ? ' is-active' : ''}${low}`
  }, [currentPlayer, gameState?.gameOver, x])

  const clsO = useMemo(() => {
    const low = o > 0 && o <= 10 ? ' is-low' : ''
    if (gameState?.gameOver) return `timer player-o${low}`
    return `timer player-o${currentPlayer === 'O' ? ' is-active' : ''}${low}`
  }, [currentPlayer, gameState?.gameOver, o])

  if (x === 0 && o === 0) return null

  return (
    <div className="timers" aria-label="Player clocks">
      <div className={clsX}>
        <span className="timer-label">X</span>
        <span className="timer-value">{x === 0 ? '∞' : formatTime(x)}</span>
      </div>
      <div className={clsO}>
        <span className="timer-label">O</span>
        <span className="timer-value">{o === 0 ? '∞' : formatTime(o)}</span>
      </div>
    </div>
  )
}

export default Timer
