const GAMES_KEY = 'qubic_my_games_v1';
const SETTINGS_KEY = 'qubic_settings_v1';
const TOWER_VIEW_KEY = 'qubic_tower_view_v1';
const VISIT_DAY_KEY = 'qubic_visit_day_v1';
const LOCAL_STATE_PREFIX = 'qubic_local_state_v1_';

function safeRead(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota or private mode errors
  }
}

export function isTouchDevice() {
  return (
    typeof window !== 'undefined' &&
    (('ontouchstart' in window) ||
      (navigator.maxTouchPoints && navigator.maxTouchPoints > 0) ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches))
  );
}

export function getSettings() {
  const saved = safeRead(SETTINGS_KEY, null);
  return {
    sound: saved && typeof saved.sound === 'boolean' ? saved.sound : true,
    twoStep: saved && typeof saved.twoStep === 'boolean' ? saved.twoStep : isTouchDevice()
  };
}

export function saveSettings(partial) {
  const next = { ...getSettings(), ...partial };
  safeWrite(SETTINGS_KEY, next);
  return next;
}

export function getDefaultTowerView() {
  const isMobile = isTouchDevice() || (typeof window !== 'undefined' && window.innerWidth <= 640);
  return {
    angleDeg: 22,
    stretchX: isMobile ? 1.0 : 1.35
  };
}

function clampView(view, defaults) {
  const angleRaw = Number(view && view.angleDeg);
  const stretchRaw = Number(view && view.stretchX);
  const angleDeg = Number.isFinite(angleRaw)
    ? Math.max(-45, Math.min(45, Math.round(angleRaw)))
    : defaults.angleDeg;
  const stretchX = Number.isFinite(stretchRaw)
    ? Math.max(1.0, Math.min(1.8, Math.round(stretchRaw * 20) / 20))
    : defaults.stretchX;
  return { angleDeg, stretchX };
}

export function getTowerView() {
  const defaults = getDefaultTowerView();
  const saved = safeRead(TOWER_VIEW_KEY, null);
  return clampView(saved, defaults);
}

export function saveTowerView(partial) {
  const defaults = getDefaultTowerView();
  const next = clampView({ ...getTowerView(), ...partial }, defaults);
  safeWrite(TOWER_VIEW_KEY, next);
  return next;
}

export function resetTowerView() {
  try {
    localStorage.removeItem(TOWER_VIEW_KEY);
  } catch {
    // ignore
  }
  return getDefaultTowerView();
}

export function getMyGames() {
  const list = safeRead(GAMES_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveMyGame({ id, token, role, name }) {
  if (!id) return;
  const cleanId = id.toUpperCase();
  const list = getMyGames();
  const idx = list.findIndex((item) => item.id === cleanId);
  const existing = idx >= 0 ? list[idx] : {};

  const updated = {
    id: cleanId,
    token: token || existing.token || '',
    role: role || existing.role || 'spectator',
    name: typeof name === 'string' ? name : existing.name || '',
    savedAt: Date.now()
  };

  if (idx >= 0) {
    list[idx] = updated;
  } else {
    list.unshift(updated);
  }

  safeWrite(GAMES_KEY, list.slice(0, 30));
}

export function removeMyGame(id) {
  const cleanId = id.toUpperCase();
  const list = getMyGames().filter((item) => item.id !== cleanId);
  safeWrite(GAMES_KEY, list);
}

export function getGameToken(id) {
  const cleanId = id.toUpperCase();
  const found = getMyGames().find((item) => item.id === cleanId);
  return found ? found.token || '' : '';
}

export function saveLocalState(mode, state) {
  safeWrite(LOCAL_STATE_PREFIX + mode, state);
}

export function loadLocalState(mode) {
  return safeRead(LOCAL_STATE_PREFIX + mode, null);
}

export function clearLocalState(mode) {
  try {
    localStorage.removeItem(LOCAL_STATE_PREFIX + mode);
  } catch {
    // ignore
  }
}

export function recordVisitOncePerLoad() {
  const today = new Date().toISOString().slice(0, 10);
  let lastDay = '';
  try {
    lastDay = localStorage.getItem(VISIT_DAY_KEY) || '';
    if (lastDay !== today) {
      localStorage.setItem(VISIT_DAY_KEY, today);
    }
  } catch {
    // ignore
  }
  const isUniqueToday = lastDay !== today;
  fetch('/api/visit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isUniqueToday })
  }).catch(() => {});
}
