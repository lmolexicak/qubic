import { initRulesTrigger } from './rules-modal.js';
import {
  getMyGames,
  saveMyGame,
  removeMyGame,
  loadLocalState,
  recordVisitOncePerLoad
} from './storage.js';

initRulesTrigger();
recordVisitOncePerLoad();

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

function setupSegmented(containerId) {
  const container = document.getElementById(containerId);
  let value = container.querySelector('button.active')?.dataset.value || '';

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-value]');
    if (!btn) return;
    container.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    value = btn.dataset.value;
  });

  return () => value;
}

const getOnlineSymbol = setupSegmented('online-symbol-group');
const getBotDifficulty = setupSegmented('bot-difficulty-group');
const getBotSymbol = setupSegmented('bot-symbol-group');

const btnCreateOnline = document.getElementById('btn-create-online');
const roomNameInput = document.getElementById('room-name');
const joinCodeInput = document.getElementById('join-code');
const btnJoinCode = document.getElementById('btn-join-code');
const btnStartBot = document.getElementById('btn-start-bot');
const linkResumeBot = document.getElementById('link-resume-bot');
const myGamesListEl = document.getElementById('my-games-list');

const savedBot = loadLocalState('bot');
if (savedBot && savedBot.status === 'playing' && Array.isArray(savedBot.moves) && savedBot.moves.length > 0) {
  linkResumeBot.hidden = false;
}

btnCreateOnline.addEventListener('click', async () => {
  btnCreateOnline.disabled = true;
  btnCreateOnline.textContent = 'Vytváram...';
  try {
    const res = await fetch('/api/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: roomNameInput.value.trim(),
        creatorSymbol: getOnlineSymbol()
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Nepodarilo sa vytvoriť miestnosť.');
    }
    saveMyGame({
      id: data.id,
      token: data.token,
      role: data.role,
      name: data.game?.name || ''
    });
    window.location.href = `/g/${data.id}`;
  } catch (err) {
    showToast(err.message || 'Chyba pri vytváraní miestnosti.');
    btnCreateOnline.disabled = false;
    btnCreateOnline.textContent = 'Vytvoriť miestnosť';
  }
});

function openByCode() {
  const code = joinCodeInput.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4) {
    showToast('Zadaj platný kód miestnosti.');
    return;
  }
  window.location.href = `/g/${code}`;
}

btnJoinCode.addEventListener('click', openByCode);
joinCodeInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') openByCode();
});

btnStartBot.addEventListener('click', () => {
  const diff = getBotDifficulty();
  const player = getBotSymbol();
  window.location.href = `/game.html?mode=bot&difficulty=${encodeURIComponent(diff)}&player=${encodeURIComponent(player)}&new=1`;
});

function formatRelativeTime(ts) {
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'práve teraz';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `pred ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `pred ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  return `pred ${diffDays} d`;
}

async function loadMyGames() {
  const saved = getMyGames();
  if (saved.length === 0) {
    myGamesListEl.innerHTML = '<div class="empty-state">Zatiaľ nemáš uložené žiadne online miestnosti.</div>';
    return;
  }

  try {
    const res = await fetch('/api/games/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: saved.map((g) => ({ id: g.id, token: g.token || '' }))
      })
    });
    const data = await res.json();
    const games = Array.isArray(data.games) ? data.games : [];

    if (games.length === 0) {
      myGamesListEl.innerHTML = '<div class="empty-state">Žiadna z uložených miestností už neexistuje na serveri.</div>';
      return;
    }

    myGamesListEl.innerHTML = '';
    for (const g of games) {
      const row = document.createElement('div');
      row.className = `my-game-item${g.isMyTurn ? ' my-turn' : ''}`;

      const meta = document.createElement('div');
      meta.className = 'my-game-meta';

      const title = document.createElement('div');
      title.className = 'my-game-title';

      const nameSpan = document.createElement('span');
      nameSpan.textContent = g.name ? `${g.name} (${g.id})` : `Miestnosť ${g.id}`;
      title.appendChild(nameSpan);

      if (g.isMyTurn) {
        const turnBadge = document.createElement('span');
        turnBadge.className = 'badge badge-turn';
        turnBadge.textContent = '🔴 Si na ťahu';
        title.appendChild(turnBadge);
      } else if (g.status === 'waiting') {
        const waitBadge = document.createElement('span');
        waitBadge.className = 'badge badge-neutral';
        waitBadge.textContent = 'Čaká na súpera';
        title.appendChild(waitBadge);
      } else if (g.status === 'finished') {
        const finBadge = document.createElement('span');
        finBadge.className = 'badge badge-win';
        finBadge.textContent = g.winner === 'draw' ? 'Remíza' : `Vyhral ${g.winner}`;
        title.appendChild(finBadge);
      }

      if (g.role === 'X' || g.role === 'O') {
        const roleBadge = document.createElement('span');
        roleBadge.className = `badge ${g.role === 'X' ? 'badge-x' : 'badge-o'}`;
        roleBadge.textContent = `Hráš za ${g.role}`;
        title.appendChild(roleBadge);
      }

      const sub = document.createElement('div');
      sub.className = 'my-game-sub';
      sub.textContent = `Kolo ${g.series.round} · X ${g.series.x} : ${g.series.o} O · ${g.move_count} ťahov · ${formatRelativeTime(g.updated_at)}`;

      meta.appendChild(title);
      meta.appendChild(sub);

      const actions = document.createElement('div');
      actions.className = 'banner-actions';

      const openLink = document.createElement('a');
      openLink.className = 'btn btn-sm btn-primary';
      openLink.href = `/g/${g.id}`;
      openLink.textContent = 'Otvoriť';

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-sm';
      removeBtn.title = 'Odobrať zo zoznamu';
      removeBtn.textContent = '✕';
      removeBtn.addEventListener('click', () => {
        removeMyGame(g.id);
        loadMyGames();
      });

      actions.appendChild(openLink);
      actions.appendChild(removeBtn);

      row.appendChild(meta);
      row.appendChild(actions);
      myGamesListEl.appendChild(row);
    }
  } catch {
    myGamesListEl.innerHTML = '<div class="empty-state">Nepodarilo sa načítať rozohrané hry.</div>';
  }
}

loadMyGames();
