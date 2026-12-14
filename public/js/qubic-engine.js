export const BOARD_SIZE = 4;
export const TOTAL_CELLS = 64;
export const COL_LABELS = ['A', 'B', 'C', 'D'];

export function coordToIndex(x, y, z) {
  return z * 16 + y * 4 + x;
}

export function indexToCoord(idx) {
  const z = Math.floor(idx / 16);
  const rem = idx % 16;
  const y = Math.floor(rem / 4);
  const x = rem % 4;
  return { x, y, z };
}

export function otherPlayer(player) {
  return player === 'X' ? 'O' : 'X';
}

export function coordToLabel(x, y, z) {
  return `P${z + 1} · ${COL_LABELS[x]}${y + 1}`;
}

export function createEmptyBoard() {
  return new Array(TOTAL_CELLS).fill(null);
}

function buildWinningLines() {
  const lines = [];

  for (let z = 0; z < 4; z++) {
    for (let y = 0; y < 4; y++) {
      lines.push([
        coordToIndex(0, y, z),
        coordToIndex(1, y, z),
        coordToIndex(2, y, z),
        coordToIndex(3, y, z)
      ]);
    }
  }

  for (let z = 0; z < 4; z++) {
    for (let x = 0; x < 4; x++) {
      lines.push([
        coordToIndex(x, 0, z),
        coordToIndex(x, 1, z),
        coordToIndex(x, 2, z),
        coordToIndex(x, 3, z)
      ]);
    }
  }

  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      lines.push([
        coordToIndex(x, y, 0),
        coordToIndex(x, y, 1),
        coordToIndex(x, y, 2),
        coordToIndex(x, y, 3)
      ]);
    }
  }

  for (let z = 0; z < 4; z++) {
    lines.push([
      coordToIndex(0, 0, z),
      coordToIndex(1, 1, z),
      coordToIndex(2, 2, z),
      coordToIndex(3, 3, z)
    ]);
    lines.push([
      coordToIndex(3, 0, z),
      coordToIndex(2, 1, z),
      coordToIndex(1, 2, z),
      coordToIndex(0, 3, z)
    ]);
  }

  for (let y = 0; y < 4; y++) {
    lines.push([
      coordToIndex(0, y, 0),
      coordToIndex(1, y, 1),
      coordToIndex(2, y, 2),
      coordToIndex(3, y, 3)
    ]);
    lines.push([
      coordToIndex(3, y, 0),
      coordToIndex(2, y, 1),
      coordToIndex(1, y, 2),
      coordToIndex(0, y, 3)
    ]);
  }

  for (let x = 0; x < 4; x++) {
    lines.push([
      coordToIndex(x, 0, 0),
      coordToIndex(x, 1, 1),
      coordToIndex(x, 2, 2),
      coordToIndex(x, 3, 3)
    ]);
    lines.push([
      coordToIndex(x, 3, 0),
      coordToIndex(x, 2, 1),
      coordToIndex(x, 1, 2),
      coordToIndex(x, 0, 3)
    ]);
  }

  lines.push([
    coordToIndex(0, 0, 0),
    coordToIndex(1, 1, 1),
    coordToIndex(2, 2, 2),
    coordToIndex(3, 3, 3)
  ]);
  lines.push([
    coordToIndex(3, 0, 0),
    coordToIndex(2, 1, 1),
    coordToIndex(1, 2, 2),
    coordToIndex(0, 3, 3)
  ]);
  lines.push([
    coordToIndex(0, 3, 0),
    coordToIndex(1, 2, 1),
    coordToIndex(2, 1, 2),
    coordToIndex(3, 0, 3)
  ]);
  lines.push([
    coordToIndex(3, 3, 0),
    coordToIndex(2, 2, 1),
    coordToIndex(1, 1, 2),
    coordToIndex(0, 0, 3)
  ]);

  return Object.freeze(lines.map((line) => Object.freeze(line)));
}

export const WINNING_LINES = buildWinningLines();

export function validateMove(board, x, y, z) {
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    !Number.isInteger(z) ||
    x < 0 || x >= BOARD_SIZE ||
    y < 0 || y >= BOARD_SIZE ||
    z < 0 || z >= BOARD_SIZE
  ) {
    return { valid: false, error: 'Súradnice sú mimo rozsah 0..3.' };
  }

  const idx = coordToIndex(x, y, z);
  if (board[idx] !== null) {
    return { valid: false, error: 'Toto políčko je už obsadené.' };
  }

  return { valid: true, idx };
}

export function checkWinner(board) {
  const winningLines = [];
  let winner = null;

  for (let i = 0; i < WINNING_LINES.length; i++) {
    const line = WINNING_LINES[i];
    const first = board[line[0]];
    if (
      first !== null &&
      first === board[line[1]] &&
      first === board[line[2]] &&
      first === board[line[3]]
    ) {
      if (winner === null) {
        winner = first;
      }
      if (first === winner) {
        winningLines.push(line);
      }
    }
  }

  if (winner !== null) {
    const cellSet = new Set();
    for (const line of winningLines) {
      for (const idx of line) {
        cellSet.add(idx);
      }
    }
    return {
      winner,
      winningLine: Array.from(winningLines[0]),
      winningLines: winningLines.map((l) => Array.from(l)),
      winningCells: Array.from(cellSet).sort((a, b) => a - b)
    };
  }

  let isFull = true;
  for (let i = 0; i < TOTAL_CELLS; i++) {
    if (board[i] === null) {
      isFull = false;
      break;
    }
  }

  if (isFull) {
    return {
      winner: 'draw',
      winningLine: null,
      winningLines: [],
      winningCells: []
    };
  }

  return {
    winner: null,
    winningLine: null,
    winningLines: [],
    winningCells: []
  };
}

export function replayMoves(moves = []) {
  const board = createEmptyBoard();
  let lastMove = null;

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    if (!move || (move.p !== 'X' && move.p !== 'O')) {
      continue;
    }
    const idx = coordToIndex(move.x, move.y, move.z);
    if (idx < 0 || idx >= TOTAL_CELLS) {
      continue;
    }
    board[idx] = move.p;
    lastMove = { ...move, idx };
  }

  const outcome = checkWinner(board);

  return {
    board,
    winner: outcome.winner,
    winningLine: outcome.winningLine,
    winningLines: outcome.winningLines,
    winningCells: outcome.winningCells,
    lastMove,
    moveCount: moves.length
  };
}
