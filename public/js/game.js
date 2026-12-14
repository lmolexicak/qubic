import {
  COL_LABELS,
  coordToIndex,
  coordToLabel,
  otherPlayer,
  replayMoves,
  validateMove
} from './qubic-engine.js';
import { getBestMove } from './bot.js';
import { QubicCube3D } from './cube-3d.js';
import { initRulesTrigger } from './rules-modal.js';
import {
  getGameToken,
  getSettings,
  loadLocalState,
  recordVisitOncePerLoad,
  saveLocalState,
  saveMyGame,
  saveSettings
} from './storage.js';
import {
  playDrawSound,
  playMoveSound,
  playUndoSound,
  playWinSound
} from './sound.js';

initRulesTrigger();
recordVisitOncePerLoad();

const FLOOR_NAMES = [
  'Poschodie 1 (spodok)',
  'Poschodie 2',
  'Poschodie 3',
  'Poschodie 4 (vrch)'
];

const DIFF_LABELS = {
  easy: 'Ľahký bot',
  medium: 'Stredný bot',
  hard: 'Ťažký bot'
};

const params = new URLSearchParams(window.location.search);
const pathMatch = window.location.pathname.match(/^\/g\/([A-Za-z0-9]+)\/?$/);
const onlineGameId = (pathMatch ? pathMatch[1] : params.get('id') || '').toUpperCase();
const mode = onlineGameId ? 'online' : params.get('mode') === 'bot' ? 'bot' : 'local';

// DOM refs
const headerTitleEl = document.getElementById('header-title');
const btnSound = document.getElementById('btn-sound');
const turnDotEl = document.getElementById('turn-dot');
const turnTextEl = document.getElementById('turn-text');
const roleBadgeEl = document.getElementById('role-badge');
const moveCountBadgeEl = document.getElementById('move-count-badge');
const seriesScoreEl = document.getElementById('series-score');
const joinBannerEl = document.getElementById('join-banner');
const btnJoinRoom = document.getElementById('btn-join-room');
const undoBannerEl = document.getElementById('undo-banner');
const undoBannerTextEl = document.getElementById('undo-banner-text');
const btnUndoApprove = document.getElementById('btn-undo-approve');
const btnUndoReject = document.getElementById('btn-undo-reject');
const resultBannerEl = document.getElementById('result-banner');
const resultTitleEl = document.getElementById('result-title');
const resultSubtitleEl = document.getElementById('result-subtitle');
const btnRematch = document.getElementById('btn-rematch');
const confirmBarEl = document.getElementById('confirm-bar');
const confirmCoordEl = document.getElementById('confirm-coord');
const btnConfirmMove = document.getElementById('btn-confirm-move');
const btnCancelMove = document.getElementById('btn-cancel-move');
const floorsGridEl = document.getElementById('floors-grid');
const cubeCanvas = document.getElementById('cube-canvas');
const cubeBodyEl = document.getElementById('cube-body');
const btnToggleCube = document.getElementById('btn-toggle-cube');
const replayBarEl = document.getElementById('replay-bar');
const replayFirstBtn = document.getElementById('replay-first');
const replayPrevBtn = document.getElementById('replay-prev');
const replayPlayBtn = document.getElementById('replay-play');
const replayNextBtn = document.getElementById('replay-next');
const replayLastBtn = document.getElementById('replay-last');
const replaySliderEl = document.getElementById('replay-slider');
const replayCounterEl = document.getElementById('replay-counter');
const btnUndo = document.getElementById('btn-undo');
const btnResign = document.getElementById('btn-resign');
const btnToggleReplay = document.getElementById('btn-toggle-replay');
const toggleTwoStepEl = document.getElementById('toggle-twostep');
const shareGroupEl = document.getElementById('share-group');
const btnCopyInvite = document.getElementById('btn-copy-invite');
const btnCopyPersonal = document.getElementById('btn-copy-personal');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2600);
}

// Settings
let settings = getSettings();
toggleTwoStepEl.checked = settings.twoStep;
function updateSoundButton() {
  btnSound.textContent = settings.sound ? '🔊 Zvuk' : '🔇 Ticho';
}
updateSoundButton();

btnSound.addEventListener('click', () => {
  settings = saveSettings({ sound: !settings.sound });
  updateSoundButton();
});

toggleTwoStepEl.addEventListener('change', () => {
  settings = saveSettings({ twoStep: toggleTwoStepEl.checked });
  pendingMove = null;
  renderAll();
});

// 3D Cube setup
const cube3d = new QubicCube3D(cubeCanvas);
document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    cube3d.setPreset(btn.dataset.preset);
  });
});

let cubeCollapsed = false;
btnToggleCube.addEventListener('click', () => {
  cubeCollapsed = !cubeCollapsed;
  cubeBodyEl.hidden = cubeCollapsed;
  btnToggleCube.textContent = cubeCollapsed ? 'Zobraziť' : 'Skryť';
  if (!cubeCollapsed) {
    requestAnimationFrame(() => cube3d.resize());
  }
});

// Game State
let gameState = null;
let playerToken = '';
let pendingMove = null;
let hoverCoord = null;
let isSubmitting = false;
let botThinking = false;
let botTimer = null;

// Replay State
let replayOpen = false;
let replayStep = null;
let replayTimer = null;

// Polling State (online)
let pollTimer = null;
let unchangedPolls = 0;

// Build 4 floor grids once
const cellButtons = new Array(64);
function buildFloorsDOM() {
  floorsGridEl.innerHTML = '';
  for (let z = 0; z < 4; z++) {
    const card = document.createElement('div');
    card.className = 'floor-card';

    const header = document.createElement('div');
    header.className = 'floor-header';
    const title = document.createElement('span');
    title.className = 'floor-tag';
    title.textContent = FLOOR_NAMES[z];
    const tag = document.createElement('span');
    tag.textContent = `P${z + 1}`;
    header.appendChild(title);
    header.appendChild(tag);

    const matrix = document.createElement('div');
    matrix.className = 'board-matrix';

    const corner = document.createElement('span');
    corner.className = 'axis-label';
    matrix.appendChild(corner);

    for (let x = 0; x < 4; x++) {
      const colLabel = document.createElement('span');
      colLabel.className = 'axis-label';
      colLabel.textContent = COL_LABELS[x];
      matrix.appendChild(colLabel);
    }

    for (let y = 0; y < 4; y++) {
      const rowLabel = document.createElement('span');
      rowLabel.className = 'axis-label';
      rowLabel.textContent = String(y + 1);
      matrix.appendChild(rowLabel);

      for (let x = 0; x < 4; x++) {
        const idx = coordToIndex(x, y, z);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cell-btn';
        btn.dataset.x = String(x);
        btn.dataset.y = String(y);
        btn.dataset.z = String(z);
        btn.setAttribute('aria-label', coordToLabel(x, y, z));

        btn.addEventListener('mouseenter', () => {
          hoverCoord = { x, y, z };
          updateColumnHighlights();
        });
        btn.addEventListener('mouseleave', () => {
          if (hoverCoord && hoverCoord.x === x && hoverCoord.y === y && hoverCoord.z === z) {
            hoverCoord = null;
            updateColumnHighlights();
          }
        });
        btn.addEventListener('click', () => handleCellClick(x, y, z));

        cellButtons[idx] = btn;
        matrix.appendChild(btn);
      }
    }

    card.appendChild(header);
    card.appendChild(matrix);
    floorsGridEl.appendChild(card);
  }
}

buildFloorsDOM();

function isViewingHistory() {
  if (!gameState) return false;
  return replayStep !== null && replayStep < gameState.moves.length;
}

function canHumanPlayNow() {
  if (!gameState || gameState.status !== 'playing' || isSubmitting || botThinking || isViewingHistory()) {
    return false;
  }
  if (mode === 'local') return true;
  if (mode === 'bot') return gameState.turn === gameState.humanSymbol;
  return gameState.role === gameState.turn;
}

function getActiveMovesSlice() {
  if (!gameState) return [];
  if (replayStep === null || replayStep >= gameState.moves.length) {
    return gameState.moves;
  }
  return gameState.moves.slice(0, replayStep);
}

function getColumnFocus() {
  if (pendingMove) return { x: pendingMove.x, y: pendingMove.y };
  if (hoverCoord) return { x: hoverCoord.x, y: hoverCoord.y };
  return null;
}

function updateColumnHighlights() {
  const col = getColumnFocus();
  for (let idx = 0; idx < 64; idx++) {
    const btn = cellButtons[idx];
    const x = Number(btn.dataset.x);
    const y = Number(btn.dataset.y);
    const match = Boolean(col && col.x === x && col.y === y);
    btn.classList.toggle('col-hover', match);
  }

  if (!gameState) return;
  const ghost = pendingMove
    ? { ...pendingMove, player: gameState.turn }
    : canHumanPlayNow() && hoverCoord
      ? { ...hoverCoord, player: gameState.turn }
      : null;

  cube3d.updateState({
    hoverColumn: col,
    ghost
  });
}

function renderAll() {
  if (!gameState) return;

  const movesSlice = getActiveMovesSlice();
  const replayed = replayMoves(movesSlice);
  const viewingHistory = isViewingHistory();
  const winningCellsSet = new Set(viewingHistory ? replayed.winningCells : []);

  if (!viewingHistory && Array.isArray(gameState.winning_line)) {
    for (const idx of gameState.winning_line) winningCellsSet.add(idx);
    for (const idx of replayed.winningCells) winningCellsSet.add(idx);
  }

  const playable = canHumanPlayNow();

  for (let idx = 0; idx < 64; idx++) {
    const btn = cellButtons[idx];
    const cell = replayed.board[idx];
    const x = Number(btn.dataset.x);
    const y = Number(btn.dataset.y);
    const z = Number(btn.dataset.z);

    btn.classList.toggle('is-last', Boolean(replayed.lastMove && replayed.lastMove.idx === idx));
    btn.classList.toggle('is-win', winningCellsSet.has(idx));
    btn.disabled = !playable || cell !== null;

    if (cell === 'X') {
      btn.innerHTML = '<span class="stone stone-x">X</span>';
    } else if (cell === 'O') {
      btn.innerHTML = '<span class="stone stone-o">O</span>';
    } else if (pendingMove && pendingMove.x === x && pendingMove.y === y && pendingMove.z === z && playable) {
      btn.innerHTML = `<span class="stone stone-ghost ${gameState.turn === 'X' ? 'is-x' : 'is-o'}">${gameState.turn}</span>`;
    } else {
      btn.innerHTML = '';
    }
  }

  // Confirm bar
  if (pendingMove && playable) {
    confirmBarEl.hidden = false;
    confirmCoordEl.textContent = coordToLabel(pendingMove.x, pendingMove.y, pendingMove.z);
  } else {
    confirmBarEl.hidden = true;
  }

  // Status bar
  turnDotEl.className = `turn-dot ${gameState.turn === 'X' ? 'is-x' : 'is-o'}`;
  if (gameState.status === 'waiting') {
    turnTextEl.textContent = 'Čaká sa na súpera...';
  } else if (gameState.status === 'finished') {
    if (gameState.winner === 'draw') {
      turnTextEl.textContent = 'Remíza (64/64)';
    } else {
      turnTextEl.textContent = `Vyhral hráč ${gameState.winner}`;
    }
  } else if (botThinking) {
    turnTextEl.textContent = `Bot (${gameState.botSymbol}) premýšľa...`;
  } else if (mode === 'online' && gameState.role === gameState.turn) {
    turnTextEl.textContent = `Si na ťahu (${gameState.turn})`;
  } else {
    turnTextEl.textContent = `Na ťahu: ${gameState.turn}`;
  }

  if (mode === 'online') {
    headerTitleEl.textContent = gameState.name ? `${gameState.name} · ${gameState.id}` : `Qubic · ${gameState.id}`;
    if (gameState.role === 'X' || gameState.role === 'O') {
      roleBadgeEl.className = `badge ${gameState.role === 'X' ? 'badge-x' : 'badge-o'}`;
      roleBadgeEl.textContent = `Si ${gameState.role}`;
    } else {
      roleBadgeEl.className = 'badge badge-neutral';
      roleBadgeEl.textContent = 'Divák';
    }
  } else if (mode === 'bot') {
    headerTitleEl.textContent = `Qubic · ${DIFF_LABELS[gameState.difficulty] || 'AI Bot'}`;
    roleBadgeEl.className = `badge ${gameState.humanSymbol === 'X' ? 'badge-x' : 'badge-o'}`;
    roleBadgeEl.textContent = `Ty: ${gameState.humanSymbol} · Bot: ${gameState.botSymbol}`;
  } else {
    headerTitleEl.textContent = 'Qubic · Pass & Play';
    roleBadgeEl.className = 'badge badge-neutral';
    roleBadgeEl.textContent = 'Lokálna hra';
  }

  moveCountBadgeEl.textContent = `${gameState.moves.length} ťahov`;
  const s = gameState.series;
  seriesScoreEl.innerHTML = `Kolo ${s.round} · <strong class="is-x">X ${s.x}</strong> : <strong class="is-o">${s.o} O</strong>${s.draws > 0 ? ` · Remízy ${s.draws}` : ''}`;

  // Document title alert for online mode
  if (mode === 'online' && gameState.status === 'playing' && gameState.role === gameState.turn) {
    document.title = '🔴 Si na ťahu! | Qubic';
  } else {
    document.title = `${headerTitleEl.textContent} | Qubic`;
  }

  // Join banner (online)
  joinBannerEl.hidden = !(mode === 'online' && gameState.status === 'waiting' && gameState.role === 'spectator');

  // Undo banner (online)
  if (mode === 'online' && gameState.status === 'playing' && gameState.undo_requested_by) {
    undoBannerEl.hidden = false;
    const isRequester = gameState.undo_requested_by === gameState.role;
    if (isRequester) {
      undoBannerTextEl.textContent = 'Čaká sa, kým súper schváli vrátenie posledného ťahu...';
      btnUndoApprove.hidden = true;
      btnUndoReject.textContent = 'Zrušiť žiadosť';
      btnUndoReject.hidden = false;
    } else if (gameState.role === 'X' || gameState.role === 'O') {
      undoBannerTextEl.textContent = `Hráč ${gameState.undo_requested_by} žiada o vrátenie posledného ťahu.`;
      btnUndoApprove.hidden = false;
      btnUndoReject.textContent = 'Zamietnuť';
      btnUndoReject.hidden = false;
    } else {
      undoBannerTextEl.textContent = `Hráč ${gameState.undo_requested_by} žiada o vrátenie ťahu.`;
      btnUndoApprove.hidden = true;
      btnUndoReject.hidden = true;
    }
  } else {
    undoBannerEl.hidden = true;
  }

  // Result banner & Rematch
  if (gameState.status === 'finished') {
    resultBannerEl.hidden = false;
    if (gameState.winner === 'draw') {
      resultTitleEl.textContent = 'Remíza! Všetkých 64 políčok je obsadených.';
    } else if (gameState.end_reason === 'resign') {
      resultTitleEl.textContent = `Vyhral hráč ${gameState.winner} (súper sa vzdal).`;
    } else {
      resultTitleEl.textContent = `Vyhral hráč ${gameState.winner} (4 v rade)!`;
    }
    resultSubtitleEl.textContent = `Priebežné skóre série: Kolo ${s.round} · X ${s.x} : ${s.o} O`;

    if (mode === 'online') {
      if (gameState.role === 'X' || gameState.role === 'O') {
        const myReady = gameState.role === 'X' ? gameState.rematch_x : gameState.rematch_o;
        const oppReady = gameState.role === 'X' ? gameState.rematch_o : gameState.rematch_x;
        btnRematch.hidden = false;
        btnRematch.disabled = myReady || isSubmitting;
        if (myReady) {
          btnRematch.textContent = 'Čakám na potvrdenie súpera...';
        } else if (oppReady) {
          btnRematch.textContent = 'Súper chce odvetu — Prijať!';
        } else {
          btnRematch.textContent = 'Hrať odvetu';
        }
      } else {
        btnRematch.hidden = true;
      }
    } else {
      btnRematch.hidden = false;
      btnRematch.disabled = false;
      btnRematch.textContent = 'Hrať odvetu (ďalšie kolo)';
    }
  } else {
    resultBannerEl.hidden = true;
  }

  // Toolbar controls
  const isPlayer = mode !== 'online' || gameState.role === 'X' || gameState.role === 'O';
  btnUndo.disabled = !isPlayer || gameState.status !== 'playing' || gameState.moves.length === 0 || isSubmitting || botThinking || Boolean(gameState.undo_requested_by);
  btnResign.disabled = !isPlayer || gameState.status !== 'playing' || isSubmitting || botThinking;
  shareGroupEl.hidden = mode !== 'online';
  btnCopyPersonal.hidden = !(mode === 'online' && playerToken && (gameState.role === 'X' || gameState.role === 'O'));

  // Replay bar
  const totalMoves = gameState.moves.length;
  const currentStep = replayStep === null ? totalMoves : Math.min(replayStep, totalMoves);
  replayBarEl.hidden = !replayOpen;
  replaySliderEl.max = String(totalMoves);
  replaySliderEl.value = String(currentStep);
  replayCounterEl.textContent = `Ťah ${currentStep} / ${totalMoves}`;
  replayPlayBtn.textContent = replayTimer ? '⏸' : '▶';

  // 3D Cube sync
  const col = getColumnFocus();
  const ghost = pendingMove && playable
    ? { ...pendingMove, player: gameState.turn }
    : playable && hoverCoord
      ? { ...hoverCoord, player: gameState.turn }
      : null;

  cube3d.updateState({
    board: replayed.board,
    lastMove: replayed.lastMove,
    winningLine: viewingHistory ? replayed.winningLine : gameState.winning_line,
    winningLines: replayed.winningLines,
    ghost,
    hoverColumn: col
  });

  updateColumnHighlights();
}

// Cell interaction
function handleCellClick(x, y, z) {
  if (!canHumanPlayNow()) return;

  if (settings.twoStep) {
    if (pendingMove && pendingMove.x === x && pendingMove.y === y && pendingMove.z === z) {
      submitMove(x, y, z);
    } else {
      pendingMove = { x, y, z };
      renderAll();
    }
  } else {
    submitMove(x, y, z);
  }
}

btnConfirmMove.addEventListener('click', () => {
  if (pendingMove) {
    submitMove(pendingMove.x, pendingMove.y, pendingMove.z);
  }
});

btnCancelMove.addEventListener('click', () => {
  pendingMove = null;
  renderAll();
});

// Replay controls
function stopReplayPlayback() {
  if (replayTimer) {
    clearInterval(replayTimer);
    replayTimer = null;
  }
}

function setReplayStep(step) {
  if (!gameState) return;
  const max = gameState.moves.length;
  const clamped = Math.max(0, Math.min(max, step));
  replayStep = clamped === max ? null : clamped;
  renderAll();
}

btnToggleReplay.addEventListener('click', () => {
  replayOpen = !replayOpen;
  if (!replayOpen) {
    stopReplayPlayback();
    replayStep = null;
  }
  renderAll();
});

replayFirstBtn.addEventListener('click', () => {
  stopReplayPlayback();
  setReplayStep(0);
});

replayPrevBtn.addEventListener('click', () => {
  stopReplayPlayback();
  const cur = replayStep === null ? gameState.moves.length : replayStep;
  setReplayStep(cur - 1);
});

replayNextBtn.addEventListener('click', () => {
  stopReplayPlayback();
  const cur = replayStep === null ? gameState.moves.length : replayStep;
  setReplayStep(cur + 1);
});

replayLastBtn.addEventListener('click', () => {
  stopReplayPlayback();
  setReplayStep(gameState.moves.length);
});

replaySliderEl.addEventListener('input', () => {
  stopReplayPlayback();
  setReplayStep(Number(replaySliderEl.value));
});

replayPlayBtn.addEventListener('click', () => {
  if (!gameState || gameState.moves.length === 0) return;
  if (replayTimer) {
    stopReplayPlayback();
    renderAll();
    return;
  }
  let cur = replayStep === null ? 0 : replayStep;
  if (cur >= gameState.moves.length) cur = 0;
  setReplayStep(cur);
  replayTimer = setInterval(() => {
    const next = (replayStep === null ? gameState.moves.length : replayStep) + 1;
    if (next >= gameState.moves.length) {
      stopReplayPlayback();
      setReplayStep(gameState.moves.length);
    } else {
      setReplayStep(next);
    }
  }, 650);
  renderAll();
});

document.addEventListener('keydown', (e) => {
  if (!replayOpen || !gameState) return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.key === 'ArrowLeft') {
    e.preventDefault();
    stopReplayPlayback();
    const cur = replayStep === null ? gameState.moves.length : replayStep;
    setReplayStep(cur - 1);
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    stopReplayPlayback();
    const cur = replayStep === null ? gameState.moves.length : replayStep;
    setReplayStep(cur + 1);
  }
});

// Local & Bot Mode Engine
function createFreshLocalState() {
  const difficulty = ['easy', 'medium', 'hard'].includes(params.get('difficulty'))
    ? params.get('difficulty')
    : 'medium';
  const humanSymbol = params.get('player') === 'O' ? 'O' : 'X';
  const botSymbol = otherPlayer(humanSymbol);

  return {
    mode,
    difficulty,
    humanSymbol,
    botSymbol,
    status: 'playing',
    starting_player: 'X',
    turn: 'X',
    moves: [],
    winner: null,
    winning_line: null,
    end_reason: null,
    series: { x: 0, o: 0, draws: 0, round: 1 }
  };
}

function persistLocal() {
  if (mode === 'bot' || mode === 'local') {
    saveLocalState(mode, gameState);
  }
}

function applyLocalMove(x, y, z) {
  const replayed = replayMoves(gameState.moves);
  const check = validateMove(replayed.board, x, y, z);
  if (!check.valid) return;

  const mover = gameState.turn;
  gameState.moves.push({
    n: gameState.moves.length + 1,
    p: mover,
    x,
    y,
    z,
    t: Date.now()
  });

  const outcome = replayMoves(gameState.moves);
  if (outcome.winner === 'X' || outcome.winner === 'O') {
    gameState.status = 'finished';
    gameState.winner = outcome.winner;
    gameState.winning_line = outcome.winningLine;
    gameState.end_reason = 'line';
    if (outcome.winner === 'X') gameState.series.x += 1;
    else gameState.series.o += 1;
    replayOpen = true;
    replayStep = null;
    playWinSound();
  } else if (outcome.winner === 'draw') {
    gameState.status = 'finished';
    gameState.winner = 'draw';
    gameState.winning_line = null;
    gameState.end_reason = 'draw';
    gameState.series.draws += 1;
    replayOpen = true;
    replayStep = null;
    playDrawSound();
  } else {
    gameState.turn = otherPlayer(mover);
    playMoveSound(mover);
  }

  pendingMove = null;
  persistLocal();
  renderAll();
  maybeScheduleBotMove();
}

function maybeScheduleBotMove() {
  if (mode !== 'bot' || !gameState || gameState.status !== 'playing') return;
  if (gameState.turn !== gameState.botSymbol) return;

  botThinking = true;
  renderAll();

  clearTimeout(botTimer);
  botTimer = setTimeout(() => {
    const replayed = replayMoves(gameState.moves);
    const best = getBestMove(replayed.board, gameState.botSymbol, gameState.difficulty);
    botThinking = false;
    if (best) {
      applyLocalMove(best.x, best.y, best.z);
    } else {
      renderAll();
    }
  }, 290);
}

// Submit Move Dispatcher
async function submitMove(x, y, z) {
  if (mode !== 'online') {
    applyLocalMove(x, y, z);
    return;
  }

  isSubmitting = true;
  pendingMove = null;
  renderAll();

  try {
    const res = await fetch(`/api/games/${onlineGameId}/move`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Player-Token': playerToken
      },
      body: JSON.stringify({ x, y, z, version: gameState.version })
    });
    const data = await res.json();
    if (res.status === 409) {
      showToast(data.error || 'Stav hry sa zmenil, obnovujem...');
      await fetchOnlineGame(true);
      return;
    }
    if (!res.ok) {
      throw new Error(data.error || 'Ťah sa nepodarilo uložiť.');
    }
    applyOnlineState(data.game, true);
  } catch (err) {
    showToast(err.message || 'Chyba pri odosielaní ťahu.');
  } finally {
    isSubmitting = false;
    renderAll();
  }
}

// Undo / Resign / Rematch
btnUndo.addEventListener('click', async () => {
  if (!gameState || gameState.status !== 'playing' || gameState.moves.length === 0) return;

  if (mode !== 'online') {
    stopReplayPlayback();
    replayStep = null;
    if (mode === 'bot') {
      if (gameState.moves.length >= 2 && gameState.turn === gameState.humanSymbol) {
        gameState.moves.pop();
        gameState.moves.pop();
      } else {
        gameState.moves.pop();
      }
      gameState.turn = gameState.humanSymbol;
    } else {
      const removed = gameState.moves.pop();
      gameState.turn = removed.p;
    }
    pendingMove = null;
    playUndoSound();
    persistLocal();
    renderAll();
    return;
  }

  await sendOnlineAction('undo', { action: 'request', version: gameState.version });
});

btnUndoApprove.addEventListener('click', () => {
  sendOnlineAction('undo', { action: 'approve', version: gameState.version });
});

btnUndoReject.addEventListener('click', () => {
  sendOnlineAction('undo', { action: 'reject', version: gameState.version });
});

btnResign.addEventListener('click', async () => {
  if (!gameState || gameState.status !== 'playing') return;
  if (!window.confirm('Naozaj sa chceš vzdať v tomto kole?')) return;

  if (mode !== 'online') {
    const loser = mode === 'bot' ? gameState.humanSymbol : gameState.turn;
    const winner = otherPlayer(loser);
    gameState.status = 'finished';
    gameState.winner = winner;
    gameState.winning_line = null;
    gameState.end_reason = 'resign';
    if (winner === 'X') gameState.series.x += 1;
    else gameState.series.o += 1;
    replayOpen = true;
    replayStep = null;
    pendingMove = null;
    persistLocal();
    renderAll();
    return;
  }

  await sendOnlineAction('resign', { version: gameState.version });
});

btnRematch.addEventListener('click', async () => {
  if (!gameState || gameState.status !== 'finished') return;

  if (mode !== 'online') {
    stopReplayPlayback();
    replayOpen = false;
    replayStep = null;
    pendingMove = null;
    const nextStarter = otherPlayer(gameState.starting_player);
    gameState.series.round += 1;
    gameState.starting_player = nextStarter;
    gameState.turn = nextStarter;
    gameState.moves = [];
    gameState.winner = null;
    gameState.winning_line = null;
    gameState.end_reason = null;
    gameState.status = 'playing';
    persistLocal();
    renderAll();
    maybeScheduleBotMove();
    return;
  }

  await sendOnlineAction('rematch', { version: gameState.version });
});

// Online Helpers
async function sendOnlineAction(endpoint, payload) {
  isSubmitting = true;
  renderAll();
  try {
    const res = await fetch(`/api/games/${onlineGameId}/${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Player-Token': playerToken
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.status === 409) {
      showToast(data.error || 'Stav hry sa zmenil.');
      await fetchOnlineGame(true);
      return;
    }
    if (!res.ok) {
      throw new Error(data.error || 'Akcia zlyhala.');
    }
    applyOnlineState(data.game, true);
  } catch (err) {
    showToast(err.message || 'Chyba komunikácie so serverom.');
  } finally {
    isSubmitting = false;
    renderAll();
  }
}

btnJoinRoom.addEventListener('click', async () => {
  btnJoinRoom.disabled = true;
  try {
    const res = await fetch(`/api/games/${onlineGameId}/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Player-Token': playerToken
      }
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Nepodarilo sa pripojiť.');
    }
    if (data.token) {
      playerToken = data.token;
      saveMyGame({
        id: data.id,
        token: data.token,
        role: data.role,
        name: data.game?.name || ''
      });
    }
    applyOnlineState(data.game, false);
    showToast(`Pripojený ako hráč ${data.role}!`);
  } catch (err) {
    showToast(err.message || 'Chyba pri pripájaní.');
    btnJoinRoom.disabled = false;
  }
});

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    window.prompt('Skopíruj odkaz:', text);
  }
}

btnCopyInvite.addEventListener('click', () => {
  const link = `${window.location.origin}/g/${onlineGameId}`;
  copyText(link, 'Odkaz pre súpera bol skopírovaný!');
});

btnCopyPersonal.addEventListener('click', () => {
  if (!playerToken) return;
  const link = `${window.location.origin}/g/${onlineGameId}#token=${playerToken}`;
  copyText(link, 'Osobný odkaz s tokenom skopírovaný (neposielaj súperovi!).');
});

function applyOnlineState(nextGame, isLocalAction) {
  const prevMoves = gameState ? gameState.moves.length : -1;
  const prevStatus = gameState ? gameState.status : null;
  const prevRound = gameState ? gameState.series.round : 0;

  gameState = nextGame;
  unchangedPolls = 0;

  if (nextGame.role === 'X' || nextGame.role === 'O') {
    saveMyGame({
      id: nextGame.id,
      token: playerToken,
      role: nextGame.role,
      name: nextGame.name || ''
    });
  }

  if (prevRound > 0 && nextGame.series.round > prevRound) {
    stopReplayPlayback();
    replayOpen = false;
    replayStep = null;
    pendingMove = null;
    showToast(`Začalo sa kolo ${nextGame.series.round}!`);
  } else if (nextGame.status === 'finished' && prevStatus !== 'finished') {
    replayOpen = true;
    replayStep = null;
    if (prevStatus !== null) {
      if (nextGame.winner === 'draw') playDrawSound();
      else playWinSound();
    }
  } else if (prevMoves >= 0 && nextGame.moves.length > prevMoves) {
    const last = nextGame.moves[nextGame.moves.length - 1];
    if (last) playMoveSound(last.p);
  } else if (prevMoves >= 0 && nextGame.moves.length < prevMoves) {
    playUndoSound();
  }

  if (!isLocalAction && nextGame.status === 'playing') {
    pendingMove = null;
  }

  renderAll();
  scheduleNextPoll();
}

function getNextPollDelay() {
  if (!gameState) return 2500;
  if (gameState.status === 'finished' && !gameState.rematch_x && !gameState.rematch_o) {
    return 10000;
  }
  if (unchangedPolls < 4) return 2500;
  if (unchangedPolls < 12) return 5000;
  return 15000;
}

function scheduleNextPoll() {
  if (mode !== 'online') return;
  clearTimeout(pollTimer);
  if (document.visibilityState === 'hidden') return;
  pollTimer = setTimeout(() => fetchOnlineGame(false), getNextPollDelay());
}

async function fetchOnlineGame(forceFull) {
  if (mode !== 'online') return;
  try {
    const versionQuery = !forceFull && gameState ? `?version=${gameState.version}` : '';
    const res = await fetch(`/api/games/${onlineGameId}${versionQuery}`, {
      headers: playerToken ? { 'X-Player-Token': playerToken } : {}
    });
    if (res.status === 404) {
      turnTextEl.textContent = 'Miestnosť neexistuje.';
      showToast('Táto miestnosť sa nenašla.');
      return;
    }
    const data = await res.json();
    if (data.unchanged) {
      unchangedPolls += 1;
      scheduleNextPoll();
      return;
    }
    applyOnlineState(data.game, false);
  } catch {
    unchangedPolls += 1;
    scheduleNextPoll();
  }
}

document.addEventListener('visibilitychange', () => {
  if (mode !== 'online') return;
  if (document.visibilityState === 'hidden') {
    clearTimeout(pollTimer);
  } else {
    unchangedPolls = 0;
    fetchOnlineGame(false);
  }
});

// Bootstrap
function init() {
  if (mode === 'online') {
    const hash = window.location.hash || '';
    const tokenMatch = hash.match(/token=([a-f0-9]{16,64})/i);
    if (tokenMatch) {
      playerToken = tokenMatch[1];
      saveMyGame({ id: onlineGameId, token: playerToken });
      history.replaceState(null, '', window.location.pathname + window.location.search);
    } else {
      playerToken = getGameToken(onlineGameId);
    }
    fetchOnlineGame(true);
    return;
  }

  const isNew = params.get('new') === '1';
  if (isNew) {
    const cleanParams = new URLSearchParams(params);
    cleanParams.delete('new');
    const qs = cleanParams.toString();
    history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''));
  }

  const saved = isNew ? null : loadLocalState(mode);
  if (saved && saved.mode === mode && Array.isArray(saved.moves) && saved.series) {
    gameState = saved;
    if (gameState.status === 'finished') {
      replayOpen = true;
    }
  } else {
    gameState = createFreshLocalState();
    persistLocal();
  }

  renderAll();
  maybeScheduleBotMove();
}

init();
