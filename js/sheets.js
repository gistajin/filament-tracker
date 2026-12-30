// ============================================================
//  SHEETS.JS — Google Apps Script backend (JSONP/GET)
// ============================================================

const Sheets = {

  _call(params) {
    return new Promise((resolve, reject) => {
      const cbName = 'cb_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      const url = CONFIG.scriptUrl + '?' + Object.entries({ ...params, callback: cbName })
        .map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
      const script = document.createElement('script');
      const timeout = setTimeout(() => { cleanup(); reject(new Error('Request timed out')); }, 30000);
      window[cbName] = (data) => { cleanup(); if (data && data.status === 'error') reject(new Error(data.message)); else resolve(data); };
      function cleanup() { clearTimeout(timeout); delete window[cbName]; if (script.parentNode) script.parentNode.removeChild(script); }
      script.onerror = () => { cleanup(); reject(new Error('Script load failed')); };
      script.src = url;
      document.head.appendChild(script);
    });
  },

  async read(sheetName) {
    const rows = await this._call({ action: 'read', tab: sheetName });
    return (Array.isArray(rows) ? rows : []).map(r => ({
      id: String(r.id || ''), brand: String(r.brand || ''), type: String(r.type || ''),
      colorname: String(r.colorname || ''), color: String(r.color || ''),
      qty: String(r.qty || ''), refills: String(r.refills || ''), weight: String(r.weight || ''), fullweight: String(r.fullweight || ''),
      nozzle: String(r.nozzle || ''), bed: String(r.bed || ''), speed: String(r.speed || ''),
      location: String(r.location || ''), date: String(r.date || ''), cost: String(r.cost || ''),
      trans: String(r.trans || ''), notes: String(r.notes || '')
    })).filter(r => r.id);
  },

  async readAll(users) {
    const results = await Promise.all(
      users.map(async u => {
        const rows = await this.read(u.sheet);
        return rows.map(r => ({ ...r, _owner: u.name, _sheet: u.sheet }));
      })
    );
    return results.flat();
  },

  async readSettings() {
    const data = await this._call({ action: 'settings' });
    return data || {};
  },

  async append(sheetName, filament) {
    return this._call({ action: 'append', tab: sheetName, data: JSON.stringify(filament) });
  },

  async update(sheetName, filament) {
    return this._call({ action: 'update', tab: sheetName, data: JSON.stringify(filament) });
  },

  async delete(sheetName, id) {
    return this._call({ action: 'delete', tab: sheetName, data: JSON.stringify({ id }) });
  },

  async ensureHeaders(sheetName) {
    return this._call({ action: 'ensureHeaders', tab: sheetName, data: '{}' });
  },

  // ---- Barcode scanning ----

  async scanEnsure(sheetName) {
    return this._call({ action: 'scanEnsure', tab: sheetName });
  },

  async barcodesRead() {
    const rows = await this._call({ action: 'barcodesRead' });
    return (Array.isArray(rows) ? rows : []).map(r => ({
      barcode: String(r.barcode || ''), tab: String(r.tab || ''), id: String(r.id || ''),
      kind: r.kind === 'refill' ? 'refill' : 'spool',
      brand: String(r.brand || ''), type: String(r.type || ''), colorname: String(r.colorname || '')
    })).filter(r => r.barcode);
  },

  async barcodeLink(sheetName, link) {
    return this._call({ action: 'barcodeLink', tab: sheetName, data: JSON.stringify(link) });
  },

  async filamentStock(sheetName, change) {
    return this._call({ action: 'filamentStock', tab: sheetName, data: JSON.stringify(change) });
  },

  async filamentCounts(sheetName, items) {
    return this._call({ action: 'filamentCounts', tab: sheetName, data: JSON.stringify({ items }) });
  },

  // ---- Fair items ----

  async fairEnsure(sheetName) {
    return this._call({ action: 'fairEnsure', tab: sheetName, data: '{}' });
  },

  async fairRead(sheetName) {
    const rows = await this._call({ action: 'fairRead', tab: sheetName });
    return (Array.isArray(rows) ? rows : []).map(r => ({
      id: String(r.id || ''), model: String(r.model || ''), license: String(r.license || ''),
      licenseStatus: r.licenseStatus === 'have' ? 'have' : 'need',
      printed: String(r.printed ?? ''), toSell: String(r.toSell ?? ''), price: String(r.price ?? ''),
      sold: String(r.sold || '0'), photo: String(r.photo || ''), variant: String(r.variant || ''),
      colors: String(r.colors || ''), sortOrder: String(r.sortOrder ?? '0'),
      photoFullUrl: String(r.photoFullUrl || ''), publicCredit: !!r.publicCredit,
      hideFromCatalog: !!r.hideFromCatalog, publicName: String(r.publicName || ''),
      photoGallery: String(r.photoGallery || ''), categories: String(r.categories || ''),
      notes: String(r.notes || ''), printMinutes: String(r.printMinutes ?? ''), weightG: String(r.weightG ?? '')
    })).filter(r => r.id);
  },

  async fairAppend(sheetName, item) {
    return this._call({ action: 'fairAppend', tab: sheetName, data: JSON.stringify(item) });
  },

  async fairUpdate(sheetName, item) {
    return this._call({ action: 'fairUpdate', tab: sheetName, data: JSON.stringify(item) });
  },

  async fairDelete(sheetName, id) {
    return this._call({ action: 'fairDelete', tab: sheetName, data: JSON.stringify({ id }) });
  },

  async fairRenameModel(sheetName, from, to) {
    return this._call({ action: 'fairRenameModel', tab: sheetName, data: JSON.stringify({ from, to }) });
  },

  async fairSetCategories(sheetName, items) {
    return this._call({ action: 'fairSetCategories', tab: sheetName, data: JSON.stringify({ items }) });
  },

  // ---- Category list ----

  async categoriesEnsure() {
    return this._call({ action: 'categoriesEnsure' });
  },

  async categoriesRead() {
    const rows = await this._call({ action: 'categoriesRead' });
    return (Array.isArray(rows) ? rows : []).map(r => ({ key: String(r.key || ''), label: String(r.label || r.key || '') })).filter(r => r.key);
  },

  async categoriesCreate(label) {
    return this._call({ action: 'categoriesCreate', data: JSON.stringify({ label }) });
  },

  async categoriesUpdate(key, label) {
    return this._call({ action: 'categoriesUpdate', data: JSON.stringify({ key, label }) });
  },

  async categoriesDelete(modelsSheet, key) {
    return this._call({ action: 'categoriesDelete', tab: modelsSheet, data: JSON.stringify({ key }) });
  },

  // ---- Filament type list ----

  async typesEnsure() {
    return this._call({ action: 'typesEnsure' });
  },

  async typesRead() {
    const rows = await this._call({ action: 'typesRead' });
    return (Array.isArray(rows) ? rows : []).map(String).filter(Boolean);
  },

  async typesCreate(label) {
    return this._call({ action: 'typesCreate', data: JSON.stringify({ label }) });
  },

  async typesDelete(label) {
    return this._call({ action: 'typesDelete', data: JSON.stringify({ label }) });
  },

  // ---- Events ----

  async eventsEnsure(modelsSheetName) {
    return this._call({ action: 'eventsEnsure', tab: modelsSheetName, data: '{}' });
  },

  async eventsRead() {
    const rows = await this._call({ action: 'eventsRead' });
    return (Array.isArray(rows) ? rows : []).map(r => ({
      id: String(r.id || ''), name: String(r.name || ''), date: String(r.date || ''),
      location: String(r.location || ''), notes: String(r.notes || '')
    })).filter(r => r.id);
  },

  async eventsCreate(data) {
    return this._call({ action: 'eventsCreate', data: JSON.stringify(data) });
  },

  async eventsUpdate(data) {
    return this._call({ action: 'eventsUpdate', data: JSON.stringify(data) });
  },

  async eventsDelete(id) {
    return this._call({ action: 'eventsDelete', data: JSON.stringify({ id }) });
  },

  async eventItemsRead() {
    const rows = await this._call({ action: 'eventItemsRead' });
    return (Array.isArray(rows) ? rows : []).map(r => ({
      id: String(r.id || ''), eventId: String(r.eventId || ''), modelId: String(r.modelId || ''),
      toSell: String(r.toSell ?? '0'), sold: String(r.sold ?? '0')
    })).filter(r => r.id);
  },

  async eventItemUpsert(payload) {
    return this._call({ action: 'eventItemUpsert', data: JSON.stringify(payload) });
  },

  async eventItemSell(modelsSheet, id, delta, colorIndex) {
    return this._call({ action: 'eventItemSell', tab: modelsSheet, data: JSON.stringify({ id, delta, colorIndex }) });
  },

  async eventItemDelete(id) {
    return this._call({ action: 'eventItemDelete', data: JSON.stringify({ id }) });
  }

};
