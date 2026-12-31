// ============================================================
//  APP.JS — Main application logic
// ============================================================

let activeUser = null;
let currentView = 'mine';
let currentDisplay = 'table';
let allFilaments = [];
let filamentsReady = false;
let appSettings = {};
let editingId = null;
let toastTimer = null;
let estimatorFilaments = [];
let fairItems = [];
let fairLoaded = false;
let fairDisplay = 'grid';
let fairGroupFilter = null;
let editingFairId = null;
let fairPhotoData = '';
let fairColorRows = [];
let fairColorsQtyMode = false;
let fairModalAddingVariant = false;
let fairSortable = null;
let events = [];
let eventItems = [];
let eventsDataLoaded = false;
let currentEventSelectId = null;
let eventGroupFilter = null;

// ---- Theme ----

function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function updateThemeIcons() {
  const dark = currentTheme() === 'dark';
  document.querySelectorAll('.theme-icon-sun').forEach(el => el.classList.toggle('hidden', dark));
  document.querySelectorAll('.theme-icon-moon').forEach(el => el.classList.toggle('hidden', !dark));
}

function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('theme', next); } catch (e) {}
  updateThemeIcons();
}

// ---- Bootstrap ----

window.addEventListener('DOMContentLoaded', () => {
  updateThemeIcons();
  buildFairCategoryChecks();
  buildFilamentTypeOptions();
  if (!CONFIG.scriptUrl || CONFIG.scriptUrl === 'YOUR_SCRIPT_URL_HERE') {
    showSetupWarning();
    return;
  }
  buildUserButtons();
});

function showSetupWarning() {
  document.getElementById('user-select-screen').innerHTML = `
    <div style="display:flex;align-items:center;justify-content:center;min-height:100vh;padding:2rem">
      <div style="background:white;border-radius:14px;border:0.5px solid rgba(0,0,0,0.1);padding:2.5rem 3rem;max-width:480px;width:100%;text-align:center">
        <div style="font-size:32px;margin-bottom:1rem">&#9881;</div>
        <h2 style="font-size:18px;font-weight:600;margin-bottom:.5rem">Setup needed</h2>
        <p style="color:#6b6b6b;font-size:14px">Open <code>js/config.js</code> and fill in your scriptUrl and user names.</p>
      </div>
    </div>`;
}

function buildUserButtons() {
  const container = document.getElementById('user-buttons');
  CONFIG.users.forEach(user => {
    const btn = document.createElement('button');
    btn.className = 'user-btn';
    const initials = user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    btn.innerHTML = `<div class="user-avatar" style="background:${user.color}">${initials}</div><span>${user.name}</span>`;
    btn.onclick = () => selectUser(user);
    container.appendChild(btn);
  });
}

async function selectUser(user) {
  activeUser = user;
  filamentsReady = false;
  try { localStorage.setItem('lastUser', user.name); } catch (e) {}
  document.getElementById('user-select-screen').classList.add('hidden');
  document.getElementById('app-screen').classList.remove('hidden');
  const initials = user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  document.getElementById('active-user-badge').innerHTML = `
    <span style="display:inline-flex;align-items:center;gap:6px">
      <span style="width:18px;height:18px;border-radius:50%;background:${user.color};display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:600;color:white">${initials}</span>
      ${user.name}
    </span>`;
  const loaded = await loadData();
  if (activeUser !== user) return;
  filamentsReady = loaded;
  if (currentView === 'scan' || (loaded && location.hash === '#scan')) switchView('scan');
}

function switchUser() {
  activeUser = null; allFilaments = []; filamentsReady = false;
  document.getElementById('app-screen').classList.add('hidden');
  document.getElementById('user-select-screen').classList.remove('hidden');
  document.getElementById('search').value = '';
  document.getElementById('filter-type').value = '';
  currentDisplay = 'table';
  switchView('mine');
}

// ---- Filament types ----
// The dropdown list is stored in the "Filament Types" tab and editable from the
// add-spool window. This is the starting list, used until the sheet's list loads.

let FILAMENT_TYPES = [
  'PLA Basic', 'PLA Basic Gradient', 'PLA Matte', 'PLA Silk', 'PLA Silk+', 'PLA Silk Multi-Color',
  'PLA-CF', 'PLA Tough+', 'PLA Translucent', 'PLA Metal', 'PLA Marble', 'PLA Galaxy',
  'PLA Sparkle', 'PLA Glow', 'PLA Wood', 'PETG Basic', 'PETG HF', 'PETG-CF', 'PETG', 'ABS',
  'TPU 95A HF', 'TPU 90A', 'TPU 85A', 'TPU', 'ASA', 'Other'
];

// A spool can carry a type that was later removed from the list; keep it
// selectable in the form so editing that spool doesn't blank its type.
function ensureTypeOption(type) {
  const sel = document.getElementById('f-type');
  if (!type || Array.from(sel.options).some(o => o.value === type)) return;
  const opt = document.createElement('option');
  opt.textContent = type;
  sel.appendChild(opt);
}

function pruneTypeOptions() {
  Array.from(document.getElementById('f-type').options).forEach(o => { if (!FILAMENT_TYPES.includes(o.value)) o.remove(); });
}

function buildFilamentTypeOptions() {
  const formSel = document.getElementById('f-type');
  const filterSel = document.getElementById('filter-type');
  const keepForm = formSel.value;
  const keepFilter = filterSel.value;
  const opts = FILAMENT_TYPES.map(t => `<option>${esc(t)}</option>`).join('');
  formSel.innerHTML = opts;
  filterSel.innerHTML = '<option value="">All types</option>' + opts;
  if (editingId) ensureTypeOption(keepForm);
  formSel.value = keepForm && Array.from(formSel.options).some(o => o.value === keepForm) ? keepForm : FILAMENT_TYPES[0];
  filterSel.value = FILAMENT_TYPES.includes(keepFilter) ? keepFilter : '';
}

async function loadFilamentTypes() {
  try {
    await Sheets.typesEnsure();
    const list = await Sheets.typesRead();
    if (list.length) {
      FILAMENT_TYPES = list;
      buildFilamentTypeOptions();
      renderTypeManager();
    }
  } catch (e) {
    // keep the built-in list; adding spools still works
  }
}

function insertFilamentType(label) {
  if (FILAMENT_TYPES.includes(label)) return;
  const other = FILAMENT_TYPES.filter(t => t === 'Other');
  FILAMENT_TYPES = FILAMENT_TYPES.filter(t => t !== 'Other').concat([label], other);
}

function showNewTypeInput() {
  document.getElementById('f-type-new').classList.remove('hidden');
  const input = document.getElementById('f-type-new-name');
  input.value = '';
  input.focus();
}

function hideNewTypeInput() {
  document.getElementById('f-type-new').classList.add('hidden');
}

// Creates the type right away and selects it for the spool being edited.
async function addNewType() {
  const label = document.getElementById('f-type-new-name').value.trim();
  if (!label) return;
  const btn = document.getElementById('f-type-new-btn');
  btn.disabled = true;
  try {
    const res = await Sheets.typesCreate(label);
    insertFilamentType(res.label);
    buildFilamentTypeOptions();
    document.getElementById('f-type').value = res.label;
    renderTypeManager();
    hideNewTypeInput();
    showToast(res.existing ? `"${res.label}" already exists, selected it for you.` : `Type "${res.label}" added.`, 'success');
  } catch (e) {
    showToast("Couldn't add the type: " + e.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

function openTypeManager() {
  renderTypeManager();
  document.getElementById('type-modal-overlay').classList.remove('hidden');
}

function closeTypeManager() {
  document.getElementById('type-modal-overlay').classList.add('hidden');
}

function renderTypeManager() {
  document.getElementById('type-list').innerHTML = FILAMENT_TYPES.map((t, i) => {
    const n = allFilaments.filter(f => f.type === t).length;
    return `<div class="fair-cat-row">
      <span class="fair-cat-name">${esc(t)}</span>
      <span class="fair-cat-used">${n} spool${n !== 1 ? 's' : ''}</span>
      ${t === 'Other' ? '<span class="fair-cat-lock">catch-all</span>' : `<button type="button" class="btn-delete" onclick="deleteTypeAt(${i})">Delete</button>`}
    </div>`;
  }).join('');
}

async function deleteTypeAt(i) {
  const label = FILAMENT_TYPES[i];
  if (!label || label === 'Other') return;
  const n = allFilaments.filter(f => f.type === label).length;
  const used = n ? `

${n} spool${n !== 1 ? 's use' : ' uses'} it and will keep it. It just won't be in the dropdown for new spools.` : '';
  if (!confirm(`Remove "${label}" from the list?${used}`)) return;
  try {
    await Sheets.typesDelete(label);
    FILAMENT_TYPES = FILAMENT_TYPES.filter(t => t !== label);
    buildFilamentTypeOptions();
    renderTypeManager();
    showToast('Type removed.', 'success');
  } catch (e) {
    showToast('Delete failed: ' + e.message, 'error');
  }
}

// ---- Data loading ----

async function loadData() {
  setTableLoading(true);
  loadFilamentTypes();
  try {
    await Sheets.ensureHeaders(activeUser.sheet);
    [allFilaments, appSettings] = await Promise.all([
      Sheets.readAll(CONFIG.users),
      Sheets.readSettings()
    ]);
    renderAll();
    return true;
  } catch (e) {
    showToast('Error loading data: ' + e.message, 'error');
    setTableLoading(false);
    return false;
  }
}

// ---- View & display switching ----

// The SVG Keychain Layers page asks for the active user's filaments to offer them as colors.
window.addEventListener('message', e => {
  const frame = document.getElementById('layers-frame');
  if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow || !e.data || e.data.type !== 'filaments?') return;
  const list = allFilaments.filter(f => activeUser && f._sheet === activeUser.sheet).map(({ brand, type, colorname, color, qty }) => ({ brand, type, colorname, color, qty }));
  e.source.postMessage({ type: 'filaments', list }, e.origin);
});

function switchView(view) {
  if (currentView === 'scan') closeScanView();
  currentView = view;
  document.querySelectorAll('.view-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  const addBtn = document.getElementById('add-btn');
  const addFairBtn = document.getElementById('add-fair-btn');
  const eventSelect = document.getElementById('event-select');
  const newEventBtn = document.getElementById('new-event-btn');
  const renameEventBtn = document.getElementById('rename-event-btn');
  const deleteEventBtn = document.getElementById('delete-event-btn');
  const isEstimator = view === 'estimator';
  const isFair = view === 'fair';
  const isEvents = view === 'events';
  const isPapel = view === 'papel';
  const isLayers = view === 'layers';
  const isTool = isPapel || isLayers;
  const isScan = view === 'scan';
  // The keychain tools are full pages of their own: they get the whole width and none of the toolbar.
  document.getElementById('papel-view').classList.toggle('hidden', !isPapel);
  document.getElementById('layers-view').classList.toggle('hidden', !isLayers);
  document.getElementById('scan-view').classList.toggle('hidden', !isScan);
  document.getElementById('main-toolbar').classList.toggle('hidden', isTool || isScan);
  document.querySelector('main').classList.toggle('main-tool', isTool);
  if (isTool || isScan) {
    const frame = isTool ? document.getElementById(isPapel ? 'papel-frame' : 'layers-frame') : null;
    if (frame && !frame.getAttribute('src')) frame.setAttribute('src', isPapel ? 'papel-picado/index.html?v=2026-11-08b' : 'keychain-layers/index.html?v=2026-12-29a');
    document.querySelector('.display-toggle').style.display = 'none';
    document.getElementById('stats-row').classList.add('hidden');
    document.getElementById('table-view').classList.add('hidden');
    document.getElementById('gallery-view').classList.add('hidden');
    document.getElementById('fair-view').classList.add('hidden');
    document.getElementById('events-view').classList.add('hidden');
    document.getElementById('estimator-view').classList.add('hidden');
    if (isScan) openScanView();
    return;
  }
  addBtn.style.display = (view === 'mine') ? '' : 'none';
  document.getElementById('scan-btn').classList.toggle('hidden', view !== 'mine');
  addFairBtn.classList.toggle('hidden', !isFair);
  eventSelect.classList.toggle('hidden', !isEvents);
  newEventBtn.classList.toggle('hidden', !isEvents);
  renameEventBtn.classList.toggle('hidden', !isEvents);
  deleteEventBtn.classList.toggle('hidden', !isEvents);
  document.querySelector('.display-toggle').style.display = (isEstimator || isFair || isEvents) ? 'none' : '';
  document.getElementById('table-view').classList.toggle('hidden', isEstimator || isFair || isEvents || currentDisplay !== 'table');
  document.getElementById('gallery-view').classList.toggle('hidden', isEstimator || isFair || isEvents || currentDisplay !== 'gallery');
  document.getElementById('fair-view').classList.toggle('hidden', !isFair);
  document.getElementById('events-view').classList.toggle('hidden', !isEvents);
  document.getElementById('estimator-view').classList.toggle('hidden', !isEstimator);
  document.getElementById('stats-row').classList.toggle('hidden', isFair || isEvents);
  document.getElementById('fair-display-toggle').classList.toggle('hidden', !isFair);
  document.getElementById('filter-type').style.display = (isEstimator || isFair || isEvents) ? 'none' : '';
  document.getElementById('filter-brand').style.display = (isEstimator || isFair || isEvents) ? 'none' : '';
  document.getElementById('search').style.display = (isEstimator || isEvents) ? 'none' : '';
  document.getElementById('search').placeholder = isFair ? 'Search models...' : 'Search color, type, location...';
  if (isEstimator) {
    renderEstimator();
    if (!fairLoaded && !estimatorModelsLoaded) loadEstimatorModels().then(populateEstimatorModels);
  } else if (isFair) {
    fairGroupFilter = null;
    if (fairLoaded) renderFair(); else loadFairData();
  } else if (isEvents) {
    eventGroupFilter = null;
    loadEventsView();
  } else {
    renderAll();
  }
}

function switchDisplay(display) {
  currentDisplay = display;
  document.getElementById('btn-table').classList.toggle('active', display === 'table');
  document.getElementById('btn-gallery').classList.toggle('active', display === 'gallery');
  document.getElementById('table-view').classList.toggle('hidden', display !== 'table');
  document.getElementById('gallery-view').classList.toggle('hidden', display !== 'gallery');
  renderAll();
}

function renderAll() {
  populateBrandFilter();
  renderStats();
  if (currentDisplay === 'table') renderTable();
  else renderGallery();
}

function switchFairDisplay(display) {
  fairDisplay = display;
  document.getElementById('fair-btn-grid').classList.toggle('active', display === 'grid');
  document.getElementById('fair-btn-list').classList.toggle('active', display === 'list');
  document.getElementById('fair-grid').classList.toggle('hidden', display !== 'grid');
  document.getElementById('fair-list-view').classList.toggle('hidden', display !== 'list');
  renderFair();
}

// ---- Brand filter ----

function populateBrandFilter() {
  const select = document.getElementById('filter-brand');
  const current = select.value;
  const brands = [...new Set(allFilaments.map(f => f.brand).filter(Boolean))].sort();
  select.innerHTML = '<option value="">All brands</option>' +
    brands.map(b => `<option${b === current ? ' selected' : ''}>${b}</option>`).join('');
}

// ---- Filtering ----

function getVisibleFilaments() {
  const q = (document.getElementById('search').value || '').toLowerCase();
  const typeFilter = document.getElementById('filter-type').value;
  const brandFilter = document.getElementById('filter-brand').value;
  const base = currentView === 'mine'
    ? allFilaments.filter(f => f._sheet === activeUser.sheet)
    : allFilaments;
  return base.filter(f => {
    const txt = [f.brand, f.type, f.colorname, f.location, f.notes, f._owner].join(' ').toLowerCase();
    return txt.includes(q) && (!typeFilter || f.type === typeFilter) && (!brandFilter || f.brand === brandFilter);
  });
}

// ---- Stock ----

// The sheet keeps the total in qty and how many of those are refills in refills.
// On screen they are always shown as two separate numbers that add up to the total.
function stockSplit(f) {
  const total = Math.max(parseInt(f.qty) || 0, 0);
  const refills = Math.min(Math.max(parseInt(f.refills) || 0, 0), total);
  return { total, refills, spools: total - refills };
}

function stockParts(s) {
  return [s.spools ? `${s.spools} with spool` : '', s.refills ? `${s.refills} refill${s.refills !== 1 ? 's' : ''}` : ''].filter(Boolean);
}

// ---- Stats ----

function renderStats() {
  const rows = getVisibleFilaments();
  const totalWeight = rows.reduce((a, f) => a + (parseFloat(f.weight) || 0), 0);
  const totalCost = rows.reduce((a, f) => a + (parseFloat(f.cost) || 0), 0);
  const stock = rows.map(stockSplit).reduce((a, s) => ({ total: a.total + s.total, refills: a.refills + s.refills, spools: a.spools + s.spools }), { total: 0, refills: 0, spools: 0 });
  const types = new Set(rows.map(f => f.type)).size;
  document.getElementById('stats-row').innerHTML = `
    <div class="stat-card"><div class="stat-label">Entries</div><div class="stat-val">${rows.length}</div></div>
    <div class="stat-card"><div class="stat-label">Total in stock</div><div class="stat-val">${stock.total}</div><div class="stat-label">${stockParts(stock).join(' + ')}</div></div>
    <div class="stat-card"><div class="stat-label">Total weight</div><div class="stat-val">${totalWeight.toLocaleString()}g</div></div>
    <div class="stat-card"><div class="stat-label">Types</div><div class="stat-val">${types}</div></div>
    <div class="stat-card"><div class="stat-label">Total cost</div><div class="stat-val">$${totalCost.toFixed(2)}</div></div>`;
}

// ---- Table view ----

function renderTable() {
  const rows = getVisibleFilaments();
  const tbody = document.getElementById('tbody');
  if (!rows.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="10">No filaments found — ${currentView === 'mine' ? 'add your first spool!' : 'try a different search.'}</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(f => {
    const pct = f.fullweight && f.weight !== '' ? Math.round((parseFloat(f.weight) / parseFloat(f.fullweight)) * 100) : null;
    const nzbd = [f.nozzle ? f.nozzle + '°C' : '', f.bed ? f.bed + '°C bed' : ''].filter(Boolean).join(' / ');
    const isOwn = f._sheet === activeUser.sheet;
    const ownerUser = CONFIG.users.find(u => u.sheet === f._sheet);
    const ownerColor = ownerUser ? ownerUser.color : '#888';
    const stock = stockSplit(f);
    return `<tr>
      <td><span style="font-weight:500;font-size:12px">${esc(f.brand)}</span><br><span class="type-badge">${esc(f.type)}</span></td>
      <td><span class="color-dot" style="background:${f.color || '#ccc'}"></span></td>
      <td>${esc(f.colorname)}</td>
      <td style="font-weight:500">${f.qty ? stock.total + ' total' : '—'}${stockParts(stock).map(t => `<br><span class="type-badge">${t}</span>`).join('')}</td>
      <td>${f.weight !== '' ? f.weight + 'g' : '—'}${pct !== null ? `<span class="weight-bar"><span class="weight-fill" style="width:${Math.min(pct,100)}%"></span></span>` : ''}</td>
      <td style="color:#6b6b6b">${nzbd || '—'}</td>
      <td>${esc(f.location || '—')}</td>
      <td>${f.cost ? '$' + parseFloat(f.cost).toFixed(2) : '—'}</td>
      <td><span class="owner-chip" style="background:${ownerColor}">${esc(f._owner)}</span></td>
      <td><div class="action-btns">
        ${isOwn ? `<button class="btn-edit" onclick="openEdit('${f.id}')">Edit</button>
        <button class="btn-delete" onclick="deleteSpool('${f.id}')">Delete</button>` : '<span style="font-size:11px;color:#aaa">View only</span>'}
      </div></td>
    </tr>`;
  }).join('');
}

// ---- Gallery view ----

function renderGallery() {
  const rows = getVisibleFilaments();
  const grid = document.getElementById('gallery-grid');
  if (!rows.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:2.5rem;color:#6b6b6b;font-size:13px">No filaments found.</div>`;
    return;
  }
  grid.innerHTML = rows.map(f => {
    const pct = f.fullweight && f.weight !== '' ? Math.round((parseFloat(f.weight) / parseFloat(f.fullweight)) * 100) : null;
    const isOwn = f._sheet === activeUser.sheet;
    const ownerUser = CONFIG.users.find(u => u.sheet === f._sheet);
    const ownerColor = ownerUser ? ownerUser.color : '#888';
    const stock = stockSplit(f);
    return `<div class="gallery-card" onclick="${isOwn ? `openEdit('${f.id}')` : ''}">
      <div class="gallery-swatch">
        <div class="gallery-swatch-inner" style="background:${f.color || '#ccc'}"></div>
        ${f.qty ? `<span class="gallery-qty-badge">x${stock.total}</span>` : ''}
        <span class="gallery-owner-dot" style="background:${ownerColor}"></span>
      </div>
      <div class="gallery-info">
        <div class="gallery-colorname">${esc(f.colorname || '—')}</div>
        <div class="gallery-type">${esc(f.brand)} · ${esc(f.type)}</div>
        ${stock.total ? `<div class="gallery-type">${stockParts(stock).join(' + ')}</div>` : ''}
        <div class="gallery-meta"><span class="gallery-weight">${f.weight !== '' ? f.weight + 'g' : ''}</span></div>
        ${pct !== null ? `<div class="gallery-wbar"><div class="gallery-wfill" style="width:${Math.min(pct,100)}%"></div></div>` : ''}
      </div>
    </div>`;
  }).join('');
}

function setTableLoading(loading) {
  if (loading) document.getElementById('tbody').innerHTML = `<tr class="loading-row"><td colspan="10">Loading your filaments...</td></tr>`;
}

// ---- ESTIMATOR ----

function renderEstimator() {
  const s = appSettings;
  document.getElementById('est-labor-rate').textContent = '$' + (parseFloat(s.labor_rate) || 0).toFixed(2);
  document.getElementById('est-machine-rate').textContent = '$' + (parseFloat(s.machine_rate) || 0).toFixed(2);
  document.getElementById('est-electricity-rate').textContent = '$' + (parseFloat(s.electricity_rate) || 0).toFixed(2);
  document.getElementById('est-tax-rate').textContent = (parseFloat(s.tax_rate) || 0).toFixed(2) + '%';
  document.getElementById('est-profit-margin').textContent = (parseFloat(s.profit_margin) || 0).toFixed(0) + '%';
  populateEstimatorModels();
  renderEstimatorFilaments();
  calculateEstimate();
}

// ---- Estimator: start from a saved model ----
// Picking a model fills the print time and the filament rows (its "Filaments used"
// list, matched to your spools by type + color name) and spreads its total weight
// evenly across them. Filaments that can't be matched use your average cost per gram.

let estimatorModelId = '';
let estimatorModelsLoaded = false;
const EST_AVG_ID = '__avg__';

// Reads only the models (not events/categories) so the dropdown fills quickly.
// fairLoaded stays false, so opening Models later still does its full load.
async function loadEstimatorModels() {
  try {
    await Sheets.fairEnsure(CONFIG.fairSheet);
    fairItems = await Sheets.fairRead(CONFIG.fairSheet);
  } catch (e) {
    showToast("Couldn't load your models: " + e.message, 'error');
  }
  estimatorModelsLoaded = true;
}

function populateEstimatorModels() {
  const sel = document.getElementById('est-model');
  const items = fairItems
    .filter(f => parseFloat(f.printMinutes) > 0 || parseFloat(f.weightG) > 0)
    .map(f => ({ id: f.id, label: f.variant ? `${(f.model || '').trim()} — ${f.variant}` : (f.model || '').trim() }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const loading = !fairLoaded && !estimatorModelsLoaded;
  const empty = loading ? 'Loading models...' : items.length ? 'Select a model...' : 'No models have a print time or weight yet';
  sel.disabled = loading;
  sel.innerHTML = `<option value="">${empty}</option>` + items.map(i => `<option value="${escAttr(i.id)}">${esc(i.label)}</option>`).join('');
  sel.value = items.some(i => i.id === estimatorModelId) ? estimatorModelId : '';
  if (!sel.value) estimatorModelId = '';
}

function averageCostPerGram() {
  const costs = allFilaments.map(f => parseFloat(f.cost)).filter(c => c > 0);
  return costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length / 1000 : 0;
}

function findSpoolByColorName(name) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  return allFilaments.find(f => [f.type, f.colorname].filter(Boolean).join(' ').trim().toLowerCase() === key && parseFloat(f.cost) > 0) || null;
}

function applyEstimatorModel(id) {
  estimatorModelId = id || '';
  const hint = document.getElementById('est-model-hint');
  const f = fairItems.find(x => x.id === id);
  if (!f) { hint.classList.add('hidden'); calculateEstimate(); return; }

  const minutes = parseFloat(f.printMinutes) || 0;
  document.getElementById('est-hours').value = minutes > 0 ? Math.round(minutes / 60 * 100) / 100 : '';

  const colors = parseFairColors(f).items.filter(c => c.name);
  const total = parseFloat(f.weightG) || 0;
  const rows = colors.length ? colors : (total > 0 ? [{ name: '' }] : []);
  const share = rows.length && total > 0 ? Math.round(total / rows.length * 100) / 100 : '';
  let estimated = 0;
  estimatorFilaments = rows.map(c => {
    const spool = findSpoolByColorName(c.name);
    if (spool) return { filamentId: spool.id, weight: share };
    estimated++;
    return { filamentId: EST_AVG_ID, weight: share, label: c.name };
  });
  renderEstimatorFilaments();

  const parts = [minutes > 0 ? `Print time ${fairDurationLabel(minutes)}` : 'No print time saved'];
  parts.push(total > 0
    ? `weight ${fairWeightLabel(total)}${rows.length > 1 ? ` split evenly across ${rows.length} filaments` : ''}`
    : 'no weight saved');
  if (estimated) parts.push(`${estimated} filament${estimated !== 1 ? 's' : ''} priced at your average cost per gram`);
  hint.textContent = parts.join(' · ') + '.';
  hint.classList.remove('hidden');
  calculateEstimate();
}

function renderEstimatorFilaments() {
  const container = document.getElementById('est-filaments-list');
  container.innerHTML = estimatorFilaments.map((ef, i) => {
    const options = allFilaments
      .filter((f, idx, arr) => arr.findIndex(x => x.brand === f.brand && x.type === f.type && x.colorname === f.colorname) === idx)
      .map(f => `<option value="${f.id}" ${ef.filamentId === f.id ? 'selected' : ''}>${f.brand} — ${f.type} — ${f.colorname}</option>`)
      .join('');
    return `<div class="est-filament-row" style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
      <select style="flex:1;font-size:12px" onchange="updateEstFilament(${i},'filamentId',this.value);calculateEstimate()">
        <option value="">Select filament...</option>
        <option value="${EST_AVG_ID}" ${ef.filamentId === EST_AVG_ID ? 'selected' : ''}>Average of my spools (estimate)</option>${options}
      </select>
      <input type="number" placeholder="Weight (g)" min="0" value="${ef.weight||''}" style="width:110px;font-size:12px"
        onchange="updateEstFilament(${i},'weight',this.value);calculateEstimate()"
        oninput="updateEstFilament(${i},'weight',this.value);calculateEstimate()">
      <button class="btn-delete" style="padding:4px 8px;font-size:11px" onclick="removeEstFilament(${i})">✕</button>
    </div>`;
  }).join('');
}

function addEstFilament() {
  estimatorFilaments.push({ filamentId: '', weight: '' });
  renderEstimatorFilaments();
}

function removeEstFilament(i) {
  estimatorFilaments.splice(i, 1);
  renderEstimatorFilaments();
  calculateEstimate();
}

function updateEstFilament(i, key, val) {
  estimatorFilaments[i][key] = val;
}

function priceCompareHtml(estimatedTotal, fmt) {
  const model = estimatorModelId ? fairItems.find(f => f.id === estimatorModelId) : null;
  if (!model) return '';
  const listed = parseFloat(model.price) || 0;
  if (!(listed > 0)) return `<div class="est-breakdown-row" style="color:var(--text-muted)"><span>No price set for this model in HQ</span><span></span></div>`;
  const diff = listed - estimatedTotal;
  const color = diff >= 0 ? 'var(--success-text)' : 'var(--danger-text)';
  return `<div class="est-divider"></div>
    <div class="est-breakdown-row"><span>Your price in HQ</span><span>${fmt(listed)}</span></div>
    <div class="est-breakdown-row"><span>vs. estimated total</span><span style="color:${color}">${diff >= 0 ? '+' : '-'}${fmt(Math.abs(diff))}</span></div>`;
}

function calculateEstimate() {
  const hours = parseFloat(document.getElementById('est-hours').value) || 0;
  const s = appSettings;
  const laborRate = parseFloat(s.labor_rate) || 0;
  const machineRate = parseFloat(s.machine_rate) || 0;
  const electricityRate = parseFloat(s.electricity_rate) || 0;
  const taxRate = parseFloat(s.tax_rate) || 0;
  const profitMargin = parseFloat(s.profit_margin) || 0;

  let filamentCost = 0;
  let filamentDetails = [];
  estimatorFilaments.forEach(ef => {
    const grams = parseFloat(ef.weight) || 0;
    if (ef.filamentId === EST_AVG_ID) {
      if (grams > 0) {
        const cost = averageCostPerGram() * grams;
        filamentCost += cost;
        filamentDetails.push({ name: ef.label ? `${ef.label} (avg. cost)` : 'Average spool cost (estimate)', grams, cost });
      }
      return;
    }
    const fil = allFilaments.find(f => f.id === ef.filamentId);
    if (fil && grams > 0) {
      const costPerG = (parseFloat(fil.cost) || 0) / 1000;
      const cost = costPerG * grams;
      filamentCost += cost;
      filamentDetails.push({ name: `${fil.brand} ${fil.colorname}`, grams, cost });
    }
  });

  const laborCost = hours * laborRate;
  const machineCost = hours * machineRate;
  const electricityCost = hours * electricityRate;
  const subtotal = filamentCost + laborCost + machineCost + electricityCost;
  const profit = subtotal * (profitMargin / 100);
  const beforeTax = subtotal + profit;
  const tax = beforeTax * (taxRate / 100);
  const total = beforeTax + tax;

  const fmt = n => '$' + n.toFixed(2);

  let filamentRows = filamentDetails.map(d =>
    `<div class="est-breakdown-row"><span>${esc(d.name)} (${d.grams}g)</span><span>${fmt(d.cost)}</span></div>`
  ).join('');

  if (filamentDetails.length === 0) {
    filamentRows = `<div class="est-breakdown-row" style="color:#aaa"><span>No filaments selected</span><span>$0.00</span></div>`;
  }

  document.getElementById('est-breakdown').innerHTML = `
    <div class="est-section-label">Filament</div>
    ${filamentRows}
    <div class="est-section-label" style="margin-top:10px">Time (${hours.toFixed(1)} hrs)</div>
    <div class="est-breakdown-row"><span>Labor @ ${fmt(laborRate)}/hr</span><span>${fmt(laborCost)}</span></div>
    <div class="est-breakdown-row"><span>Machine @ ${fmt(machineRate)}/hr</span><span>${fmt(machineCost)}</span></div>
    <div class="est-breakdown-row"><span>Electricity @ ${fmt(electricityRate)}/hr</span><span>${fmt(electricityCost)}</span></div>
    <div class="est-divider"></div>
    <div class="est-breakdown-row"><span>Subtotal</span><span>${fmt(subtotal)}</span></div>
    <div class="est-breakdown-row"><span>Profit (${profitMargin}%)</span><span>${fmt(profit)}</span></div>
    <div class="est-breakdown-row"><span>Tax (${taxRate}%)</span><span>${fmt(tax)}</span></div>
    <div class="est-divider"></div>
    <div class="est-total-row"><span>Total price</span><span>${fmt(total)}</span></div>
    ${priceCompareHtml(total, fmt)}
  `;
}

// ---- FAIR ITEMS ----
// Shared list, editable by anyone — no owner restriction.

async function loadFairData() {
  setFairLoading();
  loadFairCategories();
  try {
    await Promise.all([
      Sheets.fairEnsure(CONFIG.fairSheet).then(async () => { fairItems = await Sheets.fairRead(CONFIG.fairSheet); }),
      eventsDataLoaded ? Promise.resolve() : loadEventsData(CONFIG.fairSheet)
    ]);
    fairLoaded = true;
    renderFair();
  } catch (e) {
    document.getElementById('fair-grid').innerHTML = '';
    document.getElementById('fair-tbody').innerHTML = '';
    showToast('Error loading fair items: ' + e.message, 'error');
  }
}

function setFairLoading() {
  document.getElementById('fair-grid').innerHTML = `<div class="fair-empty">Loading models...</div>`;
  document.getElementById('fair-tbody').innerHTML = `<tr class="loading-row"><td colspan="7">Loading models...</td></tr>`;
}

function getVisibleFairItems() {
  const q = (document.getElementById('search').value || '').toLowerCase();
  let items = fairItems;
  if (fairGroupFilter !== null) {
    items = items.filter(f => (f.model || '').trim() === fairGroupFilter);
  }
  return items.filter(f => (f.model + ' ' + f.variant + ' ' + f.license).toLowerCase().includes(q));
}

// Groups items sharing the same (trimmed) model name — used to collapse
// multi-variant models (e.g. many keychain colors) into one card/row.
// Groups are sorted by the lowest sortOrder among their items, so drag
// reordering (which writes sortOrder) determines the display order.
function groupFairItems(items) {
  const map = new Map();
  items.forEach(f => {
    const key = (f.model || '').trim();
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(f);
  });
  return [...map.entries()]
    .map(([model, groupItems]) => ({
      model, items: groupItems,
      order: Math.min(...groupItems.map(f => parseFloat(f.sortOrder) || 0))
    }))
    .sort((a, b) => a.order - b.order);
}

function openFairGroup(model) {
  fairGroupFilter = model;
  document.getElementById('search').value = '';
  renderFair();
}

function closeFairGroup() {
  fairGroupFilter = null;
  renderFair();
}

// Public catalog categories. This is the fallback shown until the real list is
// loaded from the "Fair Categories" tab (see loadFairCategories), which can be
// edited from the model window.
let FAIR_CATEGORIES = [
  { key: 'keychains', label: 'Keychains' },
  { key: 'jewelry', label: 'Jewelry' },
  { key: 'figurines', label: 'Figurines' },
  { key: 'fidget', label: 'Fidget toys' },
  { key: 'misc', label: 'Misc' }
];

function buildFairCategoryChecks() {
  const box = document.getElementById('ff-categories');
  const keep = Array.from(box.querySelectorAll('input:checked')).map(el => el.value);
  box.innerHTML = FAIR_CATEGORIES.map(c =>
    `<label class="fair-qty-toggle-label"><input type="checkbox" value="${escAttr(c.key)}"> ${esc(c.label)}</label>`).join('');
  setFairCategoryChecks(keep);
}

async function loadFairCategories() {
  try {
    await Sheets.categoriesEnsure();
    const list = await Sheets.categoriesRead();
    if (list.length) {
      FAIR_CATEGORIES = list;
      buildFairCategoryChecks();
      renderCategoryManager();
    }
  } catch (e) {
    // keep the built-in list; the model window still works
  }
}

function insertFairCategory(cat) {
  if (FAIR_CATEGORIES.some(c => c.key === cat.key)) return;
  const misc = FAIR_CATEGORIES.filter(c => c.key === 'misc');
  FAIR_CATEGORIES = FAIR_CATEGORIES.filter(c => c.key !== 'misc').concat([cat], misc);
}

function showNewCategoryInput() {
  document.getElementById('ff-cat-new').classList.remove('hidden');
  const input = document.getElementById('ff-cat-new-name');
  input.value = '';
  input.focus();
}

function hideNewCategoryInput() {
  document.getElementById('ff-cat-new').classList.add('hidden');
}

// Creates the category right away and ticks it for the model being edited.
async function addNewCategory() {
  const input = document.getElementById('ff-cat-new-name');
  const label = input.value.trim();
  if (!label) return;
  const btn = document.getElementById('ff-cat-new-btn');
  btn.disabled = true;
  try {
    const res = await Sheets.categoriesCreate(label);
    insertFairCategory({ key: res.key, label: res.label });
    buildFairCategoryChecks();
    setFairCategoryChecks(getFairCategoryChecks().split(',').concat(res.key));
    renderCategoryManager();
    hideNewCategoryInput();
    showToast(res.existing ? `"${res.label}" already exists, ticked it for you.` : `Category "${res.label}" added.`, 'success');
  } catch (e) {
    showToast("Couldn't add the category: " + e.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

// Number of models (groups) currently using a category; models with none count as Misc.
function fairCategoryUsage(key) {
  const names = new Set(fairItems.map(f => (f.model || '').trim()));
  let n = 0;
  names.forEach(name => {
    const cats = fairGroupCategories(name).split(',').filter(Boolean);
    if (key === 'misc' ? (!cats.length || cats.includes('misc')) : cats.includes(key)) n++;
  });
  return n;
}

function openCategoryManager() {
  renderCategoryManager();
  document.getElementById('fair-cat-modal-overlay').classList.remove('hidden');
}

function closeCategoryManager() {
  document.getElementById('fair-cat-modal-overlay').classList.add('hidden');
}

function renderCategoryManager() {
  const list = document.getElementById('fair-cat-list');
  list.innerHTML = FAIR_CATEGORIES.map(c => {
    const n = fairCategoryUsage(c.key);
    return `<div class="fair-cat-row">
      <span class="fair-cat-name">${esc(c.label)}</span>
      <span class="fair-cat-used">${n} model${n !== 1 ? 's' : ''}</span>
      <button type="button" class="btn-edit" onclick="renameCategory('${escAttr(c.key)}')">Rename</button>
      ${c.key === 'misc' ? '<span class="fair-cat-lock">catch-all</span>' : `<button type="button" class="btn-delete" onclick="deleteCategory('${escAttr(c.key)}')">Delete</button>`}
    </div>`;
  }).join('');
}

async function renameCategory(key) {
  const cat = FAIR_CATEGORIES.find(c => c.key === key);
  if (!cat) return;
  const input = prompt('Rename category:', cat.label);
  if (input === null) return;
  const label = input.trim();
  if (!label || label === cat.label) return;
  if (FAIR_CATEGORIES.some(c => c.key !== key && c.label.toLowerCase() === label.toLowerCase())) {
    showToast(`There's already a category called "${label}".`, 'error');
    return;
  }
  try {
    await Sheets.categoriesUpdate(key, label);
    cat.label = label;
    buildFairCategoryChecks();
    renderCategoryManager();
    showToast('Category renamed.', 'success');
  } catch (e) {
    showToast('Rename failed: ' + e.message, 'error');
  }
}

async function deleteCategory(key) {
  const cat = FAIR_CATEGORIES.find(c => c.key === key);
  if (!cat || key === 'misc') return;
  const n = fairCategoryUsage(key);
  const used = n ? `

${n} model${n !== 1 ? 's use' : ' uses'} it and will lose this category (models with no category show under Misc).` : '';
  if (!confirm(`Delete the category "${cat.label}"?${used}`)) return;
  try {
    await Sheets.categoriesDelete(CONFIG.fairSheet, key);
    FAIR_CATEGORIES = FAIR_CATEGORIES.filter(c => c.key !== key);
    fairItems.forEach(f => { f.categories = normFairCategories(f.categories); });
    buildFairCategoryChecks();
    renderCategoryManager();
    showToast('Category deleted.', 'success');
  } catch (e) {
    showToast('Delete failed: ' + e.message, 'error');
  }
}

// Canonical form: known keys only, in list order, comma-separated.
function normFairCategories(value) {
  const keys = Array.isArray(value) ? value : String(value || '').split(',').map(s => s.trim());
  return FAIR_CATEGORIES.filter(c => keys.includes(c.key)).map(c => c.key).join(',');
}

function setFairCategoryChecks(value) {
  const keys = normFairCategories(value).split(',');
  document.querySelectorAll('#ff-categories input').forEach(el => { el.checked = keys.includes(el.value); });
}

function getFairCategoryChecks() {
  return normFairCategories(Array.from(document.querySelectorAll('#ff-categories input:checked')).map(el => el.value));
}

function fairGroupCategories(name) {
  const keys = new Set();
  fairItems.filter(f => (f.model || '').trim() === name)
    .forEach(f => normFairCategories(f.categories).split(',').filter(Boolean).forEach(k => keys.add(k)));
  return normFairCategories(Array.from(keys));
}

// Variants of a model share their categories, so after any save the chosen
// categories are copied onto every variant in the group.
async function syncGroupCategories(model, categories) {
  const group = fairItems.filter(f => (f.model || '').trim() === model);
  if (group.length < 2 || group.every(f => normFairCategories(f.categories) === categories)) return;
  await Sheets.fairSetCategories(CONFIG.fairSheet, [{ model, categories }]);
  group.forEach(f => { f.categories = categories; });
}

function fairModelCount(name) {
  return fairItems.filter(f => (f.model || '').trim() === name).length;
}

// Groups are just rows sharing a model name, so every rename goes through here:
// it renames all rows at once and can never split a group apart.
async function applyFairRename(oldKey, newKey) {
  await Sheets.fairRenameModel(CONFIG.fairSheet, oldKey, newKey);
  fairItems.forEach(f => { if ((f.model || '').trim() === oldKey) f.model = newKey; });
  if (fairGroupFilter === oldKey) fairGroupFilter = newKey;
  if (eventGroupFilter === oldKey) eventGroupFilter = newKey;
}

function fairRenameConfirmText(oldKey, newKey) {
  const count = fairModelCount(oldKey);
  const existing = fairModelCount(newKey);
  let text = count > 1
    ? `Rename all ${count} variants of "${oldKey}" to "${newKey}"?`
    : `Rename "${oldKey}" to "${newKey}"?`;
  if (existing > 0) text += `\n\n"${newKey}" already exists (${existing} item${existing !== 1 ? 's' : ''}), so these will be grouped together with it.`;
  return text;
}

async function renameFairGroupPrompt() {
  if (fairGroupFilter === null) return;
  const oldKey = fairGroupFilter;
  const count = fairModelCount(oldKey);
  const input = prompt(`Rename "${oldKey}" (applies to all ${count} variant${count !== 1 ? 's' : ''}):`, oldKey);
  if (input === null) return;
  const newKey = input.trim();
  if (!newKey || newKey === oldKey) return;
  if (fairModelCount(newKey) > 0 && !confirm(fairRenameConfirmText(oldKey, newKey))) return;
  try {
    await applyFairRename(oldKey, newKey);
    renderFair();
    showToast('Renamed!', 'success');
  } catch (e) {
    showToast('Rename failed: ' + e.message, 'error');
  }
}

function renderFair() {
  renderFairBreadcrumb();
  if (fairGroupFilter === null) renderFairStats();
  if (fairDisplay === 'list') renderFairList();
  else renderFairGrid();
}

function renderFairBreadcrumb() {
  const bar = document.getElementById('fair-breadcrumb');
  const statsRow = document.getElementById('fair-stats-row');
  const addBtn = document.getElementById('add-fair-btn');
  if (fairGroupFilter === null) {
    bar.classList.add('hidden');
    statsRow.classList.remove('hidden');
    addBtn.textContent = '+ Add model';
    return;
  }
  statsRow.classList.add('hidden');
  bar.classList.remove('hidden');
  addBtn.textContent = '+ Add variant';
  const items = fairItems.filter(f => (f.model || '').trim() === fairGroupFilter);
  const totalPrinted = items.reduce((a, f) => a + (parseInt(f.printed) || 0), 0);
  document.getElementById('fair-breadcrumb-title').innerHTML =
    `<strong>${esc(fairGroupFilter)}</strong><span class="fair-breadcrumb-meta">${items.length} variant${items.length !== 1 ? 's' : ''} &middot; ${totalPrinted} in stock</span>`;
}

// Colors are stored as { mode: 'qty'|'info', items: [{name,hex,qty}] }.
// 'qty' means each row is a real stock count that sums into Stock (e.g. "5
// red, 3 blue keychains"); 'info' means the list is just which filaments
// went into this item (e.g. "this ghost lamp uses white + black PLA") and
// never touches Stock. Whether an item is a variant is unrelated to this —
// a variant can be multi-filament-but-single-stock just like a standalone
// model can. Older saved data was a bare array with no mode, so it's
// inferred from whether any row had a qty.
function parseFairColors(f) {
  if (!f.colors) return { mode: 'info', items: [] };
  try {
    const parsed = JSON.parse(f.colors);
    if (Array.isArray(parsed)) {
      const hasQty = parsed.some(c => c.qty !== undefined && c.qty !== '' && Number(c.qty) > 0);
      return { mode: hasQty ? 'qty' : 'info', items: parsed };
    }
    if (parsed && Array.isArray(parsed.items)) {
      return { mode: parsed.mode === 'qty' ? 'qty' : 'info', items: parsed.items };
    }
    return { mode: 'info', items: [] };
  } catch (e) { return { mode: 'info', items: [] }; }
}

function fairColorChipsHtml(colorData) {
  const items = colorData.items || [];
  if (!items.length) return '';
  const showQty = colorData.mode === 'qty';
  return `<div class="fair-color-chips">${items.map(c =>
    `<span class="fair-color-chip" title="${esc(c.name || '')}${showQty && c.qty ? ' — ' + c.qty : ''}"><span class="fair-color-dot" style="background:${c.hex || '#ccc'}"></span>${showQty && c.qty ? c.qty : ''}</span>`
  ).join('')}</div>`;
}

let fairLightboxPhotos = [];
let fairLightboxIndex = 0;

function fairPhotosFor(f) {
  const list = [];
  const cover = f.photoFullUrl || f.photo;
  if (cover) list.push(cover);
  (f.photoGallery ? f.photoGallery.split('\n') : []).forEach(u => {
    u = u.trim();
    if (u && !list.includes(u)) list.push(u);
  });
  return list;
}

function openFairLightboxFor(id) {
  const f = fairItems.find(x => x.id === id);
  if (!f) return;
  fairLightboxPhotos = fairPhotosFor(f);
  if (!fairLightboxPhotos.length) return;
  fairLightboxIndex = 0;
  showFairLightboxPhoto();
  document.getElementById('fair-lightbox').classList.remove('hidden');
}

function showFairLightboxPhoto() {
  document.getElementById('fair-lightbox-img').src = fairLightboxPhotos[fairLightboxIndex] || '';
  const multi = fairLightboxPhotos.length > 1;
  document.querySelectorAll('.fair-lightbox-nav').forEach(b => b.classList.toggle('hidden', !multi));
  const counter = document.getElementById('fair-lightbox-counter');
  counter.classList.toggle('hidden', !multi);
  if (multi) counter.textContent = `${fairLightboxIndex + 1} / ${fairLightboxPhotos.length}`;
}

function fairLightboxPrev() {
  if (!fairLightboxPhotos.length) return;
  fairLightboxIndex = (fairLightboxIndex - 1 + fairLightboxPhotos.length) % fairLightboxPhotos.length;
  showFairLightboxPhoto();
}

function fairLightboxNext() {
  if (!fairLightboxPhotos.length) return;
  fairLightboxIndex = (fairLightboxIndex + 1) % fairLightboxPhotos.length;
  showFairLightboxPhoto();
}

function closeFairLightbox() {
  document.getElementById('fair-lightbox').classList.add('hidden');
  document.getElementById('fair-lightbox-img').src = '';
  fairLightboxPhotos = [];
}

document.addEventListener('keydown', (e) => {
  if (document.getElementById('fair-lightbox').classList.contains('hidden')) return;
  if (e.key === 'ArrowLeft') fairLightboxPrev();
  else if (e.key === 'ArrowRight') fairLightboxNext();
  else if (e.key === 'Escape') closeFairLightbox();
});

function fairPriceLabel(items) {
  const prices = [...new Set(items.map(f => parseFloat(f.price) || 0).filter(p => p > 0))];
  if (!prices.length) return '—';
  if (prices.length === 1) return '$' + prices[0].toFixed(2);
  return '$' + Math.min(...prices).toFixed(2) + '–$' + Math.max(...prices).toFixed(2);
}

// The model that's currently "active" for tagging — the most recently
// created event. Tagging happens from the Models tab; the Events tab lets
// you switch between this and any earlier event to review its history.
function getCurrentEvent() {
  return events.length ? events[events.length - 1] : null;
}

function isModelTagged(modelId, eventId) {
  return eventItems.some(ei => ei.modelId === modelId && ei.eventId === eventId);
}

async function toggleFairTag(modelId) {
  const curEvent = getCurrentEvent();
  if (!curEvent) { showToast('Create an event first (Events tab).', 'error'); return; }
  const existing = eventItems.find(ei => ei.modelId === modelId && ei.eventId === curEvent.id);
  try {
    if (existing) {
      await Sheets.eventItemDelete(existing.id);
      eventItems = eventItems.filter(ei => ei.id !== existing.id);
      showToast('Untagged from ' + curEvent.name, 'success');
    } else {
      const res = await Sheets.eventItemUpsert({ eventId: curEvent.id, modelId, toSell: '0', sold: '0' });
      eventItems.push({ id: res.id, eventId: curEvent.id, modelId, toSell: '0', sold: '0' });
      showToast('Tagged for ' + curEvent.name, 'success');
    }
    renderFair();
  } catch (e) {
    showToast('Failed: ' + e.message, 'error');
  }
}

async function tagAllVariantsForEvent(model) {
  const curEvent = getCurrentEvent();
  if (!curEvent) { showToast('Create an event first (Events tab).', 'error'); return; }
  const items = fairItems.filter(f => (f.model || '').trim() === model);
  const untagged = items.filter(f => !isModelTagged(f.id, curEvent.id));
  if (!untagged.length) return;
  try {
    const created = await Promise.all(untagged.map(f =>
      Sheets.eventItemUpsert({ eventId: curEvent.id, modelId: f.id, toSell: '0', sold: '0' })
        .then(res => ({ id: res.id, eventId: curEvent.id, modelId: f.id, toSell: '0', sold: '0' }))
    ));
    eventItems.push(...created);
    renderFair();
    showToast(`Tagged ${untagged.length} variant${untagged.length !== 1 ? 's' : ''} for ${curEvent.name}`, 'success');
  } catch (e) {
    showToast('Failed: ' + e.message, 'error');
  }
}

// Print time is stored in minutes and shown as "2h 35m"; weight is stored in grams.
function setFairPrintTime(minutes) {
  const total = parseInt(minutes);
  const h = document.getElementById('ff-print-h');
  const m = document.getElementById('ff-print-m');
  if (isNaN(total)) { h.value = ''; m.value = ''; return; }
  h.value = Math.floor(total / 60);
  m.value = total % 60;
}

function getFairPrintMinutes() {
  const h = document.getElementById('ff-print-h').value;
  const m = document.getElementById('ff-print-m').value;
  if (h === '' && m === '') return '';
  return Math.max(0, Math.round((parseFloat(h) || 0) * 60 + (parseFloat(m) || 0)));
}

function getFairWeight() {
  const w = document.getElementById('ff-weight').value;
  return w === '' ? '' : Math.max(0, parseFloat(w) || 0);
}

// ---- Import print time & weight from sliced files ----
// Runs entirely in the browser. A .gcode.3mf is a zip whose Metadata/slice_info.config lists every
// plate's estimated time and filament weight; a plain .gcode has the totals in its header
// (Bambu, Orca, Snapmaker Luban) or footer (PrusaSlicer, Orca). Several files can be added, e.g. one
// section printed on a Snapmaker and another on a Bambu: the model's print time and weight are the
// sum of everything in the list.

let slicerImports = [];   // [{ key, name, plates, seconds, grams, filaments }]
let slicerBackup = null;  // the form's time/weight before the first import, restored if all are removed

async function readZipEntry(file, wanted) {
  if (typeof DecompressionStream === 'undefined') throw new Error("This browser can't read .3mf files. Use a current Chrome, Edge, Firefox or Safari.");
  const tailSize = Math.min(file.size, 65557);
  const tail = new DataView(await file.slice(file.size - tailSize).arrayBuffer());
  let eocd = -1;
  for (let i = tailSize - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("This doesn't look like a valid .3mf file.");
  const count = tail.getUint16(eocd + 10, true);
  const cdSize = tail.getUint32(eocd + 12, true);
  const cdOffset = tail.getUint32(eocd + 16, true);
  const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
  const decoder = new TextDecoder();
  let p = 0;
  for (let n = 0; n < count && p + 46 <= cd.byteLength; n++) {
    if (cd.getUint32(p, true) !== 0x02014b50) break;
    const method = cd.getUint16(p + 10, true);
    const compSize = cd.getUint32(p + 20, true);
    const nameLen = cd.getUint16(p + 28, true);
    const extraLen = cd.getUint16(p + 30, true);
    const commentLen = cd.getUint16(p + 32, true);
    const localOffset = cd.getUint32(p + 42, true);
    const name = decoder.decode(new Uint8Array(cd.buffer, p + 46, nameLen));
    if (name === wanted) {
      const local = new DataView(await file.slice(localOffset, localOffset + 30).arrayBuffer());
      const start = localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      const raw = file.slice(start, start + compSize);
      if (method === 0) return raw.text();
      if (method === 8) return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      throw new Error('This .3mf uses a compression type I cannot read.');
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

function parseSliceInfo(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  return Array.from(doc.getElementsByTagName('plate')).map(plate => {
    const meta = {};
    Array.from(plate.children).filter(c => c.tagName === 'metadata').forEach(m => { meta[m.getAttribute('key')] = m.getAttribute('value'); });
    return {
      seconds: parseFloat(meta.prediction) || 0,
      grams: parseFloat(meta.weight) || 0,
      filaments: Array.from(plate.children).filter(c => c.tagName === 'filament').map(f => ({
        type: f.getAttribute('type') || '',
        color: (f.getAttribute('color') || '').slice(0, 7),
        grams: parseFloat(f.getAttribute('used_g')) || 0
      }))
    };
  });
}

function parseDurationText(txt) {
  let total = 0, found = false;
  String(txt || '').replace(/(\d+(?:\.\d+)?)\s*([dhms])/gi, (_, v, u) => {
    found = true;
    total += parseFloat(v) * { d: 86400, h: 3600, m: 60, s: 1 }[u.toLowerCase()];
  });
  return found ? total : 0;
}

function parseGcodeText(text) {
  let seconds = 0, grams = 0, m;
  if ((m = text.match(/total estimated time:\s*([^\n;]+)/i))) seconds = parseDurationText(m[1]);
  else if ((m = text.match(/estimated printing time \(normal mode\)\s*=\s*([^\n]+)/i))) seconds = parseDurationText(m[1]);
  else if ((m = text.match(/^;estimated_time\(s\):\s*([\d.]+)/m))) seconds = parseFloat(m[1]);
  else if ((m = text.match(/^;TIME:(\d+)/m))) seconds = parseInt(m[1]);
  if ((m = text.match(/total filament weight \[g\]\s*:\s*([\d.]+)/i))) grams = parseFloat(m[1]);
  else if ((m = text.match(/total filament used \[g\]\s*=\s*([\d.]+)/i))) grams = parseFloat(m[1]);
  return seconds || grams ? [{ seconds, grams, filaments: [] }] : [];
}

async function readSlicerFile(file) {
  let plates;
  if (/\.3mf$/i.test(file.name)) {
    const xml = await readZipEntry(file, 'Metadata/slice_info.config');
    if (!xml) throw new Error("This 3MF has no slice results. Slice it first and export the sliced file (.gcode.3mf).");
    plates = parseSliceInfo(xml);
  } else {
    const head = await file.slice(0, 65536).text();
    const tail = file.size > 65536 ? await file.slice(-65536).text() : '';
    plates = parseGcodeText(head + '\n' + tail);
  }
  const seconds = plates.reduce((a, p) => a + p.seconds, 0);
  const grams = Math.round(plates.reduce((a, p) => a + p.grams, 0) * 100) / 100;
  if (!(seconds > 0) && !(grams > 0)) throw new Error("Couldn't find a print time or weight in this file.");
  return { key: `${file.name}|${file.size}`, name: file.name, plates: plates.length, seconds, grams, filaments: plates.flatMap(p => p.filaments) };
}

async function handleSlicerFiles(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  if (!files.length) return;
  const hint = document.getElementById('ff-slicer-hint');
  hint.style.color = '';
  hint.textContent = files.length > 1 ? `Reading ${files.length} files...` : `Reading ${files[0].name}...`;
  const problems = [];
  for (const file of files) {
    try {
      const entry = await readSlicerFile(file);
      if (slicerImports.some(s => s.key === entry.key)) { problems.push(`${file.name}: already added.`); continue; }
      if (!slicerImports.length) {
        slicerBackup = {
          h: document.getElementById('ff-print-h').value,
          m: document.getElementById('ff-print-m').value,
          w: document.getElementById('ff-weight').value
        };
      }
      slicerImports.push(entry);
    } catch (e) {
      problems.push(`${file.name}: ${e.message}`);
    }
  }
  hint.textContent = problems.join('\n');
  hint.style.color = problems.length ? 'var(--danger-text)' : '';
  applySlicerTotals();
  renderSlicerImports();
}

function slicerTotals() {
  return {
    seconds: slicerImports.reduce((a, s) => a + s.seconds, 0),
    grams: Math.round(slicerImports.reduce((a, s) => a + s.grams, 0) * 100) / 100
  };
}

// The form shows the sum of the listed files; with nothing to sum it goes back to what it had before.
function applySlicerTotals() {
  const { seconds, grams } = slicerTotals();
  const before = slicerBackup || { h: '', m: '', w: '' };
  if (seconds > 0) {
    setFairPrintTime(Math.round(seconds / 60));
  } else {
    document.getElementById('ff-print-h').value = before.h;
    document.getElementById('ff-print-m').value = before.m;
  }
  document.getElementById('ff-weight').value = grams > 0 ? grams : before.w;
  if (!slicerImports.length) slicerBackup = null;
}

function removeSlicerImport(i) {
  slicerImports.splice(i, 1);
  document.getElementById('ff-slicer-hint').textContent = '';
  applySlicerTotals();
  renderSlicerImports();
}

function resetSlicerImports() {
  slicerImports = [];
  slicerBackup = null;
  document.getElementById('ff-slicer-hint').textContent = '';
  renderSlicerImports();
}

function renderSlicerImports() {
  const box = document.getElementById('ff-slicer-list');
  if (!slicerImports.length) { box.innerHTML = ''; return; }
  const meta = s => [
    s.plates > 1 ? `${s.plates} plates` : '',
    s.seconds > 0 ? fairDurationLabel(Math.round(s.seconds / 60)) : 'no time found',
    s.grams > 0 ? fairWeightLabel(s.grams) : 'no weight found'
  ].filter(Boolean).join(' · ');
  const rows = slicerImports.map((s, i) => `<div class="slicer-row">
      <span class="slicer-name" title="${escAttr(s.name)}">${esc(s.name)}</span>
      <span class="slicer-meta">${meta(s)}</span>
      <button type="button" class="btn-delete" title="Remove this file from the total" onclick="removeSlicerImport(${i})">&times;</button>
    </div>`).join('');

  const { seconds, grams } = slicerTotals();
  const total = slicerImports.length > 1
    ? `<div class="slicer-total"><span>Total</span><span>${[seconds > 0 ? fairDurationLabel(Math.round(seconds / 60)) : '', grams > 0 ? fairWeightLabel(grams) : ''].filter(Boolean).join(' · ')}</span></div>`
    : '';

  const notes = [];
  const noWeight = slicerImports.filter(s => !(s.grams > 0)).length;
  const noTime = slicerImports.filter(s => !(s.seconds > 0)).length;
  if (noWeight) notes.push(`${noWeight} file${noWeight !== 1 ? 's have' : ' has'} no weight, so it isn't in the total. Add it in the weight box above.`);
  if (noTime) notes.push(`${noTime} file${noTime !== 1 ? 's have' : ' has'} no print time, so it isn't in the total.`);
  const byFilament = {};
  slicerImports.forEach(s => s.filaments.forEach(f => {
    const key = `${f.type} ${f.color}`.trim();
    byFilament[key] = (byFilament[key] || 0) + f.grams;
  }));
  const filaments = Object.entries(byFilament).filter(([, g]) => g > 0).map(([k, g]) => `${k} ${+g.toFixed(1)} g`);
  if (filaments.length > 1) notes.push(`By filament: ${filaments.join(' · ')}.`);
  box.innerHTML = rows + total + notes.map(n => `<div class="est-model-hint">${esc(n)}</div>`).join('');
}

function fairDurationLabel(minutes) {
  const t = parseInt(minutes);
  if (!(t > 0)) return '';
  const h = Math.floor(t / 60), m = t % 60;
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}

function fairWeightLabel(grams) {
  const n = parseFloat(grams);
  return n > 0 ? `${+n.toFixed(1)} g` : '';
}

function fairCardHtml(f, isVariant) {
  const printed = parseInt(f.printed) || 0;
  const price = parseFloat(f.price) || 0;
  const hasLicense = f.licenseStatus === 'have';
  const title = isVariant ? (f.variant || f.model) : f.model;
  const colors = parseFairColors(f);
  const curEvent = getCurrentEvent();
  const tagged = curEvent ? isModelTagged(f.id, curEvent.id) : false;
  return `<div class="fair-card" data-model="${escAttr((f.model || '').trim())}">
      <div class="fair-card-photo">
        ${(f.photo || f.photoFullUrl) ? `<img src="${f.photo || f.photoFullUrl}" alt="" class="fair-photo-clickable" onclick="openFairLightboxFor('${escAttr(f.id)}')">` : `<div class="fair-card-noimg">No photo</div>`}
        <span class="fair-license-badge ${hasLicense ? 'has' : 'need'}">${hasLicense ? 'Licensed' : 'Need license'}</span>
        ${tagged ? `<span class="fair-tagged-badge">${esc(curEvent.name)}</span>` : ''}
      </div>
      <div class="fair-card-body">
        <div class="fair-card-title">${esc(title)}</div>
        ${f.license ? `<div class="fair-card-license" title="${esc(f.license)}">${esc(f.license)}</div>` : ''}
        <div class="fair-card-row"><span>Stock</span><span>${printed}</span></div>
        ${fairColorChipsHtml(colors)}
        <div class="fair-card-row"><span>Price</span><span>${price ? '$' + price.toFixed(2) : '—'}</span></div>
        ${fairDurationLabel(f.printMinutes) ? `<div class="fair-card-row"><span>Print time</span><span>${fairDurationLabel(f.printMinutes)}</span></div>` : ''}
        ${fairWeightLabel(f.weightG) ? `<div class="fair-card-row"><span>Weight</span><span>${fairWeightLabel(f.weightG)}</span></div>` : ''}
        <div class="action-btns" style="margin-top:8px">
          <button class="btn-edit" onclick="openFairEdit('${f.id}')">Edit</button>
          <button class="btn-delete" onclick="deleteFairItem('${f.id}')">Delete</button>
          ${!isVariant ? `<button class="btn-edit" title="Add a variant of this model" onclick="openFairModal('${esc((f.model || '').trim()).replace(/'/g, "\\'")}')">+ Variant</button>` : ''}
        </div>
        ${curEvent ? `<button class="btn-ghost fair-tag-btn${tagged ? ' tagged' : ''}" style="margin-top:6px;width:100%" onclick="toggleFairTag('${f.id}')">${tagged ? '&check; Tagged for ' + esc(curEvent.name) : '+ Tag for ' + esc(curEvent.name)}</button>` : ''}
      </div>
    </div>`;
}

function fairGroupCardHtml(g) {
  const items = g.items;
  const photoItem = items.find(f => f.photo || f.photoFullUrl);
  const totalPrinted = items.reduce((a, f) => a + (parseInt(f.printed) || 0), 0);
  const allHave = items.every(f => f.licenseStatus === 'have');
  const anyHave = items.some(f => f.licenseStatus === 'have');
  const badgeClass = allHave ? 'has' : (anyHave ? 'mixed' : 'need');
  const badgeText = allHave ? 'Licensed' : (anyHave ? 'Mixed' : 'Need license');
  const curEvent = getCurrentEvent();
  const taggedCount = curEvent ? items.filter(f => isModelTagged(f.id, curEvent.id)).length : 0;
  return `<div class="fair-card fair-group-card" data-model="${escAttr(g.model)}" onclick="openFairGroup('${esc(g.model).replace(/'/g, "\\'")}')">
      <div class="fair-card-photo">
        ${photoItem ? `<img src="${photoItem.photo || photoItem.photoFullUrl}" alt="">` : `<div class="fair-card-noimg">No photo</div>`}
        <span class="fair-license-badge ${badgeClass}">${badgeText}</span>
        <span class="fair-variant-count">${items.length} variants</span>
      </div>
      <div class="fair-card-body">
        <div class="fair-card-title">${esc(g.model)}</div>
        <div class="fair-card-row"><span>Stock</span><span>${totalPrinted}</span></div>
        <div class="fair-card-row"><span>Price</span><span>${fairPriceLabel(items)}</span></div>
        ${curEvent ? `<div class="fair-card-row"><span>Tagged for ${esc(curEvent.name)}</span><span>${taggedCount} / ${items.length}</span></div>` : ''}
        <div class="fair-group-hint">Click to view variants &rarr;</div>
        ${curEvent ? `<button class="btn-ghost fair-tag-btn${taggedCount === items.length ? ' tagged' : ''}" style="margin-top:6px;width:100%" onclick="event.stopPropagation(); tagAllVariantsForEvent('${esc(g.model).replace(/'/g, "\\'")}')" ${taggedCount === items.length ? 'disabled' : ''}>${taggedCount === items.length ? '&check; All tagged for ' + esc(curEvent.name) : '+ Tag all for ' + esc(curEvent.name)}</button>` : ''}
      </div>
    </div>`;
}

function renderFairGrid() {
  destroyFairSortable();
  const rows = getVisibleFairItems();
  const grid = document.getElementById('fair-grid');
  if (!rows.length) {
    grid.innerHTML = `<div class="fair-empty">${fairGroupFilter !== null ? 'No variants yet — add the first one!' : 'No models yet — add your first one to sell at the fair!'}</div>`;
    return;
  }
  if (fairGroupFilter !== null) {
    grid.innerHTML = rows.map(f => fairCardHtml(f, true)).join('');
  } else {
    const groups = groupFairItems(rows);
    grid.innerHTML = groups.map(g => g.items.length > 1 ? fairGroupCardHtml(g) : fairCardHtml(g.items[0], false)).join('');
    initFairSortable(grid);
  }
}

function fairRowHtml(f, isVariant) {
  const printed = parseInt(f.printed) || 0;
  const price = parseFloat(f.price) || 0;
  const hasLicense = f.licenseStatus === 'have';
  const title = isVariant ? (f.variant || f.model) : f.model;
  const colors = parseFairColors(f);
  const curEvent = getCurrentEvent();
  const tagged = curEvent ? isModelTagged(f.id, curEvent.id) : false;
  return `<tr data-model="${escAttr((f.model || '').trim())}">
      <td>${(f.photo || f.photoFullUrl) ? `<img src="${f.photo || f.photoFullUrl}" class="fair-thumb fair-photo-clickable" alt="" onclick="openFairLightboxFor('${escAttr(f.id)}')">` : `<div class="fair-thumb fair-thumb-empty"></div>`}</td>
      <td><span style="font-weight:500">${esc(title)}</span>${f.license ? `<span class="fair-list-note" title="${esc(f.license)}">${esc(f.license)}</span>` : ''}${fairColorChipsHtml(colors)}${[fairDurationLabel(f.printMinutes), fairWeightLabel(f.weightG)].filter(Boolean).length ? `<span class="fair-list-note">${[fairDurationLabel(f.printMinutes), fairWeightLabel(f.weightG)].filter(Boolean).join(' · ')}</span>` : ''}</td>
      <td><span class="fair-license-badge inline ${hasLicense ? 'has' : 'need'}">${hasLicense ? 'Licensed' : 'Need'}</span></td>
      <td>${printed}</td>
      <td>${price ? '$' + price.toFixed(2) : '—'}</td>
      <td>${curEvent ? `<button class="btn-ghost fair-tag-btn${tagged ? ' tagged' : ''}" onclick="toggleFairTag('${f.id}')">${tagged ? '&check; Tagged' : '+ Tag'}</button>` : '—'}</td>
      <td><div class="action-btns">
        <button class="btn-edit" onclick="openFairEdit('${f.id}')">Edit</button>
        <button class="btn-delete" onclick="deleteFairItem('${f.id}')">Delete</button>
        ${!isVariant ? `<button class="btn-edit" title="Add a variant of this model" onclick="openFairModal('${esc((f.model || '').trim()).replace(/'/g, "\\'")}')">+ Variant</button>` : ''}
      </div></td>
    </tr>`;
}

function fairGroupRowHtml(g) {
  const items = g.items;
  const photoItem = items.find(f => f.photo || f.photoFullUrl);
  const totalPrinted = items.reduce((a, f) => a + (parseInt(f.printed) || 0), 0);
  const allHave = items.every(f => f.licenseStatus === 'have');
  const anyHave = items.some(f => f.licenseStatus === 'have');
  const badgeClass = allHave ? 'has' : (anyHave ? 'mixed' : 'need');
  const badgeText = allHave ? 'Licensed' : (anyHave ? 'Mixed' : 'Need');
  const curEvent = getCurrentEvent();
  const taggedCount = curEvent ? items.filter(f => isModelTagged(f.id, curEvent.id)).length : 0;
  return `<tr class="fair-group-row" data-model="${escAttr(g.model)}" onclick="openFairGroup('${esc(g.model).replace(/'/g, "\\'")}')">
      <td>${photoItem ? `<img src="${photoItem.photo || photoItem.photoFullUrl}" class="fair-thumb" alt="">` : `<div class="fair-thumb fair-thumb-empty"></div>`}</td>
      <td><span style="font-weight:500">${esc(g.model)}</span><span class="fair-list-note">${items.length} variants</span></td>
      <td><span class="fair-license-badge inline ${badgeClass}">${badgeText}</span></td>
      <td>${totalPrinted}</td>
      <td>${fairPriceLabel(items)}</td>
      <td>${curEvent ? `<button class="btn-ghost fair-tag-btn${taggedCount === items.length ? ' tagged' : ''}" onclick="event.stopPropagation(); tagAllVariantsForEvent('${esc(g.model).replace(/'/g, "\\'")}')" ${taggedCount === items.length ? 'disabled' : ''}>${taggedCount === items.length ? '&check; ' : 'Tag all '}${taggedCount}/${items.length}</button>` : '—'}</td>
      <td><span style="font-size:11px;color:var(--text-muted)">View &rarr;</span></td>
    </tr>`;
}

function renderFairList() {
  destroyFairSortable();
  const rows = getVisibleFairItems();
  const tbody = document.getElementById('fair-tbody');
  if (!rows.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="7">${fairGroupFilter !== null ? 'No variants yet — add the first one!' : 'No models yet — add your first one to sell at the fair!'}</td></tr>`;
    return;
  }
  if (fairGroupFilter !== null) {
    tbody.innerHTML = rows.map(f => fairRowHtml(f, true)).join('');
  } else {
    const groups = groupFairItems(rows);
    tbody.innerHTML = groups.map(g => g.items.length > 1 ? fairGroupRowHtml(g) : fairRowHtml(g.items[0], false)).join('');
    initFairSortable(tbody);
  }
}

// ---- Fair drag-to-reorder (top-level models/groups only) ----

function destroyFairSortable() {
  if (fairSortable) { fairSortable.destroy(); fairSortable = null; }
}

function initFairSortable(container) {
  if (typeof Sortable === 'undefined') return; // CDN failed to load — reordering just won't be available
  fairSortable = Sortable.create(container, {
    animation: 150,
    filter: '.btn-edit, .btn-delete, .fair-sold-btns, button',
    preventOnFilter: false,
    onEnd: handleFairReorder
  });
}

function handleFairReorder() {
  const container = fairDisplay === 'list' ? document.getElementById('fair-tbody') : document.getElementById('fair-grid');
  const seen = new Set();
  const ranked = [];
  [...container.children].forEach(el => {
    const key = el.dataset.model;
    if (key && !seen.has(key)) { seen.add(key); ranked.push(key); }
  });
  const rankMap = new Map(ranked.map((m, i) => [m, i]));
  const updates = [];
  fairItems.forEach(f => {
    const key = (f.model || '').trim();
    if (!rankMap.has(key)) return;
    const newOrder = String(rankMap.get(key));
    if (f.sortOrder !== newOrder) {
      f.sortOrder = newOrder;
      updates.push({ id: f.id, sortOrder: newOrder });
    }
  });
  if (!updates.length) return;
  Promise.all(updates.map(u => Sheets.fairUpdate(CONFIG.fairSheet, u).catch(() => null)));
}

function renderFairStats() {
  const rows = fairItems;
  const totalModels = groupFairItems(rows).length;
  const totalPrinted = rows.reduce((a, f) => a + (parseInt(f.printed) || 0), 0);
  const curEvent = getCurrentEvent();
  const taggedCount = curEvent ? new Set(eventItems.filter(ei => ei.eventId === curEvent.id).map(ei => ei.modelId)).size : 0;
  document.getElementById('fair-stats-row').innerHTML = `
    <div class="stat-card"><div class="stat-label">Models</div><div class="stat-val">${totalModels}</div></div>
    <div class="stat-card"><div class="stat-label">Total stock</div><div class="stat-val">${totalPrinted}</div></div>
    <div class="stat-card"><div class="stat-label">${curEvent ? 'Tagged for ' + esc(curEvent.name) : 'Tagged'}</div><div class="stat-val">${taggedCount}</div></div>`;
}

// ---- Fair modal ----

// presetModel: pass a model name to force "Add variant" mode for that model
// regardless of drill-down state (e.g. the "+ Variant" button on a
// standalone card). Omit it to fall back to the current drill-down, if any.
function openFairModal(presetModel) {
  editingFairId = null;
  fairPhotoData = '';
  const targetModel = presetModel !== undefined ? presetModel : fairGroupFilter;
  fairModalAddingVariant = targetModel !== null && targetModel !== undefined;
  clearFairForm();
  const modelInput = document.getElementById('ff-model');
  if (targetModel !== null && targetModel !== undefined) {
    document.getElementById('fair-modal-title').textContent = 'Add variant';
    document.getElementById('fair-save-label').textContent = 'Save variant';
    modelInput.value = targetModel;
    modelInput.readOnly = true;
    setFairCategoryChecks(fairGroupCategories(targetModel));
  } else {
    document.getElementById('fair-modal-title').textContent = 'Add model';
    document.getElementById('fair-save-label').textContent = 'Save model';
    modelInput.readOnly = false;
  }
  document.getElementById('fair-modal-overlay').classList.remove('hidden');
}

function openFairEdit(id) {
  const f = fairItems.find(x => x.id === id); if (!f) return;
  editingFairId = id;
  fairModalAddingVariant = false;
  fairPhotoData = f.photo || '';
  document.getElementById('fair-modal-title').textContent = 'Edit model';
  document.getElementById('fair-save-label').textContent = 'Save changes';
  const modelInput = document.getElementById('ff-model');
  modelInput.value = f.model || '';
  modelInput.readOnly = false;
  document.getElementById('ff-variant').value = f.variant || '';
  document.getElementById('ff-license-status').value = f.licenseStatus || 'need';
  document.getElementById('ff-price').value = f.price || '';
  document.getElementById('ff-license').value = f.license || '';
  document.getElementById('ff-printed').value = f.printed || '';
  document.getElementById('ff-photo-full-url').value = f.photoFullUrl || '';
  document.getElementById('ff-photo-gallery').value = f.photoGallery || '';
  document.getElementById('ff-public-name').value = f.publicName || '';
  document.getElementById('ff-notes').value = f.notes || '';
  setFairPrintTime(f.printMinutes);
  document.getElementById('ff-weight').value = f.weightG || '';
  resetSlicerImports();
  document.getElementById('ff-public-credit').checked = !!f.publicCredit;
  document.getElementById('ff-hide-from-catalog').checked = !!f.hideFromCatalog;
  setFairCategoryChecks(fairGroupCategories((f.model || '').trim()));
  const savedColors = parseFairColors(f);
  fairColorRows = savedColors.items;
  fairColorsQtyMode = savedColors.items.length ? savedColors.mode === 'qty' : fairIsVariantContext();
  renderFairColorRows();
  updateFairPhotoPreview();
  document.getElementById('fair-form-error').classList.add('hidden');
  document.getElementById('fair-modal-overlay').classList.remove('hidden');
}

function closeFairModal() { document.getElementById('fair-modal-overlay').classList.add('hidden'); editingFairId = null; }
function handleFairOverlayClick(e) { if (e.target === document.getElementById('fair-modal-overlay')) closeFairModal(); }

function clearFairForm() {
  ['model', 'variant', 'license', 'printed', 'price', 'photo-full-url', 'photo-gallery', 'public-name', 'notes', 'print-h', 'print-m', 'weight'].forEach(k => { document.getElementById('ff-' + k).value = ''; });
  resetSlicerImports();
  document.getElementById('ff-license-status').value = 'need';
  document.getElementById('ff-public-credit').checked = false;
  document.getElementById('ff-hide-from-catalog').checked = false;
  setFairCategoryChecks('');
  document.getElementById('fair-form-error').classList.add('hidden');
  fairColorRows = [];
  fairColorsQtyMode = fairIsVariantContext(); // sensible default; user can flip the toggle either way
  renderFairColorRows();
  updateFairPhotoPreview();
}

function updateFairPhotoPreview() {
  const img = document.getElementById('fair-photo-img');
  const placeholder = document.getElementById('fair-photo-placeholder');
  if (fairPhotoData) {
    img.src = fairPhotoData; img.classList.remove('hidden'); placeholder.classList.add('hidden');
  } else {
    img.classList.add('hidden'); placeholder.classList.remove('hidden');
  }
}

function removeFairPhoto() { fairPhotoData = ''; updateFairPhotoPreview(); }

// ---- Fair color breakdown (per-item colors & quantities) ----

function fairFilamentOptions() {
  const seen = new Set();
  const options = [];
  allFilaments.forEach(f => {
    const key = `${f.brand}|${f.type}|${f.colorname}`;
    if (seen.has(key)) return;
    seen.add(key);
    const label = [f.brand, f.type, f.colorname].filter(Boolean).join(' — ');
    options.push({ id: f.id, label, hex: f.color, name: [f.type, f.colorname].filter(Boolean).join(' ') });
  });
  return options;
}

function applyFairColorFilament(i, filamentId) {
  if (!filamentId) return; // "Custom color..." — leave fields as-is
  const opt = fairFilamentOptions().find(o => o.id === filamentId);
  if (!opt) return;
  fairColorRows[i].hex = opt.hex || fairColorRows[i].hex;
  fairColorRows[i].name = opt.name;
  renderFairColorRows();
}

// A model is treated as a "variant" (colors carry real, stock-driving
// quantities) when: you're adding it via "+ Add variant" inside a drilled-in
// group, or you've typed a Variant label, or (when editing) this model name
// already has other entries sharing it. Otherwise it's a standalone model,
// and the same colors list is just a "filaments used" reference note that
// never touches Stock.
// Only used to pick a sensible DEFAULT for the qty-tracking toggle when a
// modal opens — not authoritative. The user can flip it either way, and
// once saved, the item's own stored mode wins over this guess.
function fairIsVariantContext() {
  if (fairModalAddingVariant) return true;
  if (fairGroupFilter !== null) return true;
  const variantVal = (document.getElementById('ff-variant').value || '').trim();
  if (variantVal) return true;
  if (editingFairId) {
    const current = fairItems.find(f => f.id === editingFairId);
    if (current) {
      const key = (current.model || '').trim();
      if (fairItems.filter(f => (f.model || '').trim() === key).length > 1) return true;
    }
  }
  return false;
}

function toggleFairColorsQtyMode(checked) {
  fairColorsQtyMode = checked;
  renderFairColorRows();
}

function renderFairColorRows() {
  const qtyMode = fairColorsQtyMode;
  const container = document.getElementById('ff-colors-list');
  const label = document.getElementById('ff-colors-label');
  const addBtn = document.getElementById('ff-colors-addbtn');
  const qtyToggle = document.getElementById('ff-colors-qty-toggle');
  qtyToggle.checked = qtyMode;
  label.textContent = qtyMode ? 'Colors & quantities (optional)' : 'Filaments used (optional)';
  addBtn.textContent = qtyMode ? '+ Add color' : '+ Add filament';
  const filamentOptions = fairFilamentOptions();
  const optionsHtml = filamentOptions.map(o => `<option value="${o.id}">${esc(o.label)}</option>`).join('');
  container.innerHTML = fairColorRows.map((c, i) => `
    <div class="fair-color-row">
      <select class="fair-color-filament-select" onchange="applyFairColorFilament(${i},this.value)">
        <option value="">Custom color...</option>
        ${optionsHtml}
      </select>
      <input type="color" value="${c.hex || '#cc0000'}" onchange="updateFairColorRow(${i},'hex',this.value)">
      <input type="text" placeholder="Color name" value="${esc(c.name || '')}" oninput="updateFairColorRow(${i},'name',this.value)">
      ${qtyMode ? `<input type="number" placeholder="Qty" min="0" value="${c.qty || ''}" oninput="updateFairColorRow(${i},'qty',this.value)">` : ''}
      <button type="button" class="btn-delete" onclick="removeFairColorRow(${i})">&times;</button>
    </div>`).join('');
  updateFairStockFromColors(qtyMode);
}

function addFairColorRow() {
  fairColorRows.push({ name: '', hex: '#cc0000', qty: '' });
  renderFairColorRows();
}

function removeFairColorRow(i) {
  fairColorRows.splice(i, 1);
  renderFairColorRows();
}

function updateFairColorRow(i, key, val) {
  fairColorRows[i][key] = val;
  if (key === 'qty') updateFairStockFromColors();
}

function updateFairStockFromColors(qtyMode) {
  if (qtyMode === undefined) qtyMode = fairColorsQtyMode;
  const stockInput = document.getElementById('ff-printed');
  const hint = document.getElementById('ff-printed-hint');
  if (qtyMode && fairColorRows.length) {
    const total = fairColorRows.reduce((a, c) => a + (parseInt(c.qty) || 0), 0);
    stockInput.value = total;
    stockInput.readOnly = true;
    hint.classList.remove('hidden');
  } else {
    stockInput.readOnly = false;
    hint.classList.add('hidden');
  }
}

function handleFairPhotoSelect(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  compressImageToDataUrl(file).then(dataUrl => {
    fairPhotoData = dataUrl;
    updateFairPhotoPreview();
  }).catch(() => showToast('Could not read that image.', 'error'));
}

function compressImageToDataUrl(file) {
  const MAX_CHARS = 6000; // keeps the whole request URL short and reliable (JSONP/GET transport); leaves headroom for the colors breakdown sent alongside it
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode failed'));
      img.onload = () => {
        let maxDim = 220, quality = 0.7, dataUrl = '';
        for (let attempt = 0; attempt < 10; attempt++) {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          dataUrl = canvas.toDataURL('image/jpeg', quality);
          if (dataUrl.length <= MAX_CHARS) break;
          if (quality > 0.35) quality -= 0.15; else maxDim = Math.round(maxDim * 0.8);
        }
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function saveFairItem() {
  const model = document.getElementById('ff-model').value.trim();
  if (!model) {
    const err = document.getElementById('fair-form-error');
    err.textContent = 'Model name is required.'; err.classList.remove('hidden');
    return;
  }
  const cleanColors = fairColorRows.filter(c => c.name || c.qty);
  const payload = {
    model,
    variant: document.getElementById('ff-variant').value.trim(),
    license: document.getElementById('ff-license').value.trim(),
    licenseStatus: document.getElementById('ff-license-status').value,
    printed: document.getElementById('ff-printed').value,
    price: document.getElementById('ff-price').value,
    photo: fairPhotoData,
    photoFullUrl: document.getElementById('ff-photo-full-url').value.trim(),
    photoGallery: document.getElementById('ff-photo-gallery').value.split('\n').map(s => s.trim()).filter(Boolean).join('\n'),
    publicName: document.getElementById('ff-public-name').value.trim(),
    notes: document.getElementById('ff-notes').value.trim(),
    printMinutes: getFairPrintMinutes(),
    weightG: getFairWeight(),
    publicCredit: document.getElementById('ff-public-credit').checked,
    hideFromCatalog: document.getElementById('ff-hide-from-catalog').checked,
    categories: getFairCategoryChecks(),
    colors: cleanColors.length ? JSON.stringify({ mode: fairColorsQtyMode ? 'qty' : 'info', items: cleanColors }) : ''
  };
  let renameFrom = null;
  if (editingFairId) {
    const current = fairItems.find(f => f.id === editingFairId);
    const oldKey = current ? (current.model || '').trim() : '';
    if (oldKey && oldKey !== model) {
      if ((fairModelCount(oldKey) > 1 || fairModelCount(model) > 0) && !confirm(fairRenameConfirmText(oldKey, model))) return;
      renameFrom = oldKey;
    }
  }
  const btn = document.getElementById('fair-save-btn');
  btn.disabled = true;
  document.getElementById('fair-save-label').textContent = 'Saving...';
  try {
    if (editingFairId) {
      payload.id = editingFairId;
      if (renameFrom) await applyFairRename(renameFrom, model);
      await Sheets.fairUpdate(CONFIG.fairSheet, payload);
      const idx = fairItems.findIndex(f => f.id === editingFairId);
      if (idx >= 0) fairItems[idx] = { ...fairItems[idx], ...payload };
      showToast('Model updated!', 'success');
    } else {
      const res = await Sheets.fairAppend(CONFIG.fairSheet, payload);
      fairItems.push({ ...payload, id: res.id, toSell: '', sold: '0' });
      showToast('Model added!', 'success');
    }
    try {
      await syncGroupCategories(model, payload.categories);
    } catch (syncErr) {
      showToast("Saved, but couldn't update the other variants' categories.", 'error');
    }
    closeFairModal(); renderFair();
  } catch (e) {
    const err = document.getElementById('fair-form-error');
    err.textContent = 'Save failed: ' + e.message;
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    document.getElementById('fair-save-label').textContent = editingFairId ? 'Save changes' : 'Save model';
  }
}

async function deleteFairItem(id) {
  if (!confirm('Delete this model? This cannot be undone.')) return;
  try {
    await Sheets.fairDelete(CONFIG.fairSheet, id);
    fairItems = fairItems.filter(f => f.id !== id);
    renderFair(); showToast('Model deleted.', 'success');
  } catch (e) { showToast('Delete failed: ' + e.message, 'error'); }
}

// ---- EVENTS ----
// A model tagged into an event gets its own to-sell/sold record (an "event
// item"), separate from the model's permanent catalog data. This is what
// lets history persist across multiple fairs instead of one running total.

async function loadEventsData(modelsSheetName) {
  await Sheets.eventsEnsure(modelsSheetName);
  const [evts, items] = await Promise.all([Sheets.eventsRead(), Sheets.eventItemsRead()]);
  events = evts;
  eventItems = items;
  eventsDataLoaded = true;
}

async function loadEventsView() {
  setEventsLoading();
  try {
    const tasks = [];
    if (!fairLoaded) {
      tasks.push(Sheets.fairEnsure(CONFIG.fairSheet).then(async () => {
        fairItems = await Sheets.fairRead(CONFIG.fairSheet);
        fairLoaded = true;
      }));
    }
    if (!eventsDataLoaded) tasks.push(loadEventsData(CONFIG.fairSheet));
    if (tasks.length) await Promise.all(tasks);
    if (!currentEventSelectId && events.length) currentEventSelectId = events[events.length - 1].id;
    renderEvents();
  } catch (e) {
    document.getElementById('events-grid').innerHTML = '';
    showToast('Error loading events: ' + e.message, 'error');
  }
}

function setEventsLoading() {
  document.getElementById('events-grid').innerHTML = `<div class="fair-empty">Loading events...</div>`;
}

function populateEventSelect() {
  const select = document.getElementById('event-select');
  select.innerHTML = events.map(e =>
    `<option value="${escAttr(e.id)}" ${e.id === currentEventSelectId ? 'selected' : ''}>${esc(e.name)}</option>`
  ).join('');
  document.getElementById('rename-event-btn').disabled = !currentEventSelectId;
  document.getElementById('delete-event-btn').disabled = !currentEventSelectId;
}

function selectEvent(id) {
  currentEventSelectId = id;
  renderEvents();
}

function renderEventsStats() {
  const items = eventItems.filter(ei => ei.eventId === currentEventSelectId);
  const totalSold = items.reduce((a, ei) => a + (parseInt(ei.sold) || 0), 0);
  let revenueSold = 0;
  items.forEach(ei => {
    const model = fairItems.find(f => f.id === ei.modelId);
    const price = model ? parseFloat(model.price) || 0 : 0;
    revenueSold += price * (parseInt(ei.sold) || 0);
  });
  document.getElementById('events-stats-row').innerHTML = `
    <div class="stat-card"><div class="stat-label">Tagged models</div><div class="stat-val">${items.length}</div></div>
    <div class="stat-card"><div class="stat-label">Sold</div><div class="stat-val">${totalSold}</div></div>
    <div class="stat-card"><div class="stat-label">Revenue so far</div><div class="stat-val">$${revenueSold.toFixed(2)}</div></div>`;
}

// "Earned $15.00": money made so far at this event (price x sold).
function eventEarnedRow(earned, hasPrice) {
  const value = hasPrice
    ? `<strong${earned > 0 ? ' style="color:var(--success-text)"' : ''}>$${earned.toFixed(2)}</strong>`
    : '—';
  return `<div class="fair-card-row"><span>Earned</span><span>${value}</span></div>`;
}

function eventCardHtml(f) {
  const printed = parseInt(f.printed) || 0;
  const sold = parseInt(f.sold) || 0;
  const price = parseFloat(f.price) || 0;
  const hasLicense = f.licenseStatus === 'have';
  const title = f._isVariant ? (f.variant || f.model) : f.model;
  const colors = parseFairColors(f);
  return `<div class="fair-card">
      <div class="fair-card-photo">
        ${(f.photo || f.photoFullUrl) ? `<img src="${f.photo || f.photoFullUrl}" alt="" class="fair-photo-clickable" onclick="openFairLightboxFor('${escAttr(f.id)}')">` : `<div class="fair-card-noimg">No photo</div>`}
        <span class="fair-license-badge ${hasLicense ? 'has' : 'need'}">${hasLicense ? 'Licensed' : 'Need license'}</span>
      </div>
      <div class="fair-card-body">
        <div class="fair-card-title">${esc(title)}</div>
        ${f.model !== title ? `<div class="fair-card-license">${esc(f.model)}</div>` : ''}
        ${fairColorChipsHtml(colors)}
        <div class="fair-card-row"><span>Stock left</span><span>${printed}</span></div>
        <div class="fair-card-row"><span>Price</span><span>${price ? '$' + price.toFixed(2) : '—'}</span></div>
        ${eventEarnedRow(price * sold, price > 0)}
        <div class="fair-sold-row">
          <span>Sold: <strong>${sold}</strong></span>
          <div class="fair-sold-btns">
            <button class="btn-ghost" onclick="bumpEventSold('${f._eventItemId}',-1)" ${sold <= 0 ? 'disabled' : ''}>&minus;</button>
            <button class="btn-ghost" onclick="bumpEventSold('${f._eventItemId}',1)">+</button>
          </div>
        </div>
        <button class="btn-delete" style="margin-top:8px;width:100%" onclick="untagEventItem('${f._eventItemId}')">Remove from event</button>
      </div>
    </div>`;
}

function eventGroupCardHtml(g) {
  const items = g.items;
  const photoItem = items.find(f => f.photo || f.photoFullUrl);
  const totalPrinted = items.reduce((a, f) => a + (parseInt(f.printed) || 0), 0);
  const totalSold = items.reduce((a, f) => a + (parseInt(f.sold) || 0), 0);
  const allHave = items.every(f => f.licenseStatus === 'have');
  const anyHave = items.some(f => f.licenseStatus === 'have');
  const badgeClass = allHave ? 'has' : (anyHave ? 'mixed' : 'need');
  const badgeText = allHave ? 'Licensed' : (anyHave ? 'Mixed' : 'Need license');
  return `<div class="fair-card fair-group-card" onclick="openEventGroup('${esc(g.model).replace(/'/g, "\\'")}')">
      <div class="fair-card-photo">
        ${photoItem ? `<img src="${photoItem.photo || photoItem.photoFullUrl}" alt="">` : `<div class="fair-card-noimg">No photo</div>`}
        <span class="fair-license-badge ${badgeClass}">${badgeText}</span>
        <span class="fair-variant-count">${items.length} tagged</span>
      </div>
      <div class="fair-card-body">
        <div class="fair-card-title">${esc(g.model)}</div>
        <div class="fair-card-row"><span>Stock left</span><span>${totalPrinted}</span></div>
        <div class="fair-card-row"><span>Price</span><span>${fairPriceLabel(items)}</span></div>
        <div class="fair-card-row"><span>Sold</span><span><strong>${totalSold}</strong></span></div>
        ${eventEarnedRow(
          items.reduce((a, f) => a + (parseFloat(f.price) || 0) * (parseInt(f.sold) || 0), 0),
          items.some(f => parseFloat(f.price) > 0))}
        <div class="fair-group-hint">Click to view variants &rarr;</div>
      </div>
    </div>`;
}

function openEventGroup(model) {
  eventGroupFilter = model;
  renderEvents();
}

function closeEventGroup() {
  eventGroupFilter = null;
  renderEvents();
}

function renderEventsBreadcrumb() {
  const bar = document.getElementById('events-breadcrumb');
  const statsRow = document.getElementById('events-stats-row');
  if (eventGroupFilter === null) {
    bar.classList.add('hidden');
    statsRow.classList.remove('hidden');
    return;
  }
  statsRow.classList.add('hidden');
  bar.classList.remove('hidden');
  document.getElementById('events-breadcrumb-title').innerHTML = `<strong>${esc(eventGroupFilter)}</strong>`;
}

function renderEventsInfoLine() {
  const el = document.getElementById('events-info-line');
  const current = getSelectedEvent();
  if (!current || (!current.date && !current.location && !current.notes)) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  const parts = [];
  if (current.date) parts.push('&#128197; ' + esc(formatEventDate(current.date)));
  if (current.location) parts.push('&#128205; ' + esc(current.location));
  el.innerHTML = parts.join(' &nbsp;&middot;&nbsp; ') + (current.notes ? `<div class="fair-events-notes">${esc(current.notes)}</div>` : '');
  el.classList.remove('hidden');
}

function renderEvents() {
  populateEventSelect();
  renderEventsInfoLine();
  renderEventsBreadcrumb();
  if (eventGroupFilter === null) renderEventsStats();
  const grid = document.getElementById('events-grid');
  if (!currentEventSelectId) {
    grid.innerHTML = `<div class="fair-empty">No events yet — click "+ New event" to create one.</div>`;
    return;
  }
  const items = eventItems.filter(ei => ei.eventId === currentEventSelectId);
  let merged = items.map(ei => {
    const model = fairItems.find(f => f.id === ei.modelId);
    if (!model) return null;
    return { ...model, sold: ei.sold, _eventItemId: ei.id, _isVariant: !!(model.variant && model.variant.trim()) };
  }).filter(Boolean).sort((a, b) => (parseFloat(a.sortOrder) || 0) - (parseFloat(b.sortOrder) || 0));

  if (eventGroupFilter !== null) {
    merged = merged.filter(f => (f.model || '').trim() === eventGroupFilter);
    if (!merged.length) {
      grid.innerHTML = `<div class="fair-empty">No variants tagged from this model.</div>`;
      return;
    }
    grid.innerHTML = merged.map(f => eventCardHtml(f)).join('');
    return;
  }

  if (!merged.length) {
    grid.innerHTML = `<div class="fair-empty">No models tagged into this event yet — tag some from the Models tab.</div>`;
    return;
  }
  const groups = groupFairItems(merged);
  grid.innerHTML = groups.map(g => g.items.length > 1 ? eventGroupCardHtml(g) : eventCardHtml(g.items[0])).join('');
}

// A sale (+1) takes one piece out of the model's Stock and an undo (-1) puts it back, so Stock
// stays correct across every event. Models whose Stock is the sum of per-color counts ask which
// color the piece was, since that is the number that has to change.
let eventSellInflight = 0;
let eventColorPick = null; // { eventItemId, delta }

function bumpEventSold(eventItemId, delta) {
  const item = eventItems.find(ei => ei.id === eventItemId); if (!item) return;
  if (delta < 0 && !(parseInt(item.sold) || 0)) return;
  const model = fairItems.find(f => f.id === item.modelId); if (!model) return;
  const colors = parseFairColors(model);
  if (colors.mode === 'qty' && colors.items.length) {
    openEventColorPicker(eventItemId, delta, model, colors);
    return;
  }
  commitEventSale(item, model, delta, null);
}

// Applies one sale/undo to the local copies of the event item and the model.
// Used for the instant update and, with the opposite delta, to roll it back.
function applyEventSaleLocal(item, model, delta, colorIndex) {
  item.sold = String(Math.max((parseInt(item.sold) || 0) + delta, 0));
  const colors = parseFairColors(model);
  if (colorIndex !== null && colors.mode === 'qty' && colors.items[colorIndex]) {
    colors.items[colorIndex].qty = Math.max((parseInt(colors.items[colorIndex].qty) || 0) - delta, 0);
    model.colors = JSON.stringify({ mode: 'qty', items: colors.items });
    model.printed = String(colors.items.reduce((a, c) => a + (parseInt(c.qty) || 0), 0));
  } else {
    model.printed = String(Math.max((parseInt(model.printed) || 0) - delta, 0));
  }
}

async function commitEventSale(item, model, delta, colorIndex) {
  applyEventSaleLocal(item, model, delta, colorIndex);
  renderEvents();
  if (fairLoaded) renderFair();
  eventSellInflight++;
  try {
    const res = await Sheets.eventItemSell(CONFIG.fairSheet, item.id, delta, colorIndex === null ? '' : colorIndex);
    eventSellInflight--;
    // Only trust the server's numbers once the last tap has landed; an earlier reply
    // would briefly show a count that doesn't include the taps still in flight.
    if (!eventSellInflight && res) {
      item.sold = String(res.sold);
      model.printed = String(res.printed);
      if (res.colors) model.colors = res.colors;
      renderEvents();
      if (fairLoaded) renderFair();
    }
  } catch (e) {
    eventSellInflight--;
    applyEventSaleLocal(item, model, -delta, colorIndex);
    renderEvents();
    if (fairLoaded) renderFair();
    showToast('Failed to save sale: ' + e.message, 'error');
  }
}

function openEventColorPicker(eventItemId, delta, model, colors) {
  eventColorPick = { eventItemId, delta };
  document.getElementById('event-color-title').textContent = delta > 0 ? 'Which color sold?' : 'Which color goes back to stock?';
  document.getElementById('event-color-list').innerHTML = colors.items.map((c, i) => `
    <button class="btn-ghost event-color-btn" onclick="pickEventColor(${i})">
      <span class="fair-color-dot" style="background:${c.hex || '#ccc'}"></span>
      <span class="event-color-name">${esc(c.name || 'Color ' + (i + 1))}</span>
      <span class="event-color-qty">${parseInt(c.qty) || 0} in stock</span>
    </button>`).join('');
  document.getElementById('event-color-overlay').classList.remove('hidden');
}

function closeEventColorPicker() {
  eventColorPick = null;
  document.getElementById('event-color-overlay').classList.add('hidden');
}

function handleEventColorOverlayClick(e) {
  if (e.target === document.getElementById('event-color-overlay')) closeEventColorPicker();
}

function pickEventColor(colorIndex) {
  const pick = eventColorPick; if (!pick) return;
  closeEventColorPicker();
  const item = eventItems.find(ei => ei.id === pick.eventItemId); if (!item) return;
  const model = fairItems.find(f => f.id === item.modelId); if (!model) return;
  commitEventSale(item, model, pick.delta, colorIndex);
}

async function untagEventItem(eventItemId) {
  if (!confirm('Remove this model from the event? This cannot be undone.')) return;
  try {
    await Sheets.eventItemDelete(eventItemId);
    eventItems = eventItems.filter(ei => ei.id !== eventItemId);
    renderEvents();
    showToast('Removed from event.', 'success');
  } catch (e) { showToast('Failed: ' + e.message, 'error'); }
}

// ---- New / edit event modal ----
// The same modal serves both: renamingEventId is null when creating a new
// event, or set to the event's id when editing an existing one's details.

let renamingEventId = null;

function openNewEventModal() {
  renamingEventId = null;
  document.getElementById('event-modal-title').textContent = 'New event';
  document.getElementById('event-modal-save-label').textContent = 'Create event';
  document.getElementById('event-carryover-note').classList.remove('hidden');
  document.getElementById('ne-name').value = '';
  document.getElementById('ne-date').value = '';
  document.getElementById('ne-location').value = '';
  document.getElementById('ne-notes').value = '';
  document.getElementById('new-event-error').classList.add('hidden');
  document.getElementById('new-event-modal-overlay').classList.remove('hidden');
}

function openRenameEventModal() {
  const current = getSelectedEvent();
  if (!current) return;
  renamingEventId = current.id;
  document.getElementById('event-modal-title').textContent = 'Edit event';
  document.getElementById('event-modal-save-label').textContent = 'Save';
  document.getElementById('event-carryover-note').classList.add('hidden');
  document.getElementById('ne-name').value = current.name;
  document.getElementById('ne-date').value = current.date || '';
  document.getElementById('ne-location').value = current.location || '';
  document.getElementById('ne-notes').value = current.notes || '';
  document.getElementById('new-event-error').classList.add('hidden');
  document.getElementById('new-event-modal-overlay').classList.remove('hidden');
}

function closeNewEventModal() { document.getElementById('new-event-modal-overlay').classList.add('hidden'); }
function handleNewEventOverlayClick(e) { if (e.target === document.getElementById('new-event-modal-overlay')) closeNewEventModal(); }

function getSelectedEvent() {
  return events.find(e => e.id === currentEventSelectId) || null;
}

function formatEventDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

async function submitEventModal() {
  const name = document.getElementById('ne-name').value.trim();
  if (!name) {
    const err = document.getElementById('new-event-error');
    err.textContent = 'Event name is required.'; err.classList.remove('hidden');
    return;
  }
  const date = document.getElementById('ne-date').value;
  const location = document.getElementById('ne-location').value.trim();
  const notes = document.getElementById('ne-notes').value.trim();
  const btn = document.getElementById('new-event-save-btn');
  const label = document.getElementById('event-modal-save-label');
  btn.disabled = true;
  try {
    if (renamingEventId) {
      label.textContent = 'Saving...';
      await Sheets.eventsUpdate({ id: renamingEventId, name, date, location, notes });
      const ev = events.find(e => e.id === renamingEventId);
      if (ev) Object.assign(ev, { name, date, location, notes });
      closeNewEventModal();
      renderEvents();
      showToast('Event updated!', 'success');
    } else {
      label.textContent = 'Creating...';
      const prevEvent = getCurrentEvent();
      const res = await Sheets.eventsCreate({ name, date, location, notes });
      const newEventId = res.id;
      events.push({ id: newEventId, name, date, location, notes });
      if (prevEvent) {
        const prevItems = eventItems.filter(ei => ei.eventId === prevEvent.id);
        const created = await Promise.all(prevItems.map(item =>
          Sheets.eventItemUpsert({ eventId: newEventId, modelId: item.modelId, toSell: '0', sold: '0' })
            .then(r => ({ id: r.id, eventId: newEventId, modelId: item.modelId, toSell: '0', sold: '0' }))
        ));
        eventItems.push(...created);
      }
      currentEventSelectId = newEventId;
      closeNewEventModal();
      renderEvents();
      showToast('Event created!', 'success');
    }
  } catch (e) {
    const err = document.getElementById('new-event-error');
    err.textContent = 'Failed: ' + e.message;
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    label.textContent = renamingEventId ? 'Save' : 'Create event';
  }
}

async function deleteCurrentEvent() {
  const current = getSelectedEvent();
  if (!current) return;
  if (!confirm(`Delete "${current.name}"? This also removes every model tagged into it and cannot be undone.`)) return;
  try {
    await Sheets.eventsDelete(current.id);
    events = events.filter(e => e.id !== current.id);
    eventItems = eventItems.filter(ei => ei.eventId !== current.id);
    currentEventSelectId = events.length ? events[events.length - 1].id : null;
    eventGroupFilter = null;
    renderEvents();
    showToast('Event deleted.', 'success');
  } catch (e) {
    showToast('Failed to delete event: ' + e.message, 'error');
  }
}

// ---- Modal ----

function openModal() {
  editingId = null;
  document.getElementById('modal-title').textContent = 'Add spool';
  document.getElementById('save-label').textContent = 'Save spool';
  clearForm();
  document.getElementById('modal-overlay').classList.remove('hidden');
}

function openEdit(id) {
  const f = allFilaments.find(x => x.id === id); if (!f) return;
  editingId = id;
  document.getElementById('modal-title').textContent = 'Edit spool';
  document.getElementById('save-label').textContent = 'Save changes';
  document.getElementById('f-brand').value = f.brand || '';
  pruneTypeOptions();
  ensureTypeOption(f.type);
  document.getElementById('f-type').value = f.type || FILAMENT_TYPES[0];
  document.getElementById('f-colorname').value = f.colorname || '';
  document.getElementById('f-color').value = f.color || '#cc0000';
  const stock = stockSplit(f);
  document.getElementById('f-spools').value = f.qty ? stock.spools : '';
  document.getElementById('f-refills').value = stock.refills || '';
  document.getElementById('f-weight').value = f.weight || '';
  document.getElementById('f-fullweight').value = f.fullweight || '';
  document.getElementById('f-nozzle').value = f.nozzle || '';
  document.getElementById('f-bed').value = f.bed || '';
  document.getElementById('f-speed').value = f.speed || '';
  document.getElementById('f-location').value = f.location || '';
  document.getElementById('f-date').value = f.date || '';
  document.getElementById('f-cost').value = f.cost || '';
  document.getElementById('f-trans').value = f.trans || '';
  document.getElementById('f-notes').value = f.notes || '';
  document.getElementById('form-error').classList.add('hidden');
  document.getElementById('modal-overlay').classList.remove('hidden');
}

function closeModal() { document.getElementById('modal-overlay').classList.add('hidden'); editingId = null; }
function handleOverlayClick(e) { if (e.target === document.getElementById('modal-overlay')) closeModal(); }

function clearForm() {
  ['brand','colorname','spools','refills','weight','fullweight','nozzle','bed','speed','location','date','cost','trans','notes'].forEach(k => {
    document.getElementById('f-' + k).value = '';
  });
  pruneTypeOptions();
  document.getElementById('f-type').value = FILAMENT_TYPES.includes('PLA Basic') ? 'PLA Basic' : FILAMENT_TYPES[0];
  document.getElementById('f-color').value = '#cc0000';
  document.getElementById('form-error').classList.add('hidden');
  hideNewTypeInput();
}

// ---- Save / Delete ----

async function saveSpool() {
  const brand = document.getElementById('f-brand').value.trim();
  if (!brand) { const err = document.getElementById('form-error'); err.textContent = 'Brand is required.'; err.classList.remove('hidden'); return; }
  const spoolsText = document.getElementById('f-spools').value;
  const refillsText = document.getElementById('f-refills').value;
  const refills = Math.max(parseInt(refillsText) || 0, 0);
  const total = Math.max(parseInt(spoolsText) || 0, 0) + refills;
  const filament = {
    id: editingId || generateId(), brand,
    type: document.getElementById('f-type').value,
    colorname: document.getElementById('f-colorname').value.trim(),
    color: document.getElementById('f-color').value,
    qty: spoolsText === '' && refillsText === '' ? '' : String(total),
    refills: refills ? String(refills) : '',
    weight: document.getElementById('f-weight').value,
    fullweight: document.getElementById('f-fullweight').value || '1000',
    nozzle: document.getElementById('f-nozzle').value,
    bed: document.getElementById('f-bed').value,
    speed: document.getElementById('f-speed').value,
    location: document.getElementById('f-location').value.trim(),
    date: document.getElementById('f-date').value,
    cost: document.getElementById('f-cost').value,
    trans: document.getElementById('f-trans').value.trim(),
    notes: document.getElementById('f-notes').value.trim()
  };
  const btn = document.getElementById('save-btn');
  btn.disabled = true;
  document.getElementById('save-label').textContent = 'Saving...';
  try {
    if (editingId) {
      await Sheets.update(activeUser.sheet, filament);
      const idx = allFilaments.findIndex(f => f.id === editingId);
      if (idx >= 0) allFilaments[idx] = { ...filament, _owner: activeUser.name, _sheet: activeUser.sheet };
      showToast('Spool updated!', 'success');
    } else {
      await Sheets.append(activeUser.sheet, filament);
      allFilaments.push({ ...filament, _owner: activeUser.name, _sheet: activeUser.sheet });
      showToast('Spool added!', 'success');
      scanFilamentAdded(filament.id);
    }
    closeModal(); renderAll();
  } catch (e) {
    const err = document.getElementById('form-error');
    err.textContent = 'Save failed: ' + e.message;
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    document.getElementById('save-label').textContent = editingId ? 'Save changes' : 'Save spool';
  }
}

async function deleteSpool(id) {
  if (!confirm('Delete this spool? This cannot be undone.')) return;
  try {
    await Sheets.delete(activeUser.sheet, id);
    allFilaments = allFilaments.filter(f => f.id !== id);
    renderAll(); showToast('Spool deleted.', 'success');
  } catch (e) { showToast('Delete failed: ' + e.message, 'error'); }
}

// ---- Helpers ----

function generateId() { return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escAttr(s) { return esc(s).replace(/"/g, '&quot;'); }
function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'toast' + (type ? ' ' + type : '');
  t.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 3000);
}
