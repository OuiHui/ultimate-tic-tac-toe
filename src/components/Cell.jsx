import React from 'react'
import { XMark, OMark, NoGoIcon } from './Icons'

function Cell({ value, onClick, onContextMenu, disabled, currentPlayer, isHint, isPlayed, isBestMove, markedBy }) {
  const cellClasses = ['cell']
  if (value) cellClasses.push(value.toLowerCase())
  if (currentPlayer) cellClasses.push(`current-${currentPlayer.toLowerCase()}`)
  if (isHint && !value) cellClasses.push('hint')
  if (isPlayed) cellClasses.push('played-cell')
  if (isBestMove && !value) cellClasses.push('best-move-cell')
  if (markedBy && !value) {
    cellClasses.push('marked-no-go')
    cellClasses.push(`marked-${markedBy.toLowerCase()}`)
  }

  return (
    <button
      type="button"
      className={cellClasses.join(' ')}
      onClick={onClick}
      onContextMenu={onContextMenu}
      disabled={disabled}
      aria-label={value ? `${value}` : 'Empty cell'}
    >
      {value === 'X' && <XMark className="cell-mark" strokeWidth={3.3} />}
      {value === 'O' && <OMark className="cell-mark" strokeWidth={3.3} />}
      {isHint && !value && <span className="hint-indicator" aria-hidden="true" />}
      {markedBy && !value && (
        <span className={`no-go-indicator ${markedBy.toLowerCase()}-color`} aria-hidden="true">
          <NoGoIcon className="no-go-svg" size={18} />
        </span>
      )}
    </button>
  )
}

export default React.memo(Cell, (prev, next) => (
  prev.value === next.value &&
  prev.disabled === next.disabled &&
  prev.currentPlayer === next.currentPlayer &&
  prev.onClick === next.onClick &&
  prev.onContextMenu === next.onContextMenu &&
  prev.isHint === next.isHint &&
  prev.isPlayed === next.isPlayed &&
  prev.isBestMove === next.isBestMove &&
  prev.markedBy === next.markedBy
))
