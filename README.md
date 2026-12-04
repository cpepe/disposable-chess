## About

A lightweight, fully static chess web app built for **two people sitting at the same computer**. Instead of online matchmaking or accounts, it focuses on in-person, pass-and-play games—with no time limits, no backend, and no build step. Just open `index.html` in any browser and play.

Alternatively, install it as a progressive webapp on mobile devices to use in offline mode or for ease. You'll want to add a shortcut to your home screen so you can launch it with a single tap.

### Gameplay
- **Local Two-Player Mode:** Turn-based play on a shared screen with no clocks. Enable **Auto-flip board each turn** for face-to-face play, or flip manually at any time.
- **Optional Bot Mode:** Practice solo against a built-in bot (`100`, `200`, `400`, or `800` ELO) as either White or Black.
- **Controls:** Click a piece to highlight its legal moves and click a destination square, or drag and drop. Keyboard shortcuts: `U` (Undo), `F` (Flip Board), `N` (New Game).
- **Complete Chess Rules:** Enforces legal moves, check, checkmate, castling, en passant, and pawn promotion (via a promotion modal), plus automatic draws for stalemate, insufficient material, the 50-move rule, and threefold repetition.
- **Match Tracking & Audio:** Displays captured pieces, material advantage, a Standard Algebraic Notation (SAN) move history, and toggleable Web Audio sound effects.

### Implementation
The codebase is intentionally minimal and self-contained across four static files with zero external dependencies:
- [`index.html`](index.html) — Page structure, player bars, board container, modals, and side panel controls.
- [`style.css`](style.css) — Layout, board styling, and responsive design.
- [`pieces.js`](pieces.js) — Inline geometric SVG definitions (`PIECE_SVGS`) for all six piece types in White and Black.
- [`chess.js`](chess.js) — Core game logic (`ChessGame`), AI opponent (`ChessBot`), Web Audio synthesizer (`SoundFX`), and DOM/drag-and-drop controller (`ChessUI`).

## Bot Engine
I have been told the bot is anywhere from about right to a little better than its rating. It is also accused of being quite aggressive.

### 1. Triggering the Bot Turn (`ChessUI.scheduleBotMove`)
When a human move finishes in `commitMove` (or when starting a new game as Black), `ChessUI` checks `isBotTurn()`. If it is the bot's turn:
- It sets `this.botThinking = true` to lock board clicks and dragging.
- After a `320` ms `setTimeout` (so the human sees their own move land first), it calls `this.bot.chooseMove(this.game)` and commits the returned move via `commitMove(...)`.

---

### 2. Cloning the Board (`ChessBot.cloneGameForSearch`)
Before searching, `chooseMove(game)` creates an isolated copy of the `ChessGame` state (`board`, `turn`, `castlingRights`, `enPassant`, `halfmoveClock`, `fullmoveNumber`, `status`, `inCheck`, and `positionCounts`). All hypothetical moves during search are played and undone on this clone so the live UI board is never touched.

---

### 3. Scoring a Position (`ChessBot.evaluateBoard`)
When the search reaches a leaf node (`depth === 0`) or a terminal state (`status !== "playing"`), `evaluateBoard(sim, perspective)` returns a score in **centipawns** (1 pawn = `100`):
- **Terminal states**: Checkmate returns `100000` for the winner or `-100000` for the loser; stalemate/draws return `0`.
- **Material (`BOT_MATERIAL`)**: `P: 100`, `N: 320`, `B: 330`, `R: 500`, `Q: 900`, `K: 20000`.
- **Positional bonuses (`PST`)**: Piece-Square Tables add or subtract points based on square placement (e.g., encouraging pawns and knights toward the center, and keeping the king tucked on `g1`/`c1` in the opening/middlegame). For Black pieces, the row index is mirrored (`7 - r`).

---

### 4. Move Ordering (`ChessBot.orderMoves`)
Before recursing, legal moves are sorted so strong candidates are searched first, which makes alpha-beta pruning cut off weak branches much earlier:
- **Captures** are scored with MVV-LVA (Most Valuable Victim – Least Valuable Attacker): `10 * BOT_MATERIAL[victim] - BOT_MATERIAL[attacker]` (so `PxQ` is searched before `QxP`).
- **Promotions** get `+900` and **castling** gets `+50`.

---

### 5. Lookahead Search (`ChessBot.minimax`)
`minimax(sim, depth, alpha, beta, maximizing, perspective)` explores alternating turns:
- On `maximizing` turns (the bot), it tries to maximize the score and raises `alpha`.
- On minimizing turns (the opponent), it tries to minimize the score and lowers `beta`.
- Whenever `beta <= alpha`, it stops searching the remaining siblings (alpha-beta pruning).
- Checkmate scores are adjusted by `depth * 100` so the bot prefers faster checkmates and delays losses.

---

### 6. ELO Difficulty Calibration (`ChessBot.chooseMove`)
The four ELO levels control search depth, evaluation noise, and blunder rate:

| Rating | Search Depth | Random Noise | Random Blunder Chance | Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **100 ELO** | None | — | 75% uniform random (25% random capture) | Plays mostly random legal moves; frequently hangs pieces. |
| **200 ELO** | Depth 1 | `±350` cp | `30%` | Sees immediate captures sometimes, but misses responses and blunders often. |
| **400 ELO** | Depth 2 | `±110` cp | `10%` | Avoids most 1-move blunders and grabs free material, but misses deeper tactics. |
| **800 ELO** | Depth 3 | `±15` cp | `0%` | Plays solid principled chess, finds 2-move tactics/mates, and captures hanging pieces. |