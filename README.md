# Ultimate Tic-Tac-Toe React

A modern, high-performance web implementation of **Ultimate Tic-Tac-Toe** built with React, Vite, Web Workers, and Supabase real-time multiplayer.

Features single-player AI powered by Minimax with Alpha-Beta pruning, live positional evaluation streaming, move analysis (blunder detection), interactive time-travel with branching history, and dual-mode online multiplayer (Supabase Realtime + Local BroadcastChannel fallback).

---

## Table of Contents

- [Getting Started](#getting-started)
- [How Game Logic Works](#how-game-logic-works)
  - [Board Architecture](#board-architecture)
  - [Targeting & Constraint Mechanics](#targeting--constraint-mechanics)
  - [Winning Conditions](#winning-conditions)
  - [State Management & Game Hook](#state-management--game-hook)
  - [Timer Control System](#timer-control-system)
  - [Move History & Time Travel](#move-history--time-travel)
- [How AI Works](#how-ai-works)
  - [Minimax Engine & Search Architecture](#minimax-engine--search-architecture)
  - [Zobrist Hashing & Transposition Table](#zobrist-hashing--transposition-table)
  - [Heuristic Move Ordering](#heuristic-move-ordering)
  - [Position Evaluation & Normalization](#position-evaluation--normalization)
  - [Multithreaded Web Worker Execution & Real-Time Evaluation](#multithreaded-web-worker-execution--real-time-evaluation)
  - [Blunder Analysis & Win Probability Loss](#blunder-analysis--win-probability-loss)
- [How Multiplayer Works & System Design](#how-multiplayer-works--system-design)
  - [System Architecture Overview](#system-architecture-overview)
  - [Room Lifecycle & Matchmaking](#room-lifecycle--matchmaking)
  - [Player Identity & Role Assignment](#player-identity--role-assignment)
  - [Dual Synchronization Architecture](#dual-synchronization-architecture)
  - [Turn Validation & State Synchronization](#turn-validation--state-synchronization)

---

## Getting Started

### Prerequisites

- **Node.js**: v16 or higher
- **npm** or **yarn**

### Installation & Run

1. Clone the repository and install dependencies:
   ```bash
   npm install
   ```

2. Start the Vite development server:
   ```bash
   npm run dev
   ```

3. Build for production:
   ```bash
   npm run build
   ```

---

## How Game Logic Works

The core game rules and state transitions are encapsulated in [`useSuperTicTacToe.jsx`](src/hooks/useSuperTicTacToe.jsx) and supported by pure helper utilities in [`gameUtils.js`](src/utils/gameUtils.js).

### Board Architecture

The Ultimate Tic-Tac-Toe grid (or "Super Board") is a 2D hierarchical structure:
- **Macro-board (Super Board)**: A $3 \times 3$ grid containing 9 small boards indexed $0..8$.
- **Micro-boards (Small Boards)**: Each small board is itself a $3 \times 3$ grid containing 9 individual cells indexed $0..8$.
- **Total Cells**: 81 cells, stored as an array of 9 board arrays: `boards[boardIndex][cellIndex]`.

```
Macro Board Indices:            Micro Board Cell Indices:
 [ 0 ] [ 1 ] [ 2 ]               [ 0 ] [ 1 ] [ 2 ]
 [ 3 ] [ 4 ] [ 5 ]               [ 3 ] [ 4 ] [ 5 ]
 [ 6 ] [ 7 ] [ 8 ]               [ 6 ] [ 7 ] [ 8 ]
```

### Targeting & Constraint Mechanics

Ultimate Tic-Tac-Toe enforces strict movement constraints based on the previous player's cell selection:
1. **Target Board Calculation**: If a player plays a piece in cell `c` of small board `b`, the next player is **forced** to play their turn inside small board `c` (`activeBoard = c`).
2. **Wildcard / Free Move**: If the target board `c` is already won (claimed by 'X', 'O', or marked 'tie') or completely filled with moves, the constraint is lifted (`activeBoard = null`). The next player receives a **free move** to play in any non-won, available small board across the entire macro-board.

### Winning Conditions

Game victory proceeds on two distinct levels evaluated after every move (`checkWin`):

1. **Local Board Victory**:
   - Evaluated against standard Tic-Tac-Toe win lines (3 horizontal, 3 vertical, 2 diagonal).
   - If a player gets 3-in-a-row inside board `b`, `wonBoards[b]` is permanently set to `'X'` or `'O'`.
   - If all 9 cells of board `b` fill up without a 3-in-a-row, `wonBoards[b]` is marked as `'tie'`.

2. **Global Game Victory**:
   - Evaluated on the `wonBoards` array ($3 \times 3$ meta-board). Ties in small boards act as neutral blockers.
   - If a player completes a 3-in-a-row line of won boards on the macro-board, that player wins the game (`gameWinner = 'X' | 'O'`).
   - If all 9 small boards are resolved (`wonBoards.every(r => r !== '')`) without a macro-board 3-in-a-row, the overall game ends in a tie (`gameWinner = 'tie'`).

### State Management & Game Hook

The custom React hook [`useSuperTicTacToe`](src/hooks/useSuperTicTacToe.jsx) manages state immutably:
- `boards`: `Array(9).fill(Array(9).fill(''))`
- `currentPlayer`: `'X'` | `'O'`
- `activeBoard`: `number | null`
- `wonBoards`: `Array(9).fill('')`
- `gameWinner`: `'' | 'X' | 'O' | 'tie'`
- `gameOver`: `boolean`

Every move creates a fresh state snapshot, checks for local/global wins, calculates the next active board index, and appends the move to history.

### Timer Control System

Time management is isolated in [`timerStore.js`](src/stores/timerStore.js):
- Uses an external pub/sub store model (`subscribe` / `getSnapshot`) so second-by-second countdown ticks do not trigger full React component tree re-renders.
- Supports selectable presets: **Off ($\infty$)**, **1m**, **3m**, **5m**, **10m**.
- If a player's timer reaches `0`, an automatic timeout loss is declared (`gameWinner = opponent`).

### Move History & Time Travel

The game records every move in an array of history objects containing:
- Move index, player, `boardIndex`, `cellIndex`.
- `prevState` and `stateAfter` (sanitized flat board state snapshots excluding nested move history arrays to optimize memory usage and network serialization).
- Real-time engine move analysis.

Players can use navigation controls to step through past moves or branch off from any prior state into a new move line.

---

## How AI Works

The AI engine is implemented in pure JavaScript ([`botEngine.js`](src/utils/botEngine.js)) and executed off the main thread inside a dedicated Web Worker ([`botWorker.js`](src/utils/botWorker.js)).

### Minimax Engine & Search Architecture

The AI evaluates future moves using **Minimax with Alpha-Beta Pruning** and iterative deepening:
- **Easy**: Search depth 1 (immediate heuristic evaluation of valid moves).
- **Medium**: Search depth 4 (looks 4 ply ahead).
- **Hard**: Search depth 8 (deep search utilizing alpha-beta cutoffs and persistent transposition caching).

Alpha-beta pruning eliminates branches in the search tree that are mathematically proven inferior to previously searched moves.

Key performance optimizations:
1. **Zero-Allocation In-Place State Transitions**:
   - Rather than creating multiple array copies per node via `.map()` and array spread operators, the search initializes a single mutable clone at the search root (`cloneMutableState`).
   - Tree traversal mutates state in place (`makeMove`) and restores it via an undo token (`unmakeMove`), eliminating heap allocations and garbage collection pauses inside recursive search loops.
   - Victory verification (`wouldWinBoard`, `checkWinner`, `checkMacroWinner`) evaluates cells directly without cloning.
2. **Root-Level Alpha-Beta Pruning**:
   - Move selection in `getBestMoves` and `evaluateMoveForAnalysis` passes running alpha and beta bounds across sibling moves at the root level, pruning inferior branches immediately.
3. **Granular Node-Level Timeout Checking**:
   - Rather than checking elapsed time only between full depth iterations, search functions inspect time limits inside the recursive `minimax` loop every 256 nodes (`(++nodeCount & 255) === 0 && performance.now() > searchDeadline`).
   - This prevents main-thread stalls when searching wide branching states where `activeBoard === null`.

### Zobrist Hashing & Transposition Table

To prevent redundant evaluation of identical game states reached through different move orders, [`botEngine.js`](src/utils/botEngine.js) and [`botWorker.js`](src/utils/botWorker.js) maintain an in-memory Transposition Table (TT):
- **Incremental 32-Bit Zobrist Hashing**:
  - Replaces 90+ character string serialization with 32-bit integer bitwise XOR hashing initialized by a deterministic PRNG (`xorshift32`).
  - Bit tables encode cell positions (`zobristCell[9][9][2]`), active board constraints (`zobristActive[10]`), and turn indicator (`zobristTurn`).
  - State keys update in $O(1)$ time upon making and unmaking moves via bitwise XOR operations without string allocations.
- **Persistent Cache Retention**:
  - Transposition table entries persist across turns and iterative deepening passes rather than clearing on every function call.
  - Memory bounds are maintained through size-capped pruning (`pruneTTIfNeeded`), resetting entries only when the table exceeds 200,000 states.
- **Stored Entry Data**: Depth reached, score value, lookup flag (`EXACT`, `LOWERBOUND`, `UPPERBOUND`), and recommended `bestMove`.

### Heuristic Move Ordering

Alpha-beta pruning efficiency depends on evaluating promising moves first. Candidate moves are pre-sorted prior to depth exploration (`scoreMoveHeuristic`):
1. **Transposition Table Best Move**: Highest priority (+10000 score) when matching the cached transposition table recommendation.
2. **Immediate Local Win**: High priority (+500 score) if placing the piece completes a 3-in-a-row on that board.
3. **Block Opponent Win**: Defensive priority (+400 score) if placing the piece blocks an immediate opponent 3-in-a-row on that board.
4. **Free-Move Penalty**: Heavy penalty (-350 score) if a move sends the opponent to an already-resolved board (`wonBoards[ci] !== ''` or full board), preventing the engine from voluntarily conceding a free move across the entire grid.
5. **Positional Weight**: Center cell ($4$) > Corner cells ($0, 2, 6, 8$) > Edge cells ($1, 3, 5, 7$).

### Position Evaluation & Normalization

The position evaluator [`evaluator.js`](src/utils/evaluator.js) scores states from **X's perspective** (range $[-99, +99]$ for ongoing games, $\pm(100 + \text{depth})$ for terminal wins/losses):

$$\text{Total Score} = S_{\text{macro}} + S_{\text{boards}} + S_{\text{active}}$$

1. **Precomputed Local Board Control**:
   - Each small board is scored via `scoreSmallBoard` and normalized into a `localControl` vector (`Float64Array(9)`) in $[-1, 1]$ (+1 = won by X, -1 = won by O, 0 = tied, $[-0.85, 0.85]$ = live advantage).
   - Accounts for internal 2-in-a-row threats and double-threat fork bonuses (+12 / -12).
2. **Non-Blind Macro-Line Synergy ($S_{\text{macro}}$)**:
   - Evaluates win patterns across the macro-board by combining captured board status with uncaptured board potential (`lineStrength = localControl[a] + localControl[b] + localControl[c]`).
   - Differentiates uncaptured boards nearing completion from unthreatened boards, preventing blind evaluations of incomplete lines.
   - Awards macro fork bonuses (+25 / -25) when two or more macro-line threats exist simultaneously.
3. **Active Board & Tempo Control ($S_{\text{active}}$)**:
   - Receiving a free move (`activeBoard === null`) awards a tactical bonus of +22 points.
   - Constrained target boards evaluate destination positional weight scaled by the target board's local control.
4. **Sigmoid Score Normalization**:
   - Replaces linear normalization with a logistic sigmoid mapping for non-terminal states:
     $$P(\text{score}) = \frac{1}{1 + e^{-0.035 \cdot \text{score}}}$$
   - Prevents early evaluation bar saturation in the midgame when multiple small boards are claimed, preserving visual sensitivity while snapping terminal wins/losses to 100% and 0%.

### Multithreaded Web Worker Execution & Real-Time Evaluation

To keep the UI responsive during Minimax calculations and streaming analysis:
- **Dedicated Bot Worker**: [`useBot.js`](src/hooks/useBot.js) communicates with `botWorker.js` for asynchronous search.
- **Zero-Latency Static Baseline**: When `displayedState` changes, [`GameContainer.jsx`](src/components/GameContainer.jsx) synchronously computes a baseline evaluation via `evaluatePosition()`, updating [`EvalBar.jsx`](src/components/EvalBar.jsx) with zero frame lag.
- **Non-Blocking Streaming Search**: `botWorker.js` conducts iterative deepening up to depth 12 with a 2500ms time cap, yielding between plies via `setTimeout(() => stepDepth(depth + 1), 0)` to allow new incoming commands to process immediately.
- **Job Cancellation**: Each evaluation run is tracked via an incrementing job ID (`currentEvalJobId`). Incoming moves or navigation events invalidate earlier jobs without requiring worker termination.
- **Horizon Score Stabilization**: Non-terminal scores across iterative depths are stabilized using exponential smoothing ($0.7 \times \text{raw} + 0.3 \times \text{prev}$) to mitigate odd/even ply evaluation oscillation.
- **Terminal Win Snapping**: Terminal game states post immediate evaluation updates at depth 0 and exit search early.
- **Dynamic Score Placement**: Numerical scores in [`EvalBar.jsx`](src/components/EvalBar.jsx) dynamically anchor to the leading player's indicator (top for $X$, bottom for $O$, center for equal) and snap to "WIN" for forced terminal outcomes.

### Blunder Analysis & Win Probability Loss

When a player makes a move, [`blunderAnalyzer.js`](src/utils/blunderAnalyzer.js) evaluates the decision against engine recommendations:
- **Targeted Root Search**: `evaluateMoveForAnalysis` runs time-bounded iterative deepening (depth up to 4, 35ms budget) with tightened alpha/beta bounds, ensuring the played move is scored without freezing the main thread.
- **Win Probability Conversion**: Player-relative scores are mapped to win probabilities in $[0, 100]\%$ using the sigmoid normalizer.
- **Classification Criteria**:
  - **BEST**: Played move matches the engine top choice or evaluation loss $\Delta \text{Eval} \le 1$.
  - **GOOD**: Minor positional shift without significant win probability loss.
  - **INACCURACY**: $\Delta \text{WinProb} \ge 4\%$ or $\Delta \text{Eval} \ge 5$.
  - **MISTAKE**: $\Delta \text{WinProb} \ge 9\%$ or $\Delta \text{Eval} \ge 12$.
  - **BLUNDER**: Missed forced win, allowed forced loss, $\Delta \text{WinProb} \ge 18\%$, or $\Delta \text{Eval} \ge 26$ from a non-losing position.

---

## How Multiplayer Works & System Design

Multiplayer enables real-time head-to-head competition online or across browser windows using a resilient dual-layer architecture implemented in [`SupabaseContext.jsx`](src/contexts/SupabaseContext.jsx).

### System Architecture Overview

```
                      +-----------------------------+
                      |       Client UI / App       |
                      +--------------+--------------+
                                     |
                                     v
                       +---------------------------+
                       |     SupabaseContext       |
                       +-------------+-------------+
                                     |
           +-------------------------+-------------------------+
           |                                                   |
           v (Primary Cloud Sync)                              v (Zero-Config Local Sync)
+-----------------------------------+               +-----------------------------------+
|         Supabase Database         |               |     BroadcastChannel API          |
|    - Table: `games`               |               |    - `ttt-game-{CODE}`            |
|    - Realtime: `postgres_changes` |               |  + localStorage Mirroring         |
+-----------------------------------+               +-----------------------------------+
           |                                                   |
           +-------------------------+-------------------------+
                                     |
                                     v
                      +-----------------------------+
                      |    Opponent Browser Client  |
                      +-----------------------------+
```

### Room Lifecycle & Matchmaking

1. **Room Creation**:
   - Host clicks "Create Game".
   - Generates a random 6-character alphanumeric room code (e.g., `K9X2M7`).
   - Initializes a game record containing `boards`, `currentPlayer = 'X'`, `wonBoards`, timers, and timestamps.
2. **Room Joining**:
   - Second player enters the 6-character room code on the menu.
   - Client fetches room metadata and subscribes to state change events.

### Player Identity & Role Assignment

- **Client Persistence**: [`getPlayerId()`](src/contexts/SupabaseContext.jsx#L10) generates a UUID stored in `sessionStorage` (`ttt-player-id`).
- **Role Binding**:
  - The creator is assigned as **Player X** (`player_x_id`).
  - The first joiner is assigned as **Player O** (`player_o_id`).
  - Any subsequent connections to the room code are assigned as **Spectators** (read-only state observers).

### Dual Synchronization Architecture

The app uses a hybrid synchronization model:

1. **Cloud Realtime Mode (Supabase)**:
   - When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are provided, game moves update the `games` table in PostgreSQL.
   - Opponents receive instant state updates via Supabase Realtime WebSocket subscriptions (`postgres_changes` listener).

2. **Local Cross-Tab Broadcast Mode (Fallback)**:
   - If Supabase is unconfigured or offline, the app seamlessly switches to browser-native `BroadcastChannel('ttt-game-CODE')`.
   - Allows testing or playing multiplayer locally across two browser windows/tabs without any cloud setup. State is mirrored in `localStorage`.

### Turn Validation & State Synchronization

- **Client Enforcement**: Move execution is strictly validated:
  ```js
  if (gameState.gameOver || myPlayer !== gameState.currentPlayer) return;
  ```
- **State Broadcast Payload**: When a valid move occurs:
  1. The move is applied to local state via `useSuperTicTacToe`.
  2. The updated state payload is sanitized to ensure move history snapshots exclude nested histories, maintaining a lean payload size (under ~50KB for a full match).
  3. The sanitized payload is transmitted to Supabase / BroadcastChannel.
  4. Receiving clients invoke `syncRemoteState(remoteState)` to reconcile state. Incoming remote updates with fewer recorded moves than the current local state are automatically ignored as stale sequence updates, preventing out-of-order state overwrites.

---

## License

MIT License. Built for fun and competitive strategy games!
