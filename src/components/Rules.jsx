import { useState } from 'react'
import { IconChevronDown } from './Icons'

const RULE_ITEMS = [
  { num: '01', text: 'Get 3 in a row to claim a small grid.' },
  { num: '02', text: 'Your cell sends the opponent to that matching board.' },
  { num: '03', text: 'Sent to a claimed or full board? Play anywhere open.' },
  { num: '04', text: 'Claim 3 small grids in a row to win the match.' },
]

function Rules() {
  const [open, setOpen] = useState(true)

  return (
    <section className={`rules ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="rules-toggle"
        onClick={() => setOpen(prev => !prev)}
        aria-expanded={open}
      >
        <span className="rules-title">How to Play</span>
        <IconChevronDown className={`rules-chevron ${open ? 'open' : ''}`} size={14} />
      </button>

      {open && (
        <ol className="rules-grid">
          {RULE_ITEMS.map(({ num, text }) => (
            <li key={num} className="rule-item">
              <span className="rule-num">{num}</span>
              <span className="rule-text">{text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export default Rules
