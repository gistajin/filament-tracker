// ============================================================
//  SCAN.JS — Update boxed filament by scanning box barcodes
//
//  Each barcode is linked once to a filament and to "spool" or "refill"
//  (saved in the "Filament Barcodes" tab). After that, scanning it can take
//  one out, add one, or count everything. Uses the barcode reader built into
//  Chrome on Android; numbers can also be typed by hand.
// ============================================================

const SCAN_REPEAT_MS = 2500;      // a box must be out of view this long before it counts again
const SCAN_OTHER_CODE_MS = 1500;  // wait this long for a product barcode before accepting an unknown other label
const SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
const SCAN_COUNT_CHUNK = 25;      // counts per request, so the web address stays short

const scan = {
  mode: 'take',
  ready: false,
  links: [],
  stream: null,
  timer: null,
  session: 0,
  seen: {},          // barcode -> last time it was in view
  candidate: null,   // must be read twice in a row to count
  otherSince: 0,
  teach: null,       // { code, id, kind }
  pendingAdds: {},   // barcode -> filament being added from the other person's list
  entries: [],       // recent take/add scans, newest first
  queue: Promise.resolve(),
  count: {},         // filament id -> { spool, refill }
  savingCount: false,
  audio: null
};

// ---- Helpers ----

// 12-digit UPC and 13-digit EAN are the same number apart from a leading zero.
function normBarcode(code) {
  const c = String(code || '').trim().toUpperCase();
  return /^\d+$/.test(c) ? (c.replace(/^0+/, '') || '0') : c;
}

function scanMine() {
  return activeUser ? allFilaments.filter(f => f._sheet === activeUser.sheet) : [];
}

function scanFilament(id) { return scanMine().find(f => f.id === id); }
function scanName(f) { return [f.brand, f.type, f.colorname].filter(Boolean).join(' · '); }
function scanQty(f) { return parseInt(f.qty) || 0; }
function scanRefills(f) { return Math.min(parseInt(f.refills) || 0, scanQty(f)); }

function scanStockText(f) {
  const q = scanQty(f), r = scanRefills(f);
  return `${q} in stock${r ? ` (${r} refill${r !== 1 ? 's' : ''})` : ''}`;
}

function scanNewId() { return 'op' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

function scanErrorText(e) {
  return /unknown action/i.test(e.message)
    ? 'The Google script needs its scanning update first (see SCANNING_SETUP.md).'
    : e.message;
}

// What the other person's filament is called now, or what it was when they linked the barcode.
function scanLinkSource(l) { return allFilaments.find(f => f._sheet === l.tab && f.id === l.id) || l; }

// Filaments in this list with the same brand, type and color.
function scanSameFilament(src) {
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  return scanMine().filter(f => same(f.brand, src.brand) && same(f.type, src.type) && same(f.colorname, src.colorname));
}

// Finds the filament for a barcode. A barcode the other person taught also works
// when this list has exactly one filament with the same brand, type and color.
function resolveBarcode(code) {
  const key = normBarcode(code);
  const links = scan.links.filter(l => normBarcode(l.barcode) === key);
  const mine = links.find(l => l.tab === activeUser.sheet);
  if (mine) {
    const f = scanFilament(mine.id);
    if (f) return { f, kind: mine.kind };
  }
  for (const l of links) {
    if (l.tab === activeUser.sheet) continue;
    const hits = scanSameFilament(scanLinkSource(l));
    if (hits.length === 1) return { f: hits[0], kind: l.kind };
  }
  return null;
}

// A box the other person already scanned, when this list doesn't have that filament yet.
function scanSuggestion(code) {
  const key = normBarcode(code);
  for (const l of scan.links) {
    if (l.tab === activeUser.sheet || normBarcode(l.barcode) !== key) continue;
    const src = scanLinkSource(l);
    if (!scanSameFilament(src).length) return { src, kind: l.kind };
  }
  return null;
}

function scanBeep(good) {
  try {
    if (navigator.vibrate) navigator.vibrate(good ? 60 : [60, 60, 60]);
    if (!scan.audio) return;
    const osc = scan.audio.createOscillator();
    const gain = scan.audio.createGain();
    osc.frequency.value = good ? 880 : 330;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(scan.audio.destination);
    osc.start();
    osc.stop(scan.audio.currentTime + 0.1);
  } catch (e) {}
}

// ---- Opening and closing the view ----

async function openScanView() {
  const sheet = activeUser.sheet;
  scan.teach = null;
  scan.ready = false;
  if (!filamentsReady) {  // selectUser opens this view again once the list is in
    scan.count = {};
    setScanMode(scan.mode);
    setScanStatus('Loading your filaments. If this stays here, reload the page.');
    return;
  }
  scan.entries = scan.entries.filter(en => en.tab === sheet);
  loadScanCount();
  setScanMode(scan.mode);
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!scan.audio && Ctx) scan.audio = new Ctx();
  } catch (e) {}
  scan.ready = false;
  setScanStatus('Getting ready...');
  try {
    await Sheets.scanEnsure(sheet);
    const links = await Sheets.barcodesRead();
    if (!activeUser || activeUser.sheet !== sheet || currentView !== 'scan') return;
    scan.links = links;
    scan.ready = true;
    renderScan();
    startScanCamera();
  } catch (e) {
    if (currentView === 'scan') setScanStatus("Couldn't start scanning. " + scanErrorText(e), true);
  }
}

function closeScanView() {
  stopScanCamera();
  scan.teach = null;
}

function setScanMode(mode) {
  scan.mode = mode;
  document.querySelectorAll('.scan-mode[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  document.getElementById('scan-mode-hint').textContent = {
    take: 'Each scan takes one box out of your stock.',
    add: 'Each scan adds one new box to your stock.',
    count: 'Scan every box you have. Nothing changes in the sheet until you save the count.'
  }[mode];
  renderScan();
}

function setScanStatus(text, isError) {
  const el = document.getElementById('scan-status');
  el.textContent = text || '';
  el.classList.toggle('hidden', !text);
  el.classList.toggle('error', !!isError);
}

// ---- Camera ----

async function startScanCamera() {
  stopScanCamera();
  const session = scan.session;
  if (!('BarcodeDetector' in window)) {
    setScanStatus("This browser can't read barcodes with the camera. Use Chrome on your Android phone, or type the number under the barcode below.");
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setScanStatus('The camera only works when HQ is opened from its https:// address. You can still type the number below.');
    return;
  }
  setScanStatus('Starting the camera...');
  try {
    const supported = await BarcodeDetector.getSupportedFormats();
    const formats = SCAN_FORMATS.filter(f => supported.includes(f));
    if (!formats.length) throw new Error("this phone's barcode reader isn't available");
    const detector = new BarcodeDetector({ formats });
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
    });
    if (session !== scan.session) { stream.getTracks().forEach(t => t.stop()); return; }
    scan.stream = stream;
    const video = document.getElementById('scan-video');
    video.srcObject = stream;
    await video.play();
    if (session !== scan.session) return;
    document.getElementById('scan-camera').classList.remove('hidden');
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    document.getElementById('scan-torch').classList.toggle('hidden', !caps.torch);
    setScanStatus('');
    scanLoop(detector, video, session);
  } catch (e) {
    if (session !== scan.session) return;
    stopScanCamera();
    setScanStatus(e.name === 'NotAllowedError'
      ? 'Camera access is blocked. Allow the camera for this site in Chrome, then open Scan again. You can still type the number below.'
      : `Couldn't start the camera (${e.message}). You can still type the number below.`, true);
  }
}

function stopScanCamera() {
  scan.session++;
  clearTimeout(scan.timer);
  if (scan.stream) scan.stream.getTracks().forEach(t => t.stop());
  scan.stream = null;
  scan.candidate = null;
  document.getElementById('scan-video').srcObject = null;
  document.getElementById('scan-camera').classList.add('hidden');
  document.getElementById('scan-torch').classList.remove('on');
}

async function toggleScanTorch() {
  const track = scan.stream && scan.stream.getVideoTracks()[0];
  if (!track) return;
  const btn = document.getElementById('scan-torch');
  const on = !btn.classList.contains('on');
  try {
    await track.applyConstraints({ advanced: [{ torch: on }] });
    btn.classList.toggle('on', on);
  } catch (e) { showToast("Couldn't switch the light.", 'error'); }
}

async function scanLoop(detector, video, session) {
  if (session !== scan.session) return;
  try {
    const found = await detector.detect(video);
    if (session !== scan.session) return;
    handleScanFrame(found, video);
  } catch (e) {}  // a frame that can't be read is simply skipped
  if (session === scan.session) scan.timer = setTimeout(() => scanLoop(detector, video, session), 120);
}

// Amazon product labels (X00...) identify the product just like a retail barcode.
function isProductCode(c) {
  return c.format !== 'code_128' || /^X00[A-Z0-9]{7}$/i.test(c.rawValue);
}

function handleScanFrame(found, video) {
  const now = Date.now();
  // Everything in view counts as "still there", so neighboring boxes can't take turns being counted.
  const wasRecent = {};
  found.forEach(c => {
    const key = normBarcode(c.rawValue);
    wasRecent[key] = now - (scan.seen[key] || 0) < SCAN_REPEAT_MS;
  });
  const touchRecent = () => Object.keys(wasRecent).forEach(k => { if (wasRecent[k]) scan.seen[k] = now; });

  if (scan.teach || scan.savingCount || !document.getElementById('modal-overlay').classList.contains('hidden')) {
    touchRecent();
    scan.candidate = null;
    return;
  }

  // Only codes inside the on-screen frame are read. The video is cropped to fill its box.
  const w = video.clientWidth, h = video.clientHeight;
  const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
  const inFrame = found.map(c => {
    const b = c.boundingBox;
    const dx = (b.x + b.width / 2 - video.videoWidth / 2) * scale;
    const dy = (b.y + b.height / 2 - video.videoHeight / 2) * scale;
    return { c, dx, dy, dist: Math.hypot(dx, dy) };
  }).filter(p => Math.abs(p.dx) < w * 0.42 && Math.abs(p.dy) < h * 0.35).sort((a, b) => a.dist - b.dist);

  touchRecent();
  const good = inFrame.filter(p => isProductCode(p.c) || resolveBarcode(p.c.rawValue));
  let pick = good[0];
  if (pick || !inFrame.length) scan.otherSince = 0;
  else {
    if (!scan.otherSince) scan.otherSince = now;
    if (now - scan.otherSince >= SCAN_OTHER_CODE_MS) pick = inFrame[0];
  }
  if (!pick) { scan.candidate = null; return; }

  const code = pick.c.rawValue;
  const key = normBarcode(code);
  if (wasRecent[key]) { scan.candidate = null; return; }
  if (scan.candidate !== key) { scan.candidate = key; return; }
  scan.candidate = null;
  scan.otherSince = 0;
  scan.seen[key] = now;
  acceptBarcode(code);
}

// ---- What a scan does ----

function submitTypedBarcode() {
  const input = document.getElementById('scan-typed');
  const code = input.value.replace(/\s+/g, '');
  if (!code || !scan.ready || scan.savingCount) return;
  input.value = '';
  input.blur();
  acceptBarcode(code);
}

function acceptBarcode(code) {
  const hit = resolveBarcode(code);
  scanBeep(!!hit);
  if (hit) applyScan(code, hit.f, hit.kind);
  else openScanTeach(code);
}

function applyScan(code, f, kind) {
  if (scan.mode === 'count') {
    changeScanCount(f.id, kind, 1);
    return;
  }
  const entry = { key: scanNewId(), tab: activeUser.sheet, code, id: f.id, kind, dQty: scan.mode === 'add' ? 1 : -1, opId: scanNewId(), state: 'saving' };
  scan.entries.unshift(entry);
  scan.entries = scan.entries.slice(0, 30);
  sendScanEntry(entry);
}

function queueScanJob(job) {
  scan.queue = scan.queue.then(job, job);
  return scan.queue;
}

function applyStockResult(tab, id, res) {
  const f = allFilaments.find(x => x._sheet === tab && x.id === id);
  if (f) { f.qty = String(res.qty); f.refills = String(res.refills || ''); }
}

// Retrying reuses the same opId, so a request that did get through is never applied twice.
function sendScanEntry(entry) {
  entry.state = 'saving';
  renderScan();
  return queueScanJob(async () => {
    try {
      const res = await Sheets.filamentStock(entry.tab, { opId: entry.opId, id: entry.id, dQty: entry.dQty, kind: entry.kind });
      applyStockResult(entry.tab, entry.id, res);
      entry.applied = { dQty: res.dQty, dRefills: res.dRefills };
      entry.state = res.dQty === 0 ? 'empty' : 'done';
    } catch (e) {
      entry.state = 'failed';
      entry.error = scanErrorText(e);
      scanBeep(false);
    }
    renderScan();
  });
}

function retryScanEntry(key) {
  const entry = scan.entries.find(e => e.key === key);
  if (!entry) return;
  if (entry.state === 'failed') sendScanEntry(entry);
  else if (entry.state === 'undo-failed') undoScanEntry(key);
}

function undoScanEntry(key) {
  const entry = scan.entries.find(e => e.key === key);
  if (!entry || !['done', 'undo-failed'].includes(entry.state)) return Promise.resolve(false);
  entry.undoOpId = entry.undoOpId || scanNewId();
  entry.state = 'undoing';
  renderScan();
  let ok = false;
  return queueScanJob(async () => {
    try {
      const res = await Sheets.filamentStock(entry.tab, { opId: entry.undoOpId, id: entry.id, dQty: -entry.applied.dQty, dRefills: -entry.applied.dRefills });
      applyStockResult(entry.tab, entry.id, res);
      entry.state = 'undone';
      ok = true;
    } catch (e) {
      entry.state = 'undo-failed';
      entry.error = scanErrorText(e);
    }
    renderScan();
  }).then(() => ok);
}

// "Wrong filament?" puts the stock back first, then asks what the barcode really is.
async function relinkScanEntry(key) {
  const entry = scan.entries.find(e => e.key === key);
  if (!entry || scan.teach) return;
  if (entry.state === 'done' && !(await undoScanEntry(key))) return;
  if (currentView === 'scan' && activeUser && activeUser.sheet === entry.tab) openScanTeach(entry.code, entry.id, entry.kind);
}

// ---- Linking a barcode ----

function openScanTeach(code, id, kind) {
  scan.teach = { code, id: id || '', kind: kind || '', suggest: id ? null : scanSuggestion(code) };
  document.getElementById('scan-teach-search').value = '';
  document.getElementById('scan-teach-error').classList.add('hidden');
  renderScan();
  document.getElementById('scan-teach').scrollIntoView({ block: 'start' });
}

function closeScanTeach() {
  if (scan.teach) scan.seen[normBarcode(scan.teach.code)] = Date.now();
  scan.teach = null;
  renderScan();
}

function setScanTeachKind(kind) {
  if (!scan.teach || scan.teach.saving) return;
  scan.teach.kind = kind;
  showScanTeachError('');
  renderScanTeach();
}

function setScanTeachFilament(id) {
  if (!scan.teach || scan.teach.saving) return;
  scan.teach.id = id;
  scan.teach.alreadyAdded = false;
  scan.teach.justLink = false;
  document.getElementById('scan-teach-search').value = '';
  showScanTeachError('');
  renderScanTeach();
}

function showScanTeachError(text) {
  const err = document.getElementById('scan-teach-error');
  err.textContent = text || '';
  err.classList.toggle('hidden', !text);
}

// Spool or refill is asked first, so the barcode can be linked as soon as the new filament is saved.
function openScanNewFilament() {
  if (!scan.teach || scan.teach.saving) return;
  showScanTeachError(scan.teach.kind ? '' : 'First choose "With spool" or "Refill" above.');
  if (scan.teach.kind) openModal();
}

// Adds the filament the other person has for this barcode to this list, then links the barcode.
// Only the product details are copied, not their stock, cost, location or notes.
async function addScanSuggestion() {
  const t = scan.teach;
  if (!t || t.saving || !t.suggest || t.id) return;
  const { sheet: tab, name: owner } = activeUser;
  // Remembered per barcode, so trying again after an error or Skip can't add it twice.
  const pendingKey = tab + ':' + normBarcode(t.code);
  t.newFilament = scan.pendingAdds[pendingKey];
  const retry = !!t.newFilament;
  if (!retry) {
    t.newFilament = scan.pendingAdds[pendingKey] = { id: generateId() };
    ['brand', 'type', 'colorname', 'color', 'fullweight', 'nozzle', 'bed', 'speed', 'trans'].forEach(k => {
      t.newFilament[k] = String(t.suggest.src[k] || '');
    });
    if (!t.newFilament.color) t.newFilament.color = '#cccccc';
    if (!t.newFilament.fullweight) t.newFilament.fullweight = '1000';
  }
  const filament = t.newFilament;
  t.saving = true;
  showScanTeachError('');
  renderScanTeach();
  try {
    // An earlier try may have reached the sheet even though the answer got lost.
    const there = retry && (await Sheets.read(tab)).some(f => f.id === filament.id);
    if (!there) await Sheets.append(tab, filament);
    delete scan.pendingAdds[pendingKey];
    if (!activeUser || activeUser.sheet !== tab) return;
    allFilaments.push({ qty: '', refills: '', weight: '', location: '', date: '', cost: '', notes: '', ...filament, _owner: owner, _sheet: tab });
    if (scan.teach !== t) return;
    t.saving = false;
    t.id = filament.id;
    t.kind = t.suggest.kind;
    t.justLink = scan.mode === 'take';  // a filament that starts at 0 has nothing to take out
    await saveScanTeach();
  } catch (e) {
    t.saving = false;
    if (scan.teach !== t) return;
    renderScanTeach();
    showScanTeachError("It isn't added yet. Tap the button to try again. " + scanErrorText(e));
  }
}

// Called after a new filament is saved from the add window. Links the barcode right away.
function scanFilamentAdded(id) {
  if (currentView !== 'scan') return;
  if (!scan.teach) { renderScan(); return; }
  scan.teach.id = id;
  // A quantity typed in the add window already includes the box being scanned.
  scan.teach.alreadyAdded = scan.mode === 'add' && scanQty(scanFilament(id)) > 0;
  saveScanTeach();
}

async function saveScanTeach() {
  const t = scan.teach;
  if (!t || t.saving) return;
  const problem = !t.id ? 'Pick which filament this is.' : !t.kind ? 'Choose "With spool" or "Refill" above.' : '';
  showScanTeachError(problem);
  if (problem) return;
  const tab = activeUser.sheet;
  t.saving = true;
  renderScanTeach();
  try {
    await Sheets.barcodeLink(tab, { barcode: t.code, id: t.id, kind: t.kind });
    if (!activeUser || activeUser.sheet !== tab || scan.teach !== t) return;
    const f = scanFilament(t.id);
    scan.links = scan.links.filter(l => !(l.tab === tab && normBarcode(l.barcode) === normBarcode(t.code)));
    scan.links.push({ barcode: t.code, tab, id: t.id, kind: t.kind, brand: f.brand, type: f.type, colorname: f.colorname });
    closeScanTeach();
    if (t.justLink) showToast('Added to your list with 0 in stock.', 'success');
    else if (t.alreadyAdded) showToast(`Barcode saved. ${scanStockText(f)}.`, 'success');
    else applyScan(t.code, f, t.kind);
  } catch (e) {
    t.saving = false;
    if (scan.teach !== t) return;
    renderScanTeach();
    showScanTeachError("The barcode isn't saved yet. Tap Save to try again. " + scanErrorText(e));
  }
}

function renderScanTeach() {
  const t = scan.teach;
  document.getElementById('scan-teach').classList.toggle('hidden', !t);
  if (!t) return;
  document.getElementById('scan-teach-code').textContent = t.code;
  const s = t.id ? null : t.suggest;
  document.getElementById('scan-suggest').classList.toggle('hidden', !s);
  if (s) {
    document.getElementById('scan-suggest-item').innerHTML = `
      <span class="color-dot" style="background:${escAttr(s.src.color || '#ccc')}"></span>
      <span class="scan-row-main"><b>${esc(s.src.colorname || '(no color name)')}</b><small>${esc(s.src.brand)} · ${esc(s.src.type)}</small></span>
      <small>${s.kind === 'refill' ? 'Refill' : 'With spool'}</small>`;
    const add = document.getElementById('scan-suggest-add');
    add.disabled = !!t.saving;
    add.textContent = t.saving ? 'Adding...'
      : { take: 'Add to my list', add: 'Add to my list with 1 box', count: 'Add to my list and count it' }[scan.mode];
  }
  document.querySelectorAll('.scan-kind').forEach(b => b.classList.toggle('active', b.dataset.kind === t.kind));
  const words = document.getElementById('scan-teach-search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = scanMine().filter(f => {
    const text = scanName(f).toLowerCase();
    return words.every(w => text.includes(w));
  });
  const chosen = scanFilament(t.id);
  // Once one is picked the list folds away, which brings the Save button into view.
  const folded = chosen && !words.length;
  const shown = folded ? [] : rows.filter(f => f !== chosen).slice(0, 40);
  if (chosen) shown.unshift(chosen);
  document.getElementById('scan-teach-list').innerHTML = shown.map(f => `
    <button type="button" class="scan-pick${f.id === t.id ? ' active' : ''}" data-id="${escAttr(f.id)}" onclick="setScanTeachFilament(this.dataset.id)">
      <span class="color-dot" style="background:${escAttr(f.color || '#ccc')}"></span>
      <span class="scan-row-main"><b>${esc(f.colorname || '(no color name)')}</b><small>${esc(f.brand)} · ${esc(f.type)}</small></span>
      <small>${scanQty(f)}</small>
    </button>`).join('') + (folded ? '<button type="button" class="btn-ghost" onclick="setScanTeachFilament(\'\')">Pick a different one</button>' : rows.length > 40 ? '<div class="scan-note">Type a color or type to narrow the list.</div>' : '')
    || '<div class="scan-note">No match. Use "+ New filament" to add it.</div>';
  const btn = document.getElementById('scan-teach-save');
  btn.disabled = !!t.saving;
  btn.textContent = t.saving ? 'Saving...'
    : { take: t.justLink ? 'Save' : 'Save and take one out', add: t.alreadyAdded ? 'Save' : 'Save and add one', count: 'Save and count it' }[scan.mode];
}

// ---- Counting everything ----

function scanCountKey() { return 'scanCount:' + activeUser.sheet; }

function loadScanCount() {
  scan.count = {};
  try {
    const saved = JSON.parse(localStorage.getItem(scanCountKey()) || '{}');
    Object.keys(saved).forEach(id => {
      if (scanFilament(id)) scan.count[id] = { spool: Number(saved[id].spool) || 0, refill: Number(saved[id].refill) || 0 };
    });
  } catch (e) {}
}

function storeScanCount() {
  try { localStorage.setItem(scanCountKey(), JSON.stringify(scan.count)); } catch (e) {}
}

function changeScanCount(id, kind, delta) {
  if (scan.savingCount) return;
  const c = scan.count[id] || { spool: 0, refill: 0 };
  c[kind] = Math.max(c[kind] + delta, 0);
  // Re-insert so the filament just scanned is the newest one.
  if (delta > 0) delete scan.count[id];
  scan.count[id] = c;
  storeScanCount();
  renderScan();
}

function removeScanCount(id) {
  if (scan.savingCount) return;
  delete scan.count[id];
  storeScanCount();
  renderScan();
}

function discardScanCount() {
  if (scan.savingCount || !confirm('Throw away this count? Your sheet stays as it is.')) return;
  scan.count = {};
  storeScanCount();
  renderScan();
}

function scanUncounted() { return scanMine().filter(f => scanQty(f) > 0 && !scan.count[f.id]); }

async function saveScanCount() {
  if (scan.savingCount || !Object.keys(scan.count).length) return;
  const tab = activeUser.sheet;
  const items = Object.entries(scan.count).map(([id, c]) => ({ id, qty: c.spool + c.refill, refills: c.refill }));
  const missing = document.getElementById('scan-count-zero').checked ? scanUncounted() : [];
  if (missing.length && !confirm(`${missing.length} filament${missing.length !== 1 ? 's' : ''} you didn't scan will be set to 0. Continue?`)) return;
  missing.forEach(f => items.push({ id: f.id, qty: 0, refills: 0 }));
  scan.savingCount = true;
  renderScan();
  try {
    // Counts are absolute numbers, so saving again after a failure is safe.
    // The list is only cleared once every part is saved.
    for (let i = 0; i < items.length; i += SCAN_COUNT_CHUNK) {
      await Sheets.filamentCounts(tab, items.slice(i, i + SCAN_COUNT_CHUNK));
    }
    items.forEach(it => applyStockResult(tab, it.id, it));
    try { localStorage.removeItem('scanCount:' + tab); } catch (e) {}
    if (activeUser && activeUser.sheet === tab) {
      scan.count = {};
      document.getElementById('scan-count-zero').checked = false;
    }
    showToast('Count saved!', 'success');
  } catch (e) {
    showToast('Count not fully saved, try again: ' + scanErrorText(e), 'error');
  } finally {
    scan.savingCount = false;
    renderScan();
    if (activeUser && ['mine', 'all'].includes(currentView)) renderAll();
  }
}

// ---- Rendering ----

function renderScan() {
  if (currentView !== 'scan' || !activeUser) return;
  const counting = scan.mode === 'count';
  document.getElementById('scan-recent').classList.toggle('hidden', counting || !scan.entries.length);
  document.getElementById('scan-count').classList.toggle('hidden', !counting);
  renderScanTeach();
  if (counting) renderScanCount(); else renderScanRecent();
}

function renderScanRecent() {
  document.getElementById('scan-recent-list').innerHTML = scan.entries.map(en => {
    const f = scanFilament(en.id);
    if (!f) return '';
    const did = `${en.dQty > 0 ? 'Added' : 'Took out'} 1 ${en.kind}`;
    const text = {
      saving: 'Saving...', undoing: 'Undoing...', undone: 'Undone', done: did,
      empty: 'Already at 0, nothing to take out',
      failed: 'Not saved: ' + (en.error || ''), 'undo-failed': 'Undo failed: ' + (en.error || '')
    }[en.state];
    const bad = ['empty', 'failed', 'undo-failed'].includes(en.state);
    const btn = (label, fn) => `<button type="button" class="btn-ghost" onclick="${fn}('${en.key}')">${label}</button>`;
    return `<div class="scan-row">
      <span class="color-dot" style="background:${escAttr(f.color || '#ccc')}"></span>
      <span class="scan-row-main"><b>${esc(f.colorname)}</b><small>${esc(f.brand)} · ${esc(f.type)}</small>
        <small class="${bad ? 'scan-bad' : ''}">${esc(text)} · ${scanStockText(f)}</small></span>
      <span class="scan-row-btns">
        ${en.state === 'done' ? btn('Undo', 'undoScanEntry') : ''}
        ${['failed', 'undo-failed'].includes(en.state) ? btn('Retry', 'retryScanEntry') : ''}
        ${['done', 'empty', 'undone'].includes(en.state) ? btn('Wrong filament?', 'relinkScanEntry') : ''}
      </span>
    </div>`;
  }).join('');
}

function renderScanCount() {
  const ids = Object.keys(scan.count).reverse();
  const total = ids.reduce((a, id) => a + scan.count[id].spool + scan.count[id].refill, 0);
  const off = scan.savingCount ? ' disabled' : '';
  document.getElementById('scan-count-title').textContent = ids.length
    ? `Counted ${total} box${total !== 1 ? 'es' : ''}, ${ids.length} filament${ids.length !== 1 ? 's' : ''}` : 'Nothing counted yet';
  document.getElementById('scan-count-list').innerHTML = ids.map(id => {
    const f = scanFilament(id);
    if (!f) return '';
    const c = scan.count[id];
    const stepper = (kind, label) => `<span class="scan-step">
      <button type="button" class="btn-ghost"${off} aria-label="One fewer ${kind}" onclick="changeScanCount(this.closest('.scan-row').dataset.id,'${kind}',-1)">−</button>
      <span>${c[kind]} ${label}</span>
      <button type="button" class="btn-ghost"${off} aria-label="One more ${kind}" onclick="changeScanCount(this.closest('.scan-row').dataset.id,'${kind}',1)">+</button></span>`;
    return `<div class="scan-row" data-id="${escAttr(id)}">
      <span class="color-dot" style="background:${escAttr(f.color || '#ccc')}"></span>
      <span class="scan-row-main"><b>${esc(f.colorname)}</b><small>${esc(f.brand)} · ${esc(f.type)}</small>
        <small>Sheet says ${scanQty(f)}, will be ${c.spool + c.refill}</small></span>
      <span class="scan-row-btns">${stepper('spool', 'spool')}${stepper('refill', 'refill')}
        <button type="button" class="btn-ghost"${off} onclick="removeScanCount(this.closest('.scan-row').dataset.id)">Remove</button></span>
    </div>`;
  }).join('');
  const missing = scanUncounted();
  document.getElementById('scan-count-footer').classList.toggle('hidden', !ids.length);
  document.getElementById('scan-count-missing').classList.toggle('hidden', !missing.length);
  document.getElementById('scan-count-zero-label').textContent = `Set the ${missing.length} I didn't scan to 0`;
  document.getElementById('scan-count-missing-list').textContent = missing.map(f => `${scanName(f)} (${scanQty(f)})`).join('\n');
  document.getElementById('scan-count-zero').disabled = scan.savingCount;
  document.getElementById('scan-count-discard').disabled = scan.savingCount;
  const save = document.getElementById('scan-count-save');
  save.disabled = scan.savingCount;
  save.textContent = scan.savingCount ? 'Saving...' : 'Save count';
}

// Let go of the camera while the phone is locked or on another app.
document.addEventListener('visibilitychange', () => {
  if (currentView !== 'scan' || !scan.ready) return;
  if (document.hidden) stopScanCamera(); else startScanCamera();
});

// Opening HQ at .../#scan goes straight to scanning as the last person picked on
// this phone, so it can be saved as a Home screen shortcut.
window.addEventListener('DOMContentLoaded', async () => {
  if (location.hash !== '#scan') return;
  let name = '';
  try { name = localStorage.getItem('lastUser') || ''; } catch (e) {}
  const user = CONFIG.users.find(u => u.name === name);
  if (user) await selectUser(user);
});
