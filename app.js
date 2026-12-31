'use strict';

/* ============================================================
   Site Tracker — injection-site rotation log (v1)
   A memory aid only: no dose fields, no calculations about
   medication, no medical advice. All data stays on the device.
   ============================================================ */

/* ---------- Zone definitions: identical to the printed card ----------
   Front view. Abdomen quadrants clockwise from upper patient's-right
   (viewer's left): 1, 2, 3, 4. Thighs: patient's right 5 over 6,
   patient's left 8 over 7. Rotation runs 1 -> 2 -> ... -> 8 -> 1. */
const ZONE_NAMES = {
  1: 'Abdomen — upper right',
  2: 'Abdomen — upper left',
  3: 'Abdomen — lower left',
  4: 'Abdomen — lower right',
  5: 'Right thigh — upper',
  6: 'Right thigh — lower',
  7: 'Left thigh — lower',
  8: 'Left thigh — upper'
};
const ROTATION = [1, 2, 3, 4, 5, 6, 7, 8];

/* ---------- Pure logic (also exercised by the node test) ---------- */

function nextZoneAfter(zone) {
  const i = ROTATION.indexOf(Number(zone));
  if (i === -1) return ROTATION[0];
  return ROTATION[(i + 1) % ROTATION.length];
}

function sortDesc(entries) {
  return entries.slice().sort((a, b) => b.ts - a.ts);
}

/* Most recent entry, or null. */
function lastEntry(entries) {
  if (!entries || entries.length === 0) return null;
  return sortDesc(entries)[0];
}

/* Next zone in the printed rotation; Zone 1 when nothing is logged. */
function suggestedNext(entries) {
  const last = lastEntry(entries);
  return last ? nextZoneAfter(last.zone) : ROTATION[0];
}

function formatWhen(ts) {
  return new Intl.DateTimeFormat('en-CA', {
    weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit'
  }).format(new Date(ts));
}

function entriesToCSV(entries) {
  const rows = [['timestamp_iso', 'date', 'time', 'zone', 'zone_name']];
  for (const e of sortDesc(entries)) {
    const d = new Date(e.ts);
    rows.push([
      d.toISOString(),
      d.toLocaleDateString('en-CA'),
      d.toLocaleTimeString('en-CA'),
      String(e.zone),
      ZONE_NAMES[e.zone] || ''
    ]);
  }
  return rows
    .map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(','))
    .join('\n') + '\n';
}

function entriesToJSON(entries) {
  return JSON.stringify(sortDesc(entries).map(e => ({
    zone: e.zone,
    zone_name: ZONE_NAMES[e.zone] || '',
    timestamp: new Date(e.ts).toISOString()
  })), null, 2);
}

/* ---------- Storage: IndexedDB, localStorage fallback ----------
   Entry shape: { id: string, zone: 1-8, ts: epoch ms }            */

const store = (() => {
  const LS_KEY = 'site-tracker-entries-v1';
  let db = null;
  let useLS = false;

  function lsRead() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); }
    catch (e) { return []; }
  }
  function lsWrite(list) {
    localStorage.setItem(LS_KEY, JSON.stringify(list));
  }

  function idbOpen() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('site-tracker', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('entries', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function idbTx(mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('entries', mode);
      const os = tx.objectStore('entries');
      const out = fn(os);
      tx.oncomplete = () => resolve(out && out.result !== undefined ? out.result : undefined);
      tx.onerror = () => reject(tx.error);
      if (out && typeof out === 'object' && 'onsuccess' in out) {
        out.onsuccess = () => resolve(out.result);
      }
    });
  }

  return {
    async init() {
      if (typeof indexedDB === 'undefined') { useLS = true; return; }
      try { db = await idbOpen(); }
      catch (e) { useLS = true; }
    },
    async all() {
      if (useLS) return lsRead();
      return idbTx('readonly', os => os.getAll());
    },
    async add(entry) {
      if (useLS) { const l = lsRead(); l.push(entry); lsWrite(l); return; }
      return idbTx('readwrite', os => os.put(entry));
    },
    async remove(id) {
      if (useLS) { lsWrite(lsRead().filter(e => e.id !== id)); return; }
      return idbTx('readwrite', os => os.delete(id));
    },
    async clear() {
      if (useLS) { lsWrite([]); return; }
      return idbTx('readwrite', os => os.clear());
    }
  };
})();

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

/* ---------- UI (browser only) ---------- */

if (typeof document !== 'undefined') {
  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));

  let entries = [];
  let pendingZone = null;
  let pendingTs = null;
  let toastTimer = null;
  let deferredInstall = null;

  async function refresh() {
    entries = await store.all();
    render();
  }

  function render() {
    const last = lastEntry(entries);
    const next = suggestedNext(entries);

    /* status card */
    $('#lastSummary').textContent = last
      ? 'Zone ' + last.zone + ' · ' + formatWhen(last.ts)
      : 'No entries yet';
    $('#nextSummary').textContent = 'Zone ' + next + ' — ' + ZONE_NAMES[next];

    /* map states */
    $$('#bodyMap .zone').forEach(g => {
      const z = Number(g.dataset.zone);
      g.classList.toggle('last', !!last && z === last.zone);
      g.classList.toggle('suggested', z === next);
    });

    /* history */
    const list = $('#historyList');
    list.innerHTML = '';
    const sorted = sortDesc(entries);
    $('#historyEmpty').hidden = sorted.length > 0;
    $('#undoLastBtn').hidden = sorted.length === 0;
    for (const e of sorted) {
      const li = document.createElement('li');
      const left = document.createElement('span');
      left.className = 'h-zone';
      left.textContent = 'Zone ' + e.zone + ' — ' + ZONE_NAMES[e.zone];
      const right = document.createElement('span');
      right.className = 'h-when';
      right.textContent = formatWhen(e.ts);
      li.appendChild(left);
      li.appendChild(right);
      list.appendChild(li);
    }
  }

  /* ----- log sheet ----- */
  function openSheet(zone) {
    pendingZone = zone;
    pendingTs = Date.now();
    $('#sheetTitle').textContent = 'Log Zone ' + zone;
    $('#sheetZoneName').textContent = ZONE_NAMES[zone];
    $('#sheetTime').textContent = formatWhen(pendingTs);
    $('#sheetBackdrop').hidden = false;
  }
  function closeSheet() {
    $('#sheetBackdrop').hidden = true;
    pendingZone = null;
  }
  async function savePending() {
    if (pendingZone === null) return;
    const entry = { id: makeId(), zone: pendingZone, ts: pendingTs };
    closeSheet();
    await store.add(entry);
    await refresh();
    showToast('Logged Zone ' + entry.zone + ' — ' + ZONE_NAMES[entry.zone], entry.id);
  }

  /* ----- toast with undo ----- */
  function showToast(text, undoId) {
    $('#toastText').textContent = text;
    const undoBtn = $('#toastUndo');
    undoBtn.hidden = !undoId;
    undoBtn.onclick = async () => {
      if (undoId) await store.remove(undoId);
      hideToast();
      await refresh();
    };
    $('#toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 6000);
  }
  function hideToast() { $('#toast').hidden = true; }

  /* ----- downloads ----- */
  function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function stamp() {
    return new Date().toISOString().slice(0, 10);
  }

  /* ----- wiring ----- */
  function wire() {
    $$('#bodyMap .zone').forEach(g => {
      const open = () => openSheet(Number(g.dataset.zone));
      g.addEventListener('click', open);
      g.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); }
      });
    });

    $('#sheetCancel').addEventListener('click', closeSheet);
    $('#sheetSave').addEventListener('click', savePending);
    $('#sheetBackdrop').addEventListener('click', ev => {
      if (ev.target === ev.currentTarget) closeSheet();
    });

    $$('.tab').forEach(tab => {
      tab.addEventListener('click', () => {
        $$('.tab').forEach(t => t.classList.toggle('active', t === tab));
        $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + tab.dataset.view));
      });
    });

    $('#undoLastBtn').addEventListener('click', async () => {
      const last = lastEntry(entries);
      if (!last) return;
      await store.remove(last.id);
      await refresh();
      showToast('Removed Zone ' + last.zone + ' entry', null);
    });

    $('#exportCsvBtn').addEventListener('click', () =>
      download('site-tracker-log-' + stamp() + '.csv', entriesToCSV(entries), 'text/csv'));
    $('#exportJsonBtn').addEventListener('click', () =>
      download('site-tracker-log-' + stamp() + '.json', entriesToJSON(entries), 'application/json'));

    /* erase-all with confirm */
    $('#eraseBtn').addEventListener('click', () => {
      $('#modalText').textContent = 'Erase every logged entry from this device? This cannot be undone.';
      $('#modalBackdrop').hidden = false;
    });
    $('#modalCancel').addEventListener('click', () => { $('#modalBackdrop').hidden = true; });
    $('#modalOk').addEventListener('click', async () => {
      $('#modalBackdrop').hidden = true;
      await store.clear();
      await refresh();
      showToast('All entries erased', null);
    });

    /* welcome (first open only) */
    let welcomed = false;
    try { welcomed = localStorage.getItem('site-tracker-welcomed') === '1'; } catch (e) { welcomed = true; }
    if (!welcomed) $('#welcomeBackdrop').hidden = false;
    $('#welcomeStart').addEventListener('click', () => {
      try { localStorage.setItem('site-tracker-welcomed', '1'); } catch (e) { /* private mode */ }
      $('#welcomeBackdrop').hidden = true;
    });

    /* install prompt (Android Chrome); iOS uses Share -> Add to Home Screen */
    window.addEventListener('beforeinstallprompt', ev => {
      ev.preventDefault();
      deferredInstall = ev;
      $('#installBlock').hidden = false;
    });
    $('#installBtn').addEventListener('click', async () => {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      await deferredInstall.userChoice;
      deferredInstall = null;
      $('#installBlock').hidden = true;
    });
  }

  /* ----- service worker: offline shell ----- */
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* app still works online */ });
    });
  }

  store.init().then(() => { wire(); refresh(); });
}

/* Exported for the node-based logic test; ignored by browsers. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    ZONE_NAMES, ROTATION, nextZoneAfter, sortDesc,
    lastEntry, suggestedNext, entriesToCSV, entriesToJSON
  };
}
