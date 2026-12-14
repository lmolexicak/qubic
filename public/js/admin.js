const tbody = document.getElementById('rooms-tbody');
const btnRefresh = document.getElementById('btn-refresh');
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

function formatDateTime(ts) {
  if (!ts) return '–';
  return new Date(ts).toLocaleString('sk-SK', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function statusBadge(room) {
  const span = document.createElement('span');
  if (room.status === 'playing') {
    span.className = 'badge badge-x';
    span.textContent = `Hrá sa (${room.turn})`;
  } else if (room.status === 'waiting') {
    span.className = 'badge badge-neutral';
    span.textContent = 'Čaká na súpera';
  } else {
    span.className = 'badge badge-win';
    span.textContent = room.winner === 'draw' ? 'Dohraná (Remíza)' : `Dohraná (${room.winner})`;
  }
  return span;
}

async function loadStats() {
  btnRefresh.disabled = true;
  try {
    const res = await fetch('/api/admin/stats');
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Prístup zamietnutý.');
    }

    document.getElementById('kpi-today-unique').textContent = String(data.visits.today.unique);
    document.getElementById('kpi-today-views').textContent = `${data.visits.today.views} zobrazení`;

    document.getElementById('kpi-7d-unique').textContent = String(data.visits.last7d.unique);
    document.getElementById('kpi-7d-views').textContent = `${data.visits.last7d.views} zobrazení`;

    document.getElementById('kpi-total-unique').textContent = String(data.visits.total.unique);
    document.getElementById('kpi-total-views').textContent = `${data.visits.total.views} zobrazení`;

    document.getElementById('kpi-rooms').textContent = String(data.summary.totalRooms);
    document.getElementById('kpi-rounds').textContent = `${data.summary.totalRounds} odohraných kôl`;

    document.getElementById('kpi-playing').textContent = `${data.summary.playingRooms} aktívnych`;
    document.getElementById('kpi-breakdown').textContent = `${data.summary.waitingRooms} čaká · ${data.summary.finishedRooms} dohraných`;

    const rooms = Array.isArray(data.rooms) ? data.rooms : [];
    if (rooms.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Zatiaľ neboli vytvorené žiadne online miestnosti.</td></tr>';
      return;
    }

    tbody.innerHTML = '';
    for (const room of rooms) {
      const tr = document.createElement('tr');

      const tdId = document.createElement('td');
      const strong = document.createElement('strong');
      strong.textContent = room.id;
      tdId.appendChild(strong);

      const tdName = document.createElement('td');
      tdName.textContent = room.name || '–';

      const tdStatus = document.createElement('td');
      tdStatus.appendChild(statusBadge(room));

      const tdSeries = document.createElement('td');
      tdSeries.textContent = `Kolo ${room.round_number} · X ${room.series_x_wins} : ${room.series_o_wins} O`;

      const tdMoves = document.createElement('td');
      tdMoves.textContent = String(room.move_count);

      const tdUpdated = document.createElement('td');
      tdUpdated.textContent = formatDateTime(room.updated_at);

      const tdActions = document.createElement('td');
      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'banner-actions';

      const viewLink = document.createElement('a');
      viewLink.className = 'btn btn-sm';
      viewLink.href = `/g/${room.id}`;
      viewLink.target = '_blank';
      viewLink.rel = 'noopener';
      viewLink.textContent = 'Otvoriť ako divák';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = 'Zmazať';
      delBtn.addEventListener('click', () => deleteRoom(room.id));

      actionsWrap.appendChild(viewLink);
      actionsWrap.appendChild(delBtn);
      tdActions.appendChild(actionsWrap);

      tr.appendChild(tdId);
      tr.appendChild(tdName);
      tr.appendChild(tdStatus);
      tr.appendChild(tdSeries);
      tr.appendChild(tdMoves);
      tr.appendChild(tdUpdated);
      tr.appendChild(tdActions);
      tbody.appendChild(tr);
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state">${err.message || 'Chyba pri načítaní.'}</td></tr>`;
    showToast(err.message || 'Chyba pri načítaní.');
  } finally {
    btnRefresh.disabled = false;
  }
}

async function deleteRoom(id) {
  if (!window.confirm(`Naozaj chceš natrvalo zmazať miestnosť ${id}?`)) return;
  try {
    const res = await fetch(`/api/admin/games/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Zmazanie zlyhalo.');
    }
    showToast(`Miestnosť ${id} bola zmazaná.`);
    loadStats();
  } catch (err) {
    showToast(err.message || 'Chyba pri mazaní.');
  }
}

btnRefresh.addEventListener('click', loadStats);
loadStats();
