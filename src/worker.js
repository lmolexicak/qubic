import {
  handleVisit,
  createGame,
  batchGames,
  getGame,
  joinGame,
  makeMove,
  handleUndo,
  resignGame,
  rematchGame
} from './api/games.js';
import { getAdminStats, deleteAdminGame } from './api/admin.js';

function isLocalhost(url) {
  return (
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname === '[::1]'
  );
}

function isAdminAuthorized(request, url) {
  if (isLocalhost(url)) return true;
  const email = request.headers.get('Cf-Access-Authenticated-User-Email');
  return Boolean(email && email.trim().length > 0);
}

function forbiddenResponse(isApi) {
  if (isApi) {
    return new Response(JSON.stringify({ error: 'Prístup zamietnutý (Cloudflare Access).' }), {
      status: 403,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    });
  }
  return new Response('403 Forbidden — Prístup len cez Cloudflare Access.', {
    status: 403,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

async function serveAsset(request, env, assetPath) {
  const assetUrl = new URL(assetPath, request.url);
  return env.ASSETS.fetch(new Request(assetUrl, request));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (path === '/admin' || path === '/admin/' || path === '/admin.html') {
      if (!isAdminAuthorized(request, url)) {
        return forbiddenResponse(false);
      }
      return serveAsset(request, env, '/admin.html');
    }

    if (path.startsWith('/api/admin/')) {
      if (!isAdminAuthorized(request, url)) {
        return forbiddenResponse(true);
      }
      if (path === '/api/admin/stats' && method === 'GET') {
        return getAdminStats(env);
      }
      const deleteMatch = path.match(/^\/api\/admin\/games\/([A-Za-z0-9]+)$/);
      if (deleteMatch && method === 'DELETE') {
        return deleteAdminGame(env, deleteMatch[1]);
      }
      return new Response(JSON.stringify({ error: 'Endpoint nenájdený.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
    }

    if (path === '/api/visit' && method === 'POST') {
      return handleVisit(request, env);
    }
    if (path === '/api/games' && method === 'POST') {
      return createGame(request, env);
    }
    if (path === '/api/games/batch' && method === 'POST') {
      return batchGames(request, env);
    }

    const gameActionMatch = path.match(/^\/api\/games\/([A-Za-z0-9]+)(?:\/(join|move|undo|resign|rematch))?$/);
    if (gameActionMatch) {
      const [, gameId, action] = gameActionMatch;
      if (!action && method === 'GET') {
        return getGame(request, env, gameId);
      }
      if (action === 'join' && method === 'POST') {
        return joinGame(request, env, gameId);
      }
      if (action === 'move' && method === 'POST') {
        return makeMove(request, env, gameId);
      }
      if (action === 'undo' && method === 'POST') {
        return handleUndo(request, env, gameId);
      }
      if (action === 'resign' && method === 'POST') {
        return resignGame(request, env, gameId);
      }
      if (action === 'rematch' && method === 'POST') {
        return rematchGame(request, env, gameId);
      }
    }

    if (path.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'API endpoint neexistuje.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
    }

    if (/^\/g\/[A-Za-z0-9]+\/?$/.test(path) && method === 'GET') {
      return serveAsset(request, env, '/game.html');
    }

    return env.ASSETS.fetch(request);
  }
};
