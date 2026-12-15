// ============================================================================
// Chess Engine & Local Two-Player UI
// ============================================================================

const PIECE_VALUES = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const PIECE_NAMES = { Q: "Queen", R: "Rook", B: "Bishop", N: "Knight" };
const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

class ChessGame {
  constructor() {
    this.reset();
  }

  reset() {
    this.board = [
      ["bR", "bN", "bB", "bQ", "bK", "bB", "bN", "bR"],
      ["bP", "bP", "bP", "bP", "bP", "bP", "bP", "bP"],
      [null, null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null, null],
      ["wP", "wP", "wP", "wP", "wP", "wP", "wP", "wP"],
      ["wR", "wN", "wB", "wQ", "wK", "wB", "wN", "wR"]
    ];
    this.turn = "w"; // 'w' or 'b'
    this.castlingRights = {
      w: { k: true, q: true },
      b: { k: true, q: true }
    };
    this.enPassant = null; // { r, c } or null
    this.halfmoveClock = 0;
    this.fullmoveNumber = 1;
    this.captured = { w: [], b: [] }; // Pieces captured BY white, BY black
    this.moveHistory = [];
    this.undoStack = [];
    this.lastMove = null; // { from: {r,c}, to: {r,c} }
    this.status = "playing"; // 'playing' | 'checkmate' | 'stalemate' | 'draw'
    this.drawReason = null;
    this.winner = null;
    this.inCheck = false;
    this.positionCounts = new Map();
    this.recordPosition();
  }

  cloneBoard(board = this.board) {
    return board.map((row) => row.slice());
  }

  inBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  opponent(color) {
    return color === "w" ? "b" : "w";
  }

  squareName(r, c) {
    return FILES[c] + (8 - r);
  }

  positionKey() {
    const rows = this.board
      .map((row) => row.map((p) => p || "..").join(""))
      .join("/");
    const castling =
      (this.castlingRights.w.k ? "K" : "") +
      (this.castlingRights.w.q ? "Q" : "") +
      (this.castlingRights.b.k ? "k" : "") +
      (this.castlingRights.b.q ? "q" : "");
    const ep = this.enPassant ? this.squareName(this.enPassant.r, this.enPassant.c) : "-";
    return `${rows} ${this.turn} ${castling || "-"} ${ep}`;
  }

  recordPosition() {
    const key = this.positionKey();
    const count = (this.positionCounts.get(key) || 0) + 1;
    this.positionCounts.set(key, count);
    return count;
  }

  findKing(color, board = this.board) {
    const target = color + "K";
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (board[r][c] === target) return { r, c };
      }
    }
    return null;
  }

  // Checks if square (r, c) is attacked by `attackerColor` on `board`
  isSquareAttacked(r, c, attackerColor, board = this.board) {
    // 1. Pawn attacks
    const pawnDir = attackerColor === "w" ? 1 : -1; // Attacking pawn sits at r + pawnDir
    for (const dc of [-1, 1]) {
      const pr = r + pawnDir;
      const pc = c + dc;
      if (this.inBounds(pr, pc) && board[pr][pc] === attackerColor + "P") {
        return true;
      }
    }

    // 2. Knight attacks
    const knightOffsets = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1]
    ];
    for (const [dr, dc] of knightOffsets) {
      const nr = r + dr;
      const nc = c + dc;
      if (this.inBounds(nr, nc) && board[nr][nc] === attackerColor + "N") {
        return true;
      }
    }

    // 3. King attacks (adjacent squares)
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const kr = r + dr;
        const kc = c + dc;
        if (this.inBounds(kr, kc) && board[kr][kc] === attackerColor + "K") {
          return true;
        }
      }
    }

    // 4. Orthogonal rays (Rook / Queen)
    const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of orthoDirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (this.inBounds(nr, nc)) {
        const piece = board[nr][nc];
        if (piece) {
          if (piece === attackerColor + "R" || piece === attackerColor + "Q") {
            return true;
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    // 5. Diagonal rays (Bishop / Queen)
    const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (const [dr, dc] of diagDirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (this.inBounds(nr, nc)) {
        const piece = board[nr][nc];
        if (piece) {
          if (piece === attackerColor + "B" || piece === attackerColor + "Q") {
            return true;
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    return false;
  }

  isKingInCheck(color, board = this.board) {
    const king = this.findKing(color, board);
    if (!king) return false;
    return this.isSquareAttacked(king.r, king.c, this.opponent(color), board);
  }

  // Generate pseudo-legal moves for piece at (r, c)
  getPseudoLegalMoves(r, c) {
    const piece = this.board[r][c];
    if (!piece) return [];
    const color = piece[0];
    const type = piece[1];
    const opp = this.opponent(color);
    const moves = [];

    const addMove = (tr, tc, extra = {}) => {
      moves.push({
        from: { r, c },
        to: { r: tr, c: tc },
        piece,
        capture: extra.enPassant ? opp + "P" : this.board[tr][tc],
        ...extra
      });
    };

    if (type === "P") {
      const dir = color === "w" ? -1 : 1;
      const startRow = color === "w" ? 6 : 1;
      const promoRow = color === "w" ? 0 : 7;

      // Single push
      const r1 = r + dir;
      if (this.inBounds(r1, c) && !this.board[r1][c]) {
        if (r1 === promoRow) {
          addMove(r1, c, { isPromotion: true });
        } else {
          addMove(r1, c);
          // Double push from starting rank
          const r2 = r + 2 * dir;
          if (r === startRow && !this.board[r2][c]) {
            addMove(r2, c, { isDoublePawn: true });
          }
        }
      }

      // Diagonal captures + En Passant
      for (const dc of [-1, 1]) {
        const tc = c + dc;
        if (!this.inBounds(r1, tc)) continue;
        const target = this.board[r1][tc];
        if (target && target[0] === opp) {
          addMove(r1, tc, { isPromotion: r1 === promoRow });
        } else if (
          this.enPassant &&
          this.enPassant.r === r1 &&
          this.enPassant.c === tc
        ) {
          addMove(r1, tc, { enPassant: true });
        }
      }
    } else if (type === "N") {
      const offsets = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1]
      ];
      for (const [dr, dc] of offsets) {
        const tr = r + dr;
        const tc = c + dc;
        if (!this.inBounds(tr, tc)) continue;
        const target = this.board[tr][tc];
        if (!target || target[0] === opp) {
          addMove(tr, tc);
        }
      }
    } else if (type === "B" || type === "R" || type === "Q") {
      const dirs = [];
      if (type === "B" || type === "Q") {
        dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      }
      if (type === "R" || type === "Q") {
        dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      }
      for (const [dr, dc] of dirs) {
        let tr = r + dr;
        let tc = c + dc;
        while (this.inBounds(tr, tc)) {
          const target = this.board[tr][tc];
          if (!target) {
            addMove(tr, tc);
          } else {
            if (target[0] === opp) addMove(tr, tc);
            break;
          }
          tr += dr;
          tc += dc;
        }
      }
    } else if (type === "K") {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const tr = r + dr;
          const tc = c + dc;
          if (!this.inBounds(tr, tc)) continue;
          const target = this.board[tr][tc];
          if (!target || target[0] === opp) {
            addMove(tr, tc);
          }
        }
      }

      // Castling
      const homeRow = color === "w" ? 7 : 0;
      if (r === homeRow && c === 4 && !this.isKingInCheck(color)) {
        // Kingside (e1 -> g1 / e8 -> g8)
        if (
          this.castlingRights[color].k &&
          this.board[homeRow][7] === color + "R" &&
          !this.board[homeRow][5] &&
          !this.board[homeRow][6] &&
          !this.isSquareAttacked(homeRow, 5, opp) &&
          !this.isSquareAttacked(homeRow, 6, opp)
        ) {
          addMove(homeRow, 6, { castle: "k" });
        }

        // Queenside (e1 -> c1 / e8 -> c8)
        if (
          this.castlingRights[color].q &&
          this.board[homeRow][0] === color + "R" &&
          !this.board[homeRow][1] &&
          !this.board[homeRow][2] &&
          !this.board[homeRow][3] &&
          !this.isSquareAttacked(homeRow, 3, opp) &&
          !this.isSquareAttacked(homeRow, 2, opp)
        ) {
          addMove(homeRow, 2, { castle: "q" });
        }
      }
    }

    return moves;
  }

  // Apply a move to a cloned board to test king safety
  simulateMove(board, move) {
    const next = this.cloneBoard(board);
    const { from, to, piece } = move;
    next[to.r][to.c] = move.promotion ? piece[0] + move.promotion : piece;
    next[from.r][from.c] = null;

    if (move.enPassant) {
      next[from.r][to.c] = null;
    }

    if (move.castle === "k") {
      next[from.r][5] = next[from.r][7];
      next[from.r][7] = null;
    } else if (move.castle === "q") {
      next[from.r][3] = next[from.r][0];
      next[from.r][0] = null;
    }

    return next;
  }

  // Strictly legal moves for piece at (r, c)
  getLegalMovesForSquare(r, c) {
    const piece = this.board[r][c];
    if (!piece || piece[0] !== this.turn || this.status !== "playing") {
      return [];
    }
    const pseudo = this.getPseudoLegalMoves(r, c);
    return pseudo.filter((move) => {
      const nextBoard = this.simulateMove(this.board, move);
      return !this.isKingInCheck(this.turn, nextBoard);
    });
  }

  getAllLegalMoves(color = this.turn) {
    const all = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = this.board[r][c];
        if (piece && piece[0] === color) {
          const pseudo = this.getPseudoLegalMoves(r, c);
          for (const move of pseudo) {
            const nextBoard = this.simulateMove(this.board, move);
            if (!this.isKingInCheck(color, nextBoard)) {
              all.push(move);
            }
          }
        }
      }
    }
    return all;
  }

  // ==========================================================================
  // Fast search primitives (bot engine only)
  //
  // makeMove/undo above are correctness-first: they re-validate the move,
  // clone the full state into an undo snapshot (including the repetition map)
  // and build SAN — far too heavy to run millions of times in a search tree.
  // applyFastMove/undoFastMove mutate the board in place and assume the move
  // is already legal. SAN, captured lists, and repetition tracking are
  // skipped; everything the search needs (turn, en passant, castling rights,
  // clocks, king safety) is maintained exactly.
  // ==========================================================================

  // Apply a known-legal move in place. Returns an undo record for undoFastMove.
  applyFastMove(move) {
    const from = move.from;
    const to = move.to;
    const piece = move.piece;
    const color = piece[0];
    const type = piece[1];
    const opp = this.opponent(color);

    const undo = {
      move,
      turn: this.turn,
      enPassant: this.enPassant,
      halfmoveClock: this.halfmoveClock,
      fullmoveNumber: this.fullmoveNumber,
      cap: null,
      capR: 0,
      capC: 0
    };

    // Castling rights packed as a bitmask to avoid cloning objects
    const cr = this.castlingRights;
    undo.rights =
      (cr.w.k ? 1 : 0) | (cr.w.q ? 2 : 0) | (cr.b.k ? 4 : 0) | (cr.b.q ? 8 : 0);

    // Captured piece (en passant captures on a different square)
    if (move.enPassant) {
      undo.cap = color === "w" ? "bP" : "wP";
      undo.capR = from.r;
      undo.capC = to.c;
      this.board[from.r][to.c] = null;
    } else if (this.board[to.r][to.c]) {
      undo.cap = this.board[to.r][to.c];
      undo.capR = to.r;
      undo.capC = to.c;
    }

    this.board[to.r][to.c] = move.isPromotion ? color + (move.promotion || "Q") : piece;
    this.board[from.r][from.c] = null;

    if (move.castle === "k") {
      this.board[from.r][5] = this.board[from.r][7];
      this.board[from.r][7] = null;
    } else if (move.castle === "q") {
      this.board[from.r][3] = this.board[from.r][0];
      this.board[from.r][0] = null;
    }

    // Castling rights updates
    if (type === "K") {
      cr[color].k = false;
      cr[color].q = false;
    } else if (type === "R") {
      const homeRow = color === "w" ? 7 : 0;
      if (from.r === homeRow && from.c === 0) cr[color].q = false;
      if (from.r === homeRow && from.c === 7) cr[color].k = false;
    }
    const oppHome = opp === "w" ? 7 : 0;
    if (to.r === oppHome && to.c === 0) cr[opp].q = false;
    if (to.r === oppHome && to.c === 7) cr[opp].k = false;

    // En passant target square
    this.enPassant = move.isDoublePawn ? { r: (from.r + to.r) / 2, c: from.c } : null;

    // Clocks
    if (type === "P" || undo.cap) {
      this.halfmoveClock = 0;
    } else {
      this.halfmoveClock++;
    }
    if (color === "b") {
      this.fullmoveNumber++;
    }

    this.turn = opp;
    return undo;
  }

  // Reverse applyFastMove using its undo record
  undoFastMove(undo) {
    const move = undo.move;
    const from = move.from;
    const to = move.to;

    this.board[from.r][from.c] = move.piece;
    this.board[to.r][to.c] = null;

    if (move.castle === "k") {
      this.board[from.r][7] = this.board[from.r][5];
      this.board[from.r][5] = null;
    } else if (move.castle === "q") {
      this.board[from.r][0] = this.board[from.r][3];
      this.board[from.r][3] = null;
    }

    if (undo.cap) {
      this.board[undo.capR][undo.capC] = undo.cap;
    }

    const r = undo.rights;
    this.castlingRights.w.k = (r & 1) !== 0;
    this.castlingRights.w.q = (r & 2) !== 0;
    this.castlingRights.b.k = (r & 4) !== 0;
    this.castlingRights.b.q = (r & 8) !== 0;

    this.enPassant = undo.enPassant;
    this.halfmoveClock = undo.halfmoveClock;
    this.fullmoveNumber = undo.fullmoveNumber;
    this.turn = undo.turn;
  }

  // Like getAllLegalMoves, but legality tests apply/unmake in place instead of
  // cloning the whole board per pseudo-legal move.
  getAllLegalMovesFast(color = this.turn) {
    const all = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = this.board[r][c];
        if (piece && piece[0] === color) {
          const pseudo = this.getPseudoLegalMoves(r, c);
          for (const move of pseudo) {
            const undo = this.applyFastMove(move);
            if (!this.isKingInCheck(color)) {
              all.push(move);
            }
            this.undoFastMove(undo);
          }
        }
      }
    }
    return all;
  }

  // Early-exit "does `color` have at least one legal move?" — used at search
  // leaves where only mate/stalemate detection needs movegen.
  hasAnyLegalMove(color = this.turn) {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = this.board[r][c];
        if (piece && piece[0] === color) {
          const pseudo = this.getPseudoLegalMoves(r, c);
          for (const move of pseudo) {
            const undo = this.applyFastMove(move);
            const legal = !this.isKingInCheck(color);
            this.undoFastMove(undo);
            if (legal) return true;
          }
        }
      }
    }
    return false;
  }

  buildSAN(move, allMovesBefore, givesCheck, isCheckmate) {
    if (move.castle === "k") {
      return "O-O" + (isCheckmate ? "#" : givesCheck ? "+" : "");
    }
    if (move.castle === "q") {
      return "O-O-O" + (isCheckmate ? "#" : givesCheck ? "+" : "");
    }

    const type = move.piece[1];
    const dest = this.squareName(move.to.r, move.to.c);
    let san = "";

    if (type === "P") {
      if (move.capture) {
        san += FILES[move.from.c] + "x" + dest;
      } else {
        san += dest;
      }
      if (move.promotion) {
        san += "=" + move.promotion;
      }
    } else {
      san += type;
      // Disambiguation if another piece of same type can reach same square
      const ambiguous = allMovesBefore.filter(
        (m) =>
          m.piece === move.piece &&
          m.to.r === move.to.r &&
          m.to.c === move.to.c &&
          (m.from.r !== move.from.r || m.from.c !== move.from.c)
      );
      if (ambiguous.length > 0) {
        const sameFile = ambiguous.some((m) => m.from.c === move.from.c);
        const sameRank = ambiguous.some((m) => m.from.r === move.from.r);
        if (!sameFile) {
          san += FILES[move.from.c];
        } else if (!sameRank) {
          san += 8 - move.from.r;
        } else {
          san += this.squareName(move.from.r, move.from.c);
        }
      }
      if (move.capture) san += "x";
      san += dest;
    }

    if (isCheckmate) san += "#";
    else if (givesCheck) san += "+";
    return san;
  }

  hasInsufficientMaterial() {
    const pieces = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (p && p[1] !== "K") {
          pieces.push({ p, color: (r + c) % 2 });
        }
      }
    }
    if (pieces.length === 0) return true; // K vs K
    if (pieces.length === 1) {
      const t = pieces[0].p[1];
      return t === "N" || t === "B"; // K+N vs K or K+B vs K
    }
    if (pieces.length === 2) {
      // K+B vs K+B on same square color
      if (
        pieces[0].p[1] === "B" &&
        pieces[1].p[1] === "B" &&
        pieces[0].p[0] !== pieces[1].p[0] &&
        pieces[0].color === pieces[1].color
      ) {
        return true;
      }
    }
    return false;
  }

  saveUndoSnapshot() {
    this.undoStack.push({
      board: this.cloneBoard(),
      turn: this.turn,
      castlingRights: {
        w: { ...this.castlingRights.w },
        b: { ...this.castlingRights.b }
      },
      enPassant: this.enPassant ? { ...this.enPassant } : null,
      halfmoveClock: this.halfmoveClock,
      fullmoveNumber: this.fullmoveNumber,
      captured: {
        w: this.captured.w.slice(),
        b: this.captured.b.slice()
      },
      lastMove: this.lastMove
        ? { from: { ...this.lastMove.from }, to: { ...this.lastMove.to } }
        : null,
      status: this.status,
      drawReason: this.drawReason,
      winner: this.winner,
      inCheck: this.inCheck,
      positionCounts: new Map(this.positionCounts)
    });
  }

  undo() {
    if (this.undoStack.length === 0) return false;
    const snap = this.undoStack.pop();
    this.board = snap.board;
    this.turn = snap.turn;
    this.castlingRights = snap.castlingRights;
    this.enPassant = snap.enPassant;
    this.halfmoveClock = snap.halfmoveClock;
    this.fullmoveNumber = snap.fullmoveNumber;
    this.captured = snap.captured;
    this.lastMove = snap.lastMove;
    this.status = snap.status;
    this.drawReason = snap.drawReason;
    this.winner = snap.winner;
    this.inCheck = snap.inCheck;
    this.positionCounts = snap.positionCounts;
    this.moveHistory.pop();
    return true;
  }

  // Execute a legal move (with optional promotion piece 'Q'|'R'|'B'|'N')
  makeMove(fromR, fromC, toR, toC, promotionPiece = null) {
    if (this.status !== "playing") return null;

    const allLegalBefore = this.getAllLegalMoves(this.turn);
    const move = allLegalBefore.find(
      (m) =>
        m.from.r === fromR &&
        m.from.c === fromC &&
        m.to.r === toR &&
        m.to.c === toC
    );
    if (!move) return null;

    if (move.isPromotion) {
      move.promotion = promotionPiece || "Q";
    }

    this.saveUndoSnapshot();

    const color = this.turn;
    const opp = this.opponent(color);
    const type = move.piece[1];

    // Move piece on board
    this.board[toR][toC] = move.promotion ? color + move.promotion : move.piece;
    this.board[fromR][fromC] = null;

    // En passant capture removes the opponent pawn
    if (move.enPassant) {
      this.board[fromR][toC] = null;
    }

    // Castling moves the rook
    if (move.castle === "k") {
      this.board[fromR][5] = this.board[fromR][7];
      this.board[fromR][7] = null;
    } else if (move.castle === "q") {
      this.board[fromR][3] = this.board[fromR][0];
      this.board[fromR][0] = null;
    }

    // Record captured piece
    if (move.capture) {
      this.captured[color].push(move.capture);
    }

    // Update castling rights
    if (type === "K") {
      this.castlingRights[color].k = false;
      this.castlingRights[color].q = false;
    } else if (type === "R") {
      const homeRow = color === "w" ? 7 : 0;
      if (fromR === homeRow && fromC === 0) this.castlingRights[color].q = false;
      if (fromR === homeRow && fromC === 7) this.castlingRights[color].k = false;
    }
    // If a rook is captured on its home square, clear that castling right
    const oppHome = opp === "w" ? 7 : 0;
    if (toR === oppHome && toC === 0) this.castlingRights[opp].q = false;
    if (toR === oppHome && toC === 7) this.castlingRights[opp].k = false;

    // Update en passant square
    if (move.isDoublePawn) {
      this.enPassant = { r: (fromR + toR) / 2, c: fromC };
    } else {
      this.enPassant = null;
    }

    // Update clocks
    if (type === "P" || move.capture) {
      this.halfmoveClock = 0;
    } else {
      this.halfmoveClock++;
    }
    if (color === "b") {
      this.fullmoveNumber++;
    }

    this.lastMove = { from: { r: fromR, c: fromC }, to: { r: toR, c: toC } };
    this.turn = opp;

    // Evaluate check, checkmate, stalemate, draws
    this.inCheck = this.isKingInCheck(this.turn);
    const nextLegalMoves = this.getAllLegalMoves(this.turn);
    const isCheckmate = nextLegalMoves.length === 0 && this.inCheck;
    const isStalemate = nextLegalMoves.length === 0 && !this.inCheck;

    const san = this.buildSAN(move, allLegalBefore, this.inCheck, isCheckmate);
    this.moveHistory.push({
      color,
      san,
      capture: !!move.capture,
      castle: move.castle || null
    });

    const repCount = this.recordPosition();

    if (isCheckmate) {
      this.status = "checkmate";
      this.winner = color;
    } else if (isStalemate) {
      this.status = "stalemate";
      this.drawReason = "Stalemate";
    } else if (this.hasInsufficientMaterial()) {
      this.status = "draw";
      this.drawReason = "Insufficient material";
    } else if (this.halfmoveClock >= 100) {
      this.status = "draw";
      this.drawReason = "50-move rule";
    } else if (repCount >= 3) {
      this.status = "draw";
      this.drawReason = "Threefold repetition";
    }

    return {
      move,
      san,
      isCheck: this.inCheck,
      isCheckmate,
      status: this.status
    };
  }
}

// ============================================================================
// Chess Bot Opponent (Configurable 100, 200, 400, 800, 1100 ELO)
// ============================================================================

const BOT_MATERIAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };
const MATE_SCORE = 100000;
// Wall-clock budget (ms) for iterative deepening; a depth iteration that
// starts before the budget may overshoot it once, but scores from an
// interrupted iteration are discarded so the choice stays consistent.
const BOT_TIME_BUDGET_MS = 1500;

// Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
const PST = {
  P: [
    [0,  0,  0,  0,  0,  0,  0,  0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5,  5, 10, 25, 25, 10,  5,  5],
    [0,  0,  0, 20, 20,  0,  0,  0],
    [5, -5,-10,  0,  0,-10, -5,  5],
    [5, 10, 10,-20,-20, 10, 10,  5],
    [0,  0,  0,  0,  0,  0,  0,  0]
  ],
  N: [
    [-50,-40,-30,-30,-30,-30,-40,-50],
    [-40,-20,  0,  0,  0,  0,-20,-40],
    [-30,  0, 10, 15, 15, 10,  0,-30],
    [-30,  5, 15, 20, 20, 15,  5,-30],
    [-30,  0, 15, 20, 20, 15,  0,-30],
    [-30,  5, 10, 15, 15, 10,  5,-30],
    [-40,-20,  0,  5,  5,  0,-20,-40],
    [-50,-40,-30,-30,-30,-30,-40,-50]
  ],
  B: [
    [-20,-10,-10,-10,-10,-10,-10,-20],
    [-10,  0,  0,  0,  0,  0,  0,-10],
    [-10,  0,  5, 10, 10,  5,  0,-10],
    [-10,  5,  5, 10, 10,  5,  5,-10],
    [-10,  0, 10, 10, 10, 10,  0,-10],
    [-10, 10, 10, 10, 10, 10, 10,-10],
    [-10,  5,  0,  0,  0,  0,  5,-10],
    [-20,-10,-10,-10,-10,-10,-10,-20]
  ],
  R: [
    [0,  0,  0,  0,  0,  0,  0,  0],
    [5, 10, 10, 10, 10, 10, 10,  5],
    [-5, 0,  0,  0,  0,  0,  0, -5],
    [-5, 0,  0,  0,  0,  0,  0, -5],
    [-5, 0,  0,  0,  0,  0,  0, -5],
    [-5, 0,  0,  0,  0,  0,  0, -5],
    [-5, 0,  0,  0,  0,  0,  0, -5],
    [0,  0,  0,  5,  5,  0,  0,  0]
  ],
  Q: [
    [-20,-10,-10, -5, -5,-10,-10,-20],
    [-10,  0,  0,  0,  0,  0,  0,-10],
    [-10,  0,  5,  5,  5,  5,  0,-10],
    [-5,   0,  5,  5,  5,  5,  0, -5],
    [0,    0,  5,  5,  5,  5,  0, -5],
    [-10,  5,  5,  5,  5,  5,  0,-10],
    [-10,  0,  5,  0,  0,  0,  0,-10],
    [-20,-10,-10, -5, -5,-10,-10,-20]
  ],
  K: [
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-20,-30,-30,-40,-40,-30,-30,-20],
    [-10,-20,-20,-20,-20,-20,-20,-10],
    [20,  20,  0,  0,  0,  0, 20, 20],
    [20,  30, 10,  0,  0, 10, 30, 20]
  ]
};

class ChessBot {
  constructor(elo = 400) {
    this.elo = elo;
  }

  cloneGameForSearch(game) {
    const sim = new ChessGame();
    sim.board = game.cloneBoard();
    sim.turn = game.turn;
    sim.castlingRights = {
      w: { ...game.castlingRights.w },
      b: { ...game.castlingRights.b }
    };
    sim.enPassant = game.enPassant ? { ...game.enPassant } : null;
    sim.halfmoveClock = game.halfmoveClock;
    sim.fullmoveNumber = game.fullmoveNumber;
    sim.status = game.status;
    sim.inCheck = game.inCheck;
    sim.positionCounts = new Map(game.positionCounts);
    return sim;
  }

  evaluateBoard(sim, perspective) {
    if (sim.status === "checkmate") {
      return sim.winner === perspective ? 100000 : -100000;
    }
    if (sim.status === "stalemate" || sim.status === "draw") {
      return 0;
    }

    let score = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = sim.board[r][c];
        if (!piece) continue;
        const color = piece[0];
        const type = piece[1];
        const pstRow = color === "w" ? r : 7 - r;
        const val = BOT_MATERIAL[type] + PST[type][pstRow][c];
        score += color === perspective ? val : -val;
      }
    }
    return score;
  }

  orderMoves(moves) {
    return moves.sort((a, b) => {
      const scoreA =
        (a.capture ? 10 * BOT_MATERIAL[a.capture[1]] - BOT_MATERIAL[a.piece[1]] : 0) +
        (a.isPromotion ? 900 : 0) +
        (a.castle ? 50 : 0);
      const scoreB =
        (b.capture ? 10 * BOT_MATERIAL[b.capture[1]] - BOT_MATERIAL[b.piece[1]] : 0) +
        (b.isPromotion ? 900 : 0) +
        (b.castle ? 50 : 0);
      return scoreB - scoreA;
    });
  }

  // Alpha-beta search on the fast primitives. Node values are always from
  // `perspective`'s point of view (positive = good for perspective).
  //
  // Unlike the old snapshot-based minimax, repetition draws are not tracked
  // inside the tree (position keying per node was too expensive); the 50-move
  // rule and mate/stalemate detection are. Mate scores shrink with distance
  // (MATE_SCORE - ply) so the search prefers faster mates and slower losses.
  search(sim, depth, ply, alpha, beta, perspective) {
    if (sim.halfmoveClock >= 100) {
      return 0; // draw by 50-move rule
    }

    const maximizing = sim.turn === perspective;

    if (depth === 0) {
      // Leaf: only mate/stalemate detection needs movegen (early-exit)
      if (!sim.hasAnyLegalMove(sim.turn)) {
        if (sim.isKingInCheck(sim.turn)) {
          return maximizing ? -(MATE_SCORE - ply) : MATE_SCORE - ply;
        }
        return 0; // stalemate
      }
      return this.evaluateBoard(sim, perspective);
    }

    const moves = this.orderMoves(sim.getAllLegalMovesFast(sim.turn));

    if (moves.length === 0) {
      if (sim.isKingInCheck(sim.turn)) {
        return maximizing ? -(MATE_SCORE - ply) : MATE_SCORE - ply;
      }
      return 0; // stalemate
    }

    if (maximizing) {
      let best = -Infinity;
      for (const m of moves) {
        const undo = sim.applyFastMove(m);
        const val = this.search(sim, depth - 1, ply + 1, alpha, beta, perspective);
        sim.undoFastMove(undo);
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const m of moves) {
        const undo = sim.applyFastMove(m);
        const val = this.search(sim, depth - 1, ply + 1, alpha, beta, perspective);
        sim.undoFastMove(undo);
        if (val < best) best = val;
        if (val < beta) beta = val;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  // True if `attackerColor` (must be the side to move on `sim`) can checkmate
  // `defenderColor` with their next move.
  hasMateInOne(sim, attackerColor, defenderColor) {
    const moves = sim.getAllLegalMoves(attackerColor);
    for (const om of moves) {
      // Only checking moves can mate; screen with the cheap board clone first
      const nextBoard = sim.simulateMove(sim.board, om);
      if (!sim.isKingInCheck(defenderColor, nextBoard)) continue;
      sim.makeMove(om.from.r, om.from.c, om.to.r, om.to.c, om.isPromotion ? "Q" : null);
      const isMate = sim.status === "checkmate";
      sim.undo();
      if (isMate) return true;
    }
    return false;
  }

  chooseMove(game) {
    const sim = this.cloneGameForSearch(game);
    let legalMoves = this.orderMoves(sim.getAllLegalMoves(sim.turn));
    if (legalMoves.length === 0) return null;

    const perspective = sim.turn;

    // 100 ELO: Mostly random, slight preference for captures (25%)
    if (this.elo <= 100) {
      const captures = legalMoves.filter((m) => m.capture);
      if (captures.length > 0 && Math.random() < 0.25) {
        return captures[Math.floor(Math.random() * captures.length)];
      }
      return legalMoves[Math.floor(Math.random() * legalMoves.length)];
    }

    // Configure depth & blunder/noise profile by ELO
    let depth = 1;
    let noise = 350;
    let randomChance = 0.3;

    if (this.elo === 200) {
      depth = 1;
      noise = 350;
      randomChance = 0.3;
    } else if (this.elo === 400) {
      depth = 2;
      noise = 110;
      randomChance = 0.1;
    } else if (this.elo === 800) {
      // Depth-4 search, blunted by noise and occasional random moves so it
      // still misses the deep tactics a true 800-level player would miss
      depth = 4;
      noise = 70;
      randomChance = 0.07;
    } else {
      // 1100 ELO
      depth = 5;
      noise = 15;
      randomChance = 0;
    }

    // 400+ ELO: never walk into a mate-in-1 if any move defends against it.
    // The scored search already sees these mates; this filter also covers the
    // random-blunder rolls below.
    if (this.elo >= 400) {
      const safeMoves = legalMoves.filter((m) => {
        sim.makeMove(m.from.r, m.from.c, m.to.r, m.to.c, m.isPromotion ? "Q" : null);
        // If the move ended the game (mate, stalemate, draw claim) there is no
        // opponent reply to fear
        const defenseless =
          sim.status === "playing" && this.hasMateInOne(sim, sim.turn, perspective);
        sim.undo();
        return !defenseless;
      });
      if (safeMoves.length > 0) {
        legalMoves = safeMoves;
      }
    }

    if (randomChance > 0 && Math.random() < randomChance) {
      return legalMoves[Math.floor(Math.random() * legalMoves.length)];
    }

    // Iterative deepening: search 1..depth plies, keeping only fully
    // completed iterations. If the time budget runs out mid-iteration the
    // partial results are discarded, so the 800/1100 bots get their deep
    // search on normal positions without ever freezing the page for long.
    const scored = legalMoves.map((m) => ({ move: m, score: 0 }));
    const t0 = Date.now();
    for (let d = 1; d <= depth; d++) {
      if (d > 1 && Date.now() - t0 > BOT_TIME_BUDGET_MS) break;
      const iterScores = new Array(scored.length);
      let completed = true;
      for (let i = 0; i < scored.length; i++) {
        const m = scored[i].move;
        const undo = sim.applyFastMove(m);
        iterScores[i] = this.search(sim, d - 1, 1, -Infinity, Infinity, perspective);
        sim.undoFastMove(undo);
        if (Date.now() - t0 > BOT_TIME_BUDGET_MS * 2) {
          completed = false;
          break;
        }
      }
      if (!completed) break;
      for (let i = 0; i < scored.length; i++) {
        scored[i].score = iterScores[i];
      }
    }

    for (const s of scored) {
      s.score += (Math.random() * 2 - 1) * noise;
    }

    scored.sort((a, b) => b.score - a.score);
    return scored[0].move;
  }
}

// ============================================================================
// Subtle Web Audio Sound Synthesizer (Offline, Zero External Files)
// ============================================================================

class SoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  ensureContext() {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  playTone(freq, duration, type = "sine", gainVal = 0.08) {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playMove() {
    this.playTone(220, 0.06, "triangle", 0.09);
  }

  playCapture() {
    this.playTone(150, 0.09, "sawtooth", 0.08);
    setTimeout(() => this.playTone(300, 0.05, "triangle", 0.06), 25);
  }

  playCheck() {
    this.playTone(520, 0.14, "sine", 0.09);
  }

  playGameOver() {
    this.playTone(392, 0.14, "triangle", 0.09);
    setTimeout(() => this.playTone(523.25, 0.22, "triangle", 0.09), 120);
  }
}

// ============================================================================
// UI Controller
// ============================================================================

class ChessUI {
  constructor() {
    this.game = new ChessGame();
    this.bot = new ChessBot(400);
    this.sound = new SoundFX();

    this.mode = "pvp"; // 'pvp' | 'bot'
    this.botElo = 400;
    this.playerColor = "w"; // 'w' | 'b' (in bot mode)
    this.botThinking = false;
    this.botTimer = null;

    this.flipped = false;
    this.autoFlip = false;
    this.selected = null; // { r, c }
    this.legalTargets = [];
    this.pendingPromotion = null; // { fromR, fromC, toR, toC }
    this.dragSource = null;

    // DOM Elements
    this.boardEl = document.getElementById("board");
    this.statusBanner = document.getElementById("status-banner");
    this.statusText = document.getElementById("status-text");
    this.modeSubtitle = document.getElementById("mode-subtitle");
    this.moveHistoryEl = document.getElementById("move-history");
    this.moveCountEl = document.getElementById("move-count");
    this.undoBtn = document.getElementById("undo-btn");
    this.newGameBtn = document.getElementById("new-game-btn");
    this.flipBtn = document.getElementById("flip-btn");
    this.autoFlipToggle = document.getElementById("auto-flip-toggle");
    this.soundToggle = document.getElementById("sound-toggle");

    // Mode & Bot DOM
    this.modePvpBtn = document.getElementById("mode-pvp-btn");
    this.modeBotBtn = document.getElementById("mode-bot-btn");
    this.botSettingsEl = document.getElementById("bot-settings");
    this.botEloSelect = document.getElementById("bot-elo-select");
    this.playWhiteBtn = document.getElementById("play-white-btn");
    this.playBlackBtn = document.getElementById("play-black-btn");

    this.promoModal = document.getElementById("promotion-modal");
    this.promoChoices = document.getElementById("promotion-choices");

    this.gameoverModal = document.getElementById("gameover-modal");
    this.gameoverIcon = document.getElementById("gameover-icon");
    this.gameoverTitle = document.getElementById("gameover-title");
    this.gameoverSubtitle = document.getElementById("gameover-subtitle");
    this.gameoverNewBtn = document.getElementById("gameover-new-btn");
    this.gameoverReviewBtn = document.getElementById("gameover-review-btn");

    this.bindEvents();
    this.render();
  }

  bindEvents() {
    this.newGameBtn.addEventListener("click", () => this.startNewGame());
    this.gameoverNewBtn.addEventListener("click", () => this.startNewGame());
    this.gameoverReviewBtn.addEventListener("click", () => {
      this.gameoverModal.hidden = true;
    });

    this.undoBtn.addEventListener("click", () => this.handleUndo());
    this.flipBtn.addEventListener("click", () => {
      this.flipped = !this.flipped;
      this.render();
    });

    this.autoFlipToggle.addEventListener("change", (e) => {
      this.autoFlip = e.target.checked;
      if (this.autoFlip && this.mode === "pvp") {
        this.flipped = this.game.turn === "b";
        this.render();
      }
    });

    this.soundToggle.addEventListener("change", (e) => {
      this.sound.enabled = e.target.checked;
    });

    // Mode switching
    this.modePvpBtn.addEventListener("click", () => this.setMode("pvp"));
    this.modeBotBtn.addEventListener("click", () => this.setMode("bot"));

    this.botEloSelect.addEventListener("change", (e) => {
      this.botElo = Number(e.target.value);
      this.bot.elo = this.botElo;
      this.render();
    });

    this.playWhiteBtn.addEventListener("click", () => this.setPlayerColor("w"));
    this.playBlackBtn.addEventListener("click", () => this.setPlayerColor("b"));

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
      if (e.key === "u" || e.key === "U") this.handleUndo();
      if (e.key === "f" || e.key === "F") {
        this.flipped = !this.flipped;
        this.render();
      }
      if (e.key === "n" || e.key === "N") this.startNewGame();
    });
  }

  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.modePvpBtn.classList.toggle("active", mode === "pvp");
    this.modePvpBtn.setAttribute("aria-selected", mode === "pvp");
    this.modeBotBtn.classList.toggle("active", mode === "bot");
    this.modeBotBtn.setAttribute("aria-selected", mode === "bot");
    this.botSettingsEl.hidden = mode === "pvp";
    this.autoFlipToggle.disabled = mode === "bot";
    this.modeSubtitle.textContent =
      mode === "bot"
        ? `vs Bot (${this.botElo} ELO) • No Time Limit`
        : "Local Two-Player • No Time Limit";
    this.startNewGame();
  }

  setPlayerColor(color) {
    if (this.playerColor === color && this.mode === "bot") return;
    this.playerColor = color;
    this.playWhiteBtn.classList.toggle("active", color === "w");
    this.playBlackBtn.classList.toggle("active", color === "b");
    this.startNewGame();
  }

  clearBotTimer() {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    this.botThinking = false;
  }

  isBotTurn() {
    return (
      this.mode === "bot" &&
      this.game.status === "playing" &&
      this.game.turn !== this.playerColor
    );
  }

  scheduleBotMove() {
    if (!this.isBotTurn()) return;
    this.clearBotTimer();
    this.botThinking = true;
    this.renderStatus();
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (!this.isBotTurn()) {
        this.botThinking = false;
        return;
      }
      const move = this.bot.chooseMove(this.game);
      this.botThinking = false;
      if (move) {
        this.commitMove(
          move.from.r,
          move.from.c,
          move.to.r,
          move.to.c,
          move.isPromotion ? "Q" : null
        );
      }
    }, 320);
  }

  startNewGame() {
    this.clearBotTimer();
    this.game.reset();
    this.selected = null;
    this.legalTargets = [];
    this.pendingPromotion = null;
    this.promoModal.hidden = true;
    this.gameoverModal.hidden = true;

    if (this.mode === "bot") {
      this.flipped = this.playerColor === "b";
    } else if (this.autoFlip) {
      this.flipped = false;
    }

    this.render();
    this.scheduleBotMove();
  }

  handleUndo() {
    if (this.pendingPromotion) return;
    this.clearBotTimer();

    if (this.mode === "bot") {
      // Undo back to human's turn
      if (this.game.undoStack.length === 0) return;
      if (this.game.turn === this.playerColor && this.game.undoStack.length >= 2) {
        this.game.undo();
        this.game.undo();
      } else if (this.game.turn !== this.playerColor) {
        // Human just moved (e.g. game ended on human move or bot was thinking)
        this.game.undo();
      } else {
        return;
      }
    } else {
      if (!this.game.undo()) return;
      if (this.autoFlip) {
        this.flipped = this.game.turn === "b";
      }
    }

    this.selected = null;
    this.legalTargets = [];
    this.gameoverModal.hidden = true;
    this.render();
    this.scheduleBotMove();
  }

  selectSquare(r, c) {
    if (
      this.game.status !== "playing" ||
      this.pendingPromotion ||
      this.botThinking ||
      this.isBotTurn()
    ) {
      return;
    }

    const piece = this.game.board[r][c];

    // If a piece is already selected and user clicks a legal destination
    if (this.selected) {
      const targetMove = this.legalTargets.find(
        (m) => m.to.r === r && m.to.c === c
      );
      if (targetMove) {
        this.attemptMove(this.selected.r, this.selected.c, r, c, targetMove);
        return;
      }
    }

    // Clicking the same selected square deselects it
    if (this.selected && this.selected.r === r && this.selected.c === c) {
      this.selected = null;
      this.legalTargets = [];
      this.renderBoard();
      return;
    }

    // Selecting a friendly piece
    if (piece && piece[0] === this.game.turn) {
      this.selected = { r, c };
      this.legalTargets = this.game.getLegalMovesForSquare(r, c);
      this.renderBoard();
    } else {
      this.selected = null;
      this.legalTargets = [];
      this.renderBoard();
    }
  }

  attemptMove(fromR, fromC, toR, toC, moveObj) {
    if (moveObj.isPromotion) {
      this.pendingPromotion = { fromR, fromC, toR, toC };
      this.showPromotionModal(this.game.turn);
      return;
    }
    this.commitMove(fromR, fromC, toR, toC, null);
  }

  commitMove(fromR, fromC, toR, toC, promoPiece) {
    const result = this.game.makeMove(fromR, fromC, toR, toC, promoPiece);
    if (!result) return;

    this.selected = null;
    this.legalTargets = [];
    this.pendingPromotion = null;

    // Sound effects
    if (result.status !== "playing") {
      this.sound.playGameOver();
    } else if (result.isCheck) {
      this.sound.playCheck();
    } else if (result.move.capture) {
      this.sound.playCapture();
    } else {
      this.sound.playMove();
    }

    if (this.mode === "pvp" && this.autoFlip && this.game.status === "playing") {
      this.flipped = this.game.turn === "b";
    }

    this.render();

    if (this.game.status !== "playing") {
      this.showGameOverModal();
    } else {
      this.scheduleBotMove();
    }
  }

  showPromotionModal(color) {
    this.promoChoices.innerHTML = "";
    const options = ["Q", "R", "B", "N"];
    for (const type of options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "promo-btn";
      btn.innerHTML = `${PIECE_SVGS[color + type]}<span>${PIECE_NAMES[type]}</span>`;
      btn.addEventListener("click", () => {
        this.promoModal.hidden = true;
        const { fromR, fromC, toR, toC } = this.pendingPromotion;
        this.commitMove(fromR, fromC, toR, toC, type);
      });
      this.promoChoices.appendChild(btn);
    }
    this.promoModal.hidden = false;
  }

  showGameOverModal() {
    if (this.game.status === "checkmate") {
      const winnerName = this.game.winner === "w" ? "White" : "Black";
      this.gameoverIcon.textContent = this.game.winner === "w" ? "♔" : "♚";
      this.gameoverTitle.textContent = "Checkmate!";
      this.gameoverSubtitle.textContent = `${winnerName} wins the game.`;
    } else if (this.game.status === "stalemate") {
      this.gameoverIcon.textContent = "½";
      this.gameoverTitle.textContent = "Stalemate";
      this.gameoverSubtitle.textContent = "The game is a draw — no legal moves.";
    } else {
      this.gameoverIcon.textContent = "½";
      this.gameoverTitle.textContent = "Draw";
      this.gameoverSubtitle.textContent = `Game drawn by ${this.game.drawReason.toLowerCase()}.`;
    }
    this.gameoverModal.hidden = false;
  }

  render() {
    this.renderBoard();
    this.renderStatus();
    this.renderPlayerBars();
    this.renderMoveHistory();
    if (this.mode === "bot") {
      const canUndoBot =
        (this.game.turn === this.playerColor && this.game.undoStack.length >= 2) ||
        (this.game.turn !== this.playerColor && this.game.undoStack.length >= 1);
      this.undoBtn.disabled = !canUndoBot;
      this.modeSubtitle.textContent = `vs Bot (${this.botElo} ELO) • No Time Limit`;
    } else {
      this.undoBtn.disabled = this.game.undoStack.length === 0;
      this.modeSubtitle.textContent = "Local Two-Player • No Time Limit";
    }
  }

  renderBoard() {
    this.boardEl.innerHTML = "";
    const kingInCheck = this.game.inCheck
      ? this.game.findKing(this.game.turn)
      : null;

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = this.flipped ? 7 - vr : vr;
        const c = this.flipped ? 7 - vc : vc;

        const sq = document.createElement("div");
        const isLight = (r + c) % 2 === 0;
        sq.className = `square ${isLight ? "light" : "dark"}`;
        sq.dataset.r = r;
        sq.dataset.c = c;
        sq.setAttribute("role", "gridcell");
        sq.setAttribute("aria-label", this.game.squareName(r, c));

        // Highlights
        if (
          this.game.lastMove &&
          ((this.game.lastMove.from.r === r && this.game.lastMove.from.c === c) ||
            (this.game.lastMove.to.r === r && this.game.lastMove.to.c === c))
        ) {
          sq.classList.add("last-move");
        }

        if (this.selected && this.selected.r === r && this.selected.c === c) {
          sq.classList.add("selected");
        }

        if (kingInCheck && kingInCheck.r === r && kingInCheck.c === c) {
          sq.classList.add("in-check");
        }

        const legalMove = this.legalTargets.find(
          (m) => m.to.r === r && m.to.c === c
        );
        if (legalMove) {
          sq.classList.add(legalMove.capture ? "legal-capture" : "legal-move");
          sq.classList.add("clickable");
        }

        // Coordinate labels on outer edges
        if (vc === 0) {
          const rankLabel = document.createElement("span");
          rankLabel.className = "coord-rank";
          rankLabel.textContent = 8 - r;
          sq.appendChild(rankLabel);
        }
        if (vr === 7) {
          const fileLabel = document.createElement("span");
          fileLabel.className = "coord-file";
          fileLabel.textContent = FILES[c];
          sq.appendChild(fileLabel);
        }

        // Piece rendering
        const piece = this.game.board[r][c];
        if (piece) {
          const pieceEl = document.createElement("div");
          pieceEl.className = "piece";
          pieceEl.innerHTML = PIECE_SVGS[piece];

          const isMovable =
            this.game.status === "playing" &&
            piece[0] === this.game.turn &&
            !this.botThinking &&
            !this.isBotTurn();
          if (isMovable) {
            sq.classList.add("clickable");
            pieceEl.draggable = true;
            pieceEl.addEventListener("dragstart", (e) => {
              this.dragSource = { r, c };
              this.selected = { r, c };
              this.legalTargets = this.game.getLegalMovesForSquare(r, c);
              pieceEl.classList.add("dragging");
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", `${r},${c}`);
              // Highlight targets on next frame so drag ghost renders cleanly
              requestAnimationFrame(() => this.highlightDragTargets());
            });
            pieceEl.addEventListener("dragend", () => {
              pieceEl.classList.remove("dragging");
              this.dragSource = null;
              this.renderBoard();
            });
          }

          sq.appendChild(pieceEl);
        }

        // Drag-and-drop destination handlers
        sq.addEventListener("dragover", (e) => {
          if (!this.dragSource) return;
          const isValid = this.legalTargets.some(
            (m) => m.to.r === r && m.to.c === c
          );
          if (isValid) {
            e.preventDefault();
            sq.classList.add("drag-over");
          }
        });
        sq.addEventListener("dragleave", () => {
          sq.classList.remove("drag-over");
        });
        sq.addEventListener("drop", (e) => {
          e.preventDefault();
          sq.classList.remove("drag-over");
          if (!this.dragSource) return;
          const targetMove = this.legalTargets.find(
            (m) => m.to.r === r && m.to.c === c
          );
          if (targetMove) {
            const { r: fr, c: fc } = this.dragSource;
            this.dragSource = null;
            this.attemptMove(fr, fc, r, c, targetMove);
          }
        });

        sq.addEventListener("click", () => this.selectSquare(r, c));
        this.boardEl.appendChild(sq);
      }
    }
  }

  highlightDragTargets() {
    const squares = this.boardEl.querySelectorAll(".square");
    squares.forEach((sq) => {
      const r = Number(sq.dataset.r);
      const c = Number(sq.dataset.c);
      if (this.selected && this.selected.r === r && this.selected.c === c) {
        sq.classList.add("selected");
      }
      const legalMove = this.legalTargets.find(
        (m) => m.to.r === r && m.to.c === c
      );
      if (legalMove) {
        sq.classList.add(legalMove.capture ? "legal-capture" : "legal-move");
      }
    });
  }

  renderStatus() {
    this.statusBanner.classList.remove(
      "turn-white",
      "turn-black",
      "in-check",
      "game-over"
    );

    if (this.game.status === "playing") {
      let turnLabel = this.game.turn === "w" ? "White's Turn" : "Black's Turn";
      if (this.mode === "bot") {
        turnLabel =
          this.game.turn === this.playerColor
            ? "Your Turn"
            : `Bot${this.botElo} turn`;
      }
      this.statusBanner.classList.add(
        this.game.turn === "w" ? "turn-white" : "turn-black"
      );
      if (this.game.inCheck) {
        this.statusBanner.classList.add("in-check");
        this.statusText.textContent = `${turnLabel} — Check!`;
      } else {
        this.statusText.textContent = turnLabel;
      }
    } else if (this.game.status === "checkmate") {
      this.statusBanner.classList.add("game-over");
      const winner = this.game.winner === "w" ? "White" : "Black";
      this.statusText.textContent = `Checkmate! ${winner} wins`;
    } else {
      this.statusBanner.classList.add("game-over");
      this.statusText.textContent = `Draw (${this.game.drawReason})`;
    }
  }

  renderPlayerBars() {
    const topColor = this.flipped ? "w" : "b";
    const bottomColor = this.flipped ? "b" : "w";

    const materialScore = (color) =>
      this.game.captured[color].reduce(
        (sum, p) => sum + PIECE_VALUES[p[1]],
        0
      );

    const wScore = materialScore("w");
    const bScore = materialScore("b");
    const diff = wScore - bScore;

    const updateBar = (prefix, color) => {
      const swatch = document.getElementById(`${prefix}-swatch`);
      const nameEl = document.getElementById(`${prefix}-player-name`);
      const turnBadge = document.getElementById(`${prefix}-turn-badge`);
      const capturedEl = document.getElementById(`${prefix}-captured`);
      const advEl = document.getElementById(`${prefix}-advantage`);

      swatch.className = `player-swatch ${color === "w" ? "white-swatch" : "black-swatch"}`;
      if (this.mode === "bot") {
        const colorName = color === "w" ? "White" : "Black";
        nameEl.textContent =
          color === this.playerColor
            ? `You (${colorName})`
            : `Bot · ${this.botElo} ELO (${colorName})`;
      } else {
        nameEl.textContent = color === "w" ? "White" : "Black";
      }
      turnBadge.hidden =
        this.game.status !== "playing" || this.game.turn !== color;

      // Sort captured pieces by value descending
      const sorted = this.game.captured[color]
        .slice()
        .sort((a, b) => PIECE_VALUES[b[1]] - PIECE_VALUES[a[1]]);
      capturedEl.innerHTML = sorted
        .map((p) => `<span class="captured-piece">${PIECE_SVGS[p]}</span>`)
        .join("");

      const adv = color === "w" ? diff : -diff;
      if (adv > 0) {
        advEl.textContent = `+${adv}`;
        advEl.hidden = false;
      } else {
        advEl.hidden = true;
      }
    };

    updateBar("top", topColor);
    updateBar("bottom", bottomColor);
  }

  renderMoveHistory() {
    const history = this.game.moveHistory;
    this.moveCountEl.textContent = `${history.length} ${history.length === 1 ? "move" : "moves"}`;

    if (history.length === 0) {
      this.moveHistoryEl.innerHTML =
        '<p class="empty-history">White moves first. Click or drag a piece to start.</p>';
      return;
    }

    let html = "";
    for (let i = 0; i < history.length; i += 2) {
      const moveNum = Math.floor(i / 2) + 1;
      const whiteMove = history[i];
      const blackMove = history[i + 1];
      const whiteLatest = i === history.length - 1 ? "latest" : "";
      const blackLatest = i + 1 === history.length - 1 ? "latest" : "";

      html += `
        <div class="move-row">
          <span class="move-num">${moveNum}.</span>
          <span class="move-san ${whiteLatest}">${whiteMove.san}</span>
          <span class="move-san ${blackLatest}">${blackMove ? blackMove.san : ""}</span>
        </div>
      `;
    }

    this.moveHistoryEl.innerHTML = html;
    this.moveHistoryEl.scrollTop = this.moveHistoryEl.scrollHeight;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new ChessUI();
});
