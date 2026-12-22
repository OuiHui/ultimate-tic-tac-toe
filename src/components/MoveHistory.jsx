import React, { useState, useRef, useEffect } from 'react'
import {
  formatMoveNotation,
  formatMoveNotationLong,
  getBoardCellDetails,
  GRID_NAMES_LONG,
  GRID_ALGEBRAIC_BOARD,
  GRID_NAMES_SHORT,
} from '../utils/notationUtils'
import {
  exportHistoryToJSON,
  exportHistoryToText,
  downloadFile,
  copyToClipboard,
} from '../utils/exportUtils'
import {
  IconHistory,
  IconUpload,
  IconChevronLeft,
  IconChevronDown,
  IconGrid,
  IconClose,
  IconCopy,
  IconDownload,
  IconCheck,
  IconFirst,
  IconPrev,
  IconNext,
  IconLast,
  IconLightbulb,
  IconBranch,
} from './Icons'

const NOTATION_OPTIONS = [
  { value: 'full', label: 'Full', desc: 'Top-Left → Center', example: 'Top-Left → Center' },
  { value: 'algebraic', label: 'Algebraic', desc: 'A1 → b2', example: 'A1 → b2' },
  { value: 'numeric', label: 'Numeric', desc: '#1 → #5', example: '#1 → #5' },
  { value: 'short', label: 'Short', desc: 'TL → C', example: 'TL → C' },
]

const BADGE_META = {
  BLUNDER: { label: 'BLDR', cls: 'badge-blunder', title: 'Blunder: Significant eval drop' },
  MISTAKE: { label: 'MIST', cls: 'badge-mistake', title: 'Mistake: Missed a stronger move' },
  INACCURACY: { label: 'INAC', cls: 'badge-inaccuracy', title: 'Inaccuracy' },
  GOOD: { label: 'GOOD', cls: 'badge-good', title: 'Solid move' },
  BEST: { label: 'BEST', cls: 'badge-best', title: 'Best move' },
}

function MoveHistory({
  moveHistory = [],
  viewingIndex = null,
  gameState = {},
  gameMode = 'pvp',
  onStepTo,
  onStepForward,
  onStepBackward,
  onStepToStart,
  onStepToLive,
  onBranchFrom,
}) {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [showLegend, setShowLegend] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const [toastMessage, setToastMessage] = useState(null)
  const [notationStyle, setNotationStyle] = useState(() => {
    return localStorage.getItem('ttt_notation_style') || 'full'
  })
  const moveListContainerRef = useRef(null)
  const dropdownRef = useRef(null)

  const isLive = viewingIndex === null || viewingIndex === moveHistory.length - 1
  const selectedMove = viewingIndex !== null && viewingIndex < moveHistory.length
    ? moveHistory[viewingIndex]
    : null

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleStyleChange = (newStyle) => {
    setNotationStyle(newStyle)
    localStorage.setItem('ttt_notation_style', newStyle)
  }

  const triggerToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => {
      setToastMessage(null)
    }, 2200)
  }

  const handleCopyJSON = async () => {
    const jsonStr = exportHistoryToJSON(moveHistory, gameState, gameMode)
    const success = await copyToClipboard(jsonStr)
    if (success) triggerToast('Copied JSON to clipboard')
  }

  const handleDownloadJSON = () => {
    const jsonStr = exportHistoryToJSON(moveHistory, gameState, gameMode)
    downloadFile(jsonStr, `uttt_game_${Date.now()}.json`, 'application/json')
    triggerToast('Saved JSON file')
  }

  const handleCopyText = async () => {
    const textStr = exportHistoryToText(moveHistory, gameState, notationStyle)
    const success = await copyToClipboard(textStr)
    if (success) triggerToast('Copied text log')
  }

  const handleDownloadText = () => {
    const textStr = exportHistoryToText(moveHistory, gameState, notationStyle)
    downloadFile(textStr, `uttt_game_${Date.now()}.txt`, 'text/plain')
    triggerToast('Saved text file')
  }

  useEffect(() => {
    if (isLive && moveListContainerRef.current) {
      moveListContainerRef.current.scrollTo({
        top: moveListContainerRef.current.scrollHeight,
        behavior: 'smooth',
      })
    }
  }, [moveHistory.length, isLive])

  const renderBadge = (classification) => {
    const meta = BADGE_META[classification]
    if (!meta) return null
    return (
      <span className={`badge ${meta.cls}`} title={meta.title}>
        {meta.label}
      </span>
    )
  }

  const currentOpt = NOTATION_OPTIONS.find(o => o.value === notationStyle)

  return (
    <aside className={`move-history-panel ${isCollapsed ? 'collapsed' : ''}`} aria-label="Move History">
      {/* Header */}
      <div className="move-history-header">
        <div className="move-history-title">
          <span className="history-icon">
            <IconHistory size={15} />
          </span>
          <span className="title-text">Moves</span>
          <span className={`status-pill ${isLive ? 'live' : 'history'}`}>
            {isLive ? 'LIVE' : `#${(viewingIndex ?? 0) + 1}/${moveHistory.length}`}
          </span>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className={`icon-action-btn ${showExportModal ? 'active' : ''}`}
            onClick={() => {
              setShowExportModal(prev => !prev)
              if (showLegend) setShowLegend(false)
            }}
            title="Export game history"
            aria-label="Export game history"
          >
            <IconUpload size={14} />
          </button>
          <button
            type="button"
            className={`icon-action-btn collapse-toggle ${isCollapsed ? 'collapsed' : ''}`}
            onClick={() => setIsCollapsed(prev => !prev)}
            title={isCollapsed ? 'Expand Move History' : 'Collapse Move History'}
            aria-label={isCollapsed ? 'Expand Move History' : 'Collapse Move History'}
          >
            <IconChevronLeft className="collapse-chevron-icon" size={14} />
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <>
          {/* Notation Style Toolbar */}
          <div className="notation-toolbar">
            <div className="custom-dropdown" ref={dropdownRef}>
              <button
                type="button"
                className={`custom-dropdown-trigger ${isDropdownOpen ? 'open' : ''}`}
                onClick={() => setIsDropdownOpen(prev => !prev)}
                title="Select notation format"
              >
                <span className="dropdown-selected-label">{currentOpt?.label}</span>
                <span className="dropdown-selected-desc">{currentOpt?.desc}</span>
                <IconChevronDown className={`dropdown-chevron ${isDropdownOpen ? 'open' : ''}`} size={13} />
              </button>

              {isDropdownOpen && (
                <div className="custom-dropdown-menu">
                  {NOTATION_OPTIONS.map((opt) => {
                    const isSelected = opt.value === notationStyle
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        className={`dropdown-option-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          handleStyleChange(opt.value)
                          setIsDropdownOpen(false)
                        }}
                      >
                        <span className="option-main">
                          <span className="option-title">{opt.label}</span>
                          <span className="option-example">{opt.example}</span>
                        </span>
                        {isSelected && (
                          <span className="option-checkmark">
                            <IconCheck size={13} />
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              className={`legend-toggle-btn ${showLegend ? 'active' : ''}`}
              onClick={() => {
                setShowLegend(prev => !prev)
                if (showExportModal) setShowExportModal(false)
              }}
              title="Grid coordinates guide"
            >
              <IconGrid size={13} />
              <span>Grid</span>
            </button>
          </div>

          {/* Grid Coordinates Legend */}
          {showLegend && (
            <div className="history-drawer-card">
              <div className="drawer-header">
                <span>Grid Coordinates</span>
                <button
                  type="button"
                  className="drawer-close-btn"
                  onClick={() => setShowLegend(false)}
                  aria-label="Close guide"
                >
                  <IconClose size={13} />
                </button>
              </div>
              <p className="legend-desc">
                Sub-board → target cell, both laid out 3×3:
              </p>
              <div className="legend-grid">
                {GRID_NAMES_LONG.map((name, idx) => (
                  <div key={idx} className="legend-grid-item">
                    <span className="legend-name">{name}</span>
                    <div className="legend-codes">
                      <span className="code-badge alg">{GRID_ALGEBRAIC_BOARD[idx]}</span>
                      <span className="code-badge num">#{idx + 1}</span>
                      <span className="code-badge srt">{GRID_NAMES_SHORT[idx]}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Export Drawer */}
          {showExportModal && (
            <div className="history-drawer-card is-mint">
              <div className="drawer-header is-mint">
                <span>Export History</span>
                <button
                  type="button"
                  className="drawer-close-btn"
                  onClick={() => setShowExportModal(false)}
                  aria-label="Close export"
                >
                  <IconClose size={13} />
                </button>
              </div>
              <div className="export-actions-grid">
                <button type="button" className="export-action-btn" onClick={handleCopyJSON}>
                  <IconCopy size={12} />
                  <span>Copy JSON</span>
                </button>
                <button type="button" className="export-action-btn" onClick={handleDownloadJSON}>
                  <IconDownload size={12} />
                  <span>Save JSON</span>
                </button>
                <button type="button" className="export-action-btn" onClick={handleCopyText}>
                  <IconCopy size={12} />
                  <span>Copy Text</span>
                </button>
                <button type="button" className="export-action-btn" onClick={handleDownloadText}>
                  <IconDownload size={12} />
                  <span>Save Text</span>
                </button>
              </div>
              <textarea
                className="export-textarea"
                readOnly
                aria-label="JSON preview"
                value={exportHistoryToJSON(moveHistory, gameState, gameMode)}
              />
            </div>
          )}

          {toastMessage && (
            <div className="history-toast-notification">
              <IconCheck size={12} />
              <span>{toastMessage}</span>
            </div>
          )}

          {/* Step Playback Controls */}
          <div className="history-controls">
            <button
              type="button"
              className="ctrl-btn"
              onClick={onStepToStart}
              disabled={moveHistory.length === 0 || viewingIndex === 0}
              title="First move"
              aria-label="First move"
            >
              <IconFirst size={13} />
            </button>
            <button
              type="button"
              className="ctrl-btn"
              onClick={onStepBackward}
              disabled={moveHistory.length === 0 || viewingIndex === 0}
              title="Previous move"
              aria-label="Previous move"
            >
              <IconPrev size={13} />
            </button>
            <button
              type="button"
              className="ctrl-btn"
              onClick={onStepForward}
              disabled={isLive}
              title="Next move"
              aria-label="Next move"
            >
              <IconNext size={13} />
            </button>
            <button
              type="button"
              className="ctrl-btn"
              onClick={onStepToLive}
              disabled={isLive}
              title="Return to live position"
              aria-label="Return to live position"
            >
              <IconLast size={13} />
            </button>
          </div>

          {/* Move List */}
          <div className="move-list-container" ref={moveListContainerRef}>
            {moveHistory.length === 0 ? (
              <div className="empty-history">
                <span>No moves played yet</span>
              </div>
            ) : (
              <div className="move-list">
                {moveHistory.map((item, idx) => {
                  const isSelected = viewingIndex === idx || (viewingIndex === null && idx === moveHistory.length - 1)
                  const notation = formatMoveNotation(item.boardIndex, item.cellIndex, notationStyle)
                  const fullTooltip = formatMoveNotationLong(item.boardIndex, item.cellIndex)
                  const classification = item.analysis?.classification

                  return (
                    <button
                      type="button"
                      key={idx}
                      className={`move-item ${isSelected ? 'selected' : ''}`}
                      onClick={() => onStepTo(idx)}
                      title={`Move #${item.moveNumber} (${item.player}): ${fullTooltip}`}
                    >
                      <span className="move-num">{String(item.moveNumber).padStart(2, '0')}</span>
                      <span className={`player-icon ${item.player.toLowerCase()}`}>
                        {item.player}
                      </span>
                      <span className="move-notation">{notation}</span>
                      <span className="move-badges">
                        {renderBadge(classification)}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Selected Move Inspection Card */}
          {selectedMove && (() => {
            const details = getBoardCellDetails(selectedMove.boardIndex, selectedMove.cellIndex)
            const hasAlt = (selectedMove.analysis?.isBlunder || selectedMove.analysis?.classification === 'MISTAKE') && selectedMove.analysis?.bestMove
            return (
              <div className="inspection-card">
                <div className="inspection-header">
                  <span className="inspection-title">
                    Move #{selectedMove.moveNumber} · {selectedMove.player}
                  </span>
                  {renderBadge(selectedMove.analysis?.classification)}
                </div>

                <div className="inspection-notation">
                  {formatMoveNotation(selectedMove.boardIndex, selectedMove.cellIndex, notationStyle)}
                </div>

                <div className="inspection-breakdown">
                  <div className="breakdown-item">
                    <span className="bd-label">Board</span>
                    <span className="bd-val">{details.boardLong} ({details.boardAlg})</span>
                  </div>
                  <div className="breakdown-item">
                    <span className="bd-label">Cell</span>
                    <span className="bd-val">{details.cellLong} ({details.cellAlg})</span>
                  </div>
                  {selectedMove.analysis && (
                    <div className="breakdown-item">
                      <span className="bd-label">Eval</span>
                      <span className="bd-val is-eval">
                        {selectedMove.analysis.scoreAfter > 0
                          ? `+${selectedMove.analysis.scoreAfter}`
                          : selectedMove.analysis.scoreAfter}
                      </span>
                    </div>
                  )}
                </div>

                {hasAlt && (
                  <div className="blunder-recommendation">
                    <span className="recommend-title">
                      <IconLightbulb size={12} />
                      <span>Better move</span>
                    </span>
                    <span className="recommend-move">
                      {formatMoveNotation(
                        selectedMove.analysis.bestMove.boardIndex,
                        selectedMove.analysis.bestMove.cellIndex,
                        notationStyle
                      )}
                    </span>
                  </div>
                )}

                <div className="inspection-actions">
                  {gameMode !== 'online' && (
                    <button
                      type="button"
                      className="branch-btn"
                      onClick={() => onBranchFrom(viewingIndex)}
                      title="Resume match from this board state"
                    >
                      <IconBranch size={12} />
                      <span>Branch</span>
                    </button>
                  )}
                  {!isLive && (
                    <button type="button" className="live-btn" onClick={onStepToLive}>
                      <IconLast size={12} />
                      <span>Live</span>
                    </button>
                  )}
                </div>
              </div>
            )
          })()}
        </>
      )}
    </aside>
  )
}

export default React.memo(MoveHistory)
