import { useState } from 'react'
import { useSupabase } from '../contexts/SupabaseContext'
import {
  BrandMark,
  IconUsers,
  IconCpu,
  IconGlobe,
  IconZap,
  IconArrowLeft,
  IconChevronRight,
} from './Icons'

// Timer presets: label → seconds (0 = disabled)
const TIMER_PRESETS = [
  { label: 'Off', value: 0 },
  { label: '1m', value: 60 },
  { label: '3m', value: 180 },
  { label: '5m', value: 300 },
  { label: '10m', value: 600 },
]
const DEFAULT_TIMER = 0

function TimerPresets({ selected, onChange }) {
  return (
    <div className="option-group">
      <div className="option-label">Clock per player</div>
      <div className="segmented-control timer-presets">
        {TIMER_PRESETS.map(({ label, value }) => (
          <button
            key={label}
            type="button"
            className={`seg-btn${selected === value ? ' is-selected' : ''}`}
            onClick={() => onChange(value)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

function StartMenu({ onGameModeSelect, onGameCodeSet, onStartBotGame, onStartLocalGame }) {
  // ── Online options ────────────────────────────────────────────
  const [showOnlineOptions, setShowOnlineOptions] = useState(false)
  const [displayName, setDisplayName] = useState(() => localStorage.getItem('displayName') || '')
  const [joinCode, setJoinCode] = useState('')
  const [joinError, setJoinError] = useState('')
  const [createdGameCode, setCreatedGameCode] = useState('')
  const [onlineTimer, setOnlineTimer] = useState(DEFAULT_TIMER)
  const [onlineColor, setOnlineColor] = useState('X')

  // ── AI options ────────────────────────────────────────────────
  const [showAIOptions, setShowAIOptions] = useState(false)
  const [aiDifficulty, setAIDifficulty] = useState('medium')
  const [aiColor, setAIColor] = useState('X')
  const [aiTimer, setAITimer] = useState(DEFAULT_TIMER)

  // ── Local options ─────────────────────────────────────────────
  const [showLocalOptions, setShowLocalOptions] = useState(false)
  const [localTimer, setLocalTimer] = useState(DEFAULT_TIMER)
  const [localFirstPlayer, setLocalFirstPlayer] = useState('X')

  const { supabase, createRoom, joinRoom, getPlayerId } = useSupabase()

  // ── Local ─────────────────────────────────────────────────────
  const handleLocalGame = () => {
    if (onStartLocalGame) {
      onStartLocalGame(localTimer, localTimer, localFirstPlayer)
    } else {
      onGameModeSelect('local')
    }
  }

  // ── Bot ───────────────────────────────────────────────────────
  const handleStartAI = () => {
    onStartBotGame(aiDifficulty, aiColor, aiTimer, aiTimer)
  }

  // ── Online ────────────────────────────────────────────────────
  const handleOnlineMultiplayer = () => setShowOnlineOptions(true)

  const handleCreateGame = async () => {
    const trimmedName = displayName.trim()
    if (trimmedName) {
      localStorage.setItem('displayName', trimmedName)
    } else {
      localStorage.removeItem('displayName')
    }
    const defaultName = onlineColor === 'X' ? 'Player X' : 'Player O'
    const name = trimmedName || defaultName
    try {
      const myId = getPlayerId()
      const code = await createRoom(supabase, name, myId, onlineTimer, onlineColor)
      setCreatedGameCode(code)
      onGameCodeSet(code)
      onGameModeSelect('online')
    } catch (err) {
      console.error('Error creating game:', err)
      setJoinError('Error creating room. Please try again.')
    }
  }

  const handleJoinGame = async () => {
    if (!joinCode.trim()) return
    const trimmedName = displayName.trim()
    if (trimmedName) {
      localStorage.setItem('displayName', trimmedName)
    } else {
      localStorage.removeItem('displayName')
    }
    const code = joinCode.trim().toUpperCase()
    try {
      await joinRoom(supabase, code)
      onGameCodeSet(code)
      onGameModeSelect('online')
    } catch (err) {
      console.error('Error joining game:', err)
      if (!supabase) {
        setJoinError(`Room "${code}" not found. In local mode, open a second tab in the same browser window.`)
      } else {
        setJoinError(`Room "${code}" not found. Check the code and try again.`)
      }
    }
  }

  const isInSubPanel = showAIOptions || showOnlineOptions || showLocalOptions

  return (
    <div className="start-menu-shell">
      <div className="start-menu">
        <span className="corner-tick tl" aria-hidden="true" />
        <span className="corner-tick tr" aria-hidden="true" />
        <span className="corner-tick bl" aria-hidden="true" />
        <span className="corner-tick br" aria-hidden="true" />

        <header className="menu-header">
          <div className="menu-brand-row">
            <BrandMark className="menu-brand-mark" />
            <span className="menu-kicker">9-Board Strategy</span>
          </div>
          <h1 className="menu-title">
            <span className="menu-title-super">Ultimate</span>
            <span className="menu-title-ttt">Tic Tac Toe</span>
          </h1>
          <div className="menu-divider" aria-hidden="true" />
        </header>

        {/* ── Main Mode Selection ── */}
        {!isInSubPanel && (
          <div className="mode-list">
            <button
              type="button"
              className="mode-card mode-local"
              onClick={() => setShowLocalOptions(true)}
            >
              <span className="mode-icon">
                <IconUsers size={18} />
              </span>
              <span className="mode-copy">
                <span className="mode-title">Local Play</span>
                <span className="mode-desc">Pass and play on one screen</span>
              </span>
              <span className="mode-arrow">
                <IconChevronRight size={16} />
              </span>
            </button>

            <button
              type="button"
              className="mode-card mode-ai"
              onClick={() => setShowAIOptions(true)}
            >
              <span className="mode-icon">
                <IconCpu size={18} />
              </span>
              <span className="mode-copy">
                <span className="mode-title">Play AI</span>
                <span className="mode-desc">Challenge the tactical bot</span>
              </span>
              <span className="mode-arrow">
                <IconChevronRight size={16} />
              </span>
            </button>

            <button
              type="button"
              className="mode-card mode-online"
              onClick={handleOnlineMultiplayer}
            >
              <span className="mode-icon">
                <IconGlobe size={18} />
              </span>
              <span className="mode-copy">
                <span className="mode-title">Online Multiplayer</span>
                <span className="mode-desc">Create or join a live room</span>
              </span>
              <span className="mode-arrow">
                <IconChevronRight size={16} />
              </span>
            </button>
          </div>
        )}

        {/* ── Local Settings Panel ── */}
        {showLocalOptions && (
          <div className="settings-panel">
            <div className="settings-header">
              <button
                type="button"
                className="panel-back-btn"
                onClick={() => setShowLocalOptions(false)}
                aria-label="Back to modes"
              >
                <IconArrowLeft size={15} />
              </button>
              <span className="settings-title">Local Match</span>
            </div>

            <div className="option-group">
              <div className="option-label">First move</div>
              <div className="segmented-control">
                <button
                  type="button"
                  className={`seg-btn${localFirstPlayer === 'X' ? ' is-selected-x' : ''}`}
                  onClick={() => setLocalFirstPlayer('X')}
                >
                  X <span className="seg-meta">1st</span>
                </button>
                <button
                  type="button"
                  className={`seg-btn${localFirstPlayer === 'O' ? ' is-selected-o' : ''}`}
                  onClick={() => setLocalFirstPlayer('O')}
                >
                  O <span className="seg-meta">1st</span>
                </button>
              </div>
            </div>

            <TimerPresets selected={localTimer} onChange={setLocalTimer} />

            <div className="settings-actions">
              <button type="button" className="btn-primary-launch" onClick={handleLocalGame}>
                Start Match
              </button>
            </div>
          </div>
        )}

        {/* ── AI Settings Panel ── */}
        {showAIOptions && (
          <div className="settings-panel">
            <div className="settings-header">
              <button
                type="button"
                className="panel-back-btn"
                onClick={() => setShowAIOptions(false)}
                aria-label="Back to modes"
              >
                <IconArrowLeft size={15} />
              </button>
              <span className="settings-title">vs AI Setup</span>
            </div>

            <div className="option-group">
              <div className="option-label">Difficulty</div>
              <div className="segmented-control">
                {['easy', 'medium', 'hard'].map(d => (
                  <button
                    key={d}
                    type="button"
                    className={`seg-btn${aiDifficulty === d ? ' is-selected' : ''}`}
                    onClick={() => setAIDifficulty(d)}
                  >
                    {d.charAt(0).toUpperCase() + d.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div className="option-group">
              <div className="option-label">Play as</div>
              <div className="segmented-control">
                <button
                  type="button"
                  className={`seg-btn${aiColor === 'X' ? ' is-selected-x' : ''}`}
                  onClick={() => setAIColor('X')}
                >
                  X <span className="seg-meta">1st</span>
                </button>
                <button
                  type="button"
                  className={`seg-btn${aiColor === 'O' ? ' is-selected-o' : ''}`}
                  onClick={() => setAIColor('O')}
                >
                  O <span className="seg-meta">2nd</span>
                </button>
              </div>
            </div>

            <TimerPresets selected={aiTimer} onChange={setAITimer} />

            <div className="settings-actions">
              <button type="button" className="btn-primary-launch" onClick={handleStartAI}>
                Start Match
              </button>
            </div>
          </div>
        )}

        {/* ── Online Options Panel ── */}
        {showOnlineOptions && (
          <div className="settings-panel">
            <div className="settings-header">
              <button
                type="button"
                className="panel-back-btn"
                onClick={() => setShowOnlineOptions(false)}
                aria-label="Back to modes"
              >
                <IconArrowLeft size={15} />
              </button>
              <span className="settings-title">Online Room</span>
              <span className={`net-mode-badge ${supabase ? 'is-cloud' : 'is-local'}`}>
                {supabase ? <IconGlobe size={12} /> : <IconZap size={12} />}
                {supabase ? 'Cloud' : 'Local Tab'}
              </span>
            </div>

            <div className="option-group">
              <label className="option-label" htmlFor="player-name-input">
                Display name
              </label>
              <input
                id="player-name-input"
                type="text"
                className="field-input"
                placeholder="Optional handle"
                maxLength="20"
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
              />
            </div>

            <div className="option-group">
              <div className="option-label">Host as</div>
              <div className="segmented-control">
                <button
                  type="button"
                  className={`seg-btn${onlineColor === 'X' ? ' is-selected-x' : ''}`}
                  onClick={() => setOnlineColor('X')}
                >
                  X <span className="seg-meta">1st</span>
                </button>
                <button
                  type="button"
                  className={`seg-btn${onlineColor === 'O' ? ' is-selected-o' : ''}`}
                  onClick={() => setOnlineColor('O')}
                >
                  O <span className="seg-meta">2nd</span>
                </button>
              </div>
            </div>

            <TimerPresets selected={onlineTimer} onChange={setOnlineTimer} />

            <button type="button" className="btn-primary-launch" onClick={handleCreateGame}>
              Create Room
            </button>

            <div className="inline-divider">
              <span>or join with code</span>
            </div>

            <div className="join-row">
              <input
                type="text"
                className="field-input field-code"
                placeholder="ROOM CODE"
                maxLength="8"
                value={joinCode}
                onChange={e => {
                  setJoinCode(e.target.value)
                  setJoinError('')
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleJoinGame()
                }}
              />
              <button
                type="button"
                className="btn-secondary-join"
                onClick={handleJoinGame}
                disabled={!joinCode.trim()}
              >
                Join
              </button>
            </div>

            {joinError && <div className="join-error">{joinError}</div>}

            {createdGameCode && (
              <div className="game-code-box">
                <span className="code-caption">Room Code</span>
                <span className="code-highlight">{createdGameCode}</span>
                <span className="code-instruction">Share this code to invite an opponent</span>
              </div>
            )}
          </div>
        )}

        <footer className="menu-footer">
          <span>Built by Huy Nguyen</span>
        </footer>
      </div>
    </div>
  )
}

export default StartMenu
