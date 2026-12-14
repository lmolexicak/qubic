import {
  replayMoves,
  validateMove,
  otherPlayer
} from '../../public/js/qubic-engine.js';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function generateRoomId() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let id = '';
  for (let i = 0; i < 6; i++) {
    id += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return id;
}

function generateToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function resolveRole(row, token) {
  if (!token) return 'spectator';
  if (row.x_token && token === row.x_token) return 'X';
  if (row.o_token && token === row.o_token) return 'O';
  return 'spectator';
}

function safeParseJson(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function serializeGame(row, role) {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    turn: row.turn,
    starting_player: row.starting_player,
    role,
    has_x: Boolean(row.x_token),
    has_o: Boolean(row.o_token),
    moves: safeParseJson(row.moves_json, []),
    winner: row.winner,
    winning_line: safeParseJson(row.winning_line_json, null),
    end_reason: row.end_reason,
    undo_requested_by: row.undo_requested_by,
    rematch_x: Boolean(row.rematch_x),
    rematch_o: Boolean(row.rematch_o),
    series: {
      x: row.series_x_wins,
      o: row.series_o_wins,
      draws: row.series_draws,
      round: row.round_number
    },
    move_count: row.move_count,
    version: row.version,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

export async function handleVisit(request, env) {
  const body = await readJsonBody(request);
  const isUniqueToday = Boolean(body.isUniqueToday);
  const day = new Date().toISOString().slice(0, 10);

  await env.DB.prepare(
    `INSERT INTO visits_daily (day, unique_visits, page_views)
     VALUES (?, ?, 1)
     ON CONFLICT(day) DO UPDATE SET
       unique_visits = unique_visits + excluded.unique_visits,
       page_views = page_views + 1`
  )
    .bind(day, isUniqueToday ? 1 : 0)
    .run();

  return json({ ok: true, day });
}

export async function createGame(request, env) {
  const body = await readJsonBody(request);
  const rawName = typeof body.name === 'string' ? body.name.trim() : '';
  const name = rawName.slice(0, 60);
  const creatorSymbol = body.creatorSymbol === 'O'
    ? 'O'
    : body.creatorSymbol === 'random'
      ? (crypto.getRandomValues(new Uint8Array(1))[0] % 2 === 0 ? 'X' : 'O')
      : 'X';

  const token = generateToken();
  const xToken = creatorSymbol === 'X' ? token : null;
  const oToken = creatorSymbol === 'O' ? token : null;
  const now = Date.now();

  let id = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateRoomId();
    try {
      await env.DB.prepare(
        `INSERT INTO games (
          id, name, status, turn, starting_player, x_token, o_token,
          moves_json, move_count, version, created_at, updated_at
        ) VALUES (?, ?, 'waiting', 'X', 'X', ?, ?, '[]', 0, 1, ?, ?)`
      )
        .bind(candidate, name, xToken, oToken, now, now)
        .run();
      id = candidate;
      break;
    } catch {
      continue;
    }
  }

  if (!id) {
    return json({ error: 'Nepodarilo sa vytvoriť miestnosť. Skús to znova.' }, 500);
  }

  const row = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  return json({
    id,
    role: creatorSymbol,
    token,
    game: serializeGame(row, creatorSymbol)
  }, 201);
}

export async function batchGames(request, env) {
  const body = await readJsonBody(request);
  const items = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
  if (items.length === 0) {
    return json({ games: [] });
  }

  const tokenMap = new Map();
  const ids = [];
  for (const item of items) {
    if (!item || typeof item.id !== 'string') continue;
    const cleanId = item.id.trim().toUpperCase();
    if (!cleanId || tokenMap.has(cleanId)) continue;
    tokenMap.set(cleanId, typeof item.token === 'string' ? item.token : '');
    ids.push(cleanId);
  }

  if (ids.length === 0) {
    return json({ games: [] });
  }

  const placeholders = ids.map(() => '?').join(',');
  const result = await env.DB.prepare(
    `SELECT id, name, status, turn, x_token, o_token, winner,
            series_x_wins, series_o_wins, series_draws, round_number,
            move_count, version, updated_at
     FROM games
     WHERE id IN (${placeholders})
     ORDER BY updated_at DESC`
  )
    .bind(...ids)
    .all();

  const games = (result.results || []).map((row) => {
    const role = resolveRole(row, tokenMap.get(row.id));
    return {
      id: row.id,
      name: row.name,
      status: row.status,
      turn: row.turn,
      role,
      isMyTurn: row.status === 'playing' && role === row.turn,
      winner: row.winner,
      move_count: row.move_count,
      series: {
        x: row.series_x_wins,
        o: row.series_o_wins,
        draws: row.series_draws,
        round: row.round_number
      },
      version: row.version,
      updated_at: row.updated_at
    };
  });

  return json({ games });
}

export async function getGame(request, env, gameId) {
  const id = gameId.toUpperCase();
  const row = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  if (!row) {
    return json({ error: 'Hra sa nenašla.' }, 404);
  }

  const url = new URL(request.url);
  const versionParam = url.searchParams.get('version');
  if (versionParam !== null && Number(versionParam) === row.version) {
    return json({ unchanged: true, version: row.version });
  }

  const token = request.headers.get('X-Player-Token') || '';
  const role = resolveRole(row, token);
  return json({
    unchanged: false,
    game: serializeGame(row, role)
  });
}

export async function joinGame(request, env, gameId) {
  const id = gameId.toUpperCase();
  const row = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  if (!row) {
    return json({ error: 'Hra sa nenašla.' }, 404);
  }

  const existingToken = request.headers.get('X-Player-Token') || '';
  const existingRole = resolveRole(row, existingToken);
  if (existingRole === 'X' || existingRole === 'O') {
    return json({
      id: row.id,
      role: existingRole,
      alreadyJoined: true,
      game: serializeGame(row, existingRole)
    });
  }

  if (row.status !== 'waiting') {
    return json({ error: 'Miestnosť je už plná.' }, 409);
  }

  let assignedRole = null;
  let column = null;
  if (!row.x_token) {
    assignedRole = 'X';
    column = 'x_token';
  } else if (!row.o_token) {
    assignedRole = 'O';
    column = 'o_token';
  } else {
    return json({ error: 'Miestnosť je už plná.' }, 409);
  }

  const token = generateToken();
  const now = Date.now();
  const update = await env.DB.prepare(
    `UPDATE games
     SET ${column} = ?, status = 'playing', version = version + 1, updated_at = ?
     WHERE id = ? AND version = ? AND ${column} IS NULL`
  )
    .bind(token, now, id, row.version)
    .run();

  if (!update.meta || update.meta.changes !== 1) {
    return json({ error: 'Konflikt pri pripájaní. Skús obnoviť stránku.' }, 409);
  }

  const updated = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  return json({
    id: updated.id,
    role: assignedRole,
    token,
    game: serializeGame(updated, assignedRole)
  });
}

export async function makeMove(request, env, gameId) {
  const id = gameId.toUpperCase();
  const token = request.headers.get('X-Player-Token') || '';
  const body = await readJsonBody(request);
  const { x, y, z, version } = body;

  const row = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  if (!row) {
    return json({ error: 'Hra sa nenašla.' }, 404);
  }

  const role = resolveRole(row, token);
  if (role !== 'X' && role !== 'O') {
    return json({ error: 'Nemáš oprávnenie ťahať v tejto hre.' }, 403);
  }
  if (row.status !== 'playing') {
    return json({ error: 'Hra momentálne neprebieha.' }, 400);
  }
  if (row.turn !== role) {
    return json({ error: 'Nie si na ťahu.' }, 409);
  }
  if (typeof version === 'number' && version !== row.version) {
    return json({ error: 'Stav hry sa medzitým zmenil.', version: row.version }, 409);
  }

  const moves = safeParseJson(row.moves_json, []);
  const current = replayMoves(moves);
  const check = validateMove(current.board, x, y, z);
  if (!check.valid) {
    return json({ error: check.error }, 400);
  }

  const now = Date.now();
  const nextMoves = [
    ...moves,
    { n: moves.length + 1, p: role, x, y, z, t: now }
  ];
  const outcome = replayMoves(nextMoves);

  let nextStatus = 'playing';
  let nextTurn = otherPlayer(role);
  let winner = null;
  let winningLineJson = null;
  let endReason = null;
  let seriesX = row.series_x_wins;
  let seriesO = row.series_o_wins;
  let seriesDraws = row.series_draws;

  if (outcome.winner === 'X' || outcome.winner === 'O') {
    nextStatus = 'finished';
    winner = outcome.winner;
    winningLineJson = JSON.stringify(outcome.winningLine);
    endReason = 'line';
    if (winner === 'X') seriesX += 1;
    else seriesO += 1;
  } else if (outcome.winner === 'draw') {
    nextStatus = 'finished';
    winner = 'draw';
    endReason = 'draw';
    seriesDraws += 1;
  }

  const update = await env.DB.prepare(
    `UPDATE games
     SET moves_json = ?, move_count = ?, status = ?, turn = ?,
         winner = ?, winning_line_json = ?, end_reason = ?,
         undo_requested_by = NULL,
         series_x_wins = ?, series_o_wins = ?, series_draws = ?,
         version = version + 1, updated_at = ?
     WHERE id = ? AND version = ?`
  )
    .bind(
      JSON.stringify(nextMoves),
      nextMoves.length,
      nextStatus,
      nextTurn,
      winner,
      winningLineJson,
      endReason,
      seriesX,
      seriesO,
      seriesDraws,
      now,
      id,
      row.version
    )
    .run();

  if (!update.meta || update.meta.changes !== 1) {
    return json({ error: 'Konflikt verzie pri uložení ťahu.' }, 409);
  }

  const updated = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  return json({ game: serializeGame(updated, role) });
}

export async function handleUndo(request, env, gameId) {
  const id = gameId.toUpperCase();
  const token = request.headers.get('X-Player-Token') || '';
  const body = await readJsonBody(request);
  const { action, version } = body;

  const row = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  if (!row) {
    return json({ error: 'Hra sa nenašla.' }, 404);
  }

  const role = resolveRole(row, token);
  if (role !== 'X' && role !== 'O') {
    return json({ error: 'Nemáš oprávnenie na túto akciu.' }, 403);
  }
  if (row.status !== 'playing' || row.move_count <= 0) {
    return json({ error: 'Vrátenie ťahu nie je teraz dostupné.' }, 400);
  }
  if (typeof version === 'number' && version !== row.version) {
    return json({ error: 'Stav hry sa medzitým zmenil.', version: row.version }, 409);
  }

  const now = Date.now();

  if (action === 'request') {
    if (row.undo_requested_by) {
      return json({ error: 'Žiadosť o vrátenie ťahu už čaká.' }, 409);
    }
    const update = await env.DB.prepare(
      `UPDATE games
       SET undo_requested_by = ?, version = version + 1, updated_at = ?
       WHERE id = ? AND version = ?`
    )
      .bind(role, now, id, row.version)
      .run();

    if (!update.meta || update.meta.changes !== 1) {
      return json({ error: 'Konflikt verzie.' }, 409);
    }
  } else if (action === 'approve') {
    if (!row.undo_requested_by || row.undo_requested_by === role) {
      return json({ error: 'Žiadosť musí schváliť súper.' }, 400);
    }
    const moves = safeParseJson(row.moves_json, []);
    if (moves.length === 0) {
      return json({ error: 'Žiadny ťah na vrátenie.' }, 400);
    }
    const removed = moves.pop();
    const update = await env.DB.prepare(
      `UPDATE games
       SET moves_json = ?, move_count = ?, turn = ?,
           undo_requested_by = NULL, version = version + 1, updated_at = ?
       WHERE id = ? AND version = ?`
    )
      .bind(JSON.stringify(moves), moves.length, removed.p, now, id, row.version)
      .run();

    if (!update.meta || update.meta.changes !== 1) {
      return json({ error: 'Konflikt verzie.' }, 409);
    }
  } else if (action === 'reject') {
    if (!row.undo_requested_by) {
      return json({ game: serializeGame(row, role) });
    }
    const update = await env.DB.prepare(
      `UPDATE games
       SET undo_requested_by = NULL, version = version + 1, updated_at = ?
       WHERE id = ? AND version = ?`
    )
      .bind(now, id, row.version)
      .run();

    if (!update.meta || update.meta.changes !== 1) {
      return json({ error: 'Konflikt verzie.' }, 409);
    }
  } else {
    return json({ error: 'Neplatná akcia undo.' }, 400);
  }

  const updated = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  return json({ game: serializeGame(updated, role) });
}

export async function resignGame(request, env, gameId) {
  const id = gameId.toUpperCase();
  const token = request.headers.get('X-Player-Token') || '';
  const body = await readJsonBody(request);
  const { version } = body;

  const row = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  if (!row) {
    return json({ error: 'Hra sa nenašla.' }, 404);
  }

  const role = resolveRole(row, token);
  if (role !== 'X' && role !== 'O') {
    return json({ error: 'Nemáš oprávnenie na túto akciu.' }, 403);
  }
  if (row.status !== 'playing') {
    return json({ error: 'Hra už skončila alebo ešte nezačala.' }, 400);
  }
  if (typeof version === 'number' && version !== row.version) {
    return json({ error: 'Stav hry sa medzitým zmenil.', version: row.version }, 409);
  }

  const winner = otherPlayer(role);
  const seriesX = row.series_x_wins + (winner === 'X' ? 1 : 0);
  const seriesO = row.series_o_wins + (winner === 'O' ? 1 : 0);
  const now = Date.now();

  const update = await env.DB.prepare(
    `UPDATE games
     SET status = 'finished', winner = ?, winning_line_json = NULL,
         end_reason = 'resign', undo_requested_by = NULL,
         series_x_wins = ?, series_o_wins = ?,
         version = version + 1, updated_at = ?
     WHERE id = ? AND version = ?`
  )
    .bind(winner, seriesX, seriesO, now, id, row.version)
    .run();

  if (!update.meta || update.meta.changes !== 1) {
    return json({ error: 'Konflikt verzie.' }, 409);
  }

  const updated = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  return json({ game: serializeGame(updated, role) });
}

export async function rematchGame(request, env, gameId) {
  const id = gameId.toUpperCase();
  const token = request.headers.get('X-Player-Token') || '';
  const body = await readJsonBody(request);
  const { version } = body;

  const row = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  if (!row) {
    return json({ error: 'Hra sa nenašla.' }, 404);
  }

  const role = resolveRole(row, token);
  if (role !== 'X' && role !== 'O') {
    return json({ error: 'Nemáš oprávnenie na odvetu.' }, 403);
  }
  if (row.status !== 'finished') {
    return json({ error: 'Odvetu možno spustiť až po skončení kola.' }, 400);
  }
  if (typeof version === 'number' && version !== row.version) {
    return json({ error: 'Stav hry sa medzitým zmenil.', version: row.version }, 409);
  }

  const nextRematchX = role === 'X' ? 1 : row.rematch_x;
  const nextRematchO = role === 'O' ? 1 : row.rematch_o;
  const now = Date.now();

  let update;
  if (nextRematchX === 1 && nextRematchO === 1) {
    const nextStarter = otherPlayer(row.starting_player);
    update = await env.DB.prepare(
      `UPDATE games
       SET round_number = round_number + 1,
           starting_player = ?, turn = ?,
           moves_json = '[]', move_count = 0,
           winner = NULL, winning_line_json = NULL, end_reason = NULL,
           undo_requested_by = NULL, rematch_x = 0, rematch_o = 0,
           status = 'playing', version = version + 1, updated_at = ?
       WHERE id = ? AND version = ?`
    )
      .bind(nextStarter, nextStarter, now, id, row.version)
      .run();
  } else {
    update = await env.DB.prepare(
      `UPDATE games
       SET rematch_x = ?, rematch_o = ?, version = version + 1, updated_at = ?
       WHERE id = ? AND version = ?`
    )
      .bind(nextRematchX, nextRematchO, now, id, row.version)
      .run();
  }

  if (!update.meta || update.meta.changes !== 1) {
    return json({ error: 'Konflikt verzie pri odvete.' }, 409);
  }

  const updated = await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(id).first();
  return json({ game: serializeGame(updated, role) });
}
