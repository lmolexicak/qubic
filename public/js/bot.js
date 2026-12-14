import {
  WINNING_LINES,
  TOTAL_CELLS,
  indexToCoord,
  otherPlayer
} from './qubic-engine.js';

const CELL_LINES = Array.from({ length: TOTAL_CELLS }, () => []);
for (let i = 0; i < WINNING_LINES.length; i++) {
  const line = WINNING_LINES[i];
  for (let j = 0; j < 4; j++) {
    CELL_LINES[line[j]].push(line);
  }
}

const BOT_WEIGHTS = [0, 10, 100, 1500, 100000];
const OPP_WEIGHTS = [0, -12, -130, -2000, -100000];

export function evaluateBoard(board, botColor) {
  const oppColor = otherPlayer(botColor);
  let score = 0;

  for (let i = 0; i < WINNING_LINES.length; i++) {
    const line = WINNING_LINES[i];
    let botCount = 0;
    let oppCount = 0;

    for (let j = 0; j < 4; j++) {
      const cell = board[line[j]];
      if (cell === botColor) {
        botCount++;
      } else if (cell === oppColor) {
        oppCount++;
      }
    }

    if (botCount > 0 && oppCount > 0) {
      continue;
    }
    if (botCount > 0) {
      score += BOT_WEIGHTS[botCount];
    } else if (oppCount > 0) {
      score += OPP_WEIGHTS[oppCount];
    }
  }

  return score;
}

export function findImmediateWins(board, color) {
  const wins = [];
  const seen = new Set();

  for (let i = 0; i < WINNING_LINES.length; i++) {
    const line = WINNING_LINES[i];
    let count = 0;
    let emptyIdx = -1;

    for (let j = 0; j < 4; j++) {
      const idx = line[j];
      const cell = board[idx];
      if (cell === color) {
        count++;
      } else if (cell === null) {
        emptyIdx = idx;
      } else {
        count = -1;
        break;
      }
    }

    if (count === 3 && emptyIdx !== -1 && !seen.has(emptyIdx)) {
      seen.add(emptyIdx);
      wins.push(emptyIdx);
    }
  }

  return wins;
}

function countThreatsAfterMove(board, idx, color) {
  const oppColor = otherPlayer(color);
  let threats = 0;
  const lines = CELL_LINES[idx];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let count = 1;
    let blocked = false;
    for (let j = 0; j < 4; j++) {
      const cellIdx = line[j];
      if (cellIdx === idx) continue;
      const cell = board[cellIdx];
      if (cell === color) {
        count++;
      } else if (cell === oppColor) {
        blocked = true;
        break;
      }
    }
    if (!blocked && count === 3) {
      threats++;
    }
  }

  return threats;
}

export function findForkMoves(board, color) {
  const forks = [];
  for (let idx = 0; idx < TOTAL_CELLS; idx++) {
    if (board[idx] !== null) continue;
    const threats = countThreatsAfterMove(board, idx, color);
    if (threats >= 2) {
      forks.push({ idx, threats });
    }
  }
  forks.sort((a, b) => b.threats - a.threats);
  return forks.map((f) => f.idx);
}

function scoreCandidate(board, idx, color) {
  const oppColor = otherPlayer(color);
  const lines = CELL_LINES[idx];
  let score = lines.length * 2;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let myCount = 0;
    let oppCount = 0;
    for (let j = 0; j < 4; j++) {
      const cell = board[line[j]];
      if (cell === color) myCount++;
      else if (cell === oppColor) oppCount++;
    }
    if (myCount > 0 && oppCount > 0) continue;
    if (myCount === 3) score += 50000;
    else if (oppCount === 3) score += 40000;
    else if (myCount === 2) score += 350;
    else if (oppCount === 2) score += 300;
    else if (myCount === 1) score += 35;
    else if (oppCount === 1) score += 25;
  }

  return score;
}

function getOrderedCandidates(board, color, limit, mustInclude = []) {
  const scored = [];
  for (let idx = 0; idx < TOTAL_CELLS; idx++) {
    if (board[idx] === null) {
      scored.push({ idx, score: scoreCandidate(board, idx, color) });
    }
  }
  scored.sort((a, b) => b.score - a.score);

  const selected = scored.slice(0, limit).map((item) => item.idx);
  const set = new Set(selected);
  for (const idx of mustInclude) {
    if (board[idx] === null && !set.has(idx)) {
      selected.push(idx);
      set.add(idx);
    }
  }
  return selected;
}

function checkTerminalWinner(board) {
  for (let i = 0; i < WINNING_LINES.length; i++) {
    const line = WINNING_LINES[i];
    const first = board[line[0]];
    if (
      first !== null &&
      first === board[line[1]] &&
      first === board[line[2]] &&
      first === board[line[3]]
    ) {
      return first;
    }
  }
  return null;
}

function minimax(board, depth, alpha, beta, maximizing, botColor, candidateLimit, deadline) {
  const winner = checkTerminalWinner(board);
  if (winner === botColor) return 100000 + depth * 100;
  if (winner !== null) return -100000 - depth * 100;

  if (depth === 0 || (deadline && Date.now() >= deadline)) {
    return evaluateBoard(board, botColor);
  }

  const currentColor = maximizing ? botColor : otherPlayer(botColor);
  const candidates = getOrderedCandidates(board, currentColor, candidateLimit);
  if (candidates.length === 0) {
    return 0;
  }

  if (maximizing) {
    let best = -Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const idx = candidates[i];
      board[idx] = currentColor;
      const val = minimax(board, depth - 1, alpha, beta, false, botColor, candidateLimit, deadline);
      board[idx] = null;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const idx = candidates[i];
      board[idx] = currentColor;
      const val = minimax(board, depth - 1, alpha, beta, true, botColor, candidateLimit, deadline);
      board[idx] = null;
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function getBestMove(boardInput, botColor, difficulty = 'medium') {
  const board = boardInput.slice();
  const oppColor = otherPlayer(botColor);

  let emptyCount = 0;
  for (let i = 0; i < TOTAL_CELLS; i++) {
    if (board[i] === null) emptyCount++;
  }
  if (emptyCount === 0) return null;

  const immediateWins = findImmediateWins(board, botColor);
  if (immediateWins.length > 0) {
    const idx = immediateWins[0];
    return { ...indexToCoord(idx), idx };
  }

  const oppImmediateWins = findImmediateWins(board, oppColor);

  if (difficulty === 'easy') {
    if (oppImmediateWins.length > 0 && Math.random() < 0.65) {
      const idx = oppImmediateWins[Math.floor(Math.random() * oppImmediateWins.length)];
      return { ...indexToCoord(idx), idx };
    }

    const scored = [];
    for (let idx = 0; idx < TOTAL_CELLS; idx++) {
      if (board[idx] !== null) continue;
      board[idx] = botColor;
      const val = evaluateBoard(board, botColor) + CELL_LINES[idx].length;
      board[idx] = null;
      scored.push({ idx, val });
    }
    scored.sort((a, b) => b.val - a.val);
    const poolSize = Math.min(6, scored.length);
    const picked = scored[Math.floor(Math.random() * poolSize)].idx;
    return { ...indexToCoord(picked), idx: picked };
  }

  if (oppImmediateWins.length > 0) {
    const idx = oppImmediateWins[0];
    return { ...indexToCoord(idx), idx };
  }

  if (difficulty === 'hard') {
    const botForks = findForkMoves(board, botColor);
    if (botForks.length > 0) {
      const idx = botForks[0];
      return { ...indexToCoord(idx), idx };
    }

    const oppForks = findForkMoves(board, oppColor);
    const depth = emptyCount <= 22 ? 4 : 3;
    const candidateLimit = emptyCount <= 22 ? 12 : 14;
    const deadline = Date.now() + 145;
    const candidates = getOrderedCandidates(board, botColor, candidateLimit, oppForks);

    let bestIdx = candidates[0];
    let bestScore = -Infinity;

    for (let i = 0; i < candidates.length; i++) {
      const idx = candidates[i];
      board[idx] = botColor;
      const val = minimax(
        board,
        depth - 1,
        bestScore,
        Infinity,
        false,
        botColor,
        candidateLimit,
        deadline
      );
      board[idx] = null;

      if (val > bestScore) {
        bestScore = val;
        bestIdx = idx;
      }
      if (Date.now() >= deadline) {
        break;
      }
    }

    return { ...indexToCoord(bestIdx), idx: bestIdx };
  }

  const candidates = getOrderedCandidates(board, botColor, 16);
  let bestIdx = candidates[0];
  let bestScore = -Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const idx = candidates[i];
    board[idx] = botColor;
    const val = minimax(board, 1, bestScore, Infinity, false, botColor, 14, 0);
    board[idx] = null;
    if (val > bestScore) {
      bestScore = val;
      bestIdx = idx;
    }
  }

  return { ...indexToCoord(bestIdx), idx: bestIdx };
}
