function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export async function getAdminStats(env) {
  const today = new Date().toISOString().slice(0, 10);
  const sevenDaysAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);

  const [todayVisits, weekVisits, totalVisits, gameSummary, roomsResult] = await Promise.all([
    env.DB.prepare(
      'SELECT COALESCE(unique_visits, 0) AS unique_visits, COALESCE(page_views, 0) AS page_views FROM visits_daily WHERE day = ?'
    )
      .bind(today)
      .first(),
    env.DB.prepare(
      'SELECT COALESCE(SUM(unique_visits), 0) AS unique_visits, COALESCE(SUM(page_views), 0) AS page_views FROM visits_daily WHERE day >= ?'
    )
      .bind(sevenDaysAgo)
      .first(),
    env.DB.prepare(
      'SELECT COALESCE(SUM(unique_visits), 0) AS unique_visits, COALESCE(SUM(page_views), 0) AS page_views FROM visits_daily'
    ).first(),
    env.DB.prepare(
      `SELECT
         COUNT(*) AS total_rooms,
         COALESCE(SUM(round_number), 0) AS total_rounds,
         SUM(CASE WHEN status = 'waiting' THEN 1 ELSE 0 END) AS waiting_rooms,
         SUM(CASE WHEN status = 'playing' THEN 1 ELSE 0 END) AS playing_rooms,
         SUM(CASE WHEN status = 'finished' THEN 1 ELSE 0 END) AS finished_rooms
       FROM games`
    ).first(),
    env.DB.prepare(
      `SELECT id, name, status, turn, winner, end_reason, move_count, round_number,
              series_x_wins, series_o_wins, series_draws, created_at, updated_at
       FROM games
       ORDER BY updated_at DESC
       LIMIT 100`
    ).all()
  ]);

  return json({
    visits: {
      today: {
        unique: todayVisits?.unique_visits || 0,
        views: todayVisits?.page_views || 0
      },
      last7d: {
        unique: weekVisits?.unique_visits || 0,
        views: weekVisits?.page_views || 0
      },
      total: {
        unique: totalVisits?.unique_visits || 0,
        views: totalVisits?.page_views || 0
      }
    },
    summary: {
      totalRooms: gameSummary?.total_rooms || 0,
      totalRounds: gameSummary?.total_rounds || 0,
      waitingRooms: gameSummary?.waiting_rooms || 0,
      playingRooms: gameSummary?.playing_rooms || 0,
      finishedRooms: gameSummary?.finished_rooms || 0
    },
    rooms: roomsResult.results || []
  });
}

export async function deleteAdminGame(env, gameId) {
  const id = gameId.toUpperCase();
  const result = await env.DB.prepare('DELETE FROM games WHERE id = ?').bind(id).run();
  if (!result.meta || result.meta.changes === 0) {
    return json({ error: 'Miestnosť sa nenašla.' }, 404);
  }
  return json({ deleted: true, id });
}
